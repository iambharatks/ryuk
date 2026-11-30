/**
 * Vault endpoints (all behind the session gate in index.ts). The server never sees the passphrase, the recovery key
 * or the private key: it stores the public key and the two wrapped copies the browser made, and it swaps in sealed
 * values the browser produced while encrypting older rows.
 *
 *   GET  /api/vault                 → { exists, public_key, wrapped_pass, wrapped_recovery, plaintext: {finance, attempts, health} }
 *   POST /api/vault                 → create once (409 if one exists)
 *   PUT  /api/vault/wrap            → replace a wrapped copy (new passphrase); the public key never changes
 *   GET  /api/vault/plain?table=&limit=   rows not sealed yet, for the browser to seal
 *   POST /api/vault/seal-rows       → { table, rows: [{id|date, enc}] }: store sealed values, blank the readable copies
 */
import { forgetVaultCache, isSealed, unb64u } from "../../src/vault";
import { json } from "./extra";

type Env = { DB: D1Database };
const HEALTH_FIELDS = ["steps", "exercise_minutes", "running_speed", "walk_run_distance", "heart_rate_avg", "sleep_minutes",
  "weight_kg", "active_cal", "stand_minutes", "running_power", "running_stride_length"] as const;

const wrappedOk = (v: unknown, kdf: string) => {
  try {
    const w = JSON.parse(String(v));
    return w && w.kdf === kdf && typeof w.salt === "string" && typeof w.iv === "string" && typeof w.ct === "string" && w.ct.length > 40 && w.ct.length < 2000
      && (kdf !== "PBKDF2-SHA256" || (Number.isInteger(w.iter) && w.iter >= 100_000));
  } catch { return false; }
};
const publicKeyOk = (v: unknown) => { try { const b = unb64u(String(v)); return b.length === 65 && b[0] === 4; } catch { return false; } };

async function counts(env: Env) {
  const [f, a, h] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM finance_log WHERE enc IS NULL`),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM card_attempts WHERE enc IS NULL`),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM health_log WHERE enc IS NULL AND (${HEALTH_FIELDS.map((c) => `${c} IS NOT NULL`).join(" OR ")} OR raw_json IS NOT NULL)`),
  ]);
  return { finance: (f.results[0] as any).n, attempts: (a.results[0] as any).n, health: (h.results[0] as any).n };
}

export async function getVault(env: Env) {
  const v = await env.DB.prepare(`SELECT public_key, wrapped_pass, wrapped_recovery, created_at FROM vault WHERE id = 1`).first();
  return json(v ? { exists: true, ...v, plaintext: await counts(env) } : { exists: false, plaintext: await counts(env) });
}

export async function createVaultRow(env: Env, b: any) {
  if (!publicKeyOk(b?.public_key)) return json({ error: "bad public key" }, 400);
  if (!wrappedOk(b?.wrapped_pass, "PBKDF2-SHA256") || !wrappedOk(b?.wrapped_recovery, "HKDF-SHA256")) return json({ error: "bad wrapped key" }, 400);
  const r = await env.DB.prepare(`INSERT OR IGNORE INTO vault (id, public_key, wrapped_pass, wrapped_recovery) VALUES (1, ?, ?, ?)`)
    .bind(b.public_key, b.wrapped_pass, b.wrapped_recovery).run();
  if (!(r.meta as any)?.changes && (await env.DB.prepare(`SELECT public_key FROM vault WHERE id = 1`).first<{ public_key: string }>())?.public_key !== b.public_key)
    return json({ error: "a vault already exists" }, 409);
  forgetVaultCache();
  return json({ ok: true });
}

export async function rewrapVault(env: Env, b: any) {
  const set: string[] = [], args: unknown[] = [];
  if (b?.wrapped_pass !== undefined) { if (!wrappedOk(b.wrapped_pass, "PBKDF2-SHA256")) return json({ error: "bad wrapped key" }, 400); set.push("wrapped_pass = ?"); args.push(b.wrapped_pass); }
  if (b?.wrapped_recovery !== undefined) { if (!wrappedOk(b.wrapped_recovery, "HKDF-SHA256")) return json({ error: "bad wrapped key" }, 400); set.push("wrapped_recovery = ?"); args.push(b.wrapped_recovery); }
  if (!set.length) return json({ error: "nothing to change" }, 400);
  const r = await env.DB.prepare(`UPDATE vault SET ${set.join(", ")}, updated_at = ? WHERE id = 1`).bind(...args, new Date().toISOString()).run();
  return (r.meta as any)?.changes === 0 ? json({ error: "no vault" }, 404) : json({ ok: true });
}

export async function plainRows(env: Env, url: URL) {
  const table = url.searchParams.get("table");
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit")) || 100));
  if (table === "finance_log") return json({ rows: (await env.DB.prepare(`SELECT id, amount, account_last4, merchant, balance, raw_direction, date_in_sms, note FROM finance_log WHERE enc IS NULL ORDER BY id LIMIT ?`).bind(limit).all()).results });
  if (table === "card_attempts") return json({ rows: (await env.DB.prepare(`SELECT id, amount, card_last4, merchant FROM card_attempts WHERE enc IS NULL ORDER BY id LIMIT ?`).bind(limit).all()).results });
  if (table === "health_log") return json({ rows: (await env.DB.prepare(`SELECT date, ${HEALTH_FIELDS.join(", ")} FROM health_log WHERE enc IS NULL ORDER BY date LIMIT ?`).bind(limit).all()).results });
  return json({ error: "unknown table" }, 400);
}

export async function sealRows(env: Env, b: any) {
  if (!(await env.DB.prepare(`SELECT 1 FROM vault WHERE id = 1`).first())) return json({ error: "set up the vault first" }, 409);
  const rows: any[] = Array.isArray(b?.rows) ? b.rows.slice(0, 200) : [];
  const stmts: D1PreparedStatement[] = [];
  for (const r of rows) {
    if (b.table === "finance_log" && Number.isInteger(r?.id) && isSealed(r?.enc)) {
      stmts.push(env.DB.prepare(`UPDATE finance_log SET enc = ?, amount = 0, account_last4 = '', merchant = NULL, balance = NULL, raw_direction = NULL, date_in_sms = NULL, note = NULL
                                 WHERE id = ? AND enc IS NULL`).bind(r.enc, r.id));
    } else if (b.table === "card_attempts" && Number.isInteger(r?.id) && isSealed(r?.enc)) {
      stmts.push(env.DB.prepare(`UPDATE card_attempts SET enc = ?, amount = 0, card_last4 = '', merchant = NULL WHERE id = ? AND enc IS NULL`).bind(r.enc, r.id));
    } else if (b.table === "health_log" && /^\d{4}-\d{2}-\d{2}$/.test(String(r?.date)) && r?.enc && typeof r.enc === "object"
      && Object.entries(r.enc).every(([k, v]) => (HEALTH_FIELDS as readonly string[]).includes(k) && isSealed(v))) {
      stmts.push(env.DB.prepare(`UPDATE health_log SET enc = ?, ${HEALTH_FIELDS.map((c) => `${c} = NULL`).join(", ")}, raw_json = NULL WHERE date = ? AND enc IS NULL`)
        .bind(JSON.stringify(r.enc), r.date));
    } else return json({ error: "bad row" }, 400);
  }
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  return json({ ok: true, sealed: stmts.length, left: await counts(env) });
}
