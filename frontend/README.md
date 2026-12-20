# টাকার খবর — TakarKhobor (frontend)

The TakarKhobor web app. It runs in two modes: **live**, connected to the backend in `../backend`
(real database, sync, Gemini), and **demo**, a static build where all synthetic data lives in browser
memory and resets on reload. All data is synthetic in both. Built to
`plan/TAKARKHOBOR_FRONTEND_DEMO_PLAN.md` (functional spec) and `plan/Organic-demo-websites.pdf`
(TypeUI Organic visual design system).

## Run locally

```bash
cd frontend
npm install
npm run dev      # live mode: talks to the backend through /api (see below)
npm run dev:demo # offline demo: no server, everything in browser memory
npm run lint     # ESLint incl. rule-5.3 compliance rules
npm run test     # Vitest domain unit tests
npm run build    # static build to dist/
```

## Live mode (connected to the backend)

`npm run dev` reads `.env.development`, which sets `VITE_API_URL=/api`. Vite proxies `/api` to
`http://localhost:4000` (override with `TAKARKHOBOR_API`). Start the backend first:

```bash
cd backend && npm run setup && npm start
```

- **Sign in** at `/login` (or open any officer/manager page). Demo PIN for every account is `123456`:
  `fo-sirajganj-1` (Rina), `fo-sirajganj-2` (Shapla), `bm-sirajganj` (Abdul Hai),
  `fo-sunamganj-1` (Mahmuda), `bm-sunamganj` (Nurul Islam).
- **Same screens, same design.** Screens only use `@/data/repo` and `@/data/hooks`; in live mode
  `src/data/live/` swaps the repo's reads and writes for API calls. Nothing else changes.
- **Offline first still holds.** Entries go to an outbox in `localStorage` and sync to
  `POST /api/sync/collections` when the phone is online; conflicts come back from the server.
- **Real AI.** Voice entry records audio and sends it to the server (Gemini transcription and
  parsing, checked by rules). Visit plans, the weekly brief and risk scores also come from the server.
- **Director panel** (hidden, `?director=1`) still triggers the flood, reminders and the replan run on
  the server; clock jumps and scripted steps are demo-only, so it hides them in live mode.
- `npm run build` stays the static demo unless `VITE_API_URL` is set at build time.

## Try the core flow in 2 minutes (offline demo)

1. Open `/` → choose **ফিল্ড কর্মকর্তা**.
2. Open centre ০১. Open the hidden Director (`?director=1` or hold the logo 3 s) → Network **Offline**.
3. Tap রহিমা খাতুন (full), long-press করিমা → keypad ৩০০, swipe আমেনা (missed), tap সালমা.
   Four grey lights; the manager dashboard has NOT moved.
4. Director → Network **Online**. Lights go green; সালমা goes red (conflict); receipts appear.
5. Manager → **বার্তা লগ** sees the receipts; **দ্বন্দ্ব** resolves সালমা; **ড্যাশবোর্ড** numbers moved.
6. Borrower → passbook করিমা → **QR দেখান** → open on another device: today's ৩০০ is there (URL-hash snapshot).

## Real vs scripted (short)

Real frontend logic: collection, savings, balances (oldest-first), cash match, passbook, print,
receipt/balance templates, Entry Guard rules, conflict resolution, dashboard KPIs, CSV, loan schedule,
append-only ledger, sample labels.
Scripted (pre-written, labelled): voice transcripts, visit-plan variants, risk scores/benchmarks,
model-layer guard flags, brief sentence shapes, flood feed, sync/network timing, SMS delivery.

## Architecture (4 layers)

`src/mock/fixtures` + `src/mock/scripts` → `src/mock/engine` (expander, network, sync simulator,
Director) → `src/domain` (pure maths/templates) → `src/data` (DemoRepo seam + hooks) →
`src/store` (Zustand in-memory slices) → `src/features` + `src/components`.
After 11 Dec, `DemoRepo` is replaced by `LiveRepo`; screens stay.

## Compliance (rule 5.3)

No network/storage/speech/AI APIs in app code (ESLint `no-restricted-globals` /
`no-restricted-imports`); features/components cannot import `mock/`; only `src/lib/clock` reads the
device clock (demo clock = Mon 21 Dec 2026, 7:30 AM Asia/Dhaka). No `functions/`, no `.py`, no SQL.
See `docs/rulebook-guardrails.md`.

## Planned AI tools for the build phase (rule 3.2)

Groq (gpt-oss-120b/20b, Whisper), Google Gemini (fallback text + TTS), OpenRouter/Mistral (fallback),
Edge neural Bangla voice, scikit-learn, LangChain.js, LangGraph.js. **None are used or installed here.**

## AI tools used to build this demo (rule 7.2)

Code and fixture data authored with an AI coding assistant (DeepSeek Harness / DeepSeek model).
Audio: the two clips in `public/audio/` are **locally synthesized demo tones** (no human voice, no AI
TTS); every player is labelled "নমুনা অডিও — ডেমো টোন, মানুষের কণ্ঠ নয়; চূড়ান্ত পণ্যে AI voice" and the
full message text is shown beside it. Fonts self-hosted; no runtime network calls.

## Licence & docs

MIT. See `docs/` (scope, guardrails, fixture hand-calcs, scenario checklist, decisions).
