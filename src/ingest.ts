/**
 * Device-to-Worker ingest helpers, and the finance endpoint.
 *
 * POST /ingest/finance  (also /ingest and /ingest/sms) — the iPhone Shortcut forwards a bank SMS.
 * Auth: "Authorization: Bearer <INGEST_KEY>" (X-Ryuk-Key also accepted).
 * Body: {"text": "<sms>", "at": "<optional ISO time>"} or the raw SMS as text/plain.
 *
 * Every request on these paths is treated as a bank SMS, whatever "source" says, so an SMS can
 * never end up on the Gemini path by mistake. Unparsed SMS are dropped, not sent anywhere.
 * Only the parsed fields are stored; the SMS text is not. Nothing financial is logged.
 * With a vault set up (src/vault.ts), amounts, accounts and merchants are sealed with the owner's public key
 * before they are written: the database then holds only ciphertext for them.
 * Authenticated, valid requests always get 200 {ok, status} so the Shortcut never shows an error.
 *
 * recordFinance() is the one path every bank message takes, from the Shortcut or from Telegram's /money mode.
 */
import { parseBankSMS, parseCardAttempt, smsDate } from "./finance";
import { classify, type Rule } from "./classify";
import { maskPII } from "./privacy";
import { AAD, seal, vaultPublicKey } from "./vault";

export interface IngestEnv {
  DB: D1Database;
  INGEST_KEY?: string;          // secret
  TELEGRAM_TOKEN?: string;
  OWNER_CHAT_ID?: string;
  FINANCE_ALERTS?: string;      // var: "0" turns off the detail-free Telegram ping
}

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export function keyOk(given: string | null, expected: string | undefined): boolean {
  if (!given || !expected) return false;
  const a = new TextEncoder().encode(given), b = new TextEncoder().encode(expected);
  if (a.length !== b.length) return false;
  // constant-time compare
  return (crypto.subtle as any).timingSafeEqual ? (crypto.subtle as any).timingSafeEqual(a, b) : a.every((x, i) => x === b[i]);
}

/** "Authorization: Bearer <key>", or the older "X-Ryuk-Key: <key>". */
export function authOk(req: Request, expected: string | undefined): boolean {
  const bearer = (req.headers.get("authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? null;
  return keyOk(bearer, expected) || keyOk(req.headers.get("X-Ryuk-Key"), expected);
}

export const istDateTime = (ms: number) => {
  const s = new Date(ms + 19800e3).toISOString();
  return { date: s.slice(0, 10), time: s.slice(11, 16) };
};

// keyed hash: the same SMS sent twice is stored once, and the hash can't be reversed without the secret
async function smsHash(text: string, key: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(text.replace(/\s+/g, " ").trim()));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export type FinanceResult = {
  status: "recorded" | "recorded_attempt" | "duplicate" | "ignored";
  type?: string; amount?: number; currency?: string; merchant?: string | null; category?: string | null; sealed?: boolean;
  date?: string; time?: string | null;
};

/**
 * Parse, dedupe, file, mask, seal and store one bank message. Never sends anything anywhere.
 *
 * When it happened: the date the bank wrote in the SMS wins. `atMs` (when the message reached us) is only a fallback.
 *   receivedNow = true  (iPhone Shortcut: fires as the SMS arrives) → its time is kept when it's the same day as the SMS date
 *   receivedNow = false (Telegram: a paste or forward, maybe days later) → no time unless the SMS states one
 * With no readable date in the SMS, both date and time come from `atMs`.
 */
export async function recordFinance(env: IngestEnv, text: string, atMs: number, opts: { receivedNow?: boolean } = {}): Promise<FinanceResult> {
  if (!env.INGEST_KEY) throw new Error("INGEST_KEY not configured");
  const parsed = parseBankSMS(text);
  const attempt = parsed ? null : parseCardAttempt(text);
  if (!parsed && !attempt) return { status: "ignored" };

  const hash = await smsHash(text, env.INGEST_KEY);
  const got = istDateTime(atMs);
  const stated = parsed ? smsDate(parsed.date_in_sms, atMs) : null;
  const date = stated ?? got.date;
  const time = !stated ? got.time : opts.receivedNow && stated === got.date ? got.time : null;
  const pub = await vaultPublicKey(env.DB);

  if (attempt) {
    if (await env.DB.prepare(`SELECT 1 FROM card_attempts WHERE sms_hash = ?`).bind(hash).first()) return { status: "duplicate" };
    const merchant = maskPII(attempt.merchant) || null;
    if (pub) {
      const enc = await seal(pub, { amount: attempt.amount, card_last4: attempt.card_last4, merchant }, AAD.attempt);
      await env.DB.prepare(`INSERT OR IGNORE INTO card_attempts (date, time, amount, currency, card_last4, merchant, source, sms_hash, enc) VALUES (?,?,0,?,'',NULL,'sms',?,?)`)
        .bind(date, time, attempt.currency, hash, enc).run();
    } else {
      await env.DB.prepare(`INSERT OR IGNORE INTO card_attempts (date, time, amount, currency, card_last4, merchant, source, sms_hash) VALUES (?,?,?,?,?,?, 'sms', ?)`)
        .bind(date, time, attempt.amount, attempt.currency, attempt.card_last4, merchant, hash).run();
    }
    return { status: "recorded_attempt", amount: attempt.amount, currency: attempt.currency, merchant, sealed: !!pub };
  }

  const p = parsed!;
  if (await env.DB.prepare(`SELECT 1 FROM finance_log WHERE sms_hash = ?`).bind(hash).first()) return { status: "duplicate" };
  // file it (your rules first, then the built-in keyword lists) on the unmasked name — plain code, nothing leaves the Worker
  let filed = null as ReturnType<typeof classify>;
  try {
    const { results } = await env.DB.prepare(`SELECT pattern, category, invest_class FROM finance_rules`).all<Rule>();
    filed = classify({ merchant: p.merchant, type: p.type, channel: p.channel }, results ?? []);
  } catch { filed = classify({ merchant: p.merchant, type: p.type, channel: p.channel }); }   // rules table not migrated yet
  const merchant = maskPII(p.merchant) || null;

  if (pub) {
    const enc = await seal(pub, {
      amount: p.amount, account_last4: p.account_last4, merchant, balance: p.balance,
      raw_direction: p.raw_direction, date_in_sms: p.date_in_sms, note: null,
    }, AAD.finance);
    await env.DB.prepare(
      `INSERT OR IGNORE INTO finance_log (date, time, type, amount, account_last4, merchant, balance, channel, raw_direction, date_in_sms, source, sms_hash, category, invest_class, category_src, enc)
       VALUES (?,?,?, 0, '', NULL, NULL, ?, NULL, NULL, 'sms', ?,?,?,?,?)`,
    ).bind(date, time, p.type, p.channel, hash, filed?.category ?? null, filed?.invest_class ?? null, filed?.src ?? null, enc).run();
  } else {
    try {
      await env.DB.prepare(
        `INSERT OR IGNORE INTO finance_log (date, time, type, amount, account_last4, merchant, balance, channel, raw_direction, date_in_sms, source, sms_hash, category, invest_class, category_src)
         VALUES (?,?,?,?,?,?,?,?,?,?, 'sms', ?,?,?,?)`,
      ).bind(date, time, p.type, p.amount, p.account_last4, merchant, p.balance,
        p.channel, p.raw_direction, p.date_in_sms, hash, filed?.category ?? null, filed?.invest_class ?? null, filed?.src ?? null).run();
    } catch (e) {
      // migrations/003_money.sql not run yet: record without the category so the Shortcut never fails
      if (!/no (such )?column|has no column/i.test(String((e as Error)?.message ?? e))) throw e;
      await env.DB.prepare(
        `INSERT OR IGNORE INTO finance_log (date, time, type, amount, account_last4, merchant, balance, channel, raw_direction, date_in_sms, source, sms_hash)
         VALUES (?,?,?,?,?,?,?,?,?,?, 'sms', ?)`,
      ).bind(date, time, p.type, p.amount, p.account_last4, merchant, p.balance, p.channel, p.raw_direction, p.date_in_sms, hash).run();
    }
  }
  return { status: "recorded", type: p.type, amount: p.amount, merchant, category: filed?.category ?? null, sealed: !!pub, date, time };
}

/** The detail-free Telegram ping: no amount, merchant or account, ever. */
export async function financePing(env: IngestEnv) {
  if (env.FINANCE_ALERTS === "0" || !env.TELEGRAM_TOKEN || !env.OWNER_CHAT_ID) return;
  await fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/sendMessage`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: env.OWNER_CHAT_ID, text: "💰 Finance entry logged" }),
  }).catch(() => {});
}

export async function handleFinance(req: Request, env: IngestEnv): Promise<Response> {
  if (req.method !== "POST") return json({ error: "not found" }, 404);
  if (!env.INGEST_KEY) return json({ error: "INGEST_KEY not configured" }, 503);
  if (!authOk(req, env.INGEST_KEY)) return json({ error: "unauthorized" }, 401);

  const raw = (await req.text()).slice(0, 4096);
  let text = raw, at: string | undefined;
  if ((req.headers.get("content-type") || "").includes("json")) {
    try { const b = JSON.parse(raw); text = String(b?.text ?? ""); at = b?.at ? String(b.at) : undefined; }
    catch { return json({ error: "invalid json" }, 400); }
  }
  text = text.trim();
  if (!text) return json({ error: "empty text" }, 400);

  const atMs = at && !Number.isNaN(Date.parse(at)) ? Date.parse(at) : Date.now();
  const r = await recordFinance(env, text, atMs, { receivedNow: true });
  if (r.status === "recorded") await financePing(env);
  // the reply goes only to your own Shortcut; nothing is logged
  return json({ ok: true, ...r });
}
