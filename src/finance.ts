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

// 2. 353960 is One-Time Password for INR 23999.01 transaction towards ANTHROPIC using ICICI Bank Credit Card XX7000.
const ICICI_CC_OTP = /\bOne[- ]Time\s+Password\s+for\s+([A-Z]{3}|Rs\.?|₹)\s?([\d,]+(?:\.\d{1,2})?)\s+transaction\s+towards\s+(.+?)\s+using\s+ICICI\s+Bank\s+Credit\s+Card\s+[*xX]*(\d{3,6})\b/i;

const toAmount = (s: string) => Number(s.replace(/,/g, ""));

const cleanMerchant = (raw: string, maxLen = 50) => raw
  .replace(/\d{6,}/g, "")              // long digit runs could be account/ref numbers: never kept
  .replace(/[\s.,;:\-]+$/, "")
  .trim()
  .slice(0, maxLen);

export function parseBankSMS(text: string): ParsedTransaction | null {
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!t || BLACKLIST.test(t)) return null;
  const m = t.match(ICICI_DEBIT);
  if (!m) return null;
  const amount = toAmount(m[3]);
  if (!Number.isFinite(amount) || amount <= 0) return null;

  return {
    type: "debit",
    amount,
    currency: "INR",
    account_last4: m[1].slice(-4),
    merchant: cleanMerchant(m[5]),
    balance: null,
    channel: /\bUPI\b/i.test(t) ? "upi" : "bank",
    date_in_sms: m[4],
    raw_direction: m[2].toLowerCase(),
  };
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
