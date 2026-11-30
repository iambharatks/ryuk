---
name: ryuk-optimize
description: Project optimizations, free-tier guardrails (Workers, D1, Gemini, R2), and a minimal-token codebase map for Ryuk. Use when auditing performance/costs, refactoring queries or bundles, or locating symbols quickly without broad file reads.
---
# Ryuk optimization & minimal-token guide

## 1. Minimal-token file map (jump directly, avoid scanning)
- **Bot & Gemini**: `src/index.ts` (`SCHEMA`, `PROMPT`, `logText`, `logLines`, `deleteMessageRows`, `RyukRPC`, `fetch`), `src/batch.ts` (`parseBatch`, `lineKey`).
- **Ingest (no Gemini)**: `src/ingest.ts` (`handleFinance`, `authOk`, `smsHash`), `src/finance.ts` (`parseBankSMS`), `src/classify.ts` (`classify`, `CATEGORIES`, `INVEST_CLASSES`), `src/health.ts` (`handleHealth`, `KEY_MAP`, `normalizeHealth`).
- **Dashboard Worker**: `dash/src/index.ts` (`EDITABLE`, `NUMERIC`, `getData`, router), `dash/src/coin.ts` (`coinData`, `addTxn`, `editTxn`, `reclassify`, `exportTxns`), `dash/src/auth.ts`, `dash/src/workspace.ts`, `dash/src/extra.ts`.
- **Dashboard UI (`dash/ui/src/`)**: `App.tsx`, `coin.ts`, `data.ts`, `store.ts`, `components/Coin.tsx`, `components/Views.tsx`, `components/DeathPage.tsx`, `components/ui.tsx`.
- **Targeted tests (run only what changed)**:
  - `npm run test:ingest` — parser + `/ingest/finance`, `/ingest/health`, `/ingest/log`
  - `npm run test:batch` — batch notes, `/gym`, `/api/notepad`
  - `npm run test:dash` — passkey/device auth, `/api/page`, `/api/tasks`, `/api/library`, `/api/coin*`

## 2. D1 & Worker free-tier optimizations
- **Explicit column projection**: Never `SELECT *` on `finance_log` (exclude `sms_hash`) or `health_log` (exclude `raw_json` on dashboard reads). Smaller payloads + privacy.
- **Batch, don't loop or `UNION`**: Use `env.DB.batch([...])` for multi-table reads/writes (D1 rejects large compound `UNION` queries).
- **Index-aligned filters & `LIMIT`**: Keep `WHERE date >= ?` / `WHERE logged_at >= ?` on bounded windows (e.g. `coinData` defaults to `daysAgo(400)`) and keep `LIMIT` caps (`5000`/`20000`) so `rows_read` in D1 `meta` stays low.
- **Check query cost**: When running `wrangler d1 execute --remote`, check `meta.rows_read` and `meta.sql_duration_ms` to catch unintended full-table scans.

## 3. Gemini token & quota optimizations
- **Always batch multi-line logs**: Paste/notepad/gym sessions must go through `logLines()` so N sets cost **1** Gemini request, not N.
- **Keep deterministic paths off Gemini**: Bank SMS (`src/finance.ts`), rule/keyword filing (`src/classify.ts`), and Apple Health (`src/health.ts`) must stay pure TypeScript regex/maps.
- **Prompt & schema discipline**: Every field in `SCHEMA` (`src/index.ts`) stays explicitly listed as `required` (nullable) so `gemini-3.5-flash-lite` does not drop numeric fields, avoiding retries/fallbacks to `gemini-3.8-flash`.

## 4. UI bundle & R2 optimizations
- **Single-file UI (`dash/src/page.html`)**: Built via `vite-plugin-singlefile`; keep charts as hand-rolled SVG in `dash/ui/src/components/ui.tsx` rather than adding chart libraries, and keep `CSP` strictly `default-src 'self'`.
- **R2 caps**: Upload paths must preserve `r2_ops` monthly counters and size limits (`7 GB` total, monthly Class A/B free-tier headroom).
