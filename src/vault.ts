/**
 * Ryuk vault: envelope encryption for money and health data, readable only by the owner.
 *
 *   Workers (bot, dashboard) hold only the vault's PUBLIC key. They can seal data, never open it.
 *   The PRIVATE key exists only in the owner's browser/app memory after unlocking with the vault passphrase
 *   (or the recovery key). The database stores it wrapped (encrypted), so a copy of the database, Cloudflare,
 *   or anyone with access to the Workers cannot read sealed values.
 *
 * Sealing one value (an "envelope", ECIES / HPKE-style, all standard WebCrypto):
 *   1. a fresh ephemeral ECDH P-256 key pair for every envelope
 *   2. shared secret = ECDH(ephemeral private, vault public)
 *   3. AES-256-GCM key = HKDF-SHA256(secret, salt = ephemeral public ‖ vault public, info = "ryuk-vault-v1")
 *   4. ciphertext = AES-GCM(key, random 96-bit IV, JSON, additional data = where the value lives, e.g. "finance_log")
 *   format: "v1.<ephemeral public>.<iv>.<ciphertext+tag>", base64url. Tampering or moving a value to another
 *   kind of row makes it fail to open.
 *
 * Wrapping the private key (browser only):
 *   passphrase → PBKDF2-SHA256, 600,000 iterations, random 128-bit salt → AES-256-GCM key → wraps the PKCS#8 private key
 *   recovery key (256 random bits, shown once) → HKDF-SHA256 → AES-256-GCM key → wraps the same private key
 *   Unwrapped keys are imported non-extractable: page scripts can use them but never read them out.
 *
 * Works unchanged in Cloudflare Workers, browsers and Node (WebCrypto everywhere).
 */
const te = new TextEncoder(), td = new TextDecoder();
const VERSION = "v1";
const INFO = te.encode("ryuk-vault-v1");
const ECDH = { name: "ECDH", namedCurve: "P-256" } as const;
export const PBKDF2_ITERATIONS = 600_000;

const bytes = (b: ArrayBuffer | Uint8Array) => (b instanceof Uint8Array ? b : new Uint8Array(b));
export const b64u = (b: ArrayBuffer | Uint8Array) => {
  let s = ""; for (const c of bytes(b)) s += String.fromCharCode(c);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const cat = (a: Uint8Array, b: Uint8Array) => { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };

/** The stored vault: public key in the clear, private key wrapped twice. */
export type VaultRecord = { public_key: string; wrapped_pass: string; wrapped_recovery: string };
type Wrapped = { kdf: "PBKDF2-SHA256" | "HKDF-SHA256"; iter?: number; salt: string; iv: string; ct: string };

export const isSealed = (v: unknown): v is string => typeof v === "string" && v.startsWith(VERSION + ".") && v.split(".").length === 4;

export async function importPublicKey(rawB64u: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", unb64u(rawB64u), ECDH, true, []);
}

// Workers' type definitions call this field "$public"; every runtime (Workers, browsers, Node) reads "public".
const ecdhWith = (pub: CryptoKey) => ({ name: "ECDH", public: pub }) as any;

async function envelopeKey(secret: ArrayBuffer, ephRaw: Uint8Array, recipientRaw: Uint8Array): Promise<CryptoKey> {
  const ikm = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: cat(ephRaw, recipientRaw), info: INFO }, ikm, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** Seal any JSON-able value for the vault owner. `aad` names where it will be stored. */
export async function seal(publicKeyB64u: string, value: unknown, aad: string): Promise<string> {
  const recipientRaw = unb64u(publicKeyB64u);
  const recipient = await crypto.subtle.importKey("raw", recipientRaw, ECDH, false, []);
  const eph = (await crypto.subtle.generateKey(ECDH, true, ["deriveBits"])) as CryptoKeyPair;
  const ephRaw = bytes((await crypto.subtle.exportKey("raw", eph.publicKey) as ArrayBuffer));
  const secret = await crypto.subtle.deriveBits(ecdhWith(recipient), eph.privateKey, 256);
  const key = await envelopeKey(secret, ephRaw, recipientRaw);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: te.encode(aad) }, key, te.encode(JSON.stringify(value)));
  return `${VERSION}.${b64u(ephRaw)}.${b64u(iv)}.${b64u(ct)}`;
}

/** Open an envelope with the unlocked private key. Throws if the key, the data or the aad don't match. */
export async function open<T = unknown>(privateKey: CryptoKey, publicKeyB64u: string, sealed: string, aad: string): Promise<T> {
  if (!isSealed(sealed)) throw new Error("not a sealed value");
  const [, ephB, ivB, ctB] = sealed.split(".");
  const ephRaw = unb64u(ephB);
  const eph = await crypto.subtle.importKey("raw", ephRaw, ECDH, false, []);
  const secret = await crypto.subtle.deriveBits(ecdhWith(eph), privateKey, 256);
  const key = await envelopeKey(secret, ephRaw, unb64u(publicKeyB64u));
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(ivB), additionalData: te.encode(aad) }, key, unb64u(ctB));
  return JSON.parse(td.decode(pt)) as T;
}

// ---------------- the owner's key (browser side) ----------------
async function passKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iter: number) {
  const base = await crypto.subtle.importKey("raw", te.encode(passphrase.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function recoveryKey(code: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey("raw", code, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt, info: te.encode("ryuk-vault-recovery-v1") }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function wrapWith(key: CryptoKey, pkcs8: ArrayBuffer, meta: Omit<Wrapped, "iv" | "ct">): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: te.encode("ryuk-vault-key-v1") }, key, pkcs8);
  return JSON.stringify({ ...meta, iv: b64u(iv), ct: b64u(ct) });
}
async function unwrapWith(key: CryptoKey, wrapped: Wrapped, extractable: boolean): Promise<CryptoKey> {
  let pkcs8: ArrayBuffer;
  try { pkcs8 = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(wrapped.iv), additionalData: te.encode("ryuk-vault-key-v1") }, key, unb64u(wrapped.ct)); }
  catch { throw new Error("wrong passphrase or recovery key"); }
  return crypto.subtle.importKey("pkcs8", pkcs8, ECDH, extractable, ["deriveBits"]);
}

// Recovery key: 32 random bytes shown as Crockford base32 in groups of 4 (52 characters, no 0/O or 1/I/L confusion).
const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export function formatRecovery(b: Uint8Array): string {
  let bits = "", out = "";
  for (const x of b) bits += x.toString(2).padStart(8, "0");
  for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, "0"), 2)];
  return out.match(/.{1,4}/g)!.join("-");
}
export function parseRecovery(s: string): Uint8Array<ArrayBuffer> {
  const clean = s.toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  let bits = "";
  for (const ch of clean) { const v = B32.indexOf(ch); if (v < 0) throw new Error("that isn't a recovery key"); bits += v.toString(2).padStart(5, "0"); }
  if (clean.length !== 52) throw new Error("a recovery key has 52 characters");
  return Uint8Array.from(bits.slice(0, 256).match(/.{8}/g)!.map((x) => parseInt(x, 2)));
}

/** Make a new vault. Returns what to store, the recovery key to show ONCE, and the unlocked private key. */
export async function createVault(passphrase: string, iterations = PBKDF2_ITERATIONS) {
  const kp = (await crypto.subtle.generateKey(ECDH, true, ["deriveBits"])) as CryptoKeyPair;
  const pkcs8 = (await crypto.subtle.exportKey("pkcs8", kp.privateKey) as ArrayBuffer);
  const publicRaw = b64u((await crypto.subtle.exportKey("raw", kp.publicKey) as ArrayBuffer));
  const pSalt = crypto.getRandomValues(new Uint8Array(16)), rSalt = crypto.getRandomValues(new Uint8Array(16));
  const code = crypto.getRandomValues(new Uint8Array(32));
  const record: VaultRecord = {
    public_key: publicRaw,
    wrapped_pass: await wrapWith(await passKey(passphrase, pSalt, iterations), pkcs8, { kdf: "PBKDF2-SHA256", iter: iterations, salt: b64u(pSalt) }),
    wrapped_recovery: await wrapWith(await recoveryKey(code, rSalt), pkcs8, { kdf: "HKDF-SHA256", salt: b64u(rSalt) }),
  };
  const privateKey = await crypto.subtle.importKey("pkcs8", pkcs8, ECDH, false, ["deriveBits"]);
  return { record, recovery: formatRecovery(code), privateKey };
}

export async function unlockWithPassphrase(record: VaultRecord, passphrase: string, extractable = false): Promise<CryptoKey> {
  const w = JSON.parse(record.wrapped_pass) as Wrapped;
  return unwrapWith(await passKey(passphrase, unb64u(w.salt), w.iter ?? PBKDF2_ITERATIONS), w, extractable);
}
export async function unlockWithRecovery(record: VaultRecord, recovery: string, extractable = false): Promise<CryptoKey> {
  const w = JSON.parse(record.wrapped_recovery) as Wrapped;
  return unwrapWith(await recoveryKey(parseRecovery(recovery), unb64u(w.salt)), w, extractable);
}

/** New passphrase: unlock with the old passphrase or the recovery key, wrap again. The keys themselves don't change. */
export async function rewrapPassphrase(record: VaultRecord, secret: { passphrase?: string; recovery?: string }, newPassphrase: string, iterations = PBKDF2_ITERATIONS): Promise<string> {
  const priv = secret.recovery ? await unlockWithRecovery(record, secret.recovery, true) : await unlockWithPassphrase(record, secret.passphrase ?? "", true);
  const pkcs8 = (await crypto.subtle.exportKey("pkcs8", priv) as ArrayBuffer);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return wrapWith(await passKey(newPassphrase, salt, iterations), pkcs8, { kdf: "PBKDF2-SHA256", iter: iterations, salt: b64u(salt) });
}

// ---------------- what gets sealed, and where ----------------
export const AAD = {
  finance: "finance_log",
  attempt: "card_attempts",
  health: (date: string, field: string) => `health_log|${date}|${field}`,
} as const;
/** finance_log fields that are sealed (everything else stays readable: date, time, type, channel, category, source). */
export const FINANCE_SECRET = ["amount", "account_last4", "merchant", "balance", "raw_direction", "date_in_sms", "note"] as const;
export const ATTEMPT_SECRET = ["amount", "card_last4", "merchant"] as const;

// ---------------- Workers: the public key, cached ----------------
let cached: { key: string | null; at: number } | null = null;
/** The vault's public key, or null when no vault has been set up yet (data is then stored as before). */
/** Just what this needs from a D1 binding (the browser build has no D1 types). */
type DBLike = { prepare(sql: string): { first<T = unknown>(): Promise<T | null> } };
export async function vaultPublicKey(db: DBLike): Promise<string | null> {
  if (cached && Date.now() - cached.at < 60e3) return cached.key;
  let key: string | null = null;
  try { key = (await db.prepare(`SELECT public_key FROM vault WHERE id = 1`).first<{ public_key: string }>())?.public_key ?? null; }
  catch { key = null; }   // vault table not migrated yet
  // only a real key is cached: the first message after the vault is created is already sealed
  cached = key ? { key, at: Date.now() } : null;
  return key;
}
export const forgetVaultCache = () => { cached = null; };
