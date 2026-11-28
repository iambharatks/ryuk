---
name: ryuk-debug
description: Fast, minimal-token diagnostics for Ryuk (Shortcut ingest, bank SMS parser, Health sync, Telegram/Gemini bot, D1 state, and dashboard auth/UI). Use first whenever data is missing, a Shortcut/webhook silently does nothing, or a test/deploy fails.
---
# Fast triage (minimal tokens)

Jump straight to the matching symptom before reading large files like `src/index.ts` or `dash/src/index.ts`.

## 1. Symptom → first place to look
| Symptom | Likely cause | Check first |
|---|---|---|
| Bank SMS Shortcut gets `200`, nothing in DB/UI | `handleFinance` returns `200 {status:"ignored"}` when `parseBankSMS` returns `null`, or `duplicate` on resend; or Shortcut hit `ryuk-dash` (302 → `/login` HTML) | Show HTTP response body in Shortcut; check `src/finance.ts` (`AMOUNT`, `DIRECTION`, `ACCOUNT`, `BLACKLIST`, `merchant()`) |
| Bank SMS saved with blank merchant or wrong category | `MERCHANT_START` / `MERCHANT_STOP` or `; ... credited` miss, or no rule in `finance_rules` | `src/finance.ts` → `merchant()`, `src/classify.ts` |
| Health Shortcut gets `200`, fields null | Key missing from `KEY_MAP` or unparsed string format | `src/health.ts` (`KEY_MAP`, `toNum`, `sleepMinutes`), inspect `health_log.raw_json` |
| Telegram message ignored / no reply | `OWNER_CHAT_ID` / `WEBHOOK_SECRET` mismatch, or open `/gym` session buffering lines | `wrangler.toml`, `SELECT * FROM live_session`, `npx wrangler tail` |
| Dashboard empty / `401` / `no such table\|column` | Session expired (`auth_sessions`), unapplied migration (`migrations/*.sql`), or stale `dash/src/page.html` | Run remote schema check below; check `npm run build:ui` + `deploy:dash` |
| `test:dash` fails only between `00:00`–`01:10` IST | Timestamp `Date.now() - 3600e3` crossed IST midnight | Clamp test timestamps to `dayStart` in `tests/dash.test.mjs` |

## 2. One-shot read-only D1 health check
Run a single query to see what is populating without reading raw/sensitive payloads (`sms_hash`, `messages.text`, `auth_sessions`):
```powershell
npx wrangler d1 execute ryuk --remote --command "SELECT (SELECT count(*) FROM finance_log) AS fin_n, (SELECT max(created_at) FROM finance_log) AS fin_last, (SELECT count(*) FROM health_log) AS hlth_n, (SELECT max(date) FROM health_log) AS hlth_last, (SELECT max(received_at) FROM messages) AS msg_last, (SELECT count(*) FROM live_session) AS gym_open;"
```
Check schema columns when debugging migrations (`003_money.sql`, etc.):
```powershell
npx wrangler d1 execute ryuk --remote --command "PRAGMA table_info(finance_log);"
```

## 3. Live Worker & secrets checks (no secret values printed)
- Secrets present on bot: `npx wrangler secret list` (expect `GEMINI_API_KEY`, `HEALTH_KEY`, `INGEST_KEY`, `LOG_KEY`, `TELEGRAM_TOKEN`, `WEBHOOK_SECRET`, `NOTION_TOKEN`).
- Recent deploys: `npx wrangler deployments list` and `npx wrangler deployments list --config dash/wrangler.toml`.
- Live logs: `npx wrangler tail` (note: `handleFinance` and `handleHealth` intentionally log nothing for privacy).
- Unauthenticated endpoint check (verifies live routing without needing keys): `curl.exe -s -i -X POST https://ryuk.iambharatks.workers.dev/ingest/finance -H "Content-Type: application/json" -d '{"text":"test"}'` → expect `401 {"error":"unauthorized"}`.

## 4. Environment & privacy rules
- **Windows PowerShell 5.1**: chain commands with `;` (not `&&`), or `; if ($LASTEXITCODE -eq 0) { ... }`.
- **Never** read `.dev.vars`, `.env*`, or `backup-*.sql`, and never commit real SMS numbers/amounts in `tests/ingest.test.mjs`.
- **Never** run remote `DROP`, `DELETE`, schema changes, or `deploy` without user confirmation.
