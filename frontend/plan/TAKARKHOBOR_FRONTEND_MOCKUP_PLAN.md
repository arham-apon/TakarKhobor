# TAKARKHOBOR — FRONTEND DEMO (MOCKUP) PLAN
### টাকার খবর · A frontend-only, backend-free simulation of all 20 features · Round 1 mockup and Demo Day UI base

> **What this document is.** A technical plan for the clickable mockup: how the frontend is structured, where the synthetic data comes from, and exactly how every feature (offline sync, voice entry, AI risk flags, conflicts, SMS, Disaster Mode and the rest) is **simulated convincingly in the browser with no server, no database and no AI**.
>
> **What this document leaves out.** Colours, fonts and visual design. Those are yours. This plan only defines *semantic* style names (like "status-paid" or "sync-light-syncing") that components use, so your theme can be plugged in later without touching logic.
>
> **Relationship to the master blueprint.** This is the frontend half of `TAKARKHOBOR_MASTER_BLUEPRINT.md`, built *before* the backend exists. All names (tables, entry types, sync states, risk bands, message templates) match the blueprint's Appendix A, so after 11 December the simulated data source is swapped for the real API and the screens stay.
>
> **No code in this document.** Like the master blueprint, everything is described as architecture, logic, tables and examples.

---

## Before you start: the four rules of this mockup

1. **Nothing leaves the browser.** No network requests to any API, no database, no browser storage (`localStorage`, `sessionStorage`, IndexedDB). All state lives in memory and resets on reload.
2. **No AI or ML code before 11 Dec 12:00 PM.** Every "AI" result (transcripts, parsed entries, risk scores, visit plans, briefs, anomaly flags from the model layer) is **pre-written synthetic data**, replayed with realistic timing. Deterministic logic (balances, rule checks, cash match, templates) can run for real because it is ordinary frontend logic, not AI.
3. **Everything simulated says so.** A permanent banner states it is a static mockup with sample data. Example numbers for models that do not exist yet are labelled as examples.
4. **Same shapes as the real product.** Every data object in the mockup has the exact shape the real API will return, so nothing is rewritten later.

---

# Phase 1 — Scope, Rulebook Boundary & Mockup Architecture

## 1.1 What the Mockup Must Prove

**Objective.**
Decide precisely what the judges should understand after two minutes with the mockup, so effort goes into what is scored.

**Tools & where to set them up.**
- `docs/mockup-scope.md` in the repository (this sub-section, copied).
- The Round 1 rubric: Technical Feasibility & Frontend Mockup is 15%, judged on "is the architecture realistic to build in 10 days, and does the deployed static mockup clearly demonstrate the core user flow". Problem/solution fit (30%) and SDG (10%) are also helped by a mockup that tells the story clearly.

**Step-by-step procedure.**
1. Fix the **core flow** the mockup must show without any help: officer records payments offline → they sync → borrower gets a receipt and sees her passbook → manager sees who needs support and why.
2. Fix the **supporting flows** that show depth: voice entry with name disambiguation, conflicts, Entry Guard, Cash Match, Visit Plan, Disaster Mode, weekly brief, CSV, print slip, balance-check SMS.
3. Fix **how each feature is simulated** (table below). The rule: if real logic can run in the browser without AI or a server, run it for real; if it needs AI, a server or a phone network, replay pre-written results.
4. Decide what the mockup will openly *not* do: no real speech recognition, no real model, no real SMS, no persistence between reloads, no real multi-device sync.

**Data & logic flow — simulation method per feature.**

| # | Feature | In the mockup it is… | Method |
|---|---|---|---|
| 1 | One-tap collection | **Real** (frontend logic) | Writes to in-memory event log; balances recompute |
| 2 | Voice & text entry | **Scripted AI, real checks** | Pre-written transcripts and parsed drafts; name candidates and amount checks computed live from data |
| 3 | Offline + sync lights | **Simulated network, real state machine** | Real browser online/offline detection plus a manual network switch; sync timing simulated |
| 4 | Smart Visit Plan | **Scripted AI, real editing** | Pre-written plan variants; reorder/edit/approve works for real |
| 5 | Cash Match | **Real** | Computed from the in-memory log |
| 6 | Savings deposit | **Real** | Same as #1 |
| 7 | Passbook | **Real** | Derived from the log; QR carries a snapshot (6.1) |
| 8 | Print slip | **Real** | Browser print |
| 9 | Receipt SMS | **Real templates, simulated delivery** | Deterministic Bangla templates written into an in-memory message log |
| 10 | Reminders + voice | **Real templates; pre-recorded audio** | Template text; a short pre-recorded audio clip, labelled |
| 11 | Balance check SMS | **Real** | Pattern match on typed text; reply from derived balance |
| 12 | Risk Radar | **Scripted ML** | Pre-written scores, bands and reasons; example benchmark numbers clearly labelled |
| 13 | Entry Guard | **Real rules + scripted model flags** | Typo rule runs live; drift-model flags pre-written |
| 14 | Conflict review | **Scripted event, real resolution** | Demo Director injects the second officer's entry; resolution appends real reversal events |
| 15 | Dashboard + CSV | **Real** | KPIs derived live; CSV built in the browser |
| 16 | Weekly brief | **Scripted text, real numbers** | Sentence template with numbers filled from derived KPIs |
| 17 | Disaster Mode | **Scripted feed, real switching** | Director triggers a flood warning; banners, templates and plan variant switch for real; risk list swaps to pre-written adjusted values |
| 18 | Tamper-proof record | **Real** | Append-only in-memory log; corrections are new events |
| 19 | Loan schedule | **Real** | Instalment maths from the blueprint (4.4) |
| 20 | Sample-data labels | **Real** | Global banner and per-screen tags |

**Verification criteria.**
- Every one of the 20 features appears in the table with a method.
- A team member who has not seen the plan can say, for each feature, whether it is "real" or "scripted" in the mockup.

---

## 1.2 Rule 5.3 Boundary: What Is Allowed, What Is Forbidden, and When

**Objective.**
Make it impossible for the mockup to break the pre-build code ban, and make sure work happens inside the allowed time.

**Tools & where to set them up.**
- `docs/rulebook-guardrails.md` (already planned in the master blueprint) with the list below.
- Lint rules and a compliance check (2.2) that enforce the list automatically.

**Step-by-step procedure.**
1. **Allowed before 11 Dec 12:00 PM:** static frontend code (components, routing, in-memory state, frontend-only calculations), static data files, images, a pre-recorded audio clip, documentation, build configuration, a service worker that caches the app's own static files.
2. **Forbidden before 11 Dec 12:00 PM:**
   - Any backend, server, API route, serverless function (including Cloudflare Pages Functions — do not create a `functions/` folder), database schema or migration.
   - Any network call for data (`fetch`, `axios`, WebSockets) or third-party API key.
   - Any AI or ML implementation: no LLM SDKs, no calls to AI services, no in-browser models, no browser speech-recognition or speech-synthesis APIs, no risk "formula" pretending to be a model.
   - Any data-generator *script* in Python or Node. Fixtures are hand-authored data files (3.2), expanded by a tiny frontend function.
   - Browser storage (`localStorage`, `sessionStorage`, IndexedDB, cookies for data). Not strictly banned, but it invites "is that a database?" from a reviewer.
3. **Timing:** the rulebook allows the static mockup to be built and deployed from 25 Nov to **5 Dec** "solely for the Round 1 submission". To be safe:
   - Finish and deploy the mockup **today (5 Dec)** before the submission deadline.
   - From 6 Dec to 11 Dec 12:00 PM, commit **documentation only**. Do not push mockup changes in that gap.
   - From 11 Dec 12:00 PM, the mockup becomes the base of the real app.
4. **AI-assisted creation disclosure:** if an AI assistant (Claude, Cursor, etc.) is used to write the mockup's code or the fixture data, list it in the README (rule 7.2 covers AI tools used to write code or create data).

**Data & logic flow.**
Developer writes code → lint and compliance check (2.2) run before each commit → a forbidden pattern blocks the commit → only compliant code reaches GitHub → Cloudflare builds static files.

**Verification criteria.**
- The compliance check passes on the final commit of 5 Dec.
- No commits other than to `docs/` and `README.md` between 6 Dec and 11 Dec 12:00 PM.
- README lists any AI assistant used.

---

## 1.3 Mockup Architecture: Fixtures → Simulation Engine → Store → Screens

**Objective.**
A clean internal structure where the screens never know whether data is simulated or real. This is what lets the same screens run on the real API after 11 Dec.

**Tools & where to set them up.**
- All inside `apps/web` (the only app allowed to exist before 11 Dec).

**Step-by-step procedure — the four layers.**

| Layer | Folder | What it does | Replaced after 11 Dec? |
|---|---|---|---|
| **Fixtures** | `src/mock/fixtures/` | Hand-authored data files: branch, centres, officers, borrowers with history patterns, pre-written AI outputs, scenario scripts | Replaced by the real seed data in the database |
| **Simulation engine** | `src/mock/engine/` | Expands fixtures into a full event log at startup; simulates network, sync, latency, scripted AI replies, Director events | Removed |
| **Domain logic** | `src/domain/` | Pure calculations: schedule maths, balance derivation (oldest-first allocation), week status, cash match, rule checks, message templates, Bangla formatting | Moves to `packages/shared` and is reused by the API |
| **Data source ("Repo seam")** | `src/data/` | One interface the screens use: list centres, list borrowers, get passbook, record payment, list sync queue, resolve conflict, list risk flags, and so on. In the mockup it is implemented by `DemoRepo` (reads/writes the in-memory store) | `DemoRepo` replaced by `LiveRepo` (real API + IndexedDB); interface unchanged |
| **Store** | `src/store/` | In-memory application state (4.1) | Partly kept (UI state), data parts move to IndexedDB |
| **Screens & components** | `src/features/`, `src/components/` | All UI; talk only to the Repo seam through hooks | **Kept** |

**Folder structure.**
- `apps/web/src/`
  - `app/`: router, persona layouts (officer, manager, borrower, simulator), global banner, error boundary
  - `features/collection/`, `voice/`, `sync/`, `cash/`, `plan/` (officer)
  - `features/passbook/`, `sim-phone/` (borrower)
  - `features/dashboard/`, `risk/`, `guard/`, `conflicts/`, `brief/`, `disaster/`, `messages/`, `reports/` (manager)
  - `features/director/`: the hidden Demo Director panel (4.4)
  - `components/`: shared unstyled building blocks (tile, sheet, keypad, modal, banner, chips, tables, sync light)
  - `domain/`: calculations and templates (see table)
  - `data/`: Repo interface, `DemoRepo`, React hooks that call it
  - `store/`: store slices
  - `mock/fixtures/`, `mock/engine/`, `mock/scripts/`
  - `lib/bn/`: Bangla digits, money, dates
  - `lib/i18n/`: Bangla and English dictionaries
  - `lib/clock/`: the demo clock (3.4)
  - `theme/`: semantic style names only (filled in by you later)
- `apps/web/public/`: icons, self-hosted fonts, `audio/` (pre-recorded reminder clips), `_headers` (Cloudflare)

**Data & logic flow.**
App starts → engine reads fixtures → expands into events → puts them in the store → screens call hooks → hooks call `DemoRepo` → `DemoRepo` reads the store and asks domain logic for derived figures → screens render. A user action goes the other way: screen → hook → `DemoRepo` → store (append event) → derived figures recompute → every screen showing that data updates.

**Verification criteria.**
- No file in `features/` or `components/` imports anything from `mock/` (enforced by a lint rule, 2.2).
- Replacing `DemoRepo` with a stub that returns empty lists still compiles and renders empty states (proves the seam is real).

---

## 1.4 Today's Build Order & Team Split

**Objective.**
Ship a complete, deployed mockup before today's Round 1 deadline, with the most important screens finished first, and leave a clear "Tier 2" list for nothing to be half-built.

**Tools & where to set them up.**
- GitHub issues, one per sub-section, labelled Tier 1 or Tier 2.
- Each member works on their own branch and commits from their own account (good habit for the build window).

**Step-by-step procedure — tiers.**

| Tier | Must be done for | Sub-sections |
|---|---|---|
| **Tier 1 — core story** | Video recording and submission today | 2.1, 2.2, 2.3, 2.4, 3.1–3.4, 4.1–4.4, 5.1, 5.3, 6.1, 6.3 (receipts only), 7.1, 7.2, 8.2 |
| **Tier 2 — depth** | Submission, if time allows; otherwise listed as "designed, in build plan" | 5.2, 5.4, 5.5, 6.2, 6.3 (reminders, balance check), 7.3, 7.4, 8.1, 8.3 |

**Team split (four members, working in parallel after 2.1 is merged).**

| Member | First | Then |
|---|---|---|
| A | 2.1 project setup, 2.3 routes, 4.1 store | 4.3 sync simulator, 5.3 sync screen |
| B | 3.1 fixtures topology, 3.2 history patterns | 5.1 collection grid, 5.4 cash match |
| C | 3.3 scripted AI fixtures, 3.4 clock & Bangla formatting | 7.2 risk radar, 7.3 guard and conflicts, 5.2 voice |
| D | 2.2 guardrails, 2.4 deployment, 4.2 network, 4.4 Director | 6.1 passbook, 6.3 phone, 7.1 dashboard, 8.2 audit, 8.3 video |

**Data & logic flow.**
2.1 merged first (everyone needs the skeleton) → fixtures and store in parallel → screens → deploy after every merge so the public link always works → final audit → video recorded on the deployed link → submit.

**Verification criteria.**
- All Tier 1 items deployed and working on a phone before the video is recorded.
- Any unfinished Tier 2 item is hidden from navigation (no broken screens in the submission).

---

# Phase 2 — Tooling, Project Setup & Guardrails

## 2.1 Project Setup and Library Choices

**Objective.**
A modern, fast frontend project with only the libraries the mockup needs, all frontend-only and open-source.

**Tools & where to set them up.**

| Library | Why it is used | Notes |
|---|---|---|
| **Vite** | Build tool and dev server; very fast; outputs static files Cloudflare can host | The same tool the real app uses |
| **React + TypeScript** | UI and type safety; types mirror the blueprint's data shapes | Strict TypeScript mode on |
| **TailwindCSS** | Utility styling; your theme later becomes Tailwind tokens | Start with neutral placeholder tokens only (2.3 of this plan does not define colours) |
| **React Router** | Page routes per persona, deep links (`/p/:token`) | Browser-history routing |
| **Zustand** | Small in-memory state store with "slices"; components re-render only when the data they read changes | Chosen over Redux for simplicity; no persistence middleware |
| **react-i18next** | Bangla/English strings | Bangla default |
| **qrcode.react** (or similar) | Draws QR codes in the browser | No network needed |
| **Recharts** (or similar) | Simple bar and line charts | Styled later with your theme |
| **Lucide icons** | Line icons | Optional |
| **Vitest** | Tests for domain logic (balances, schedule, cash match) | Frontend-only tests |
| **ESLint** | Code checks, including the compliance rules in 2.2 | |
| **vite-plugin-pwa** (optional, Tier 2) | Install-to-home-screen and offline loading of the app's own files | Caches static files only, never data |

Explicitly **not** installed: any HTTP client, any AI SDK (OpenAI, Groq, LangChain, Gemini), any state-persistence plugin, any mock-server library (it would look like an API layer), any database library.

**Step-by-step procedure.**
1. Create the repository structure from the master blueprint (1.3), with only `apps/web`, `docs/`, root `README.md`, `LICENSE` (MIT), `.gitignore`.
2. Create the Vite React TypeScript project in `apps/web`.
3. Add the libraries in the table; pin versions.
4. Create the folders from 1.3 with a one-line `README.md` in each describing its job.
5. Add the global "mockup" banner component to the root layout before any screen exists, so it can never be forgotten.

**Data & logic flow.**
Source → Vite build → static `dist/` folder (HTML, JS, CSS, fonts, audio) → Cloudflare Pages.

**Verification criteria.**
- The project builds to a static folder with no server code.
- The dependency list contains none of the "not installed" categories.

---

## 2.2 Compliance Guardrails: Lint Rules and the Pre-Submission Check

**Objective.**
Turn the rule-5.3 boundary into automatic checks so nobody (human or AI agent) can accidentally add a forbidden pattern.

**Tools & where to set them up.**
- ESLint configuration in `apps/web`:
  - "Restricted globals" rule: flags use of `fetch`, `XMLHttpRequest`, `WebSocket`, `localStorage`, `sessionStorage`, `indexedDB`, `SpeechRecognition`, `webkitSpeechRecognition`, `speechSynthesis`.
  - "Restricted imports" rule: flags imports of HTTP, AI and storage packages, and flags imports from `src/mock/` anywhere inside `src/features/` or `src/components/`.
- A **pre-submission checklist** in `docs/rulebook-guardrails.md` with text searches the auditor runs over the repository (for the words in the restricted list, for "api key", for "functions/" folders, for `.py` files).
- Optional: a Git pre-commit hook (via a hook manager) that runs lint before each commit.

**Step-by-step procedure.**
1. Configure the two lint rules with clear messages, for example "Mockup rule 5.3: no network or storage APIs before 11 Dec".
2. Add the folder-boundary rule (features may not import mock).
3. Run lint in the build command so Cloudflare refuses to deploy a non-compliant build.
4. Write the pre-submission checklist (8.2 uses it).
5. After 11 Dec, these rules are relaxed in a single, clearly named commit ("Build window opens: allow API and IndexedDB").

**Data & logic flow.**
Code with `fetch` written by an AI agent → lint error → build fails → developer removes it → build passes.

**Verification criteria.**
- Deliberately adding a `localStorage` call makes lint fail with the custom message.
- Deliberately importing a fixture inside a feature component makes lint fail.

---

## 2.3 Routing Map and Persona Shell

**Objective.**
Every screen has a stable address, the three personas are clearly separated, and judges can reach anything in at most three taps from the landing page.

**Tools & where to set them up.**
- React Router configuration in `src/app/`.
- Three layouts: Officer (bottom tab bar, phone-first), Manager (side navigation, laptop-first, still usable on phone), Borrower (no navigation, single page).

**Step-by-step procedure — route table.**

| Route | Persona | Screen | Tier |
|---|---|---|---|
| `/` | All | Landing: pitch line, three persona buttons, "How this mockup works" link | 1 |
| `/about-mockup` | All | Plain explanation of what is real vs simulated (from 1.1 table) | 1 |
| `/officer` | Officer | Today: centres meeting today, counts, Visit Plan card | 1 |
| `/officer/centre/:centreId` | Officer | Collection grid | 1 |
| `/officer/sync` | Officer | Sync queue with lights, Sync Now | 1 |
| `/officer/cash` | Officer | Cash Match | 2 |
| `/officer/plan` | Officer | Visit Plan review | 2 |
| `/p` | Borrower | Short-code lookup (code + last 4 phone digits) | 2 |
| `/p/:token` | Borrower | Passbook (reads an optional snapshot from the URL hash, 6.1) | 1 |
| `/p/:token/print` | Borrower | Print slip | 2 |
| `/sim/phone` | Borrower | Simulated feature phone: inbox, voice messages, balance check | 1 |
| `/manager` | Manager | Dashboard | 1 |
| `/manager/risk` | Manager | Risk Radar | 1 |
| `/manager/guard` | Manager | Entry Guard flags | 2 |
| `/manager/conflicts` | Manager | Conflict review | 2 |
| `/manager/brief` | Manager | Weekly brief | 2 |
| `/manager/disaster` | Manager | Disaster Mode | 2 |
| `/manager/messages` | Manager | Simulated SMS & voice log | 1 |
| `/manager/reports` | Manager | CSV export | 2 |

**Persona switching.** No real login. The landing page buttons set the active persona in the store. A small persona switcher stays in the header (useful when presenting from one laptop). An optional fake login screen with pre-filled demo accounts can be shown to make the flow realistic, clearly labelled "ডেমো লগইন — কোনো যাচাই নেই" (demo login — no verification).

**Unknown routes** show a friendly "page not found" with a link home. Unfinished Tier 2 routes are removed from navigation rather than shown broken.

**Data & logic flow.**
Judge opens link → landing → "শাখা ব্যবস্থাপক" → `/manager` (persona = manager) → taps "সহায়তা প্রয়োজন: ৭" → `/manager/risk`.

**Verification criteria.**
- Every route in the table opens directly by URL (deep link), including after a reload, on the deployed site.
- Every Tier 1 screen is reachable within three taps from `/`.

---

## 2.4 Deployment to Cloudflare Pages (and Optional PWA)

**Objective.**
A public link that opens without login on any device, loads quickly on mobile data, and (optionally) can be installed and opened offline.

**Tools & where to set them up.**
- Cloudflare Pages project connected to the GitHub repository (master blueprint 2.3): root `apps/web`, build command runs lint, tests and the Vite build, output `dist`.
- **SPA fallback:** Cloudflare Pages serves `index.html` for unknown paths when no `404.html` exists, so deep links like `/p/ABC…` work. Do not add a `404.html`.
- `_headers` file: no caching for `index.html` (so updates show immediately), long caching for hashed assets.
- **Optional PWA (Tier 2):** vite-plugin-pwa with a manifest (name "টাকার খবর", start URL `/officer`, standalone display, icons) and precaching of the app's own built files and fonts. It caches files, not data, so it stays within the rules. With it, an officer can install the app, switch on aeroplane mode, and still open it.

**Step-by-step procedure.**
1. Connect the repository; set production branch `main`.
2. Deploy after every merge so the public link always shows the latest working version.
3. Test the deployed link in a private window on a laptop and on a phone using mobile data.
4. If the PWA is added: test install on Android Chrome; with aeroplane mode on, open from the home screen.

**Data & logic flow.**
Merge to `main` → Cloudflare build (lint → tests → build) → new version live in about a minute → judges open the same URL.

**Verification criteria.**
- The deployed link opens without any login on a phone in a private window.
- A deep link to a passbook loads directly.
- First load on mobile data finishes in a few seconds (check the size of the built files; the mockup should be well under 2 MB including fonts and the audio clip).

---

# Phase 3 — Synthetic Data Fixtures

## 3.1 Fixture Topology and Data Shapes

**Objective.**
A small, believable organisation whose data has exactly the same shape as the real system, with a few named borrowers who carry the demo story.

**Tools & where to set them up.**
- Data files in `src/mock/fixtures/` (JSON).
- TypeScript types in `src/domain/types` that mirror the master blueprint's tables (Appendix A names): Branch, User, Centre, Borrower, Loan, ScheduleWeek, LedgerEntry, SyncQueueItem, SyncConflict, EntryGuardFlag, CashReconciliation, SimulatedMessage, DisasterEvent, RiskScore, VisitPlan, WeeklyBrief.
- Authoring: a shared spreadsheet (one tab per entity) exported to JSON. The spreadsheet is a writing aid; the committed JSON is the source.

**Step-by-step procedure.**
1. **Size** (smaller than the full 300-borrower seed, enough to feel real and quick to author):

| Entity | Count | Notes |
|---|---|---|
| Branch | 1 | সিরাজগঞ্জ সদর শাখা (flood-prone char area) |
| Centres | 4 | ০১ and ০২ meet **Monday** (today in the demo), ০৩ Sunday, ০৪ Tuesday |
| Officers | 2 | রিনা (centres ০১, ০২ — the demo officer), শাপলা (০৩, ০৪ — the "other phone" in conflicts) |
| Manager | 1 | demo branch manager |
| Borrowers | 100 | 25 per centre |
| Loans | 100 | one active each, 46-week product, started 10–20 weeks before today |
| History | 12 weeks | per borrower, ending last week |

2. **Story borrowers** (hand-written, others can be generic):

| Name | Centre | Role in the demo |
|---|---|---|
| রহিমা খাতুন (স্বামী: করিম) | ০১ | Regular payer; one of two "রহিমা" for disambiguation |
| রহিমা বেগম (স্বামী: জলিল) | ০১ | Second "রহিমা" |
| করিমা আক্তার | ০১ | Pays ৩০০ of ৫০০ live (partial) |
| আমেনা খাতুন | ০১ | Declining payer; top of Risk Radar ("support") |
| সালমা বেগম | ০১ | Conflict case: শাপলা already recorded her this week |
| ফাতেমা খাতুন | ০১ | Typo case: an earlier week recorded as ৩০ instead of ৩০০ (Entry Guard) |
| জোহরা বেগম | ০২ | In the flood centre; supportive messages in Disaster Mode |
| নাসরিন আক্তার | ০২ | High risk only because of the flood (risk drops when disaster-adjusted) |

3. **Borrower fields:** id (fixed readable ids like `b-01-07` instead of random UUIDs, so the team can talk about them), member number, Bangla name, English name, guardian name, phone type (feature phone / smartphone / none), message preference (sms / voice / both), masked phone number, passbook code `TK` + 4 digits, passbook token (fixed 16-character string), member-since date.
4. **Loan fields:** principal (10,000–40,000 in steps of 500), service charge rate 0.12, duration 46 weeks, first due date. Weekly and final instalments are **computed** by domain logic (master blueprint 4.4), not typed in, so the maths is always right.
5. **Officer phone fields:** device id for each officer's "phone" (two fixed strings).

**Data & logic flow.**
Spreadsheet → JSON files (`branch.json`, `users.json`, `centres.json`, `borrowers.json`, `loans.json`) → loaded by the engine at startup → typed objects in memory.

**Verification criteria.**
- Every fixture object passes a type check against the domain types (TypeScript compile).
- Exactly two borrowers named "রহিমা" exist in centre ০১ with different guardian names.
- All instalment amounts on screen come from the schedule calculation, not from fixtures.

---

## 3.2 Pattern-String History Encoding and Expansion into the Ledger

**Objective.**
Give 100 borrowers 12 weeks of realistic payment history without hand-writing 1,200 ledger rows, and without a data-generator script (which would be backend-style code before 11 Dec).

**Tools & where to set them up.**
- One extra column per borrower in the fixture: a **history pattern**, a 12-letter string where each letter is one past week, oldest first.
- A small **expander** in `src/mock/engine/` that turns patterns into ledger events at app startup. It is deterministic: the same fixtures always give the same events.

**Step-by-step procedure.**
1. **Pattern alphabet:**

| Letter | Meaning | Events created for that week |
|---|---|---|
| `P` | Paid in full on the collection day | one `instalment_payment` for the week's due |
| `L` | Paid in full, late (2–5 days after) | one `instalment_payment`, recorded later |
| `S` | Short-paid | one `short_payment`; amount from the borrower's "short amount" column, or 60% of due rounded to 10 |
| `M` | Missed | one `missed_marker` (amount 0) |
| `C` | Catch-up | one `instalment_payment` of due + current arrears |
| `T` | Typo (only ফাতেমা) | a `short_payment` of one tenth of the due (e.g. ৩০), used for the Entry Guard story |

2. **Savings column:** a weekly savings amount (0, 20, 50 or 100). Added as a `savings_deposit` in weeks with `P`, `L` or `C`.
3. **Times:** each centre's meeting starts at a fixed time (০১ at 8:00, ০২ at 10:30, ০৩ at 9:00, ০৪ at 9:00). Borrowers are recorded in member-number order with a fixed gap (40 seconds) so times look real and are identical on every load. Late (`L`) payments are recorded at the branch office at 3:00 PM on the later day.
4. **Example patterns:**
   - Regular: `PPPPPPPPPPPP`
   - আমেনা (declining): `PPPPPLSPSMSM`
   - নাসরিন (flood centre, hit in recent weeks): `PPPPPPPPMMSM`
   - Recovering: `PPMMSCPPPPPP`
5. **This week:** centres ০১ and ০২ have **no entry yet for today** (the officer records them live). Centres ০৩ and ০৪ have this week already recorded (they met yesterday or meet tomorrow).
6. **The pre-planted conflict:** one extra event, an `instalment_payment` of ৫০০ for সালমা this week recorded by **শাপলা** (officer 2, covering an early-morning visit), flagged in the fixture as "already synced before রিনা's phone downloaded its data". রিনা's phone does not show it (4.3 explains how), so when রিনা records সালমা, the conflict appears on sync.
7. **Pattern author's check:** a pattern's resulting arrears must be believable (a borrower with eight `M`s would normally have been visited; avoid more than three consecutive `M` except for the flood story).

**Data & logic flow.**
Fixture: আমেনা, due 500, pattern `PPPPPLSPSMSM`, short amount 300, savings 20 → expander creates for 12 weeks: 5 full payments + 1 late payment + 3 short (300 each) + 1 full + 2 missed markers + savings deposits in full weeks → domain logic derives arrears = 2 × 500 + 3 × 200 = 1,600.

**Verification criteria.**
- Expanding the fixtures twice gives identical events (same ids, amounts and times).
- Arrears for the five story borrowers match a hand calculation written in `docs/mockup-fixtures.md`.
- No ledger event is typed by hand except the one pre-planted conflict entry.

---

## 3.3 Pre-Written "AI" Fixtures: Transcripts, Risk Scores, Flags, Plans, Briefs, Disaster Variants

**Objective.**
Provide every result that will come from AI or ML in the real product as pre-written data, realistic, consistent with the history, and honestly labelled.

**Tools & where to set them up.**
- `src/mock/scripts/` (JSON files), one per feature.

**Step-by-step procedure.**
1. **Voice utterances** (`voice-script.json`). Each item: an id; the spoken sentence (what the presenter says or what the scripted recording "contains"); the transcript; and the parsed drafts in the blueprint's extraction shape (`borrower_query`, `status`, `paid_amount_bdt`, `savings_amount_bdt`, `stated_remaining_bdt`). Five items are enough:

| Id | Transcript | Parsed drafts | Demonstrates |
|---|---|---|---|
| v1 | "রহিমা আজ পাঁচশো দিয়েছে, সঞ্চয় পঞ্চাশ" | রহিমা · paid_full · 500 · savings 50 | Disambiguation (two রহিমা) |
| v2 | "করিমা তিনশো দিয়েছে, দুইশো বাকি" | করিমা · paid_partial · 300 · stated remaining 200 | Remaining check ✓ |
| v3 | "আমেনা আসেনি, ফাতেমা পুরো দিয়েছে" | আমেনা · missed; ফাতেমা · paid_full | Two entries in one sentence |
| v4 | "জোহরা পুরো দিয়েছে, তিনশো" | জোহরা · paid_full · 300 | Status vs amount mismatch warning |
| v5 | "Nasrin 200 dise" | Nasrin · paid_partial · 200 | Banglish input |

2. **Risk Radar** (`risk-scores.json`): for each borrower, probability (0–1), band (`support`, `watch`, `regular`), up to two Bangla reasons with their English versions, and the per-feature contributions (seven numbers) used for an optional "why" breakdown. Write ~15 non-regular borrowers by hand; all others default to `regular` with a low probability. **The reasons must be true for the borrower's pattern** (আমেনা: "গত ৪ কিস্তির ২টি বকেয়া · জমার পরিমাণ কমছে" matches `…SPSMSM`).
3. **Disaster-adjusted risk** (`risk-scores-disaster.json`): for centre ০২ borrowers only, the values when flood weeks are excluded (নাসরিন falls from `support` to `watch` with the note "বন্যার সময়ের বকেয়া গণনা থেকে বাদ").
4. **Benchmark strip** (`risk-benchmark.json`): example values for precision@10 and lead time, model vs baseline, with the label "উদাহরণ সংখ্যা — মডেল তৈরির পর আসল ফলাফল" (example numbers — real results after the model is built). Never present these as results.
5. **Entry Guard model flags** (`guard-flags.json`): two pre-written model-layer flags: শাপলা's night-time burst (24 entries at 11:40 PM in centre ০৪, with reason "অল্প সময়ে অস্বাভাবিক বেশি এন্ট্রি") and a slow amount drift note. Rule-layer flags are computed live (7.3).
6. **Visit plans** (`visit-plans.json`): three variants for রিনা today:
   - **A (normal):** centre ০১ then ০২; আমেনা home visit; করিমা gentle reminder; সালমা "talk to manager" (because of the pending conflict) — each with a one-line Bangla reason.
   - **B ("regenerate"):** same borrowers, slightly different order and wording.
   - **C (disaster):** centre ০২ first; every borrower in ০২ gets "খোঁজখবর নিন" (welfare check).
7. **Weekly brief** (`brief-template.json`): the sentence shapes of an "AI-written" brief, with slots for numbers that are filled from live-derived KPIs (7.4), so the numbers are always right. Also one **deliberately wrong draft** (a number in the wrong place) for an optional demonstration of the verifier.
8. **Flood warning** (`disaster-feed.json`): a simulated river gauge reading ("যমুনা — সিরাজগঞ্জ, বিপদসীমার ৪৫ সেমি উপরে"), mapped to centre ০২.

**Data & logic flow.**
Screens ask the Repo seam for "risk list" → `DemoRepo` returns the fixture (or the disaster variant when Disaster Mode is on for that centre) → screen renders with the "নমুনা ডেটা" tag.

**Verification criteria.**
- Every risk reason is checked by a second person against that borrower's history pattern.
- Every example metric carries the "example" label wherever it is shown.
- Every scripted transcript, when replayed, produces candidates and checks that make sense for the current data (5.2).

---

## 3.4 The Demo Clock and Bangla Formatting

**Objective.**
The mockup always behaves as if it is the same moment (so the story is identical in rehearsal, in the video and for every judge), and every number and date looks correct in Bangla.

**Tools & where to set them up.**
- `src/lib/clock/`: the **demo clock**, the only source of "now" in the app.
- `src/lib/bn/`: digits, money and dates (same rules as master blueprint 3.2).

**Step-by-step procedure.**
1. **Demo clock:** "today" is **Monday 21 December 2026, 7:30 AM Bangladesh time** (the real Demo Day date; centres ০১ and ০২ meet on Mondays). The clock starts at that moment when the app loads and then advances with real elapsed time, so entries recorded live get realistic times (7:31, 7:32…).
2. **No code anywhere reads the device clock directly.** All "today", "this week", "tomorrow" and timestamps come from the demo clock. (A lint rule can flag direct date construction outside `lib/clock`.)
3. **Director controls** (4.4): "jump to evening" (6:00 PM, for Cash Match and reminders), "jump to next morning" (for the Visit Plan), "reset clock".
4. **All business dates use the Asia/Dhaka time zone**, through the browser's built-in date formatting with an explicit time zone, so a judge in another country still sees Bangladesh dates.
5. **Bangla formatting helpers:** digits both ways; money with lakh grouping ("১,২৫,০০০ টাকা"); dates ("২১ ডিসেম্বর, সোমবার"); times ("সকাল ৯:৪০", "রাত ১১:৪০" using সকাল/দুপুর/বিকাল/সন্ধ্যা/রাত); percentages ("৯৪%").
6. **English mode** (toggle in header for officer and manager screens): ASCII digits and English labels; borrower-facing items (passbook, SMS, voice) stay Bangla always.

**Data & logic flow.**
Officer taps a tile at real elapsed 3 minutes after load → demo clock says 7:33 AM, 21 Dec → event stored with that time → passbook shows "২১ ডিসেম্বর, সকাল ৭:৩৩".

**Verification criteria.**
- Changing the laptop's time zone to UTC and reloading shows exactly the same Bangladesh dates.
- Unit tests for digit conversion and lakh grouping pass (999; 1,000; 99,999; 1,00,000; 12,34,567).
- No ASCII digit appears on borrower-facing screens.

---

# Phase 4 — In-Memory Store & Simulation Engine

## 4.1 Store Design: Two Sides of the Story ("Server" and "Phone")

**Objective.**
Hold all mockup data in memory in a way that faithfully copies the real system's most important idea: the officer's phone and the server have **different views** until they sync. Without this split, offline mode, sync lights and conflicts cannot be shown honestly.

**Tools & where to set them up.**
- Zustand store in `src/store/`, split into **slices** (independent sections of the state, each with its own actions).
- Domain logic in `src/domain/` for every derived number (never stored).

**Step-by-step procedure — slices.**

| Slice | What it holds | Who changes it |
|---|---|---|
| `reference` | Branch, users, centres, borrowers, loans, computed schedules | Loaded once at startup; read-only |
| `serverLedger` | The simulated **server's** append-only list of ledger events (fixture history + everything synced since) | Sync simulator, manager corrections, conflict resolutions |
| `serverSide` | Conflicts, Entry Guard flags, cash records, simulated messages, disaster events, payment pauses, approved visit plan, generated brief | Sync simulator, manager actions, Director |
| `phones` | One record per officer phone: the **snapshot** of server entries it last downloaded (with the snapshot time), its **sync queue**, voice queue, cash queue, today's plan copy | Officer actions, sync simulator |
| `network` | Browser online flag, manual mode (auto / online / offline / flaky), cold-start flag, latency setting | Browser events, Director |
| `clock` | Demo clock offset (3.4) | Director |
| `ui` | Active persona, active officer phone, language, toasts, open sheets, Director visibility | UI |

**The two views (the key concept).**
- **Phone view** for রিনা = entries in her phone's snapshot + her queue items layered on top. This is what her collection grid, sync screen and Cash Match use.
- **Server view** = the `serverLedger`. This is what the manager screens, the passbook and the SMS log use.
- At startup, রিনা's snapshot is taken as of **7:00 AM** (she downloaded data at the branch). শাপলা's pre-planted entry for সালমা (3.2) is timed **7:15 AM**, so it is in the server view but not in রিনা's phone view. That single detail creates a realistic conflict later.

**Rules the store enforces.**
1. Ledger events are only ever **appended**. There is no action that edits or deletes one. Corrections are new reversing events (master blueprint 4.2).
2. Queue items can change state (`saved` → `syncing` → …) because the queue is not the ledger. A queue item can be **removed only while `saved`** (undo before it leaves the phone).
3. Derived figures (balances, arrears, week statuses, KPIs) are computed by domain functions from a list of events + schedule, using the same oldest-first allocation rule as master blueprint 4.3. They are memoised (computed once per change, not on every render).
4. Every new event gets a fixed-format id (`e-` + counter) and a `client_tx_id` (a random UUID made by the browser's built-in UUID function; this is not a network call).

**Data & logic flow — example.**
রিনা taps করিমা → `phones.rina.queue` gets a `saved` item → phone view shows করিমা amber → manager dashboard (server view) does **not** change yet → sync runs → event appended to `serverLedger` → dashboard updates, receipt appears, passbook updates.

**Verification criteria.**
- With the network off, recording 5 entries changes the officer's screens but not the manager's, the passbook or the SMS log.
- After sync, both views agree for every borrower (a test compares derived balances from both views).
- No store action exists that modifies or removes a ledger event (checked by reading the action list).

---

## 4.2 Mock Network Layer: Real Offline Detection Plus Manual Control

**Objective.**
Make "offline" feel real: the app should react to an actual aeroplane-mode switch on a phone, and the presenter should also be able to control the network precisely from a laptop.

**Tools & where to set them up.**
- `src/mock/engine/network`: listens to the browser's `online` and `offline` events (these are standard browser events, not network calls) and combines them with the Director's manual mode.

**Step-by-step procedure.**
1. **Effective connectivity** = 
   - mode **auto**: follow the browser (aeroplane mode on the phone → offline).
   - mode **online** or **offline**: forced by the Director, whatever the browser says.
   - mode **flaky**: online, but some sync batches fail (see step 4).
2. **Latency:** each simulated "request" waits a short, realistic time: sync batch 0.8–1.5 s; transcription 1.2 s per clip; plan generation 2.5 s; brief generation 2 s. Waits use a **seeded** random sequence (always the same sequence after reset), so rehearsals and the live demo behave identically.
3. **Cold start (optional realism):** when the Director turns on "server asleep", the next simulated request takes 6 seconds and the app shows the cold-start message from the master blueprint ("সার্ভার চালু হচ্ছে… আপনার কাজ ফোনে সংরক্ষিত আছে"). This shows judges the team has thought about free-tier hosting.
4. **Flaky mode:** the first batch after switching to flaky fails mid-flight (items return to `saved`), the next succeeds. Deterministic, so the presenter knows exactly what will happen.
5. **Status display:** a small network chip in the officer header: "অনলাইন", "অফলাইন", or "সংযোগ দুর্বল". Clicking it explains the state in one sentence.

**Data & logic flow.**
Phone switched to aeroplane mode → browser fires `offline` → network slice: browserOnline = false → effective = offline (mode auto) → chip shows "অফলাইন" → sync simulator stops trying → aeroplane mode off → `online` event → sync simulator starts a batch.

**Verification criteria.**
- On a real Android phone, aeroplane mode on/off changes the chip within a second.
- In Chrome DevTools, switching the network to "Offline" has the same effect.
- Flaky mode always fails exactly the first batch and never loses an item.

---

## 4.3 Sync Simulator: Four-State Lifecycle, Idempotency and Conflict Injection

**Objective.**
Reproduce the master blueprint's sync behaviour (7.3 and 7.4) in the browser so the lights, counter, receipts and conflicts behave exactly as they will in the real product.

**Tools & where to set them up.**
- `src/mock/engine/sync-simulator`. It plays both sides: the phone's sync worker and a minimal stand-in for the server. It lives in `mock/` and is **deleted** after 11 Dec; the real server logic is written fresh in `apps/api` during the build window (never copied from the mock).

**Step-by-step procedure — the phone side (same as blueprint 7.3).**
1. **Triggers:** browser comes online; app returns to the foreground; every 20 seconds while there are `saved` items (shorter than the real 60 s, to keep the demo lively); **Sync Now** button; 3 seconds after a new entry when online.
2. **Batch:** take up to 50 `saved` items, oldest first → mark `syncing` → wait the simulated latency → if the network went offline during the wait (or flaky mode fails it), put them back to `saved` → otherwise hand them to the server side.
3. **Stuck recovery:** items left `syncing` (e.g. after a Director reset mid-batch) return to `saved`.
4. **Voice clips** with status `pending_transcription` are processed after entries, one at a time, each taking the transcription latency, then move to `needs_confirmation` (5.2).
5. **Cash records** are sent after entries.

**Step-by-step procedure — the stand-in server side (same decisions as blueprint 7.4).**
For each item, in order:
1. **Replay check:** if the server ledger already has an event with this `client_tx_id` → result `duplicate_replay` → item `synced`.
2. **Conflict check:** if the server ledger has a non-reversed payment or missed event for the same loan and week from a **different officer** → create a conflict (committed event, incoming item, both officers, amounts) → item `conflict` (red). Nothing is appended.
3. **Otherwise append** the event with a "received at" time from the demo clock.
4. **Live rule checks** (real deterministic rules, 7.3): typo pattern (amount exactly one tenth or ten times the instalment) → flag `R2_AMOUNT_OUT_OF_BOUNDS`; officer not assigned to the centre → `R4_UNASSIGNED_OFFICER`; entry recorded on a day that is not the centre's weekday → `R3_OFF_DAY`.
5. **Receipt:** for payments and short payments, write the Bangla receipt from the template (6.3) into the server's message log.
6. **Refresh the phone snapshot** after the batch: the phone now "downloads" the latest server entries for its centres. Synced items stay visible as green.

**Conflict paths (both supported).**
- **Path 1 — the natural one:** রিনা records সালমা while offline → syncs → step 2 finds শাপলা's 7:15 entry → red light on সালমা's tile and in the sync list: "ম্যানেজার দেখবেন".
- **Path 2 — Director-triggered:** if রিনা already synced সালমা before (so no conflict happened), the Director button "শাপলার ফোন সিঙ্ক করুন" sends a prepared শাপলা entry for another borrower রিনা has already synced → the conflict appears with the roles reversed.

**Data & logic flow — the full demo sequence.**
Offline → রহিমা (tap), করিমা (৩০০), আমেনা (swipe), সালমা (tap) → four grey lights, counter ৪ → online → batch → blue for ~1 s → রহিমা, করিমা, আমেনা green; সালমা red → three receipts in the SMS log (no receipt for আমেনা's missed marker, none for সালমা's held entry) → conflict listed for the manager.

**Verification criteria.**
- Pressing Sync Now five times quickly creates no duplicate events (replay check works).
- Going offline in the middle of the blue phase returns items to grey and nothing is lost.
- Path 1 and Path 2 both produce exactly one conflict.
- Receipts are created only for appended payment events.

---

## 4.4 The Demo Director: Hidden Control Panel, Scripted Events and Reset

**Objective.**
Give the presenter (and the video recorder) precise control over everything that cannot happen naturally in a backend-free mockup: the second officer's phone, the flood warning, the passage of time, network conditions, and resets.

**Tools & where to set them up.**
- `src/features/director/`: a slide-out panel.
- Opened by adding `?director=1` to the URL, or by pressing on the app logo for 3 seconds. Hidden from judges unless opened.
- Optional cross-window mode with the browser's **BroadcastChannel** (a built-in way for two tabs of the same site to send messages to each other, no network or storage involved).

**Step-by-step procedure — panel sections.**

| Section | Controls | Effect |
|---|---|---|
| Network | Auto / Online / Offline / Flaky; "Server asleep" | 4.2 |
| Clock | Reset to 7:30 AM; jump to 6:00 PM; jump to next day 7:30 AM | 3.4 |
| Second officer (শাপলা) | "শাপলার ফোন সিঙ্ক করুন" (Path 2 conflict); "রাতের এন্ট্রি দেখান" (reveal the pre-written night burst flags) | 4.3, 7.3 |
| Disaster | "সিমুলেটেড বন্যা সতর্কতা" (centre ০২); "দুর্যোগ মোড বন্ধ" | 7.4 |
| Messages | "পরের দিনের রিমাইন্ডার" (create tomorrow's reminders) | 6.3 |
| Script | A checklist of the demo/video steps; items tick automatically when their event happens (e.g. "4 entries recorded offline", "conflict resolved") | Keeps the presenter on track |
| Speed | Normal / Fast (halves all latencies, for rehearsal) | 4.2 |
| Reset | "সব রিসেট" — reloads fixtures, clears all live events, resets clock and network | Same as a page reload, without losing the Director panel |

**Cross-window mode (optional, laptop demos).**
1. Presenter opens two windows side by side: officer view and manager view.
2. Every action (entry recorded, sync, resolution, Director event) is broadcast as a small message with its exact data (ids, times).
3. The other window applies the same action to its own store. Because the engine is deterministic and actions carry their ids and times, both windows stay identical.
4. Limitation: both windows must be opened before the first action (a late window starts from the fixtures). The Director shows "২টি উইন্ডো সংযুক্ত" when connected.

**Data & logic flow.**
Presenter opens `…/officer?director=1` on the laptop → panel available → after recording offline entries, presses nothing (natural Path 1) → later presses "সিমুলেটেড বন্যা সতর্কতা" → disaster state appended → banners and variants switch across all screens.

**Verification criteria.**
- Every scripted event can be triggered twice without breaking (second press shows "আগেই চালু").
- Reset returns every screen to its initial state in under 1 second.
- With cross-window mode on, an entry recorded in the officer window appears in the manager window after sync.

---

# Phase 5 — Field Officer Screens

## 5.1 Today, Collection Grid, Gestures, Keypad and Savings (Features #1 and #6)

**Objective.**
The officer can run a full, realistic collection round with one gesture per borrower in the common case, including partial payments, missed weeks and savings.

**Tools & where to set them up.**
- `src/features/collection/`.
- Pointer events for tap, long-press (500 ms) and horizontal swipe, with visible button alternatives inside each tile's menu for mouse users and accessibility.
- Domain functions: due this week, arrears, allowed amount range, entry type classification (master blueprint 8.1 rules).

**Step-by-step procedure.**
1. **Today screen (`/officer`):** greeting with রিনা's name; date from the demo clock; network chip; unsynced counter; cards for the centres meeting today (০১ at 8:00, ০২ at 10:30) showing "২৫ জনের মধ্যে ০ জন সংগ্রহ"; a Visit Plan card (5.5); a Cash Match card (enabled after 6 PM on the demo clock, or always with a note).
2. **Collection grid (`/officer/centre/:id`):** header (centre, weekday, counters paid/partial/missed/remaining, sample tag); search by Bangla or English name or member number; filter chip "বাকি" (not yet recorded); tiles in member-number order.
3. **Tile shows:** initials, Bangla name, guardian name (small), this week's due, arrears (if any), today's status chip, sync light.
4. **Gestures and results** (amounts and types computed by domain logic):

| Action | Result |
|---|---|
| Tap | Full instalment (`instalment_payment`). If arrears exist, a toast asks whether to include arrears (default no) |
| Long-press / "আংশিক" | Keypad sheet |
| Swipe left / "দেয়নি" | `missed_marker` (amount 0), with a 3-second undo toast |
| Tap an already-recorded tile | Today's entries for that borrower; "বাতিল" (undo) shown only while the item is still `saved` |

5. **Keypad sheet:** due, arrears, total collectable; Bangla-digit keypad; live "বাকি থাকবে: ২০০ টাকা"; savings row with quick chips (১০, ২০, ৫০, ১০০) and custom amount; confirm. Classification and blocking rules exactly as master blueprint 8.1 (0 = missed with confirm; less than due = short; equal = full; up to due + arrears = catch-up; up to one week's advance with confirm; above that = blocked with message).
6. **Savings:** a confirmed amount with savings creates **two** queue items (payment and `savings_deposit`). After a plain tap, a "+ সঞ্চয়" link on the success toast allows adding savings for 5 seconds. No withdrawal control exists anywhere.
7. **Timing capture:** each entry stores the milliseconds from first touch to confirmation (used later for KPI K1; in the mockup, shown in the Director's script panel as "গড় সময়: ৪.২ সেকেন্ড").
8. **After each action:** the item is added to the phone queue (4.1) → the tile updates instantly from the phone view → the sync simulator is nudged.

**Data & logic flow — example.**
করিমা: due 500, arrears 0 → long-press → keypad "৩০০" → "বাকি থাকবে ২০০" → confirm → queue item (`short_payment`, 300) → tile amber, light grey → counter +1.

**Verification criteria.**
- A 25-borrower round can be completed with a mouse only (no gestures) and with touch only.
- Typing 5000 for a 500 instalment with no arrears cannot be confirmed.
- Savings never change loan balances; the passbook savings line increases after sync.

---

## 5.2 Voice and Text Entry Simulation (Feature #2)

**Objective.**
Show the complete voice experience — hold to speak, offline waiting, transcription, name disambiguation, checks and confirmation — so convincingly that judges understand the real pipeline, while being honest that the speech recognition and language parsing are scripted in the mockup.

**Tools & where to set them up.**
- `src/features/voice/`; scripted utterances from `src/mock/scripts/voice-script.json` (3.3).
- **No microphone access and no speech APIs** in the mockup (2.2). The recording is a timed animation. This also avoids permission prompts on judges' devices.
- Real frontend logic for: finding candidate borrowers by name, and the amount checks.

**Step-by-step procedure.**
1. **Mic button "বলুন"** on the collection grid. Press and hold → recording animation with a seconds counter → release.
2. **Which sentence?** The mockup uses the next scripted utterance in order (v1, v2, …). A small caption under the button shows the sentence to say ("বলুন: রহিমা আজ পাঁচশো দিয়েছে, সঞ্চয় পঞ্চাশ"), so the presenter can actually say it aloud during the demo, and so judges clicking alone see what is being simulated. The Director can pick a specific utterance.
3. **Typed text "লিখুন":** a text box with the five scripted sentences offered as suggestion chips. Any other text shows "ডেমোতে শুধু নমুনা বাক্য বোঝা যায় — আসল পণ্যে AI বাক্য বুঝবে" (in the demo only sample sentences are understood — in the real product AI will understand any sentence).
4. **Offline:** the clip is added to the phone's voice queue as `pending_transcription` (label "শব্দ থেকে লেখা বাকি"), counted in the unsynced counter. When online, the sync simulator "transcribes" it (1.2 s) and moves it to `needs_confirmation`.
5. **Online:** transcription runs immediately with a short "শুনছি…" then "বুঝছি…" sequence (the two steps of the real pipeline: speech-to-text, then parsing).
6. **Name matching (real logic):** for each scripted draft's `borrower_query`, find candidates in **the current centre only**, using a simple Bangla normaliser (remove honorifics, unify common spelling variants — master blueprint 9.3) and comparing first names. Results:
   - one candidate → confident;
   - several (two রহিমা) → **picker modal** showing guardian names and member numbers; choice required;
   - none → "নাম খুঁজে পাওয়া যায়নি" with a search list.
   (The full similarity scoring of the real product is not needed; first-name matching after normalising is enough for the scripted sentences.)
7. **Amount checks (real logic, from master blueprint 9.3 Check 3):**
   - full with no amount → amount = this week's due;
   - classify by amount (short / full / catch-up / advance / blocked);
   - said "পুরো" but amount < due → warning (utterance v4);
   - stated remaining: paid + stated remaining = due → "বাকি ২০০ — হিসাব মিলেছে ✓", else amber warning;
   - already recorded today → warning.
8. **Confirmation modal:** one card per draft — transcript at top, borrower (with guardian), type chip, amount, savings, the check list, edit buttons. Save is disabled until every card is confirmable. Save creates normal queue items with `source = voice` (or `text`) and the transcript in the note.
9. **Label:** a small "ডেমো: স্ক্রিপ্ট করা ট্রান্সক্রিপ্ট" (demo: scripted transcript) under the transcript line.

**Data & logic flow — example (v1).**
Hold 3 s → "শুনছি… বুঝছি…" → transcript "রহিমা আজ পাঁচশো দিয়েছে, সঞ্চয় পঞ্চাশ" → candidates: রহিমা খাতুন (স্বামী: করিম), রহিমা বেগম (স্বামী: জলিল) → picker → রহিমা বেগম (রহিমা খাতুন was already tapped earlier, and choosing her again would show the "আজ আগেই জমা হয়েছে" warning) → full ৫০০ ✓, savings ৫০ → Save → two queue items.

**Verification criteria.**
- All five scripted utterances run end to end, each showing the behaviour listed for it in 3.3.
- Nothing from voice enters the queue without pressing Save.
- With the network off, three clips wait and are transcribed after reconnecting.

---

## 5.3 Sync Screen, Status Lights, Counter and Sync Now (Feature #3)

**Objective.**
Make the offline queue visible and trustworthy: the officer always knows what is safe on the phone, what is on its way, what has arrived, and what needs the manager.

**Tools & where to set them up.**
- `src/features/sync/`; reusable `SyncLight` component (also used on tiles).

**Step-by-step procedure.**
1. **Sync light component** with four states and semantic style names you will theme later: `sync-saved` (hollow circle), `sync-syncing` (rotating arrows), `sync-synced` (check), `sync-conflict` (exclamation). Each always has a text label for accessibility: "ফোনে সংরক্ষিত", "পাঠানো হচ্ছে", "সার্ভারে জমা", "ম্যানেজার দেখবেন". A fifth, final display for resolved-and-discarded items: struck through, "বাতিল — ম্যানেজারের সিদ্ধান্ত".
2. **Unsynced counter** on the officer tab bar: count of `saved` + `syncing` + `conflict` items plus pending voice clips. Visible on every officer screen.
3. **Sync screen (`/officer/sync`):** network chip; last successful sync time; big **"এখনই পাঠান"** (Sync Now) button, disabled with a reason when offline; list of today's items grouped by state (conflicts first), each showing borrower, type, amount, recorded time, light; pending voice clips section; pending cash record section.
4. **Conflict row:** tapping it explains in one sentence: "শাপলা এই সপ্তাহে সালমার কিস্তি আগেই জমা দিয়েছেন। ম্যানেজার সিদ্ধান্ত নেবেন।" (শাপলা already recorded সালমা this week; the manager will decide.)
5. **Animations** are short and meaningful (spinner while syncing; a brief highlight when an item turns green) and respect the phone's reduced-motion setting.

**Data & logic flow.**
Queue changes → store update → tiles, counter and sync list re-render from the same queue data → no screen keeps its own copy.

**Verification criteria.**
- The counter always equals the number of non-final items (checked after every action in the scenario test, 8.1).
- Sync Now when offline does nothing and explains why.
- Every light is understandable without colour (labels/icons present).

---

## 5.4 Cash Match (Feature #5)

**Objective.**
The officer counts the day's cash and immediately sees whether it matches what was recorded, with a realistic denomination counter, fully working offline.

**Tools & where to set them up.**
- `src/features/cash/`; domain function for expected cash.

**Step-by-step procedure.**
1. **Expected cash (phone view):** sum of today's payments and savings deposits by রিনা, from her snapshot and her queue (excluding undone items).
2. **Counter:** rows for ৳১০০০, ৳৫০০, ৳২০০, ৳১০০, ৳৫০, ৳২০, ৳১০ with − / + buttons and a number field; one field "খুচরা" (coins and small notes) in Taka; running total.
3. **Result:** variance = counted − expected. Zero → "মিলেছে". Negative → "কম … টাকা" with today's entries listed for checking. Positive → "বেশি … টাকা" with a shortcut "একটি জমা যোগ করুন" (record a payment) that opens the grid.
4. **Unsynced warning:** if some of today's items are not yet `synced`: "৩টি এন্ট্রি এখনও পাঠানো হয়নি" (still allowed).
5. **Save:** creates a cash record in the phone's cash queue; after sync, the server side stores it with its own expected value computed from the server view; if the two differ (for example the held সালমা entry), the manager dashboard lists it as a cash gap to review.
6. **Demo helper:** a Director-only "fill counts to match" button for fast rehearsals (hidden from judges).

**Data & logic flow — example.**
Today's entries: রহিমা খাতুন ৫০০, রহিমা বেগম ৫০০ + ৫০ savings (voice), করিমা ৩০০, সালমা ৫০০ → expected ১,৮৫০ → counted ৳১০০০ × ১, ৳৫০০ × ১, ৳১০০ × ৩, ৳৫০ × ১ = ১,৮৫০ → "মিলেছে" → after sync, server expected = ১,৩৫০ (সালমা's ৫০০ is held in the conflict) → dashboard shows a cash gap of ৫০০ "দ্বন্দ্বের কারণে" (because of the conflict).

**Verification criteria.**
- Cash Match works completely offline.
- The example above produces exactly those numbers.
- After the conflict is resolved, the cash gap disappears or remains according to the decision (keep incoming → gap closes; keep committed → gap explained as "শাপলার জমা গৃহীত").

---

## 5.5 Visit Plan Review (Feature #4)

**Objective.**
Show the agentic Visit Plan as the officer will experience it: generated in clear steps, editable, and only used after approval.

**Tools & where to set them up.**
- `src/features/plan/`; plan variants from `visit-plans.json` (3.3).

**Step-by-step procedure.**
1. **Plan card on Today screen:** "আজকের পরিকল্পনা তৈরি করুন" when no plan exists.
2. **Generation animation (simulated, 2.5 s)** showing the four steps of the real LangGraph workflow, so judges see the architecture: "তথ্য সংগ্রহ" (gather context) → "পরিকল্পনা তৈরি" (plan) → "যাচাই" (validate) → "আপনার অনুমোদনের অপেক্ষায়" (waiting for your approval). Offline: the button explains that today's plan needs internet; the grid still works.
3. **Plan selection:** variant A normally; variant C if Disaster Mode is on for centre ০২; "পুনরায় তৈরি" (regenerate) alternates A and B.
4. **Review screen:** summary line; centres in order with meeting times; priority borrowers with action chips and one-line reasons; disaster centre highlighted.
5. **Editing (real):** reorder (drag or up/down buttons), change action from the four allowed values, remove an item, add a borrower from the centre list. **Rule enforced in the UI:** in a disaster centre only "খোঁজখবর নিন" (welfare check) can be chosen.
6. **Approve:** saves the final plan in the phone and the server side with an "অনুমোদিত, সকাল ৭:৪২" stamp; the plan stays visible offline; plan borrowers get a small marker on their grid tiles.
7. **Label:** "ডেমো: পূর্বলিখিত AI পরিকল্পনা" (demo: pre-written AI plan) on the review screen.

**Data & logic flow.**
Generate → animation → variant A → রিনা moves করিমা above আমেনা → approve → final plan stored with her edits listed → tiles marked.

**Verification criteria.**
- Approve, regenerate and reject all work; reject returns to the empty card.
- In Disaster Mode, the plan switches to variant C and no non-welfare action can be selected for centre ০২.

---

# Phase 6 — Borrower Screens

## 6.1 Digital Passbook and the QR Snapshot Technique (Feature #7)

**Objective.**
A Bangla passbook that shows the borrower's full, current record — including on a **judge's own phone** after scanning a QR code — even though there is no server to share data between devices.

**Tools & where to set them up.**
- `src/features/passbook/`; QR drawing library; domain functions for balances and week statuses.
- **URL hash snapshot:** the part of a web address after `#` is never sent to any server; it stays in the browser. The mockup uses it to carry a small summary of recent changes inside the QR code itself.

**Step-by-step procedure.**
1. **Passbook content (from the server view):** title "টাকার খবর পাসবই"; name, guardian, centre, member number; sample tag; summary (ঋণ, সার্ভিস চার্জ, মোট পরিশোধযোগ্য, মোট জমা, মোট বাকি, বকেয়া if any, সঞ্চয়); next due ("পরবর্তী কিস্তি: ৫০০ টাকা, ২৮ ডিসেম্বর, সোমবার"); history table (week, date, due, paid, status chip; corrections shown with the original struck through and "সংশোধিত"); collapsed savings history; footer with last updated time. Never shows phone number, risk band, flags or officer notes.
2. **Opening on the presenter's device:** officer or manager taps a borrower → "পাসবই দেখুন" → `/p/<token>` reads the live store.
3. **Opening on a judge's phone (the QR trick):**
   - The "QR দেখান" button builds a URL: `/p/<token>#s=<snapshot>`.
   - The snapshot is a short encoded string containing: a version number, the borrower id, the snapshot time, and the list of server-side events for that borrower **added since the fixtures** (live payments, corrections), each as week number, type letter and amount. Typically under 100 characters.
   - On the judge's phone, the app loads the same fixtures (so it has the 12-week history), applies the snapshot events on top, and shows the passbook with a line "স্ন্যাপশট: ২১ ডিসেম্বর, সকাল ৯:৪০" (snapshot time).
   - Result: the judge sees today's ৩০০ payment that was just recorded on stage, with no server.
4. **Short-code lookup (`/p`, Tier 2):** code `TK4821` + last 4 phone digits (from fixtures) → opens the passbook; wrong combinations show a polite error; a note explains that in the real product the QR carries an unguessable link and short codes need a second check (privacy design from master blueprint 10.1).
5. **Formatting:** all digits Bangla; base text size larger than other screens (your theme decides how much); simple layout for small, old phones.

**Data & logic flow.**
করিমা pays ৩০০ live → synced → presenter opens করিমা's passbook → QR shows `…/p/K7Q2…#s=v1.b-01-03.0940.14S300` (illustrative: version, borrower, time, week 14 short 300) → judge scans → fixtures + snapshot → passbook shows week ১৪ "আংশিক ৩০০".

**Verification criteria.**
- A QR scanned by a different phone (not logged in, private window) shows the live payment.
- Opening `/p/<token>` without a hash shows the fixture-only passbook (correct, just without today's live changes).
- Passbook figures equal the manager dashboard figures for the same borrower on the presenter's device.

---

## 6.2 Printable Passbook Slip (Feature #8)

**Objective.**
A one-page printable summary for borrowers without smartphones, produced entirely by the browser.

**Tools & where to set them up.**
- Route `/p/:token/print`; print-only styles (`@media print`); the browser's print dialog ("Save as PDF" also works).

**Step-by-step procedure.**
1. Layout designed for half an A4 page, black and white, status shown with symbols (✓ ◐ ✕) rather than colours, no backgrounds.
2. Content: name, guardian, member number, centre; summary figures; last 8 weeks; next due date and amount (large); QR code (with the snapshot hash, so the paper slip shows the same live state); passbook code; printed date (demo clock); "নমুনা ডেটা — sample data".
3. "প্রিন্ট করুন" button on the passbook (presenter devices) opens the print route and the print dialog.
4. Self-hosted fonts ensure Bangla prints correctly.

**Data & logic flow.**
Passbook → Print → print route renders the same derived data → print dialog → paper or PDF.

**Verification criteria.**
- Print preview fits on one page with correct Bangla shaping.
- The printed QR opens the passbook on another phone.

---

## 6.3 Simulated Phone: Receipts, Reminders with Audio, and SMS Balance Check (Features #9, #10, #11)

**Objective.**
Show how a borrower with a button phone experiences TakarKhobor: instant receipts, reminders (text and voice), and checking her own balance by SMS.

**Tools & where to set them up.**
- `/sim/phone` (a feature-phone style screen with a borrower selector), plus the manager's message log (7.1).
- Message templates in `src/domain/messages` (the same Bangla templates as master blueprint 10.3, 10.4 and 14.3).
- **Audio:** two short pre-recorded clips in `public/audio/`: a reminder for আমেনা and a flood-support message for জোহরা.

**Step-by-step procedure.**
1. **Receipts (Tier 1):** written by the sync simulator (4.3 step 5) using `RCPT_FULL`, `RCPT_PARTIAL`, `RCPT_WITH_SAVINGS`, and `RCPT_CORRECTED` (after conflict decisions or corrections). Each message: borrower, time, text, related entry, label "সিমুলেটেড — আসল SMS পাঠানো হয়নি". Borrowers without a phone get a log row marked "ফোন নেই — স্লিপ দিন" (no phone — give a slip).
2. **Phone screen:** choose a borrower (default করিমা) → inbox list (newest first) → open a message → full text. Feature-phone look (small screen frame, keypad) is a styling choice for you; technically it is a list and a detail view.
3. **Reminders (Tier 2):** Director "পরের দিনের রিমাইন্ডার" (or a manager button) jumps logic to "tomorrow" and creates messages for borrowers due tomorrow using `REMIND_DUE`, or in Disaster Mode `DISASTER_SUPPORT` / `DISASTER_PAUSE` (only if a pause was approved). Duplicates are prevented by checking borrower + template + target date.
4. **Voice messages:** borrowers whose preference is voice get a "voice" message row showing a play button. For আমেনা and জোহরা, the play button plays the recorded clip. For others, the row shows the text and "নমুনা অডিও শুধু ২ জনের জন্য" (sample audio only for 2 people).
5. **Audio source and labelling — choose one:**
   - **Recommended before 11 Dec:** a team member records the two messages in their own voice. Label: "নমুনা অডিও — মানুষের কণ্ঠে রেকর্ড; চূড়ান্ত পণ্যে AI voice" (sample audio recorded by a person; AI voice in the final product). No AI involved, nothing to question.
   - **Alternative:** generate the two clips with an AI text-to-speech tool outside the repository and commit only the audio files. Then label every player "AI voice — demo" and list the tool in the README (rule 7.2).
6. **Balance check (Tier 2):** on the phone screen, a "send SMS" box; choose the sender number (the borrower's own, or "অচেনা নম্বর" — unknown number). The text is normalised (Bangla digits to ASCII, upper-case, spaces collapsed) and matched against the pattern "optional TK prefix, then 4 digits". Correct code + matching number → `BALANCE_REPLY` with remaining balance, next due and savings from the server view. Code from a different number → privacy reply. No code → usage help. Both messages are added to the log.

**Data & logic flow — example.**
Sync appends করিমা's ৩০০ → receipt "করিমা, আজ ৩০০ টাকা জমা হয়েছে। এই কিস্তির বাকি: ২০০ টাকা। (নমুনা বার্তা)" → phone screen inbox shows it → presenter types "TK ৪৮২১" from করিমা's number → reply "TK4821: মোট বাকি ১৪,৫০০ টাকা। পরবর্তী কিস্তি ৫০০ + বকেয়া ২০০ টাকা, ২৮ ডিসেম্বর। সঞ্চয়: ১,২৪০ টাকা। (নমুনা বার্তা)" (figures from derived data).

**Verification criteria.**
- One receipt per synced payment; none for missed markers or held conflicts.
- Reminders cannot be created twice for the same day.
- Every audio player shows its label; the README matches the chosen audio option.
- Balance replies equal the passbook figures.

---

# Phase 7 — Branch Manager Screens

## 7.1 Dashboard and Simulated Message Log (Feature #15, part of #9)

**Objective.**
A manager dashboard whose numbers **move live** when the officer syncs, which is the clearest proof that the screens are connected to one shared source of truth.

**Tools & where to set them up.**
- `src/features/dashboard/`, `src/features/messages/`; chart library; KPI functions in `src/domain/kpi` (definitions from master blueprint 12.2).

**Step-by-step procedure.**
1. **KPIs (all derived from the server view):**

| KPI | Definition in the mockup |
|---|---|
| এই সপ্তাহের আদায় | Taka collected this week ÷ Taka due this week (all 4 centres), whole percent |
| ক্রমপুঞ্জিত আদায়ের হার | Paid to date ÷ due to date, across all loans |
| প্রত্যাশিত বনাম আদায় | Two Taka figures for this week |
| বকেয়া | Total arrears and number of borrowers with arrears |
| সহায়তা প্রয়োজন | Count of `support` (and `watch`) in the risk list (fixture or disaster variant) |
| খোলা বিষয় | Open conflicts + open Entry Guard flags + open cash gaps |
| দুর্যোগ মোড | Centres in Disaster Mode |

2. **Layout:** four headline numbers (each links to its screen); arrears by centre (bar per centre, disaster centres marked); weekly collection rate for the last 12 weeks (line, from fixture history plus this week live); cash gaps list; latest brief card (7.4). Chart colours come from your theme's semantic names.
3. **Live behaviour:** because the dashboard reads the server view, recording offline changes nothing; syncing moves "this week's collection" up immediately. Point this out in the demo.
4. **Message log (`/manager/messages`):** all simulated messages (receipts, reminders, voice, balance replies, inbound SMS) newest first; filters by centre, borrower, type; play buttons for the two audio clips; the label "সিমুলেটেড SMS লগ — আসল SMS পাঠানো হয়নি" at the top.

**Data & logic flow.**
Before sync: this week's collection at centres ০১/০২ is ০% (they meet today), so the branch figure shows only ০৩/০৪ → sync of 3 payments → figure rises → arrears bar for ০১ changes.

**Verification criteria.**
- Each KPI matches a hand calculation for a small set of known entries (unit tests on the KPI functions).
- The dashboard does not change while the officer is offline and changes right after sync.

---

## 7.2 Risk Radar (Feature #12)

**Objective.**
Show the explainable early-warning list exactly as the real one will look, with honest labelling that the scores are pre-written examples until the model is trained in the build window.

**Tools & where to set them up.**
- `src/features/risk/`; `risk-scores.json`, `risk-scores-disaster.json`, `risk-benchmark.json` (3.3).
- **No scoring formula in the mockup** (a formula with made-up weights would be an "ML implementation" before 11 Dec and would also be dishonest).

**Step-by-step procedure.**
1. **Header:** title "আগাম ঝুঁকি তালিকা" with the tag "নমুনা ডেটা — sample data"; a note "ডেমো: পূর্বলিখিত স্কোর; আসল মডেল ১১ ডিসেম্বরের পর" (demo: pre-written scores; the real model after 11 Dec).
2. **Benchmark strip:** model vs baseline ("গত ২ কিস্তির ১টি বকেয়া" rule) for precision@10 and early-warning weeks, each value marked "উদাহরণ" (example).
3. **List:** sorted by probability; each row shows name, centre, a 0–100 bar (not a scary percentage), band chip (`support` "সহায়তা প্রয়োজন", `watch` "নজরে রাখুন"), up to two Bangla reasons, current arrears (live, from the server view), last payment date (live).
4. **Filters:** centre, band, "দুর্যোগ এলাকা" (disaster area).
5. **"কেন?" (why) expander per row:** the seven feature contributions from the fixture as a simple horizontal bar list, with plain labels ("বকেয়া কিস্তি", "দেরিতে জমা", "আংশিক জমা", "জমার প্রবণতা", "সদস্যপদের সময়", "ঋণের আকার", "কেন্দ্রের অবস্থা"), showing judges that the reason comes from the model's own arithmetic.
6. **Disaster Mode:** for centre ০২ borrowers, values switch to the disaster-adjusted fixture with the note "বন্যার সময়ের বকেয়া গণনা থেকে বাদ".
7. **Supportive wording only:** never "defaulter".
8. **Optional live touch:** if the officer records আমেনা as missed today, show a small "নতুন তথ্য এসেছে — স্কোর রাতে হালনাগাদ হবে" (new data arrived — score updates tonight) note on her row instead of changing the score. This is honest about what the mockup can do and matches how a real nightly refresh could work.

**Data & logic flow.**
Open Risk Radar → `DemoRepo` returns the fixture list (or disaster variant per centre) → joined with live arrears from the server view → rendered.

**Verification criteria.**
- Every visible metric value has the "example" label.
- Every reason shown is true for that borrower's history (second-person check, 3.3).
- Turning Disaster Mode on changes only centre ০২ rows.

---

## 7.3 Entry Guard Review and Conflict Resolution (Features #13, #14, #18)

**Objective.**
Show the manager's "check and decide" work: reviewing flagged entries and resolving the two-officer conflict, with real append-only corrections that update every screen.

**Tools & where to set them up.**
- `src/features/guard/`, `src/features/conflicts/`; one screen with two tabs is fine.
- Domain functions: correction (full reversal + optional replacement), conflict resolution.

**Step-by-step procedure — Entry Guard tab.**
1. **Flag sources:**
   - **Rules layer (live, real logic):** flags written by the sync simulator for typo patterns, unassigned officer and off-day entries (4.3). The fixture's ফাতেমা typo week (৩০ instead of ৩০০) is pre-flagged at startup by running the same typo rule over the fixture history.
   - **Model layer (pre-written):** শাপলা's night burst and drift note, revealed at startup or by the Director ("রাতের এন্ট্রি দেখান").
2. **Row content:** entry (borrower, week, amount, officer, recorded time), layer chip ("নিয়ম" / "মডেল — ডেমো"), Bangla reason.
3. **Actions:**
   - "ঠিক আছে" (dismiss) → flag status dismissed.
   - "সংশোধন করুন" (correct) → dialog prefilled for typo patterns ("৩০ → ৩০০?") with a required note → appends a **reversal event** (`correction_offset`, minus the wrong amount, parent = wrong entry) and a **new correct event** → flag status corrected → `RCPT_CORRECTED` message for the borrower.
4. Model flags for the same officer are grouped into one card ("শাপলা — ২৪টি এন্ট্রি, রাত ১১:৪০").

**Step-by-step procedure — Conflicts tab.**
1. **List** of open conflicts; the pre-planted সালমা case appears after রিনা's sync (Path 1) or after the Director's Path 2.
2. **Side-by-side card:** committed (শাপলা, ৫০০, 7:15) vs incoming (রিনা, amount, time, source); context: সালমা's last 6 weeks, both officers' cash records for today if any.
3. **Three decisions (with required note for the last two):**
   - "আগেরটি রাখুন" (keep committed) → conflict resolved; রিনা's queue item shows the struck-through "বাতিল" display on her phone after the next sync refresh.
   - "পরেরটি নিন" (accept incoming) → append reversal of শাপলা's event + append রিনা's entry → corrected receipt → her item turns green.
   - "দুটোই রাখুন" (keep both) → append রিনা's entry as an additional payment, with a confirm dialog explaining the borrower paid twice.
4. **Reflection on the phone:** the officer's red light changes at the next sync refresh (immediately if online, since the simulator refreshes the snapshot every cycle).

**Data & logic flow — tamper-proof history.**
ফাতেমা week 9: original ৩০ (kept) → reversal −৩০ → new ৩০০. The passbook history shows ৩০ with a strike-through line, then ৩০০ marked "সংশোধিত", the totals use the sum (৩০ − ৩০ + ৩০০ = ৩০০), and nothing was deleted. Judges asking "can the manager just edit it?" are shown that the answer is no, by design.

**Verification criteria.**
- After every correction or resolution, passbook, dashboard and cash gap all update consistently.
- No action anywhere removes or edits an existing ledger event (checked in the scenario test).
- Resolving the same conflict twice is impossible (button disabled, "আগেই সমাধান হয়েছে").

---

## 7.4 Weekly Brief, Disaster Mode and CSV Export (Features #16, #17, #15)

**Objective.**
Complete the manager's toolkit: a readable weekly summary with guaranteed-correct numbers, the Disaster Mode switch that changes the whole system's tone, and a real downloadable report.

**Tools & where to set them up.**
- `src/features/brief/`, `src/features/disaster/`, `src/features/reports/`.
- Brief templates (3.3), KPI functions (7.1), the Bangla digit helpers, the browser's file download mechanism (a generated file offered for download, no server).

**Step-by-step procedure — weekly brief (#16).**
1. "সাপ্তাহিক সারাংশ তৈরি করুন" → simulated generation (2 s, steps "সংখ্যা হিসাব" → "লেখা" → "সংখ্যা যাচাই").
2. The text uses the pre-written sentence shapes with **numbers filled from last week's KPIs computed live** (from the server view), so the numbers are always correct. Badge: "সংখ্যা যাচাইকৃত ✓". Label: "ডেমো: AI লেখার নমুনা" (demo: sample of AI writing).
3. **Optional verifier demonstration (Tier 2):** a "ভুল খসড়া দেখান" (show a wrong draft) button loads the deliberately wrong draft from fixtures; a real, deterministic digit check (convert Bangla digits to ASCII, compare every number with the KPI values listed for its sentence) highlights the wrong number in red and switches to the template version. This digit check is plain frontend logic, not AI, and it previews the real verifier (master blueprint 14.1).

**Step-by-step procedure — Disaster Mode (#17).**
1. **Screen:** list of the 4 centres with a switch each (manual) and the button "সিমুলেটেড বন্যা সতর্কতা" (reads `disaster-feed.json`: Jamuna at Sirajganj 45 cm above danger level → centre ০২), labelled "সিমুলেটেড সতর্কতা".
2. **Turning on** appends a disaster event for the centre. Effects, all driven by one helper "is this centre in disaster today?":
   - banners on manager and officer screens for that centre;
   - Risk Radar uses disaster-adjusted values for its borrowers (7.2);
   - Visit Plan switches to variant C with welfare checks only (5.5);
   - reminders for that centre use `DISASTER_SUPPORT`, or `DISASTER_PAUSE` where a pause is approved (6.3);
   - the off-day rule is skipped for that centre (7.3).
3. **Payment pauses:** the screen lists the centre's borrowers with a suggested pause (2 weeks; 4 for `support` band). The manager selects and approves → pause records appended → passbooks show the paused weeks as "বিরতি" and the moved next due date (domain logic moves paused weeks' dues to the end, master blueprint 4.3).
4. **Turning off** ends the event; all effects stop.

**Step-by-step procedure — CSV export (#15).**
1. Month picker (default December 2026).
2. Build the rows in the browser from the server view, with the columns from master blueprint 12.3 (`is_sample` always true).
3. Follow the CSV standard: CRLF line endings, quotes around fields containing commas, quotes or line breaks, doubled inner quotes; numbers as plain ASCII digits so Excel can add them; text cells starting with `=`, `+`, `-` or `@` prefixed with a single quote (formula-injection protection).
4. Start the file with the UTF-8 byte order mark so Excel shows Bangla correctly.
5. Offer it as a download named `takarkhobor_sirajganj_2026-12_sample.csv`.

**Data & logic flow — Disaster Mode example.**
Flood warning → centre ০২ event → নাসরিন: `support` → `watch` with flood note → manager approves 4-week pause for নাসরিন → "পরের দিনের রিমাইন্ডার" → জোহরা gets `DISASTER_SUPPORT` (voice clip plays), নাসরিন gets `DISASTER_PAUSE` with her new date → রিনা's next-morning plan = variant C.

**Verification criteria.**
- The brief's numbers always equal the dashboard's last-week figures, including after live entries.
- The CSV opens in Excel and LibreOffice with readable Bangla and summable numbers; a test name with a comma and a quote survives.
- Disaster Mode on/off changes exactly the listed behaviours and nothing else.

---

# Phase 8 — Testing, Compliance Audit, Video and Handover

## 8.1 Scenario Walkthrough Tests

**Objective.**
Prove the mockup's story works end to end, every time, on the deployed link and on real phones.

**Tools & where to set them up.**
- **Vitest** unit tests for `src/domain/` (schedule maths, allocation, arrears, cash match, typo rule, templates, Bangla formatting, CSV escaping).
- A written **scenario checklist** in `docs/mockup-test.md`, run by a person on the deployed site (automated browser tests are optional for the mockup).

**Step-by-step procedure.**
1. **Unit tests (minimum set):** instalment and final instalment for 3 loan sizes; arrears for each story borrower; oldest-first allocation with a catch-up payment; correction totals; cash-match example from 5.4; typo rule on ৩০/৩০০ and ৫০০০/৫০০; digit conversion and lakh grouping; CSV escaping of a comma and a quote.
2. **Scenario checklist (each step has an expected result):**

| # | Step | Expected |
|---|---|---|
| S1 | Open `/` on a phone, private window | Banner, three persona buttons |
| S2 | Officer → centre ০১, aeroplane mode on | Chip "অফলাইন" |
| S3 | Tap রহিমা খাতুন, long-press করিমা → ৩০০, swipe আমেনা, tap সালমা | 4 grey lights, counter ৪; manager dashboard unchanged |
| S4 | Voice v1 offline | Clip pending, counter ৫ |
| S5 | Aeroplane mode off | Blue then green for 3; সালমা red; v1 transcribed; picker for রহিমা |
| S6 | Pick রহিমা বেগম, confirm v1 | New green entries (payment + savings) |
| S7 | Manager → messages | Receipts for রহিমা খাতুন, রহিমা বেগম (with savings), করিমা; none for আমেনা or সালমা |
| S8 | Passbook করিমা → QR → scan with a second phone | Shows ৩০০ partial today |
| S9 | Manager → conflicts → accept incoming | Reversal + entry; সালমা green on officer phone; corrected receipt |
| S10 | Guard → correct ফাতেমা ৩০ → ৩০০ | History shows correction; totals right |
| S11 | Risk Radar → why for আমেনা | Reasons + contributions; example labels |
| S12 | Director → flood warning | Banners, নাসরিন band change, plan variant C |
| S13 | Approve pause, reminders | Disaster messages; জোহরা audio plays with label |
| S14 | Cash Match at 6 PM | Matches or shows the conflict-related gap explained |
| S15 | Brief → generate | Numbers equal dashboard; verified badge |
| S16 | CSV → open in Excel | Bangla readable |
| S17 | Reload | Everything back to the start state |

3. Run the checklist on: Android Chrome, iPhone Safari, desktop Chrome. Note any failure with a screenshot.

**Data & logic flow.**
Unit tests run in every Cloudflare build (2.4); the scenario checklist is run by hand after the final deploy and before recording the video.

**Verification criteria.**
- All unit tests pass in the build.
- S1–S17 pass on all three browsers (Tier 2 steps may be marked "not in this submission" if hidden).

---

## 8.2 Rule 5.3 Audit and the README Mockup Section

**Objective.**
Submit a repository that a rule-checking reviewer cannot fault, with a README that explains exactly what the mockup is.

**Tools & where to set them up.**
- The pre-submission checklist from 2.2; `README.md`.

**Step-by-step procedure.**
1. **Audit (by a member who did not write the code):**
   - Repository created on/after 25 Nov 2026; public; MIT licence present.
   - Only `apps/web`, `docs/`, root files. No `functions/`, no server folders, no `.py` files, no SQL.
   - Text search finds none of: network APIs, storage APIs, speech APIs, AI SDK names, API keys.
   - `package.json` has no HTTP client, AI, database or persistence libraries.
   - Lint passes with the compliance rules on.
   - Every screen with sample data shows the tag; every pre-written AI output carries its "ডেমো" label; audio carries its label.
2. **README mockup section:**
   - What the mockup is: "A static, frontend-only mockup. All data is synthetic and lives in browser memory; it resets on reload. There is no server, database or AI in this submission."
   - The real-vs-scripted table from 1.1 (short version).
   - How to try the core flow in 2 minutes (S2–S8 in plain words), including "turn on aeroplane mode".
   - Planned AI tools and APIs for the build phase (rule 3.2 requires listing them): Groq (gpt-oss-120b/20b, Whisper), Google Gemini (fallback text and TTS), OpenRouter/Mistral (fallback), Edge neural Bangla voice, scikit-learn, LangChain.js, LangGraph.js.
   - AI tools used to build the mockup or its data (if any), and how the audio clips were made.
   - Team, licence, link to `docs/`.
3. Sign off in `docs/decisions.md` with date and time.

**Data & logic flow.**
Final commit → audit → fixes → final deploy → links checked in a private window → submit.

**Verification criteria.**
- Audit checklist fully ticked and signed.
- README's "try it" steps work for someone outside the team.

---

## 8.3 Recording the 3-Minute Round 1 Video with the Mockup

**Objective.**
A video that follows the rulebook's time plan and shows the mockup's strongest moments without wasting seconds.

**Tools & where to set them up.**
- Phone screen recording (Android's built-in recorder or a mirroring tool on a laptop) for officer scenes; laptop screen recording for manager scenes; the Director panel to control events off-camera.
- The Director's Speed setting on "Normal" (fast mode looks fake on video).

**Step-by-step procedure — mapped to rulebook 3.3.**

| Time | Required section | Mockup content |
|---|---|---|
| 0:00–0:30 | Team, product name, main problem | Team intro; paper passbook vs app home; one line on paper-based collection |
| 0:30–2:25 | How it works, architecture, technology | (1) Aeroplane mode → 4 entries → reconnect → lights green (≈40 s). (2) Voice v1 with the রহিমা picker (≈20 s). (3) Receipt in the phone inbox and the passbook (≈15 s). (4) Manager: dashboard moved, conflict resolved (≈20 s). (5) Risk Radar with reasons and "why" (≈15 s). (6) One architecture slide: PWA + IndexedDB → Express on Render → Neon Postgres; Groq Whisper/LLM with validation; offline-trained explainable model (≈5 s) |
| 2:25–2:45 | SDG target | SDG 1.4 exact target number; the four measurable KPIs; Disaster Mode clip (3 s) as an example of protecting the vulnerable |
| 2:45–3:00 | Future plan | Pilot with one NGO branch, SaaS per active borrower, roadmap items |

Narration should say once, clearly: "This is a frontend mockup with sample data; the AI and server are built in the build phase as shown in our architecture." That honesty protects the team and fits the rules.

If any AI-generated image or video segment is used in the video, it must carry a visible label (rule 7.2).

**Data & logic flow.**
Director reset → record officer phone segment → record manager segment → edit to 3:00 → upload as public or unlisted → link checked logged out.

**Verification criteria.**
- Final video length ≤ 3:00 on YouTube.
- Every section starts within ±5 seconds of its planned time.
- No scripted step fails on camera (re-record rather than cut around a failure).

---

## 8.4 Handover to the Build Window: What Stays, What Is Replaced

**Objective.**
On 11 Dec at 12:00 PM, turn the mockup into the real app's frontend in a few hours instead of rebuilding it.

**Tools & where to set them up.**
- The Repo seam (1.3); the master blueprint's Phases 6, 7 and 9–14.

**Step-by-step procedure.**

| Part | After 11 Dec | Notes |
|---|---|---|
| Screens and components (`features/`, `components/`) | **Kept** | Only their data hooks change source |
| Repo interface (`data/`) | **Kept** | Methods may be added (e.g. bootstrap) |
| `DemoRepo` | **Replaced** by `LiveRepo` | Reads/writes IndexedDB and calls the real API (master blueprint 7.2, 7.4) |
| Domain logic (`domain/`) | **Moved** to `packages/shared` | Used by both web and API, so balances agree everywhere |
| Fixtures and scripts (`mock/`) | **Kept for tests only** or removed | Real seed data comes from the generator (master blueprint Phase 5) |
| Sync simulator, network simulator | **Removed** | The real sync worker is built fresh (7.3) |
| Demo clock | **Kept as an option** | Real clock by default; demo clock behind a demo flag for Demo Day rehearsals |
| Director panel | **Kept, reduced** | Becomes the Demo Day helper (reset demo, simulated flood feed, reminders) |
| Compliance lint rules | **Relaxed** in one clearly named commit | Allow network and IndexedDB; keep the features-may-not-import-mock rule |
| Labels | **Kept** | Sample-data and simulated-message labels remain required |

**Step-by-step procedure (first afternoon of the build window).**
1. Commit "Build window opens: relax mockup lint rules".
2. Create `packages/shared`; move `domain/` into it; fix imports.
3. Implement `LiveRepo` method by method as backend endpoints become available; switch screens one at a time by a single configuration flag (demo source vs live source), so the demo keeps working throughout the build.
4. Keep the scenario checklist (8.1) and re-run it against the live source at the end of each build day.

**Data & logic flow.**
Screens → Repo interface → (flag) → `DemoRepo` (in-memory fixtures) or `LiveRepo` (IndexedDB + Render API + Neon).

**Verification criteria.**
- By the end of build day 1, at least the centre grid runs on `LiveRepo` with real seed data.
- At no point during the build window does the public link stop working (it falls back to the demo source if needed).

---

# Appendix — Mockup Quick Reference

**Demo moment:** Monday 21 December 2026, 7:30 AM, Asia/Dhaka. Centres ০১ (8:00) and ০২ (10:30) meet today.

**People:** officer রিনা (centres ০১, ০২ — interactive phone), officer শাপলা (০৩, ০৪ — Director-driven), one branch manager.

**Story borrowers:** রহিমা খাতুন and রহিমা বেগম (disambiguation), করিমা (partial ৩০০), আমেনা (support band, missed), সালমা (conflict), ফাতেমা (typo ৩০ → ৩০০), জোহরা (flood support audio), নাসরিন (risk drops in Disaster Mode).

**Pattern letters:** P paid, L late, S short, M missed, C catch-up, T typo.

**Voice script ids:** v1 রহিমা ৫০০ + সঞ্চয় ৫০ · v2 করিমা ৩০০ বাকি ২০০ · v3 আমেনা আসেনি, ফাতেমা পুরো · v4 জোহরা "পুরো" ৩০০ · v5 "Nasrin 200 dise".

**Plan variants:** A normal · B regenerate · C disaster.

**Labels (exact text):** "নমুনা ডেটা — sample data" · "সিমুলেটেড — আসল SMS পাঠানো হয়নি" · "ডেমো: স্ক্রিপ্ট করা ট্রান্সক্রিপ্ট" · "ডেমো: পূর্বলিখিত AI পরিকল্পনা" · "ডেমো: AI লেখার নমুনা" · "উদাহরণ" on example metrics · "সিমুলেটেড সতর্কতা" · audio label per 6.3.

**Never in the mockup before 11 Dec 12:00 PM:** network calls, browser storage, microphone or speech APIs, AI SDKs, scoring formulas, server functions, data-generator scripts.
