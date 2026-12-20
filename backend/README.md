# TakarKhobor API (backend)

The server behind TakarKhobor. It runs an append-only microfinance ledger and offline sync for field officers. Its features are Entry Guard, Risk Radar, Kisti Sahayak (instalment support), Disaster Mode, a fact-checked weekly brief, a LangGraph visit planner with a human approval gate, and Bangla voice entry. All AI parts run on **Google Gemini**.

Everything runs locally with **no Docker and no external database**. It uses PGlite, which is real PostgreSQL compiled to WASM, stored in `.data/pglite`. Set `DATABASE_URL` to use any PostgreSQL instead.

> All data is synthetic and labelled `sample`. No real SMS is ever sent. Messages are simulated and voice audio is labelled "AI voice — demo".

---

## Quick start

```powershell
cd backend
npm install
npm run setup      # generate synthetic data → train the 3 models → seed the database (~10 s)
npm start          # http://localhost:4000/api/health
```

- Put your Gemini key in `backend/.env` as `GEMINI_API_KEY=…`. The existing `Gemini_Api_Key=…` works too, because names are case-insensitive.
- Without a key, every AI feature falls back to its deterministic path, and the app still works.
- See [.env.example](.env.example) for every setting.

**Demo logins.** The PIN is `123456` for everyone.

| Login ID | Role | Branch |
|---|---|---|
| `fo-sirajganj-1` (Rina), `fo-sirajganj-2` (Shapla) | field officer | Sirajganj Sadar (fixtures from the frontend) |
| `bm-sirajganj` (Abdul Hai) | branch manager | Sirajganj Sadar |
| `fo-sunamganj-1..3` (Mahmuda, Sabina, Kamrul) | field officer | Sunamganj Haor (generated, flood-prone) |
| `bm-sunamganj` (Nurul) | branch manager | Sunamganj Haor |

**Scripts.**

| Command | What it does |
|---|---|
| `npm run generate` | Writes the deterministic dataset (seed 2026) to `data/generated/` for inspection |
| `npm run train` | Trains the models and writes `models/*.json` and honest evaluations in `ml/reports/*.json` |
| `npm run seed` | Drops and recreates the DB, then loads both branches |
| `npm run migrate` | Applies pending SQL migrations only |
| `npm test` | Runs 44 tests (vitest + supertest) on an in-memory database |
| `npm run dev` | Starts the server with `--watch` |

What the seed derives from the data:
- **Entry Guard flags** from replaying the ledger in received order.
- **Conflicts**: 3 open, plus 5 resolved through the real resolver.
- **Receipts** for the last 7 days.
- **Cash Match** records, including 2 planted gaps.
- **Risk scores**, **Kisti Sahayak proposals** and **tomorrow's reminders**.

---

## Architecture

```
src/
  config/env.js            Zod-validated config (case-insensitive names)
  lib/                     clock (pin "today"), dates (Asia/Dhaka), Bangla numbers, ids, errors
  db/                      PGlite | node-postgres adapter, migrations 001–003 (schema, append-only triggers, views)
  domain/                  pure rules: loan schedule, ledger state, message templates, Bangla name matching
  ml/                      features, logistic models, Entry Guard engine, trainer, model loader + golden self-test
  ai/                      Gemini client, router (fallback chain, breaker, call log), audio, LangGraph checkpointer,
                           graphs/visitPlan.js, prompts/*.txt
  repos/                   the only place with SQL
  services/                business logic (sync, corrections, risk, replan, disasters, messages, voice, briefs …)
  http/                    middleware (envelope, auth, roles, validation, rate limits) + routes.js (API catalogue)
  seed/                    deterministic generator + loader
  context.js app.js server.js
```

- **Layers:** route → service → repository. Routes never touch SQL. Repositories hold no business rules.
- **Responses:**
  - Success: `{ data, sample, meta }`.
  - Error: `{ error: { code, message_en, message_bn, details, request_id } }`.
- **Ledger:** append-only, enforced by database triggers. Corrections are offset entries that fully reverse their parent. Schedule changes are amendment rows, never edits.
- **Idempotency:** every phone entry carries a `client_tx_id`. A replay returns `duplicate_replay` and never creates a second row or a second receipt.

## AI (Gemini) — what it does and what it is not allowed to do

| Feature | Endpoint | Gemini's job | Our code's job |
|---|---|---|---|
| Voice transcription | `POST /api/voice/transcribe` | Bangla speech → text, steered with the centre's first names | Reject non-Bangla output; the clip stays queued if STT is down |
| Voice / text entry | `POST /api/voice/parse` | Messy sentence → structured drafts | Match the name within the centre, disambiguate duplicates, check the amount against the schedule. Drafts are **never saved** until the officer confirms. A regex fallback parser runs if AI is down |
| Smart Visit Plan | `POST /api/visit-plans/generate` → `/:threadId/resume` | Order centres, pick actions and reasons for short ids (`B01…`) | Validator: no invented ids, disaster centres get `welfare_check` only, `replan_verification` only with an open proposal, reasons may not invent numbers. **LangGraph interrupt**: nothing is saved until the officer approves, edits or rejects. Threads survive restarts (Postgres checkpointer) |
| Weekly brief | `POST /api/briefs/weekly/generate` | Write 3–4 Bangla sentences from a KPI object | Verifier: every digit must be a KPI value **and** sit in a sentence that declares that field. No number words, only known centres. Otherwise the template brief is used |
| Voice reminders | `GET /api/messages/:id/audio` | Text-to-speech | Lazy generation; 24 kHz PCM/WAV → 48 kHz MP3 in memory |

The router (`src/ai/router.js`) tries each model in its chain:
- One retry on network errors and 5xx.
- 60 s cool-down on 429/503 or after 3 errors.
- Every attempt is logged to `ai_call_log` (`GET /api/meta/ai-usage`).
- AI is only called for sample data unless `ALLOW_AI_FOR_REAL_DATA=true`.

**Verified live (22 Dec 2026):**
- Gemini TTS produced an MP3 of a Bangla sentence, and Gemini STT transcribed it back exactly.
- Voice parse, visit plan and the verified brief all ran on `gemini-3.1-flash-lite`.
- That day, `gemini-3.5-flash` often timed out and `gemini-flash-latest` returned 503, which is why flash-lite leads the chain.

## Models (trained here, not by an LLM)

These are plain logistic models and z-score detectors, trained by `npm run train` on the synthetic data.
- Each is exported as JSON and re-checked at startup against golden cases: features within 1e-6, probabilities within 1e-4.
- A model that fails goes into **degraded mode**. Only that layer turns off; the rules and every core flow keep working.

Honest results, from `ml/reports/`:

- **Risk Radar:**
  - AUC 0.88.
  - When the model says "support", it is right 82 % of the time, against 66 % for the baseline rule.
  - The simple rule ("missed 1 of the last 2") has higher precision@10 (0.48 vs 0.43) and catches more of the borrowers who fall behind.
  - The radar shows this benchmark in `meta.benchmark`.
- **Entry Guard:**
  - Rules alone: precision 0.53, recall 0.20.
  - Rules + drift model: precision 0.39, recall 0.57.
  - Known false positive: an officer whose portfolio grows after their baseline weeks can trigger "burst" flags at normal meetings.
- **Kisti Sahayak classifier:** accuracy 0.83, precision 1.0. A simple "8+ clean weeks" rule scores 0.92 on this small test set (24 episodes).

## API catalogue

Roles: **O** = officer, **M** = manager, **P** = public, **C** = `x-cron-secret`.

| | |
|---|---|
| Auth & health | `POST /api/auth/login` P · `GET /api/health` P · `GET /api/health/ready` P |
| Officer | `GET /api/bootstrap/officer` (`?full=1` adds every branch centre) · `POST /api/sync/collections` · `POST /api/voice/transcribe` (multipart `audio`, `centre_id`) · `POST /api/voice/parse` · `POST /api/voice/recheck` · `POST /api/cash-reconciliations` · `GET /api/visit-plans/today` · `POST /api/visit-plans/generate` · `POST /api/visit-plans/:threadId/resume` · `POST /api/replan/proposals/:id/verify` |
| Borrower (public) | `GET /api/passbook/:token` · `POST /api/passbook/lookup` · `POST /api/sms/inbound-sim` |
| Messages | `GET /api/messages/simulated` O/M · `GET /api/messages/:id/audio` O/M · `POST /api/sms/inbound-sim/as-borrower` O/M (`{borrower_id, body}`, uses the member's own number server-side) · `POST /api/reminders/dispatch-due` M/C |
| Manager | `GET /api/bootstrap/manager` · `POST /api/loans` · `POST /api/ledger/corrections` · `GET /api/risk/radar` · `GET /api/entry-guard/flags` · `POST /api/entry-guard/flags/:id/review` · `GET /api/conflicts` · `POST /api/conflicts/:id/resolve` · `GET /api/dashboard/summary` · `GET /api/reports/monthly.csv?month=YYYY-MM` · `POST /api/briefs/weekly/generate` · `GET /api/briefs/latest` |
| Disaster Mode | `GET /api/disasters` · `POST /api/disasters` · `POST /api/disasters/:id/end` · `POST /api/disasters/simulate-feed` · `GET /api/disasters/pause-suggestions` · `POST /api/schedule-amendments/disaster-hold` |
| Kisti Sahayak | `GET /api/replan/proposals` · `POST /api/replan/proposals/generate` M/C · `POST /api/replan/proposals/:id/decide` · `GET /api/replan/budget` · `POST /api/replan/liquidity` · `POST /api/schedule-amendments/:id/revoke` |
| Admin | `POST /api/admin/demo-reset` (manager + `DEMO_RESET_SECRET`) · `GET /api/meta/ai-usage` |

Both bootstrap packs include each loan's `amendments` (pauses, step-downs, revocations), so a client can rebuild the effective schedule offline.

Example:

```powershell
$t = (Invoke-RestMethod -Method Post http://localhost:4000/api/auth/login -ContentType 'application/json' -Body '{"login_id":"bm-sunamganj","pin":"123456"}').data.token
Invoke-RestMethod http://localhost:4000/api/risk/radar?limit=5 -Headers @{ Authorization = "Bearer $t" }
```

## Notes

- **Today:** the business date follows Asia/Dhaka. Set `DEMO_TODAY` to pin it, and use the same value for `npm run setup` and `npm start`.
- **Synthetic data:**
  - Sirajganj comes from the frontend fixtures. The fixtures reuse 12 passbook codes, so later holders get `TK495x` codes.
  - Sunamganj is generated, with a historical haor flood and planted ledger errors for Entry Guard to find.
- **Sample passbook link:** borrower `b-01-03` keeps the fixed token `T0103K7Q2M9X4T10`, the same link the frontend's landing page uses. Every other token is random.
- **Single process:** PGlite serialises transactions, which is fine for a demo. Use `DATABASE_URL` for anything multi-user.
