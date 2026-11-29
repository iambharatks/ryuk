# Ryuk — personal life-logging system (owner: Bharat)

Ryuk records everything about one person's life (gym, food, sleep, reading, time, mood, money)
from low-effort phone input and stores it as structured rows for later analysis.
Single user. Free tier only. Privacy is the top constraint.

## Architecture
```
iPhone Telegram ──webhook──▶ ryuk (Worker, src/index.ts) ──Gemini Flash-Lite──▶ JSON events ──▶ D1 "ryuk"
iPhone bank SMS ──Shortcut POST /ingest/finance (Bearer INGEST_KEY)──▶ src/ingest.ts ──regex parser src/finance.ts──▶ D1 finance_log
iPhone Health   ──Shortcut POST /ingest/health (Bearer HEALTH_KEY)──▶ src/health.ts ──plain code──▶ D1 health_log
iPhone text     ──Shortcut POST /ingest/log    (X-Ryuk-Key = LOG_KEY)────▶ same Gemini path as Telegram
Browser (passkey) / iOS app (Secure Enclave key) ──Face ID → session cookie──▶ ryuk-dash (dash/src/index.ts) ──▶ D1
                                                         └─ Service Binding RPC BOT.capture() → ryuk
Cron 30 16 * * * (22:00 IST) ──▶ daily summary to Telegram
```
- Bot worker: `src/index.ts` (Telegram, Gemini, /today /undo /retry, `RyukRPC` entrypoint, cron).
- Batch notes: `src/batch.ts` (pure line/time parsing) + `logBatch()` in `src/index.ts`: a multi-line paste becomes one message per line at its own time, ONE Gemini call, dedupe via `batch_lines`, rest_sec from gaps, `/undo` removes the whole batch.
- Gym mode (Telegram): `/gym [label]` opens a session; each message is buffered in `live_lines` with Telegram's send time and gets a ✍ reaction (no reply); `/status`, `/undo` (last set), `/cancel`, `/done` → `logLines()` in one Gemini call. Sessions idle > 3 h auto-close (next message or cron).
- Dashboard Page (`DeathPage.tsx`): lines stamped when you start typing, pencil drafts in localStorage, ink = POST `/api/notepad` → `BOT.captureLines()`; edits via `/api/entry` → `BOT.relog()`; tasks via `/api/tasks` (`BOT.captureOne()` when ticked).
- Gaze board/wall (`dash/src/workspace.ts`, `GoalsBoard.tsx`, `PinWall.tsx`, shared `gaze/drag.ts`): sticky notes stay until kept (kept ones leave after that IST day), torn off = deleted, dragged anywhere (x 0..1, y px, z); pins drag to reorder, never overlap (shortest-column masonry), `PUT /api/pins/order`, Arrange = tallest-first packing. Pins order: `position DESC`.
- Shelf (`Shelf.tsx`, `dash/src/extra.ts`): library items, progress → library_events + time_log; uploads to R2 `FILES`, served with Range by `/api/file/<key>`.
- `dash/ui/src/store.ts`: API store and in-memory demo store with the same interface.
- Finance: `src/finance.ts` (`parseBankSMS`, pure regex: amount + direction + account required, OTP/PIN blacklist) + `src/ingest.ts` (auth, keyed-hash dedupe, insert). Unparsed SMS are dropped, never sent to Gemini; the SMS text is never stored. Every /ingest, /ingest/finance, /ingest/sms request is treated as an SMS.
- Money (dashboard view, `dash/ui/src/components/Coin.tsx` + `dash/ui/src/coin.ts`, API `dash/src/coin.ts` under `/api/coin*`): finance kept apart from the daily logs. `src/classify.ts` files each transaction (your `finance_rules` first, then built-in keyword lists) into a category, or `investment` + an investment class (mutual_fund, stocks, gold, fd_rd, retirement, crypto…); runs at SMS ingest and on re-classify, plain code only. `category_src` = auto | rule | manual; manual is never overwritten. Budgets in `finance_budgets`. CSV/JSON export via `/api/coin/export` (formula cells defused, no SMS hash). Hand-added entries have `source='manual'`, no sms_hash.
- Vault (docs/SECURITY.md): `src/vault.ts` envelope encryption (ECDH P-256 + HKDF + AES-256-GCM), Workers hold only the public key (`vault` table). Sealed with a vault: finance_log/card_attempts amount, account/card last4, merchant, balance, note (`enc`, readable copies 0/''/NULL); health_log every value (`enc` JSON per field, merged with json_patch). Owner's private key wrapped by passphrase (PBKDF2 600k) + recovery key; unlocked only in the browser (`dash/ui/src/vault.ts`, non-extractable). With a vault, totals/re-filing/rule-apply/export run in the browser; server refuses readable money fields. `src/privacy.ts` masks phones/emails/UPI digits in payee names.
- Telegram `/money` (src/index.ts `handleMoney`): bank messages → `recordFinance()` (same path as the Shortcut), never Gemini, never stored as messages, deleted from the chat, reply without amounts; `/done` or 15 min idle ends it; `chat_mode` table. Bot logs never contain message text.
- Gym (`dash/src/gym.ts`, `dash/ui/src/components/Health.tsx`, `dash/ui/src/gym.ts`): `exercises` library (seeded back/legs/shoulders), one-tap sets → `strength` + a `messages` line (model 'gym'), rest from the previous set, defaults remembered; Health view + Page quick-set button.
- Health: `src/health.ts` maps Shortcut keys (camelCase or snake_case, e.g. excerciseMinutes) to `health_log` columns via `KEY_MAP`; one row per IST day, later syncs fill in but never blank values.
- Ingest auth: `Authorization: Bearer <key>` (X-Ryuk-Key also accepted), constant-time compare.
- Dashboard sign-in (see docs/AUTH.md): `dash/src/auth.ts` + `dash/src/login.ts`. Website: passkeys only (WebAuthn via @simplewebauthn/server). iOS app: Secure Enclave P-256 key (Face ID), paired once with a 6-digit code from the signed-in website (`/auth/pair/start` → `/auth/device/pair`), then `/auth/device/challenge` + `/auth/device/login` each launch. Session cookie `__Host-ryuk` (HttpOnly, Secure, SameSite=Lax; 30 days idle, 90 absolute; only SHA-256 stored). Writes from another Origin refused. Cloudflare Access JWTs and service tokens are NOT accepted.
- Dashboard worker: `dash/src/index.ts` (session gate, `/api/data`, `/api/row` PATCH/DELETE, `/api/pins`, `/api/capture`). Serves one inlined HTML file `dash/src/page.html`.
- UI: `dash/ui/` React 18 + Vite + Tailwind 3 + lucide-react, built to a single file (vite-plugin-singlefile). Death Note–inspired original theme ("Obsidian Archive").
- Schema: `schema.sql` (idempotent `CREATE ... IF NOT EXISTS`). Tables: messages, strength, cardio (pace in sec/km, cadence, HR, splits), meals (kcal + macro estimates), water, sleep, time_log, checkins, body, notes, pins, finance_log (+ category, invest_class, category_src, note), finance_rules, finance_budgets, health_log, batch_lines, live_session, live_lines (one row per IST day, upserted). Both workers share D1 database `ryuk`.

## Hard rules (do not break)
1. **Financial and Apple Health data never go to Gemini, Telegram, logs, or any third party.** Finance alerts to Telegram carry no amount/merchant. Each Shortcut source has its own key.
2. Store the minimum: never full account/card numbers, OTPs, PINs, passwords. Keep last 4 only; never store SMS text (finance_log keeps parsed fields only).
3. **Secrets only via `npx wrangler secret put`.** Never write keys/tokens into `wrangler.toml`, code, tests, or commits (a leaked Gemini key already hit GitHub push protection once). Secrets: TELEGRAM_TOKEN, WEBHOOK_SECRET, GEMINI_API_KEY, INGEST_KEY, HEALTH_KEY, LOG_KEY; dashboard (optional): AUTH_SETUP_CODE.
4. Every new endpoint must be authenticated (Telegram secret_token + OWNER_CHAT_ID, X-Ryuk-Key constant-time compare, or the dashboard's session). Never weaken CSP or the auth checks.
5. Never run remote destructive SQL (`DROP`, `DELETE`, `--remote` schema changes) or deploy without asking the user first.
6. Stay on free tiers (Workers Free, D1 Free: 7-day Time Travel; Gemini free RPD). Flag anything that would cost money.

## Conventions
- TypeScript, no framework on Workers. Times stored as UTC ISO strings; display/aggregate in IST (`+330 minutes`).
- D1: no giant `UNION` views (hit "too many terms in compound SELECT"); use per-table `DB.batch()`.
- Telegram webhook: process **before** returning the response (`waitUntil` was cut off at ~30 s).
- Gemini: primary `GEMINI_MODEL`, fallback `GEMINI_FALLBACK_MODEL`, per-model timeout, fall back on 429/404/5xx/timeout. Uses `responseSchema` JSON.
- Ingest endpoint always returns 200 `{status}` for authenticated valid requests (recorded|duplicate|ignored|unparsed) so the iPhone Shortcut never errors.
- Dashboard edits go through the `EDITABLE` whitelist in `dash/src/index.ts`; numeric fields listed in `NUMERIC`. finance_log: only merchant/type/channel are editable; health_log is read-only.
- The user's real IDs (OWNER_CHAT_ID, database_id, TEAM_DOMAIN, POLICY_AUD) live only in their local `wrangler.toml` files. Keep placeholders in anything shipped.

## Commands
```bash
npm install
npm run typecheck                 # tsc --noEmit
npm run test:ingest               # bank SMS parser + /ingest/finance, /ingest/health, /ingest/log (tests/ingest.test.mjs)
npm run test:batch                # batch notes end-to-end on a fake D1 + stubbed Gemini (tests/batch.test.mjs)
npm run test:dash                 # dashboard API end-to-end (JWT, page, tasks, shelf, uploads)
npm test                          # all
npx wrangler dev                  # local bot (use .dev.vars for local secrets, gitignored)
npx wrangler d1 execute ryuk --local  --file=schema.sql
npx wrangler d1 execute ryuk --remote --file=schema.sql   # ASK FIRST
npm run deploy:bot                # ASK FIRST
npm run deploy:dash               # builds UI then deploys dashboard; ASK FIRST
npm run build:demo                # offline demo UI with sample data (VITE_DEMO=1)
npx wrangler tail                 # live logs
```

## Before saying a change is done
- `npm run typecheck` passes; `npm run test:ingest` passes if `src/finance.ts`, `src/health.ts` or `src/ingest.ts` changed.
- New SMS format → add a case to `tests/ingest.test.mjs`.
- Schema change → add to `schema.sql` idempotently and tell the user the exact remote command to run.
- UI change → `npm run build:ui` succeeds and `dash/src/page.html` is updated.

## Setup progress
See HANDOFF.md for what is done and what is next.

## Project skills (in .claude/skills/)
- `ryuk-debug` — fast, minimal-token triage and D1/Shortcut/Worker diagnostics.
- `ryuk-optimize` — D1/Gemini/bundle free-tier optimizations and minimal-token file map.
- `ryuk-deploy` — safe deploy/secret/schema routine.
- `ryuk-sms-format` — teach the parser a new bank SMS format.
- `ryuk-new-log-type` — add a new kind of life log end to end (Gemini → table → dashboard).
- `ryuk-dashboard-ui` — UI structure, theme tokens, planned Today/Body/Mind/Coin/The Arc sections.
