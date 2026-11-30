/**
 * The browser side of the vault: unlock with your passphrase (or recovery key), then money and health rows are
 * opened here and nowhere else. The private key lives in this tab's memory as a NON-EXTRACTABLE CryptoKey: page
 * scripts can use it to decrypt but can never read it out. "Keep unlocked on this device" stores that same
 * non-extractable key in IndexedDB until a deadline (12 h), so a reload doesn't ask again; Lock or Sign out clears it.
 * Crypto is shared with the Workers: src/vault.ts.
 */
import { useSyncExternalStore } from "react";
import {
  AAD, ATTEMPT_SECRET, FINANCE_SECRET, type VaultRecord, createVault, isSealed, open, rewrapPassphrase, seal,
  unlockWithPassphrase, unlockWithRecovery,
} from "../../../src/vault";

export type Plaintext = { finance: number; attempts: number; health: number };
export type VaultState =
  | { status: "loading" }
  | { status: "none"; plaintext: Plaintext }
  | { status: "locked"; record: VaultRecord; plaintext: Plaintext }
  | { status: "unlocked"; record: VaultRecord; plaintext: Plaintext }
  | { status: "error"; error: string };

export class VaultLocked extends Error { constructor() { super("The vault is locked."); this.name = "VaultLocked"; } }

const REMEMBER_MS = 12 * 3600e3;
const IDB = "ryuk-vault", STORE = "key";

function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(undefined);
    const req = indexedDB.open(IDB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onerror = () => resolve(undefined);
    req.onsuccess = () => {
      const tx = req.result.transaction(STORE, mode);
      const r = fn(tx.objectStore(STORE));
      tx.oncomplete = () => { resolve(r ? (r as IDBRequest<T>).result : undefined); req.result.close(); };
      tx.onerror = () => { resolve(undefined); req.result.close(); };
    };
  });
}

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, { method, headers: body !== undefined ? { "content-type": "application/json" } : {}, body: body !== undefined ? JSON.stringify(body) : undefined });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
  return out as T;
}

class VaultClient {
  state: VaultState = { status: "loading" };
  private key: CryptoKey | null = null;
  private subs = new Set<() => void>();
  private loaded: Promise<void> | null = null;

  subscribe = (f: () => void) => { this.subs.add(f); return () => this.subs.delete(f); };
  private set(s: VaultState) { this.state = s; this.subs.forEach((f) => f()); }
  get publicKey() { return "record" in this.state ? this.state.record.public_key : null; }
  /** a vault exists: new data must be sealed, old data can only be read after unlocking */
  get on() { return this.state.status === "locked" || this.state.status === "unlocked"; }
  get unlocked() { return this.state.status === "unlocked" && !!this.key; }

  /** Ask the server whether a vault exists; pick up a key kept on this device. */
  refresh(): Promise<void> {
    this.loaded = (async () => {
      try {
        const v = await api<any>("GET", "/api/vault");
        if (!v.exists) { this.key = null; return this.set({ status: "none", plaintext: v.plaintext }); }
        const record: VaultRecord = { public_key: v.public_key, wrapped_pass: v.wrapped_pass, wrapped_recovery: v.wrapped_recovery };
        if (!this.key) {
          const kept = await idb<{ key: CryptoKey; pub: string; until: number }>("readonly", (s) => s.get("k"));
          if (kept && kept.pub === record.public_key && kept.until > Date.now()) this.key = kept.key;
        }
        this.set({ status: this.key ? "unlocked" : "locked", record, plaintext: v.plaintext });
      } catch (e) { this.set({ status: "error", error: (e as Error).message }); }
    })();
    return this.loaded;
  }
  ready() { return this.loaded ?? this.refresh(); }

  private async keep(key: CryptoKey, remember: boolean) {
    this.key = key;
    if (remember && this.publicKey) await idb("readwrite", (s) => s.put({ key, pub: this.publicKey, until: Date.now() + REMEMBER_MS }, "k"));
    await this.refresh();
  }
  async unlock(passphrase: string, remember: boolean) {
    if (!("record" in this.state)) throw new Error("no vault");
    await this.keep(await unlockWithPassphrase(this.state.record, passphrase), remember);
  }
  async unlockWithRecovery(code: string, remember: boolean) {
    if (!("record" in this.state)) throw new Error("no vault");
    await this.keep(await unlockWithRecovery(this.state.record, code), remember);
  }
  async lock() {
    this.key = null;
    await idb("readwrite", (s) => s.delete("k"));
    await this.refresh();
  }

  /** Create the vault. Returns the recovery key: show it once, the server never sees it. */
  async create(passphrase: string): Promise<string> {
    const { record, recovery, privateKey } = await createVault(passphrase);
    await api("POST", "/api/vault", record);
    this.key = privateKey;
    await this.refresh();
    return recovery;
  }
  async changePassphrase(current: { passphrase?: string; recovery?: string }, next: string) {
    if (!("record" in this.state)) throw new Error("no vault");
    await api("PUT", "/api/vault/wrap", { wrapped_pass: await rewrapPassphrase(this.state.record, current, next) });
    await this.refresh();
  }

  /** Seal the rows still stored readable (from before the vault), a batch at a time. */
  async sealOlderRows(onProgress?: (left: Plaintext) => void) {
    const pub = this.publicKey;
    if (!pub) throw new Error("no vault");
    for (const table of ["finance_log", "card_attempts", "health_log"] as const) {
      for (let guard = 0; guard < 500; guard++) {
        const { rows } = await api<{ rows: any[] }>("GET", `/api/vault/plain?table=${table}&limit=100`);
        if (!rows.length) break;
        const sealed = await Promise.all(rows.map(async (r) => {
          if (table === "finance_log") return { id: r.id, enc: await seal(pub, pick(r, FINANCE_SECRET), AAD.finance) };
          if (table === "card_attempts") return { id: r.id, enc: await seal(pub, pick(r, ATTEMPT_SECRET), AAD.attempt) };
          const enc: Record<string, string> = {};
          for (const [k, v] of Object.entries(r)) if (k !== "date" && v != null) enc[k] = await seal(pub, v, AAD.health(r.date, k));
          return { date: r.date, enc };
        }));
        const res = await api<{ left: Plaintext }>("POST", "/api/vault/seal-rows", { table, rows: sealed });
        onProgress?.(res.left);
      }
    }
    await this.refresh();
  }

  // ---------- open / seal rows ----------
  private need() { if (!this.key || !this.publicKey) throw new VaultLocked(); return { key: this.key, pub: this.publicKey }; }
  async openFinance<T extends Record<string, any>>(row: T): Promise<T> {
    if (!isSealed(row.enc)) return row;
    const { key, pub } = this.need();
    return { ...row, ...(await open<Record<string, unknown>>(key, pub, row.enc, AAD.finance)) };
  }
  async openAttempt<T extends Record<string, any>>(row: T): Promise<T> {
    if (!isSealed(row.enc)) return row;
    const { key, pub } = this.need();
    return { ...row, ...(await open<Record<string, unknown>>(key, pub, row.enc, AAD.attempt)) };
  }
  async openHealth<T extends Record<string, any>>(row: T): Promise<T> {
    if (!row.enc) return row;
    const { key, pub } = this.need();
    const fields = typeof row.enc === "string" ? JSON.parse(row.enc) : row.enc;
    const out: Record<string, unknown> = { ...row };
    for (const [k, v] of Object.entries(fields)) out[k] = await open(key, pub, v as string, AAD.health(row.date, k));
    return out as T;
  }
  async sealFinance(secret: Record<string, unknown>): Promise<string> {
    const pub = this.publicKey;
    if (!pub) throw new Error("no vault");
    return seal(pub, pick(secret, FINANCE_SECRET), AAD.finance);
  }
}

const pick = (r: Record<string, any>, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, r[k] ?? null]));

export const vault = new VaultClient();
export const useVault = () => useSyncExternalStore(vault.subscribe, () => vault.state);
