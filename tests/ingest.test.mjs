// Ingest tests: bank SMS regex parser, /ingest/finance, /ingest/health, /ingest/log.
// Runs the real bot Worker on a fake D1 (node:sqlite) with fetch stubbed (Gemini + Telegram).
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
const { parseBankSMS, parseCardAttempt } = await import("../.wrangler/finance-test.mjs");
const bot = (await import("../.wrangler/bot-test.mjs")).default;

let fail = 0;
const ok = (n, c, extra = "") => { console.log((c ? "ok  " : "FAIL") + " " + n + (c ? "" : "  " + extra)); if (!c) fail++; };
const eq = (n, got, want) => ok(n, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);

// ---------------- 1. parser (ICICI-only: acct debit + CC OTP attempts) ----------------
const P = (s) => parseBankSMS(s);
const C = (s) => parseCardAttempt(s);
const pick = (t, keys) => t && Object.fromEntries(keys.map((k) => [k, t[k]]));
const K = ["type", "amount", "account_last4", "merchant", "channel"];

eq("1 ICICI Acct debit (UPI)", pick(P("ICICI Bank Acct XX123 debited for Rs 150.00 on 28-Nov-26; HUNGRY TUMMY credited. UPI:123456789012. Call 18002662 for dispute. SMS BLOCK 123 to 9000000000"), [...K, "date_in_sms"]),
  { type: "debit", amount: 150, account_last4: "123", merchant: "HUNGRY TUMMY", channel: "upi", date_in_sms: "28-Nov-26" });
eq("2 ICICI Acct debit (non-UPI + dot in merchant)", pick(P("ICICI Bank Acct XX123 debited for Rs 1,250.50 on 28-Nov-26; AMAZON.IN credited. Call 18002662 for dispute."), [...K, "date_in_sms"]),
  { type: "debit", amount: 1250.5, account_last4: "123", merchant: "AMAZON.IN", channel: "bank", date_in_sms: "28-Nov-26" });
eq("3 ICICI Acct debit -> parseCardAttempt is null", C("ICICI Bank Acct XX123 debited for Rs 150.00 on 28-Nov-26; HUNGRY TUMMY credited. UPI:123456789012."), null);
eq("4 ICICI CC OTP (INR) -> parseBankSMS is null", P("123456 is One-Time Password for INR 23999.01 transaction towards ANTHROPIC using ICICI Bank Credit Card XX7000. OTPs are SECRET. DO NOT disclose"), null);
eq("5 ICICI CC OTP (INR)", C("123456 is One-Time Password for INR 23999.01 transaction towards ANTHROPIC using ICICI Bank Credit Card XX7000. OTPs are SECRET. DO NOT disclose"),
  { amount: 23999.01, currency: "INR", card_last4: "7000", merchant: "ANTHROPIC" });
eq("6 ICICI CC OTP (USD)", C("123456 is One-Time Password for USD 236.00 transaction towards ANTHROPIC using ICICI Bank Credit Card XX7000. OTPs are SECRET. DO NOT disclose"),
  { amount: 236, currency: "USD", card_last4: "7000", merchant: "ANTHROPIC" });
eq("7 ICICI Debit Card OTP ignored by both", [P("123456 is One-Time Password for INR 300.00 transaction towards GOOGLEPLAY using ICICI Bank Debit Card XX0157. OTPs are SECRET."), C("123456 is One-Time Password for INR 300.00 transaction towards GOOGLEPLAY using ICICI Bank Debit Card XX0157. OTPs are SECRET.")], [null, null]);
eq("8 other bank formats ignored for now", [P("Rs.500.00 debited from a/c **1234 on 14-MAY at SWIGGY"), P("debited by Rs.1500 from a/c XX4321 for UPI txn")], [null, null]);
eq("9 non-ICICI OTP ignored", [P("123456 is your OTP for Rs.500 on a/c XX1234"), C("123456 is your OTP for Rs.500 on a/c XX1234")], [null, null]);
eq("10 6-digit tail keeps last 4 only", P("ICICI Bank Acct XX123456 debited for Rs 75 on 28-Nov-26; TEA STALL credited.")?.account_last4, "3456");
eq("11 long digit run never kept in merchant", /\d{6,}/.test(P("ICICI Bank Acct XX123 debited for Rs 75 on 28-Nov-26; 9876543210@ybl credited.")?.merchant ?? ""), false);
eq("12 ICICI Account credit (NEFT)", pick(P("ICICI Bank Account XX741 credited:Rs. 1,13,516.00 on 27-Nov-26. Info NEFT-CHASH00067460194-GARTNE. Available Balance is Rs. 4,68,981.17."), [...K, "date_in_sms", "balance"]),
  { type: "credit", amount: 113516, account_last4: "741", merchant: "NEFT-CHASH-GARTNE", channel: "bank", date_in_sms: "27-Nov-26", balance: 468981.17 });
eq("13 ICICI Account credit — no long digit run in merchant", /\d{6,}/.test(P("ICICI Bank Account XX741 credited:Rs. 1,13,516.00 on 27-Nov-26. Info NEFT-CHASH00067460194-GARTNE. Available Balance is Rs. 4,68,981.17.")?.merchant ?? ""), false);

// ---------------- 2. endpoints ----------------
const sq = new DatabaseSync(":memory:");
sq.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
const stmt = (sql, args = []) => ({
  bind: (...a) => stmt(sql, a),
  _run() { const p = sq.prepare(sql); return /^\s*(SELECT|WITH)|RETURNING/i.test(sql) ? { results: p.all(...args), success: true } : (p.run(...args), { results: [], success: true }); },
  async run() { return this._run(); }, async all() { return this._run(); }, async first() { return this._run().results[0] ?? null; },
});
const DB = { prepare: (s) => stmt(s), batch: async (arr) => arr.map((s) => s._run()) };
const q = (s, ...a) => sq.prepare(s).all(...a);

const telegram = []; let gemini = 0;
globalThis.fetch = async (url, init) => {
  if (String(url).includes("generativelanguage")) {
    gemini++;
    const events = [{ type: "strength", summary: "Bench press 3x10 at 60kg", exercise: "Bench press", sets: 3, reps: 10, weight_kg: 60 }];
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ events }) }] } }] }));
  }
  if (String(url).includes("api.telegram.org")) { telegram.push(JSON.parse(init.body).text); return new Response("{}"); }
  throw new Error("unexpected fetch " + url);
};
const env = { DB, TELEGRAM_TOKEN: "t", WEBHOOK_SECRET: "w", GEMINI_API_KEY: "k", OWNER_CHAT_ID: "42", GEMINI_MODEL: "m1", GEMINI_FALLBACK_MODEL: "m2",
  INGEST_KEY: "ik", HEALTH_KEY: "hk", LOG_KEY: "lk" };
const post = async (path, key, body, type = "application/json") => {
  const headers = { "content-type": type }; if (key) headers.authorization = `Bearer ${key}`;
  const r = await bot.fetch(new Request("https://x" + path, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }), env);
  return { status: r.status, body: await r.json().catch(() => null) };
};

// finance
const SMS = "ICICI Bank Acct XX123 debited for Rs 500.00 on 28-Nov-26; SWIGGY credited. UPI:123456789012. Call 18002662 for dispute.";
let r = await post("/ingest/finance", "ik", { text: SMS, source: "sms" });
eq("finance: recorded", [r.status, r.body.ok, r.body.status, r.body.type, r.body.amount, r.body.merchant], [200, true, "recorded", "debit", 500, "SWIGGY"]);
const row = q("SELECT * FROM finance_log")[0];
eq("finance: parsed fields stored", [row.type, row.amount, row.account_last4, row.merchant, row.balance, row.channel], ["debit", 500, "123", "SWIGGY", null, "upi"]);
ok("finance: SMS text not stored anywhere", !JSON.stringify(q("SELECT * FROM finance_log")).includes("debited for"));
eq("finance: Telegram ping has no details", telegram.at(-1), "💰 Finance entry logged");
r = await post("/ingest/finance", "ik", { text: SMS });
eq("finance: same SMS twice -> duplicate", [r.body.status, q("SELECT COUNT(*) n FROM finance_log")[0].n], ["duplicate", 1]);
r = await post("/ingest", "ik", SMS.replace("500.00", "75"), "text/plain");
eq("finance: /ingest with text/plain works", r.body.status, "recorded");
r = await post("/ingest", "ik", { text: "Dinner was great, 2 roti and dal", source: "note" });
eq("finance: non-bank text on /ingest is ignored, never sent to Gemini", [r.body.status, gemini], ["ignored", 0]);
r = await post("/ingest/finance", "ik", { text: "123456 is your OTP for Rs.500 on a/c XX1234" });
eq("finance: generic OTP ignored and not stored", [r.body.status, q("SELECT COUNT(*) n FROM finance_log")[0].n], ["ignored", 2]);
eq("finance: wrong key -> 401", (await post("/ingest/finance", "nope", { text: SMS })).status, 401);
eq("finance: no key -> 401", (await post("/ingest/finance", null, { text: SMS })).status, 401);
eq("finance: empty text -> 400", (await post("/ingest/finance", "ik", { text: "  " })).status, 400);
const xr = await bot.fetch(new Request("https://x/ingest/sms", { method: "POST", headers: { "X-Ryuk-Key": "ik", "content-type": "text/plain" }, body: "ICICI Bank Acct XX222 debited for Rs 60 on 28-Nov-26; chai@ybl credited. UPI:123456789012." }), env);
eq("finance: old /ingest/sms + X-Ryuk-Key still work", (await xr.json()).status, "recorded");

// finance: ICICI credit card OTP attempts stored separately, never in finance_log
const CC_OTP = "987654 is One-Time Password for INR 23999.01 transaction towards ANTHROPIC using ICICI Bank Credit Card XX7000. OTPs are SECRET. DO NOT disclose";
const telBeforeAttempt = telegram.length;
r = await post("/ingest/finance", "ik", { text: CC_OTP });
eq("cc attempt: recorded separately", [r.status, r.body.ok, r.body.status, r.body.amount, r.body.currency, r.body.merchant], [200, true, "recorded_attempt", 23999.01, "INR", "ANTHROPIC"]);
eq("cc attempt: not added to finance_log", q("SELECT COUNT(*) n FROM finance_log")[0].n, 3);
const att = q("SELECT * FROM card_attempts");
eq("cc attempt: stored in card_attempts without OTP/SMS", [att.length, att[0].amount, att[0].currency, att[0].card_last4, att[0].merchant, JSON.stringify(att).includes("987654")], [1, 23999.01, "INR", "7000", "ANTHROPIC", false]);
eq("cc attempt: no Telegram alert for unconfirmed OTP", telegram.length - telBeforeAttempt, 0);
r = await post("/ingest/finance", "ik", { text: CC_OTP });
eq("cc attempt: same OTP twice -> duplicate", [r.body.status, q("SELECT COUNT(*) n FROM card_attempts")[0].n], ["duplicate", 1]);

// finance: filed on arrival (built-in lists, then your rules), all in plain code
eq("finance: SWIGGY filed as food automatically", q("SELECT category, invest_class, category_src FROM finance_log WHERE merchant = 'SWIGGY'")[0], { category: "food", invest_class: null, category_src: "auto" });
r = await post("/ingest/finance", "ik", { text: "ICICI Bank Acct XX123 debited for Rs 5000.00 on 05-DEC-26; NIPPON INDIA MF SIP credited." });
eq("finance: MF SIP filed as investment", [r.body.category, q("SELECT invest_class FROM finance_log WHERE merchant LIKE 'NIPPON%'")[0]?.invest_class], ["investment", "mutual_fund"]);
sq.exec(`INSERT INTO finance_rules (pattern, category, invest_class) VALUES ('RAHULRENT', 'rent', NULL)`);
r = await post("/ingest/finance", "ik", { text: "ICICI Bank Acct XX222 debited for Rs 22000 on 05-DEC-26; rahulrent@ybl credited. UPI:123456789012." });
eq("finance: your rule wins", [r.body.status, r.body.category, q("SELECT category_src FROM finance_log WHERE merchant LIKE 'rahulrent%'")[0]?.category_src], ["recorded", "rent", "rule"]);
eq("finance: Gemini never called for SMS", gemini, 0);
{
  // a database that has not had migrations/003_money.sql yet still records (without a category)
  const old = new DatabaseSync(":memory:");
  old.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8")
    .replace(/\n  category      TEXT,[^\n]*\n  invest_class  TEXT,[^\n]*\n  category_src  TEXT,[^\n]*\n  note          TEXT,/, "")
    .replace(/CREATE INDEX IF NOT EXISTS idx_finance_category[^\n]*\n/, "")
    .replace(/CREATE TABLE IF NOT EXISTS finance_rules \([\s\S]*?\);/, ""));
  const ost = (sql, args = []) => ({ bind: (...x) => ost(sql, x), _run() { const p = old.prepare(sql); return /^\s*(SELECT|WITH)|RETURNING/i.test(sql) ? { results: p.all(...args), success: true } : (p.run(...args), { results: [], success: true }); },
    async run() { return this._run(); }, async all() { return this._run(); }, async first() { return this._run().results[0] ?? null; } });
  const oenv = { ...env, DB: { prepare: (x) => ost(x), batch: async (arr) => arr.map((x) => x._run()) } };
  ok("finance: test db really is pre-migration", !old.prepare("PRAGMA table_info(finance_log)").all().some((c) => c.name === "category"));
  const res = await bot.fetch(new Request("https://x/ingest/finance", { method: "POST", headers: { authorization: "Bearer ik", "content-type": "application/json" }, body: JSON.stringify({ text: SMS }) }), oenv);
  eq("finance: pre-migration db still records", [res.status, (await res.json()).status, old.prepare("SELECT COUNT(*) n FROM finance_log").get().n], [200, "recorded", 1]);
}

// health
const before = telegram.length;
r = await post("/ingest/health", "hk", { date: "2026-11-20", steps: "8420", excerciseMinutes: "55", runningSpeed: "5.2", walkRunDistance: "3.5" });
eq("health: 200 with steps", [r.status, r.body.ok, r.body.date, r.body.steps], [200, true, "2026-11-20", 8420]);
let h = q("SELECT * FROM health_log WHERE date = '2026-11-20'")[0];
eq("health: strings parsed, camelCase normalised", [h.steps, h.exercise_minutes, h.running_speed, h.walk_run_distance], [8420, 55, 5.2, 3.5]);
eq("health: missing fields are null", [h.heart_rate_avg, h.sleep_minutes, h.weight_kg], [null, null, null]);
ok("health: raw payload kept for debugging", h.raw_json.includes("excerciseMinutes"));
r = await post("/ingest/health", "hk", { date: "2026-11-20", steps: "9,105", sleep: "7h 23m", heart_rate: ["60", "70", "80"], weight_kg: "72.4" });
h = q("SELECT * FROM health_log WHERE date = '2026-11-20'");
eq("health: same day -> one row (upsert)", h.length, 1);
eq("health: new values win, earlier ones kept", [h[0].steps, h[0].exercise_minutes, h[0].sleep_minutes, h[0].heart_rate_avg, h[0].weight_kg], [9105, 55, 443, 70, 72.4]);
r = await post("/ingest/health", "hk", { stepCount: "5" });
eq("health: unknown keys -> 200, today, all null", [r.status, r.body.steps], [200, null]);
eq("health: snake_case keys", (await post("/ingest/health", "hk", { date: "2026-11-21", exercise_minutes: "30", active_cal: "410.5" })).status, 200);
eq("health: snake_case stored", q("SELECT exercise_minutes, active_cal FROM health_log WHERE date = '2026-11-21'")[0], { exercise_minutes: 30, active_cal: 410.5 });
eq("health: wrong key -> 401", (await post("/ingest/health", "ik", { steps: "1" })).status, 401);
eq("health: empty body -> 400", (await post("/ingest/health", "hk", {})).status, 400);
eq("health: invalid json -> 400", (await post("/ingest/health", "hk", "{nope")).status, 400);
eq("health: nothing sent to Telegram or Gemini", [telegram.length - before, gemini], [0, 0]);

// log
r = await post("/ingest/log", "lk", { text: "bench 3x10 60" });
eq("log: classified", [r.status, r.body.ok, r.body.category, r.body.summary], [200, true, "strength", "Bench press 3x10 at 60kg"]);
eq("log: stored as a strength row", q("SELECT exercise, sets, reps, weight_kg FROM strength")[0], { exercise: "Bench press", sets: 3, reps: 10, weight_kg: 60 });
ok("log: reply sent to Telegram", telegram.at(-1)?.includes("Bench press"));
eq("log: empty text -> 400", (await post("/ingest/log", "lk", { text: "" })).status, 400);
eq("log: wrong key -> 401", (await post("/ingest/log", "hk", { text: "x" })).status, 401);

// ---------------- vault: money and health sealed with the owner's public key ----------------
const V = await import("../.wrangler/lib/vault.js");
const { maskPII } = await import("../.wrangler/lib/privacy.js");
eq("mask: phone", maskPII("call 9876543210"), "call •••••10");
eq("mask: email", maskPII("ravi.k@gmail.com"), "r•••@gmail.com");
eq("mask: digits in a UPI handle", maskPII("ravi12345@okaxis"), "ravi•••45@okaxis");
eq("mask: names untouched", maskPII("Shyam medical s"), "Shyam medical s");

const vault = await V.createVault("test passphrase for the vault", 1000);
sq.prepare(`INSERT INTO vault (id, public_key, wrapped_pass, wrapped_recovery) VALUES (1, ?, ?, ?)`)
  .run(vault.record.public_key, vault.record.wrapped_pass, vault.record.wrapped_recovery);
const openF = (enc) => V.open(vault.privateKey, vault.record.public_key, enc, V.AAD.finance);

const SEALED_SMS = "ICICI Bank Acct XX4821 debited for Rs 742.50 on 29-Nov-26; ravi12345@okaxis credited. UPI:123456789012.";
r = await post("/ingest/finance", "ik", { text: SEALED_SMS });
eq("vault: SMS recorded and sealed", [r.body.status, r.body.sealed], ["recorded", true]);
let srow = q("SELECT * FROM finance_log ORDER BY id DESC LIMIT 1")[0];
eq("vault: no readable amount/account/merchant in the row", [srow.amount, srow.account_last4, srow.merchant, srow.balance, srow.raw_direction, srow.date_in_sms], [0, "", null, null, null, null]);
ok("vault: row holds an envelope", V.isSealed(srow.enc), srow.enc);
ok("vault: the SMS text and its numbers appear nowhere in the row", !/742|4821|ravi|12345/.test(JSON.stringify(srow)), srow);
const opened = await openF(srow.enc);
eq("vault: owner's key opens it (masked merchant inside)", [opened.amount, opened.account_last4, opened.merchant], [742.5, "4821", "ravi•••45@okaxis"]);
ok("vault: filing still works on sealed rows", srow.type === "debit" && srow.channel === "upi");
r = await post("/ingest/finance", "ik", { text: SEALED_SMS });
eq("vault: a resent SMS is still caught as a duplicate", r.body.status, "duplicate");
let wrongKeyFails = false;
try { const other = await V.createVault("another passphrase entirely", 1000); await V.open(other.privateKey, other.record.public_key, srow.enc, V.AAD.finance); } catch { wrongKeyFails = true; }
ok("vault: any other key fails to open it", wrongKeyFails);

r = await post("/ingest/finance", "ik", { text: "112233 is One-Time Password for INR 1299.00 transaction towards SPOTIFY using ICICI Bank Credit Card XX7000. OTPs are SECRET." });
const arow = q("SELECT * FROM card_attempts ORDER BY id DESC LIMIT 1")[0];
const aopen = await V.open(vault.privateKey, vault.record.public_key, arow.enc, V.AAD.attempt);
eq("vault: card attempt sealed", [r.body.status, arow.amount, arow.card_last4, arow.merchant, aopen.amount, aopen.card_last4, aopen.merchant], ["recorded_attempt", 0, "", null, 1299, "7000", "SPOTIFY"]);

r = await post("/ingest/health", "hk", { date: "2026-11-22", steps: "8,000", sleep: "7h 10m" });
let hrow = q("SELECT * FROM health_log WHERE date = '2026-11-22'")[0];
const hopen = async (f) => V.open(vault.privateKey, vault.record.public_key, JSON.parse(hrow.enc)[f], V.AAD.health("2026-11-22", f));
eq("vault: health sealed per field, raw payload not kept", [r.body.status, r.body.sealed, hrow.steps, hrow.sleep_minutes, hrow.raw_json], ["recorded", true, null, null, null]);
eq("vault: health values open with the owner's key", [await hopen("steps"), await hopen("sleep_minutes")], [8000, 430]);
await post("/ingest/health", "hk", { date: "2026-11-22", steps: 9100 });
hrow = q("SELECT * FROM health_log WHERE date = '2026-11-22'")[0];
eq("vault: a later sync fills in without wiping other fields", [await hopen("steps"), await hopen("sleep_minutes")], [9100, 430]);
let movedFails = false;
try { await V.open(vault.privateKey, vault.record.public_key, JSON.parse(hrow.enc).steps, V.AAD.health("2026-11-23", "steps")); } catch { movedFails = true; }
ok("vault: a value copied to another day/field won't open", movedFails);

// ---------------- Telegram /money mode ----------------
const deleted = [], logs = [];
const baseFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url).includes("/deleteMessage")) { deleted.push(JSON.parse(init.body).message_id); return new Response("{}"); }
  return baseFetch(url, init);
};
const baseLog = console.log;
console.log = (...a) => { logs.push(a.join(" ")); baseLog(...a); };
let mid = 900;
const tg = async (text, date = Math.floor(Date.now() / 1000)) => {
  mid++;
  await bot.fetch(new Request("https://x/", { method: "POST", headers: { "X-Telegram-Bot-Api-Secret-Token": "w", "content-type": "application/json" },
    body: JSON.stringify({ update_id: mid, message: { message_id: mid, date, chat: { id: 42 }, text } }) }), env);
  return mid;
};
const msgsBefore = q("SELECT COUNT(*) n FROM messages")[0].n, geminiBefore = gemini, finBefore = q("SELECT COUNT(*) n FROM finance_log")[0].n;
await tg("/money");
ok("money: mode on", /Money mode on/.test(telegram.at(-1)), telegram.at(-1));
const TG_SMS = "ICICI Bank Acct XX4821 debited for Rs 318.00 on 29-Nov-26; ZOMATO credited. UPI:123456789012.";
let id1 = await tg(TG_SMS);
eq("money: recorded, sealed, filed — reply has no amount or merchant", [/Saved \(encrypted\) · 2026-11-29 · Food & dining/.test(telegram.at(-1)), /318|ZOMATO|4821/.test(telegram.at(-1))], [true, false]);
ok("money: your message is deleted from the chat", deleted.includes(id1) && /deleted from this chat/.test(telegram.at(-1)), deleted);
eq("money: stored once, never as a chat message, never sent to Gemini",
  [q("SELECT COUNT(*) n FROM finance_log")[0].n - finBefore, q("SELECT COUNT(*) n FROM messages")[0].n - msgsBefore, gemini - geminiBefore], [1, 0, 0]);
ok("money: the bank text never reaches the logs", !logs.some((l) => /ZOMATO|318|4821/.test(l)), logs);
let id2 = await tg("lunch was great today");
eq("money: non-bank text in money mode is not saved, not sent to Gemini, still deleted", [/Couldn't read that/.test(telegram.at(-1)), gemini - geminiBefore, deleted.includes(id2)], [true, 0, true]);
await tg(`${TG_SMS}\n\nICICI Bank Acct XX4821 debited for Rs 95.00 on 29-Nov-26; BLINKIT credited. UPI:123456789012.`);
eq("money: two SMS pasted with a blank line → both read", (telegram.at(-1).match(/^/gm) || []).length >= 3 && /Already saved/.test(telegram.at(-1)) && /Saved \(encrypted\) · 2026-11-29 · Groceries/.test(telegram.at(-1)), true);
await tg("/done");
ok("money: /done turns it off", /Money mode off/.test(telegram.at(-1)));
await tg("/money " + TG_SMS);
eq("money: one-shot /money <sms> works (and catches the duplicate)", [/Already saved/.test(telegram.at(-1)), deleted.includes(mid)], [true, true]);
await tg("/money");
sq.prepare(`UPDATE chat_mode SET last_at = ?`).run(new Date(Date.now() - 16 * 60e3).toISOString());
await tg("bench 3x10 60");
ok("money: after 15 quiet minutes the mode ends and normal logging resumes", gemini - geminiBefore === 1 && !q("SELECT 1 FROM chat_mode").length);
// ---------------- the date comes from the SMS itself ----------------
const { smsDate } = await import("../.wrangler/finance-test.mjs");
const REF = Date.parse("2026-11-29T10:00:00+05:30");
eq("date: 28-Nov-26", smsDate("28-Nov-26", REF), "2026-11-28");
eq("date: 28/Nov/2026", smsDate("28/Nov/2026", REF), "2026-11-28");
eq("date: 28/11/26 (day first)", smsDate("28/11/26", REF), "2026-11-28");
eq("date: 05-12-2026 in the future is refused", smsDate("05-12-2026", REF), null);
eq("date: '28-Dec' with no year, read in January, is last December", smsDate("28-Dec", Date.parse("2027-01-03T10:00:00+05:30")), "2026-12-28");
eq("date: 31-Feb is refused", smsDate("31-Feb-26", REF), null);
eq("date: junk is refused", smsDate("yesterday", REF), null);

// Telegram: a paste days later keeps each SMS's own date, with no time
const before2 = q("SELECT COUNT(*) n FROM finance_log")[0].n;
await tg("/money");
await tg("ICICI Bank Acct XX4821 debited for Rs 210.00 on 21-Nov-26; CHAI POINT credited. UPI:123456789012.\n\nICICI Bank Acct XX4821 debited for Rs 99.00 on 24-Nov-26; RAPIDO credited. UPI:123456789012.");
const pasted = q("SELECT date, time FROM finance_log ORDER BY id DESC LIMIT 2").reverse();
eq("telegram paste: each SMS keeps its own date, time left empty", [q("SELECT COUNT(*) n FROM finance_log")[0].n - before2, pasted], [2, [{ date: "2026-11-21", time: null }, { date: "2026-11-24", time: null }]]);
ok("telegram paste: the reply shows the dates, never the amounts", /2026-11-21/.test(telegram.at(-1)) && /2026-11-24/.test(telegram.at(-1)) && !/210|99\.00|CHAI|RAPIDO/.test(telegram.at(-1)), telegram.at(-1));
await tg("/done");

// iPhone Shortcut: fires as the SMS arrives, so its time is kept on the same day…
r = await post("/ingest/finance", "ik", { text: "ICICI Bank Acct XX4821 debited for Rs 40.00 on 29-Nov-26; TEA STALL credited. UPI:123456789012.", at: "2026-11-29T08:15:00+05:30" });
eq("shortcut: same day → SMS date and the arrival time", [r.body.date, r.body.time], ["2026-11-29", "08:15"]);
// …but a late sync of an older SMS takes the SMS date and no time
r = await post("/ingest/finance", "ik", { text: "ICICI Bank Acct XX4821 debited for Rs 60.00 on 26-Nov-26; BAKERY credited. UPI:123456789012.", at: "2026-11-29T08:20:00+05:30" });
eq("shortcut: older SMS synced late → SMS date, no time", [r.body.date, r.body.time], ["2026-11-26", null]);
// no date in the message at all (card OTP) → the arrival date and time
r = await post("/ingest/finance", "ik", { text: "556677 is One-Time Password for INR 499.00 transaction towards NETFLIX using ICICI Bank Credit Card XX7000. OTPs are SECRET.", at: "2026-11-29T08:25:00+05:30" });
eq("no date in the SMS → arrival date and time", q("SELECT date, time FROM card_attempts ORDER BY id DESC LIMIT 1")[0], { date: "2026-11-29", time: "08:25" });
// ---------------- bulk pastes: numbered, bulleted, or run together ----------------
const { splitBulk } = await import("../.wrangler/finance-test.mjs");
const D1 = "ICICI Bank Acct XX4821 debited for Rs 11.00 on 20-Nov-26; ONE credited. UPI:123456789012.";
const D2 = "ICICI Bank Acct XX4821 debited for Rs 22.00 on 22-Nov-26; TWO credited. UPI:123456789012.";
const D3 = "ICICI Bank Acct XX4821 debited for Rs 33.00 on 23-Nov-26; THREE credited. UPI:123456789012.";
eq("bulk: numbered 1. 2. 3.", splitBulk(`1. ${D1}\n2. ${D2}\n3. ${D3}`), [D1, D2, D3]);
eq("bulk: 1) 2) and bullets", splitBulk(`1) ${D1}\n• ${D2}\n- ${D3}`), [D1, D2, D3]);
eq("bulk: blank lines", splitBulk(`${D1}\n\n${D2}`), [D1, D2]);
eq("bulk: two SMS run together on one line", splitBulk(`${D1} ${D2}`), [D1, D2]);
eq("bulk: one SMS wrapped over two lines stays one", splitBulk("ICICI Bank Acct XX4821 debited for Rs 11.00 on 20-Nov-26;\nONE credited. UPI:123456789012."), ["ICICI Bank Acct XX4821 debited for Rs 11.00 on 20-Nov-26; ONE credited. UPI:123456789012."]);
eq("bulk: an OTP's leading code isn't taken for a list number", splitBulk("1. 556677 is One-Time Password for INR 499.00 transaction towards NETFLIX using ICICI Bank Credit Card XX7000."), ["556677 is One-Time Password for INR 499.00 transaction towards NETFLIX using ICICI Bank Credit Card XX7000."]);

const before3 = q("SELECT COUNT(*) n FROM finance_log")[0].n;
await tg("/money");
await tg(`Today's backlog:\n1. ${D1}\n2. ${D2}\n3. ${D3}`);
const listed = q("SELECT date, time FROM finance_log ORDER BY id DESC LIMIT 3").reverse();
eq("telegram numbered paste: three rows, each on its own date, no time",
  [q("SELECT COUNT(*) n FROM finance_log")[0].n - before3, listed], [3, [{ date: "2026-11-20", time: null }, { date: "2026-11-22", time: null }, { date: "2026-11-23", time: null }]]);
ok("telegram numbered paste: the heading line is reported as not a bank SMS, nothing else lost", (telegram.at(-1).match(/Saved/g) || []).length === 3, telegram.at(-1));
await tg("/done");
console.log = baseLog;
globalThis.fetch = baseFetch;

console.log(fail ? `\n${fail} FAILED` : "\nall ingest tests passed");
process.exit(fail ? 1 : 0);
