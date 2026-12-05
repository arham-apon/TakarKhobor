<div align="center">

# TakarKhobor · টাকার খবর

**your money's news, on time**

An offline-first, Bangla-first microfinance collection app for field officers, borrowers and branch managers —
with explainable AI that warns early, checks every entry, plans the officer's day and proposes fair instalment relief.

[**Live demo → takarkhobor.vercel.app**](https://takarkhobor.vercel.app/) &nbsp;·&nbsp;
[**Source → github.com/arham-apon/TakarKhobor**](https://github.com/arham-apon/TakarKhobor)

`React 19` · `Vite 8` · `Zustand` · `Tailwind CSS 4` · `i18next (Bangla + English)` · `Vitest` · `MIT`

Team SSSP · Aethermind 2026 · Rulebook Track 2.4 — Fintech and Financial Inclusion · UN SDG Target 8.10

</div>

---

> **Round 1 status — frontend-only demo.**
> Everything you see runs in the browser. All data is **synthetic sample data held in memory** and resets on
> reload. There is **no server, no database and no live AI** in this submission: voice transcripts, risk
> scores, visit plans and briefs are pre-written, clearly labelled scripts that show how the real system
> will behave. The planned production stack is described in [Planned production architecture](#planned-production-architecture).

---

## Table of contents

1. [The problem](#the-problem)
2. [The solution](#the-solution)
3. [Who uses it](#who-uses-it)
4. [Feature list (21 features)](#feature-list-21-features)
5. [AI and ML — and why it is not a wrapper](#ai-and-ml--and-why-it-is-not-a-wrapper)
6. [Quick start](#quick-start)
7. [A 3-minute guided tour](#a-3-minute-guided-tour)
8. [The Demo Director (presenter panel)](#the-demo-director-presenter-panel)
9. [Screens and routes](#screens-and-routes)
10. [Language: Bangla and English](#language-bangla-and-english)
11. [Sample data](#sample-data)
12. [Loan product and money rules](#loan-product-and-money-rules)
13. [What is real logic vs. scripted](#what-is-real-logic-vs-scripted)
14. [Architecture of the demo](#architecture-of-the-demo)
15. [Project structure](#project-structure)
16. [Scripts, testing and linting](#scripts-testing-and-linting)
17. [Rulebook guardrails (rule 5.3)](#rulebook-guardrails-rule-53)
18. [Deployment](#deployment)
19. [Planned production architecture](#planned-production-architecture)
20. [Impact: SDG 8.10, KPIs and roadmap](#impact-sdg-810-kpis-and-roadmap)
21. [Business model](#business-model)
22. [AI tools disclosure (rule 7.2)](#ai-tools-disclosure-rule-72)
23. [Team](#team)
24. [Troubleshooting](#troubleshooting)
25. [License](#license)

---

## The problem

In rural Bangladesh, field officers collect weekly loan instalments (*kisti*) in villages with weak or no
mobile internet. Small NGOs and microfinance groups still record payments **by hand** in paper passbooks
and registers. That causes:

- **Manual math errors** — a "300" written into a "500" box is where disputes start.
- **Long queues** — borrowers wait while the officer writes every passbook (*“লম্বা সিরিয়াল”, “long queue”* — from our early survey).
- **No proof for the borrower** — if the record is wrong, she has nothing independent to show.
- **Late warnings** — nobody notices a struggling borrower until she has already missed several weeks.
- **Hours of night-time cash matching** for branch managers.

Context we designed around:

| Fact | Source |
|---|---|
| Non-performing loans ≈ **8.5%** of Bangladesh's microfinance portfolio (June 2025) | MRA via AFI (2025) |
| **731 MFIs**, 25,000+ branches, 40M+ members | MRA annual statistics, June 2023 |
| 5 of 7 people in our early survey had seen a mistake in a payment record | Our early survey (n = 7, not a national statistic) |
| 4 of 7 said mobile network is sometimes or often weak | Our early survey |
| 4 of 7 trust digital records when they also get a paper copy | Our early survey |

## The solution

TakarKhobor is an **offline-first mobile web app** for field officers, paired with a **Bangla SMS / QR
passbook** for borrowers and an **AI risk dashboard** for branch managers.

```
 ① Officer's phone          ② Branch server            ③ Borrower                  ④ Manager
 Tap or speak Bangla   →    Auto-sync with unique  →   Bangla SMS receipt,    →    Early-risk radar &
 — works with zero          IDs into an append-only    voice reminder and          Kisti Sahayak relief
 network                    audit log                  QR passbook                 proposals
```

- **Solves network drops and typos** — an offline queue that syncs safely; Entry Guard flags 10× typos and collisions before they are committed.
- **Solves missing proof and queues** — instant Bangla SMS receipts, feature-phone balance codes and QR passbooks.
- **Solves late distress detection** — explainable ML flags repayment dips weeks early and proposes 1–2 week pauses, always with staff approval.

## Who uses it

| Persona | In the demo | What they do |
|---|---|---|
| **Field officer** | Rina Akter (centres 01 and 02) | Collects kisti offline, by tap or Bangla voice; follows the AI visit plan; matches cash at day end |
| **Second officer** | Shapla Begum (centres 03 and 04) | Used to create a real offline *conflict* with Rina |
| **Branch manager** | Abdul Hai | Watches the dashboard, risk radar, entry guard, conflicts, weekly brief, disaster mode, Kisti Sahayak |
| **Borrower (member)** | e.g. Rahima, Korima, Sufia | Opens her passbook with a short code or QR, prints a slip, checks balance by SMS from any phone |

## Feature list (21 features)

🧠 = uses AI or ML. Every feature below can be seen in the demo.

### Field officer app

| # | Feature | AI | Where to see it |
|---|---|---|---|
| 1 | **One-tap collection** — tap = paid in full, **Partial** = keypad for part-payment, **Missed** button | — | `/officer` → open a centre |
| 2 | **Bangla voice & text entry** — speak *“রহিমা আজ পাঁচশো দিয়েছে, সঞ্চয় পঞ্চাশ”*; our code checks the name, the amount against the schedule and asks *which Rahima* when two match | 🧠 Gen AI + own validation | Centre screen → **Speak** |
| 3 | **Works fully offline, with sync lights** — grey *saved on phone* → blue *sending* → green *on server* → red *manager will review*; unsent counter on the tab bar | — | Director → Offline, record, then Online |
| 4 | **Smart Visit Plan** — an agent gathers dues, risk and disaster status, drafts the day's order and actions, validates it, and waits for the officer's approval | 🧠 Agentic AI | `/officer/plan` |
| 5 | **End-of-day Cash Match** — counted notes vs. recorded collections, shows any gap | — | `/officer/cash` |
| 6 | **Simple savings deposit** — weekly savings recorded in the same tap flow (Tk 50 in the sample data) | — | Collection toasts, passbook savings line |

### Borrower side

| # | Feature | AI | Where to see it |
|---|---|---|---|
| 7 | **Bangla digital passbook** — loan, full schedule, payments, savings, next due; opened with a short code or QR, no login, no app | — | `/p` → e.g. `TK4821` |
| 8 | **Printable passbook slip** — one page for borrowers without smartphones | — | Passbook → **Print** |
| 9 | **Instant receipt SMS** — sent when a payment syncs (simulated, labelled) | — | `/manager/messages` |
| 10 | **Due-date reminder** — SMS, plus a Bangla voice call for borrowers who don't read | 🧠 AI voice (TTS) | Message log |
| 11 | **Balance check by SMS** — text `TK 4821` from any button phone, get balance and next due date | — | `/sim/phone` |

### Branch manager

| # | Feature | AI | Where to see it |
|---|---|---|---|
| 12 | **Early-Risk Radar** — who may fall behind, with plain reasons and a per-factor “why?” breakdown; the UI says *needs support*, never *defaulter* | 🧠 ML model | `/manager/risk` → **Why?** |
| 13 | **Entry Guard** — rules catch duplicates and 10× / one-tenth typos; a model layer catches drift. Fixes are a reversal + correction, never a delete | 🧠 Rules + ML | `/manager/guard` → **Correct** |
| 14 | **Conflict review** — two officers, same borrower, same week, both offline: the app never guesses, the manager decides | — | `/manager/conflicts` |
| 15 | **Branch dashboard + monthly CSV** — collection rate, arrears by centre, cash gaps, re-plan budget; CSV for head office / MRA | — | `/manager`, `/manager/reports` |
| 16 | **Weekly brief (written in Bangla)** — our code computes every number, the model only writes sentences, and a verifier rejects any draft with a wrong number | 🧠 Gen AI, fact-checked | `/manager/brief` → **Show a wrong draft** |
| 17 | **Disaster Mode** — a simulated flood warning; risk adjusts, the plan switches to welfare visits, pauses are proposed instead of pressure | 🧠 Rules + ML adjustment | `/manager/disaster` |

### Instalment support

| # | Feature | AI | Where to see it |
|---|---|---|---|
| 21 | **Kisti Sahayak (কিস্তি সহায়ক)** — classifies *temporary shock* vs. *long-term overload*, then a rule-based optimizer proposes the gentlest fair option (1–2 week pause, reduced instalment, disaster hold) inside a 10% weekly cash ceiling. Before/after schedule, loan-class effect, manager approval, borrower SMS. No extra charge, ever | 🧠 ML classifier + rule optimizer | `/manager/replan` → **Generate proposals** → **Detail** → **Approve** |

### Trust layer

| # | Feature | Where to see it |
|---|---|---|
| 18 | **Tamper-proof record** — append-only ledger, balances always recomputed from history, a unique ID per entry so syncing twice never double-counts | Sync queue, Entry Guard corrections |
| 19 | **One loan product, automatic schedule** — 46 weekly instalments, flat service charge, MRA checks | Passbook schedule |
| 20 | **Labelled sample data and simulated messages** — a *নমুনা ডেটা — sample data* tag on every screen that uses it | Everywhere |

## AI and ML — and why it is not a wrapper

Rule 7.2 asks that AI is not a “basic wrapper”. In every AI feature the model does **one narrow job** and
our own code does the rest:

| Feature | What the model does | What **our code** does |
|---|---|---|
| Voice entry (#2) | Turns Bangla speech into text and a draft entry | Fuzzy-matches the name against this centre's roster, disambiguates duplicates by guardian name, checks the amount against the schedule, splits instalment vs. savings, and saves nothing until the officer confirms |
| Visit Plan (#4) | Drafts an ordered plan | Gathers inputs (dues, risk list, disaster status), validates the draft, and requires officer approval — it never acts on a borrower |
| Risk Radar (#12) | L2 logistic regression score | Shows the exact factor contributions as reasons; benchmarked against the officers' existing “missed 1 of last 2” rule |
| Entry Guard (#13) | Drift model on officer patterns | Deterministic rules (duplicates, 10× typos, wrong day, wrong centre); corrections are appended, never edited |
| Weekly brief (#16) | Writes Bangla sentences | Computes every number first, then verifies every digit in the draft; falls back to a template on any mismatch |
| Disaster Mode (#17) | Adjusts risk for affected centres | Rules decide pauses, reminder tone and plan priority |
| Kisti Sahayak (#21) | Classifies shock vs. overload | Eligibility rules, a 10% weekly cash ceiling optimizer, loan-class priority and mandatory human approval; no generative AI sets repayment terms |

## Quick start

**Requirements:** Node.js **20.19+** or **22.12+** (required by Vite 8) and npm.

```bash
git clone https://github.com/arham-apon/TakarKhobor.git
cd TakarKhobor/frontend
npm install
npm run dev
```

Open **http://localhost:5173**. The app starts in Bangla; press **English** in the top bar to switch.

Other commands (run inside `frontend/`):

```bash
npm run test      # Vitest unit tests for the domain logic
npm run lint      # ESLint, including the rule-5.3 compliance rules
npm run build     # static production build into frontend/dist
npm run preview   # serve the production build locally
```

## A 3-minute guided tour

The demo clock is fixed at **Monday 21 December 2026, 7:30 AM (Asia/Dhaka)**, so every run looks the same.

1. **Landing page** — press **Sync all** in the sync-light showcase to see the four light states.
2. **Go offline** — open **Field officer**, then open the Demo Director (add `?director=1` to the URL, or hold the logo for 3 seconds) and choose **Offline**.
3. **Collect** — open *Sadar East Centre 01*: tap **Salma Begum** (paid in full), press **Partial** on **Korima Akter** and key in 300, press **Missed** on **Amena Khatun**, tap **Zorina Begum**. The lights stay grey and the manager dashboard has **not** moved.
4. **Come back online** — Director → **Online**. Lights turn green; Salma turns **red** because Shapla recorded her too (a real conflict).
5. **Speak** — press and hold **Speak**. The scripted Bangla sentence names *Rahima* — there are two in this centre, so the app asks you to **Choose** by guardian name, then shows the Tk 500 instalment and Tk 50 savings to confirm.
6. **Plan and cash** — **Visit plan** → *Generate today's plan* → **Approve**. **Cash match** compares counted notes with the day's entries.
7. **Manager** — the **Dashboard** has moved. **Risk radar** → *Why?* shows each factor. **Entry guard** → *Correct* turns a Tk 30 typo into Tk 300 with a reversal + correction.
8. **Conflicts** — keep the committed entry or accept the incoming one, with a decision note.
9. **Kisti Sahayak** — *Generate proposals* → *Detail* on Sufia → **Approve**: her next week goes to Tk 0, with no extra charge.
10. **Weekly brief** — generate it, then **Show a wrong draft** to watch the verifier catch a bad number.
11. **Disaster mode** — *Simulated flood warning* on centre 02 → approve pauses.
12. **Messages and reports** — see receipts, reminders and the pause SMS; download the monthly CSV.
13. **Borrower** — **Passbook** → open `TK4821` → **Show QR** → **Print**. Then **Simulated phone**: send `TK 4821` to get a balance reply.

## The Demo Director (presenter panel)

A hidden drawer for presenters, opened with `?director=1` on any URL or by **holding the logo for 3 seconds**.

- **Network:** Offline · Online · Fast — the in-app network the sync simulator obeys.
- **Script steps:** jump the story forward (sync Shapla's phone, flood on/off, generate the brief, approve the plan or pauses…).
- **Reset to 7:30 AM** and **Reset everything:** restore the demo clock or the whole seeded state without reloading.

Note: after switching back to **Online**, sync starts on the next sync tick (within ~20 seconds) or immediately when the browser fires its `online` event. Press **Sync now** on the Sync screen to send at once.

## Screens and routes

| Route | Screen |
|---|---|
| `/` | Landing page with the sync-light showcase |
| `/about-mockup` | About this demo |
| `/officer` | Officer “Today” — centres meeting today, plan and cash cards |
| `/officer/centre/:centreId` | Collection grid (e.g. `/officer/centre/c-01`) |
| `/officer/sync` | Sync queue |
| `/officer/cash` | End-of-day cash match |
| `/officer/plan` | Smart Visit Plan |
| `/manager` | Branch dashboard |
| `/manager/risk` | Early-Risk Radar |
| `/manager/guard` | Entry Guard |
| `/manager/conflicts` | Conflict review |
| `/manager/brief` | Weekly brief |
| `/manager/disaster` | Disaster Mode |
| `/manager/messages` | Simulated SMS & voice log |
| `/manager/reports` | Monthly CSV report |
| `/manager/replan` | Kisti Sahayak |
| `/p` | Passbook lookup |
| `/p/:token` | Borrower passbook |
| `/p/:token/print` | Printable slip |
| `/sim/phone` | Simulated button phone (balance check by SMS) |

All routes are client-side (React Router). State lives in memory, so **use the in-app links** rather than
reloading the page if you want to keep what you've recorded.

## Language: Bangla and English

- The app opens in **Bangla** (with Bangla numerals). The **English / বাংলা** button in the top bar switches the whole UI.
- Translations live in `frontend/src/lib/i18n/` — `bn.js` and `en.js` hold shared strings, and each screen family has its own file (`officer.js`, `manager.js`, `borrower.js`, `landing.js`, `ui.js`, `replan.js`) with `bn` and `en` keys side by side.
- Member and centre names have both `nameBn` and `nameEn` in the fixtures, and screens choose by language.
- Some content stays in Bangla in both modes **on purpose**: the spoken voice-entry transcript, SMS texts sent to borrowers, and the weekly brief (written for Bangla-speaking managers). The keypad always shows Bangla digits.

## Sample data

All data is synthetic and labelled. It lives in `frontend/src/mock/`:

| File | Contents |
|---|---|
| `fixtures/branch.json` | One branch — Sirajganj Sadar Branch (char area, flood-prone) |
| `fixtures/centres.json` | 4 centres — Sadar East 01, Char Kutubpur 02 (flood-prone), Raipur 03, Kazipur 04 |
| `fixtures/users.json` | Officers Rina Akter and Shapla Begum, manager Abdul Hai |
| `fixtures/borrowers.json` | 112 borrowers with Bangla and English names, guardian, phone type, passbook code, history pattern |
| `fixtures/loans.json` | One loan per borrower |
| `scripts/*.json` | Labelled scripts: voice transcripts, visit plans, risk scores and benchmark, guard flags, brief template, flood feed, re-plan classes |

`mock/engine/expand.js` expands each borrower's compact `historyPattern` (e.g. `PPPPPPPPPPPP`) into a full
event history using a seeded random generator, so every run is identical.

## Loan product and money rules

- **One product:** 46 weekly instalments with a flat service charge. The sample loan is **Tk 20,500** at a 12% flat charge (Tk 2,460), so the weekly kisti is **Tk 500**, with the last instalment adjusted so the total is exact (`domain/schedule.js`).
- **Grace period (production rule):** the first instalment must fall at least 15 days after disbursement, and the flat charge is checked against MRA's 24% declining-balance cap. The demo uses fixed sample dates.
- **Payments apply oldest-first** — partial payments clear the oldest due week before newer ones.
- **Savings** are deposits only (no withdrawals or interest in this version).
- **Append-only ledger:** nothing is edited or deleted. A mistake becomes a *reversal* plus a *correction* entry (`domain/corrections.js`, `domain/ledger.js`).
- **Idempotent sync:** every entry gets a unique client ID on the phone, so uploading twice never double-counts.
- **Re-plans never hide arrears:** only future weeks move, the total repayable never changes, and re-planned loans are marked in every report.

## What is real logic vs. scripted

| Real logic running in the browser | Scripted (pre-written and labelled) |
|---|---|
| Collection, savings and balances (oldest-first) | Voice transcripts |
| Loan schedule generation | Visit-plan variants |
| Append-only ledger, corrections, idempotent queue | Risk scores and the benchmark numbers |
| Cash match | Model-layer Entry Guard flags |
| Passbook, QR snapshot, print slip | Brief sentence shapes |
| Receipt / reminder / balance SMS templates | Flood feed |
| Entry Guard rules | Network and sync timing |
| Conflict detection and resolution | SMS delivery |
| Dashboard KPIs and the CSV export | Kisti Sahayak class labels |
| Kisti Sahayak eligibility rules and the 10% cash ceiling | |

## Architecture of the demo

```
src/mock/fixtures + src/mock/scripts      seed data and labelled scripts
            │
src/mock/engine                           expander · seeded random · network · sync simulator · Director
            │
src/domain                                pure maths and templates (schedule, ledger, cash, guard, kpi, csv, qr, replan…)
            │
src/data                                  DemoRepo seam (repo.js) + React hooks (hooks.js)
            │
src/store                                 Zustand in-memory store (phone side vs. server side)
            │
src/features + src/components             screens and the shared design system
```

- **Two views of the truth.** The store keeps a *phone side* (what the officer's device has) and a *server side* (what the branch has). They differ until a sync runs — exactly like the real system.
- **The repo seam.** Screens only talk to `@/data/repo` and `@/data/hooks`. In the build phase, `DemoRepo` is swapped for a `LiveRepo` that calls the real API; the screens stay the same.
- **The sync simulator** (`mock/engine/syncSimulator.js`) moves queued entries through *saved → sending → synced / conflict* on a timer and on the browser's `online` event, applying the same conflict and idempotency rules the server will.
- **A fixed demo clock** (`src/lib/clock`) is the only code allowed to read the time, so every demo run is reproducible.

## Project structure

```
TakarKhobor/
├── README.md                  ← you are here
├── .gitignore                 ← keeps local-only folders out of git
└── frontend/
    ├── index.html
    ├── package.json
    ├── vite.config.js         ← React + Tailwind plugins, @ alias, vendor chunking, Vitest config
    ├── eslint.config.js       ← includes the rule-5.3 restrictions
    ├── CONTRACT.md            ← rules and shared building blocks for screen authors
    ├── public/
    │   ├── fonts/             ← self-hosted Hind Siliguri, Noto Serif Bengali, Inter, Newsreader
    │   ├── audio/             ← labelled demo tones for the simulated voice call
    │   └── img/
    └── src/
        ├── main.jsx
        ├── index.css          ← design tokens and component classes (TypeUI Organic)
        ├── app/               ← App.jsx routes, RootShell, Officer and Manager layouts
        ├── components/        ← Button, Card, Badge, Alert, Overlays, Fields, Keypad, SyncLight, Toasts…
        ├── data/              ← repo.js (DemoRepo) and hooks.js
        ├── domain/            ← pure logic + __tests__
        ├── features/          ← one folder per screen family:
        │                         collection, voice, sync, cash, plan, dashboard, risk, guard,
        │                         conflicts, brief, disaster, messages, reports, replan,
        │                         passbook, simphone, landing, director
        ├── lib/               ← bn (digits, money, dates), clock (demo clock), i18n
        ├── mock/              ← fixtures, scripts, engine
        └── store/             ← Zustand store
```

`frontend/docs/`, `frontend/plan/` and `demo-video/` are kept locally and are listed in `.gitignore`.

## Scripts, testing and linting

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server on port 5173 with hot reload |
| `npm run build` | Static build into `dist/` with vendor chunks (react, charts, i18n, router) |
| `npm run preview` | Serves `dist/` locally |
| `npm run test` | Vitest — 13 test files / 97 tests covering schedule, ledger, cash, guard, KPIs, CSV, messages, QR, re-plan, fixtures and routes |
| `npm run lint` | ESLint 10 with React hooks rules and the rule-5.3 compliance rules below |

Tests live next to the code in `src/**/__tests__/` and run in a Node environment.

## Rulebook guardrails (rule 5.3)

Enforced by ESLint so the static demo can never secretly call a server or an AI:

- **Forbidden globals everywhere:** `fetch`, `XMLHttpRequest`, `WebSocket`, `localStorage`, `sessionStorage`, `indexedDB`, `SpeechRecognition`, `webkitSpeechRecognition`, `speechSynthesis`.
- **No device clock** outside `src/lib/clock` — no `Date.now()` or argument-less `new Date()`.
- **Layering:** `src/features/**` and `src/components/**` may not import from `src/mock/**`; data comes only through `@/data`.
- No server code, no `functions/` folder, no Python, no SQL in this submission. Fonts are self-hosted, so the app makes no runtime network calls.

## Deployment

The app is a static site. The live demo is hosted on Vercel: **https://takarkhobor.vercel.app/**

To deploy your own copy:

1. Import the repository in Vercel and set the **root directory** to `frontend`.
2. Framework preset **Vite**, build command `npm run build`, output directory `dist`.
3. Because routes are client-side, configure a rewrite of all paths to `/index.html` (SPA fallback) if your host doesn't do it automatically.

Any static host (Netlify, GitHub Pages, Cloudflare Pages) works the same way with an SPA fallback.

## Planned production architecture

After Round 1 the `DemoRepo` seam is replaced by a live backend. **None of this is used or installed in the current demo.**

| Layer | Plan |
|---|---|
| Offline app | React PWA with an IndexedDB local queue, installable from the browser |
| Bangla speech-to-text | Whisper-large-v3-turbo, with fuzzy Bangla roster matching in our code |
| Sync engine and ledger | Node/Express + PostgreSQL append-only log, client UUIDs, idempotent batch sync, conflict holds |
| ML scoring | scikit-learn L2 logistic regression (z-score standardised features) exported as JSON weights, for Risk Radar and Kisti Sahayak; a two-layer Entry Guard drift model |
| Agentic AI | LangGraph / LangChain.js visit-plan agent with human approval |
| Text generation | Groq (gpt-oss-120b / 20b), with Google Gemini and OpenRouter / Mistral as fallbacks; deterministic digit verification on every brief |
| Voice reminders | Bangla neural TTS (Edge neural voice / Gemini TTS) |
| Messaging | Bulk local Bangla SMS gateway |

## Impact: SDG 8.10, KPIs and roadmap

**UN SDG primary alignment — Target 8.10** (Indicators 8.10.1 and 8.10.2, financial access and capacity):
*“Strengthen the capacity of domestic financial institutions to encourage and expand access to banking,
insurance and financial services for all.”*

TakarKhobor equips rural NGOs and small MFIs with offline-first digital ledgers, automated cash
reconciliation and early default detection — while giving borrowers instant Bangla SMS receipts and QR
passbooks. Hackathon rulebook: **Target / Track 2.4 — Fintech and Financial Inclusion**.

**How we measure impact**

1. **Collection speed** — seconds per entry (app tap/voice vs. paper)
2. **Record accuracy** — entry errors and cash gaps caught before commit
3. **Early-warning lead** — weeks earlier risk alert vs. the 2-miss rule
4. **Borrower proof** — % of borrowers with an active QR passbook / SMS receipts
5. **Shock-relief recovery** — repayment after a pause, at zero extra fee

Baseline and pilot results are logged in the 18 December user test.

**Roadmap**

1. Pilot with one branch
2. More microfinance groups
3. Partner lenders, with consent

## Business model

B2B SaaS for NGOs, **forever free for borrowers**.

- **Who pays:** small and mid-sized NGOs and MFI branches (50–200 borrowers per group) still on paper or spreadsheets.
- **Price:** 1,001–3,000 BDT per branch per month, tiered by active borrowers — about 5–59 BDT per borrower per month (pilot hypothesis).
- **Why they switch:** hours of daily cash reconciliation saved, fewer ledger errors and earlier warning against an 8.5% sector NPL.
- **Go-to-market:** single-branch pilots → district rollout through NGO associations → national scale with bKash/Nagad kisti integration and a consent-based credit passport.

## AI tools disclosure (rule 7.2)

- **Building this demo:** code and fixture data were written with AI coding assistants (DeepSeek Harness / DeepSeek model, and Claude). The pitch-deck logo and drawings were made with Claude.
- **Audio:** the clips in `frontend/public/audio/` are locally synthesised demo tones — no human voice and no AI TTS. Every player is labelled as a demo tone, and the full message text is shown beside it.
- **In the app:** no AI runs in this submission. Every AI-shaped output (voice transcript, visit plan, risk score, guard flag, brief, re-plan class) is a pre-written script with a visible label.

## Team

**Team SSSP**

| Name | Role |
|---|---|
| Arham Apon Utsho | Architecture & PWA |
| H.M. Aleef Ibn Sultan | Sync & Ledger |
| Afnan Ul Islam Afif | ML & Guardrails |
| Noushin Saadaf Khan | Research & UX |

## Troubleshooting

| Problem | Fix |
|---|---|
| `npm run dev` says *Found another Vite dev process for this project* | A dev server is already running for this folder — open http://localhost:5173, or stop the other process first |
| Port 5173 already in use | `npx vite --port 5174` |
| Everything reset | The demo keeps state in memory — a page reload restores the seeded data. Navigate with the in-app links |
| Lights stay grey after going Online | Wait for the next sync tick (up to ~20 s) or press **Sync now** on the Sync screen |
| Odd names or Bangla text in English mode | Voice transcripts, borrower SMS and the weekly brief stay in Bangla by design |
| Deep link returns 404 on your own host | Add an SPA rewrite of all paths to `/index.html` |

## License

MIT — see the `license` field in `frontend/package.json`.
