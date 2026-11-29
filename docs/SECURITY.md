# Ryuk: how money and health data are protected

Short version: once you set up the vault, amounts, merchants, account digits, balances, notes and every Apple Health
value are **encrypted before they are written to the database**, with a key only you can unlock. The database,
Cloudflare, and anyone who gets a copy of either see ciphertext.

## The layers

| Layer | What it does |
|---|---|
| **Store the minimum** | No SMS text, no OTPs/PINs, only the last 4 account digits, long digit runs dropped from names. |
| **PII masking** (`src/privacy.ts`) | Phone numbers, email addresses and digits in UPI handles are masked in payee names before storage (`•••••10`, `r•••@gmail.com`, `ravi•••45@okaxis`). |
| **Envelope encryption** (`src/vault.ts`) | Every sealed value gets its own ephemeral **ECDH P-256** key, **HKDF-SHA256**, and **AES-256-GCM** with additional data naming where it is stored. The Workers hold only the **public** key: they can seal, never open. |
| **Your key** | The private key is wrapped with your **passphrase** (PBKDF2-SHA256, 600,000 iterations, random salt) and separately with a 256-bit **recovery key** shown to you once. Only the wrapped copies are stored. Unwrapping happens in your browser; the unwrapped key is **non-extractable**. |
| **Sessions and sign-in** | Passkeys / Secure Enclave keys, hashed `__Host-` session cookies, same-origin checks. See [AUTH.md](AUTH.md). |
| **Ingest keys** | Each iPhone Shortcut has its own key, compared in constant time. |
| **No third parties** | Money and health never reach Gemini, Telegram or logs. Telegram's money ping has no details; bot logs record message length only. |
| **Cloudflare at rest** | D1 and R2 are also encrypted at rest by Cloudflare (that protects disks, not against Cloudflare itself; the vault does). |

## What is sealed, and what stays readable

| Table | Sealed (only you can read) | Readable (so filing and sorting work) |
|---|---|---|
| `finance_log` | amount, account last 4, merchant, balance, the SMS verb and date, your note | date, time, debit/credit, channel, category, investment class |
| `card_attempts` | amount, card last 4, merchant | date, time, currency |
| `health_log` | every value (steps, sleep, heart rate, weight, …), each sealed on its own | the date |

Workouts, meals, notes and messages are **not** sealed, so Telegram `/today`, `/undo`, the nightly summary and Gemini
re-parsing keep working. (That was the choice; it can be extended later.)

## What changes once the vault is on

- The Money and Health views ask you to **unlock** (passphrase or recovery key). "Keep unlocked on this device for
  12 hours" keeps the non-extractable key in this browser only. **Lock** or **Sign out** clears it.
- Totals, re-filing by merchant, applying a new rule to past rows, and **export** run in your browser after unlock.
- The server refuses readable amounts/merchants/notes for money rows; the browser seals them first.
- **Lose both the passphrase and the recovery key and the sealed data can never be read again.** Keep the recovery
  key in a password manager or on paper, not in the project folder.

## Telegram `/money`

`/money` turns on money mode: each message is parsed by the same regex code as the Shortcut (never Gemini), sealed,
**deleted from the chat**, and answered without amounts. `/done` ends it; 15 quiet minutes end it too. One-off:
`/money <bank sms>`. Telegram's servers still see the message while it is in the chat; the iPhone Shortcut never does.

## Known limits

- **D1 Time Travel** keeps point-in-time history for 7 days: rows stored readable before you set up the vault remain
  restorable in that window after they are sealed. Nothing can purge it early.
- A **bank SMS is readable in transit to your own Worker** (it has to be parsed); it is sealed before storage.
- **R2 files** (Shelf uploads, pinned images) are not encrypted by the vault.
- **Category and dates are readable** by design. Someone with the database can see *that* you spent on food on a
  date, not how much or where.
- An attacker who can run script on the dashboard while it is unlocked can decrypt (but not copy the key out).
  The strict CSP and the Access-free passkey sign-in are what keep that out.
