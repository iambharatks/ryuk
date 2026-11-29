/**
 * PII masking for anything a bank message lets through into a stored field (merchant / payee names).
 * The parser already drops OTPs, PINs and long digit runs and keeps only the last 4 digits of an account;
 * this masks the rest of what identifies other people: phone numbers, email addresses, digits in UPI handles.
 * Masking happens before storage (and before encryption), so even you see the masked form.
 *
 *   "9876543210"            → "•••••10"
 *   "ravi.k@gmail.com"      → "r•••@gmail.com"
 *   "ravi1234567@okaxis"    → "ravi•••••67@okaxis"
 *   "SWIGGY", "Shyam medical s" → unchanged
 */
export function maskPII(input: string | null | undefined): string {
  let s = String(input ?? "");
  // email addresses: keep the first character and the domain
  s = s.replace(/\b([A-Za-z0-9])[A-Za-z0-9._%+-]*@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})\b/g, "$1•••@$2");
  // UPI handles (name@bank, no dot after @): mask digit runs of 4+ inside the name, keep the last 2
  s = s.replace(/\b([A-Za-z0-9._-]+)@([A-Za-z][A-Za-z0-9]{1,30})\b(?!\.)/g, (_m, name: string, psp: string) =>
    `${name.replace(/\d{4,}/g, (d) => "•".repeat(d.length - 2) + d.slice(-2))}@${psp}`);
  // phone numbers (8+ digits, spaces/dashes allowed): keep the last 2
  s = s.replace(/(?<![\w•])\+?\d[\d\s-]{6,}\d(?![\w•])/g, (m) => { const d = m.replace(/\D/g, ""); return d.length >= 8 ? "•••••" + d.slice(-2) : m; });
  return s;
}
