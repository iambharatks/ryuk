/**
 * Bank SMS parser: pure regex, no network. Financial SMS never reach Gemini or any third party.
 * Currently scoped to ICICI Bank templates only:
 *   1. Confirmed account debit (ICICIT-S) -> finance_log
 *   2. Credit card OTP / attempted purchase (ICICIO-T) -> card_attempts (tracked separately, not a final payment)
 */

export interface ParsedTransaction {
  type: "debit" | "credit" | "refund";
  amount: number;
  currency: string;           // always "INR"
  account_last4: string;      // last 4 digits only, never more
  merchant: string;           // payee / payer as written, "" when the SMS doesn't name one
  balance: number | null;
  channel: "bank" | "upi" | "card" | "auto_debit";
  date_in_sms: string | null; // as written, e.g. "28-Nov-26"
  raw_direction: string;      // e.g. "debited"
}

export interface ParsedCardAttempt {
  amount: number;
  currency: string;           // e.g. "INR", "USD"
  card_last4: string;         // last 4 digits only, never more
  merchant: string;
}

// word-bounded so "shopping" or "pincode" do not count as "PIN"
const BLACKLIST = /\b(OTP|PIN|password|CVV|expiry|verification|passcode|activate|one.?time)\b/i;

// 1. ICICI Bank Acct XX741 debited for Rs 3388.00 on 28-Nov-26; Shyam medical s credited. UPI:6332...
const ICICI_DEBIT = /\bICICI\s+Bank\s+Acct\s+[*xX]*(\d{3,6})\s+(debited)\s+for\s+(?:INR|Rs\.?|₹)\s?([\d,]+(?:\.\d{1,2})?)\s+on\s+(\d{1,2}[\/\-][A-Za-z]{3,}(?:[\/\-]?\d{2,4})?|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})\s*;\s*((?:[^;.\n]|\.(?!\s))+?)\s+credited\b/i;

// 2. ICICI Bank Account XX741 credited:Rs. 1,13,516.00 on 27-Nov-26. Info NEFT-CHASH00067460194-GARTNE. Available Balance is Rs. 4,68,981.17.
const ICICI_CREDIT = /\bICICI\s+Bank\s+Account\s+[*xX]*(\d{3,6})\s+(credited):(?:Rs\.?|INR|₹)\s?([\d,]+(?:\.\d{1,2})?)\s+on\s+(\d{1,2}[\/\-][A-Za-z]{3,}(?:[\/\-]?\d{2,4})?|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})\.\s+Info\s+([^.\n]+)\.?\s*(?:Available\s+Balance\s+is\s+(?:Rs\.?|₹)\s?([\d,]+(?:\.\d{1,2})?))?/i;

// 3. 353960 is One-Time Password for INR 23999.01 transaction towards ANTHROPIC using ICICI Bank Credit Card XX7000.
const ICICI_CC_OTP = /\bOne[- ]Time\s+Password\s+for\s+([A-Z]{3}|Rs\.?|₹)\s?([\d,]+(?:\.\d{1,2})?)\s+transaction\s+towards\s+(.+?)\s+using\s+ICICI\s+Bank\s+Credit\s+Card\s+[*xX]*(\d{3,6})\b/i;

const toAmount = (s: string) => Number(s.replace(/,/g, ""));

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

/**
 * The transaction date as the bank wrote it → "YYYY-MM-DD", or null if it can't be read safely.
 *   "28-Nov-26", "28/Nov/2026", "28-Nov" (year inferred), "28/11/26", "28-11-2026"
 * Day first (Indian banks). A date with no year takes the most recent such date not after `refMs`;
 * a date that would be in the future (beyond tomorrow, for time zones) is refused.
 */
export function smsDate(raw: string | null | undefined, refMs = Date.now()): string | null {
  const s = String(raw ?? "").trim().toLowerCase();
  const m = s.match(/^(\d{1,2})[\/\-. ]([a-z]{3,9}|\d{1,2})(?:[\/\-. ]?(\d{2,4}))?$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = /^\d+$/.test(m[2]) ? Number(m[2]) : MONTHS[m[2].slice(0, m[2] === "sept" ? 4 : 3)] ?? MONTHS[m[2]];
  if (!month || month > 12 || day < 1 || day > 31) return null;
  const ref = new Date(refMs + 19800e3);   // IST
  const refYear = ref.getUTCFullYear();
  let year = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : refYear;
  const iso = (y: number) => `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const valid = (y: number) => { const d = new Date(`${iso(y)}T00:00:00Z`); return d.getUTCMonth() + 1 === month && d.getUTCDate() === day; };
  const tomorrow = new Date(refMs + 19800e3 + 86400e3).toISOString().slice(0, 10);
  if (!m[3] && iso(year) > tomorrow) year -= 1;         // "28-Dec" read in January means last December
  if (!valid(year) || iso(year) > tomorrow || year < 2000) return null;
  return iso(year);
}

const cleanMerchant = (raw: string, maxLen = 50) => raw
  .replace(/\d{6,}/g, "")              // long digit runs could be account/ref numbers: never kept
  .replace(/[\s.,;:\-]+$/, "")
  .trim()
  .slice(0, maxLen);

/**
 * Split one pasted message into separate SMS. A new SMS starts at a blank line, at a list marker
 * ("1." "2)" "-" "•" "*" at the start of a line, which is removed), or wherever a known bank template begins
 * (so two SMS run together on one line still come apart). Text that isn't a bank SMS simply won't parse later.
 */
export function splitBulk(text: string): string[] {
  const MARKER = /^\s*(?:\d{1,3}\s*[.)\]:]|[-•*–·])\s+/;
  const START = /(?=\bICICI\s+Bank\s+Acct\b)|(?=\b\d{4,8}\s+is\s+One[- ]Time\s+Password\b)/i;
  const chunks: string[] = [];
  let cur: string[] = [];
  const flush = () => { if (cur.length) chunks.push(cur.join(" ")); cur = []; };
  for (const line of String(text ?? "").split(/\r?\n/)) {
    if (!line.trim()) { flush(); continue; }
    if (MARKER.test(line)) { flush(); cur.push(line.replace(MARKER, "").trim()); continue; }
    cur.push(line.trim());
  }
  flush();
  return chunks.flatMap((c) => c.split(START)).map((c) => c.trim()).filter(Boolean).slice(0, 30);
}

export function parseBankSMS(text: string): ParsedTransaction | null {
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!t || BLACKLIST.test(t)) return null;

  const md = t.match(ICICI_DEBIT);
  if (md) {
    const amount = toAmount(md[3]);
    if (!Number.isFinite(amount) || amount <= 0) return null;
    return {
      type: "debit",
      amount,
      currency: "INR",
      account_last4: md[1].slice(-4),
      merchant: cleanMerchant(md[5]),
      balance: null,
      channel: /\bUPI\b/i.test(t) ? "upi" : "bank",
      date_in_sms: md[4],
      raw_direction: md[2].toLowerCase(),
    };
  }

  const mc = t.match(ICICI_CREDIT);
  if (mc) {
    const amount = toAmount(mc[3]);
    if (!Number.isFinite(amount) || amount <= 0) return null;
    const balance = mc[6] ? toAmount(mc[6]) : null;
    return {
      type: "credit",
      amount,
      currency: "INR",
      account_last4: mc[1].slice(-4),
      merchant: cleanMerchant(mc[5]),
      balance: Number.isFinite(balance ?? NaN) && (balance ?? 0) > 0 ? balance : null,
      channel: /\bIMPS\b/i.test(t) ? "upi" : "bank",
      date_in_sms: mc[4],
      raw_direction: mc[2].toLowerCase(),
    };
  }

  return null;
}

/** ICICI Credit Card OTP SMS -> attempted purchase (OTP digits and SMS text are never kept). */
export function parseCardAttempt(text: string): ParsedCardAttempt | null {
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!t) return null;
  const m = t.match(ICICI_CC_OTP);
  if (!m) return null;
  const amount = toAmount(m[2]);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const rawCur = m[1].toUpperCase();
  const currency = /^(RS\.?|₹)$/.test(rawCur) ? "INR" : rawCur;

  return {
    amount,
    currency,
    card_last4: m[4].slice(-4),
    merchant: cleanMerchant(m[3], 80),
  };
}
