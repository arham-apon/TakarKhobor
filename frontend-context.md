# TakarKhobor (টাকার খবর) — Frontend Context

> A complete, plain-language map of the demo frontend: every page, every button, every hidden
> mechanic, and what each one does. Written so anyone (judge, teammate, new developer) can
> understand the whole app without reading code.
>
> **What this app is:** a *static, frontend-only demo (mockup)* of a microfinance collection
> system. There is **no server, no database, no AI, and no internet calls**. All data is
> synthetic ("নমুনা ডেটা / sample data"), lives only in browser memory, and **resets when you
> reload the page**. Everything that would need AI or a server in the real product is
> *pre-written sample output*, clearly labelled "ডেমো: …". Everything that can be computed
> honestly in the browser (balances, cash match, schedules, templates) runs for real.

---

## 0. How to run it

```bash
cd frontend
npm install      # once
npm run dev      # dev server → http://localhost:5173
npm run lint     # code + compliance checks
npm run test     # 97 unit / scenario / render tests
npm run build    # static production build → frontend/dist
```

Tech: React (JavaScript `.jsx`, no TypeScript) + Vite + Tailwind CSS v4 + Zustand (in-memory
state) + React Router + react-i18next (Bangla/English) + Recharts (charts) + qrcode.react (QR)
+ framer-motion (landing animations) + lucide-react (icons). Fonts are self-hosted
(Newsreader / Noto Serif Bengali for headings, Inter / Hind Siliguri for body).

**The demo clock:** the app always pretends "now" is **Monday 21 December 2026, 7:30 AM
(Asia/Dhaka)**, then advances with real elapsed time. Centres ০১ and ০২ meet on Mondays
(today); centre ০৩ met yesterday (Sunday); centre ০৪'s current cycle was last Tuesday. All
dates/times on screen come from this clock, never your computer's clock.

**Two views of the truth (the core idea):** the officer's *phone* and the *server* keep
separate copies of the ledger. While offline, entries exist only on the phone. When you sync,
they move to the server and every manager/borrower screen updates. This is why the manager
dashboard does **not** move while the officer is offline, and jumps the moment you sync.

**Append-only ledger:** no entry is ever edited or deleted. A correction adds a *reversal*
entry (negative) plus a new correct entry; the original stays visible, struck through.

---

## 1. Global elements (present on every page)

| Element | Where | What it does |
|---|---|---|
| **Disclaimer banner** | very top, teal strip | Permanent honesty notice: "static demo, all data synthetic, in memory, resets on reload, no server/DB/AI". Never disappears. |
| **Top navbar** | below banner (on every page **except** the landing, which has its own pill nav) | Left: logo **টাকার খবর** → click goes to `/` (home). **Press-and-hold the logo ~3 s** opens the hidden Demo Director. Centre: pill links Home / Field officer / Branch manager / Passbook / Simulated phone / About. Right: **persona dropdown** (jump to officer/manager/borrower) and **language button** (বাংলা ⇄ English). |
| **Language button** | navbar right | Switches the *whole UI* between Bangla and English, including numbers (Bangla digits ০-৯ in Bangla mode, ASCII in English mode). Simulated SMS bodies and borrower names stay Bangla (they are the "real" message content). |
| **Toasts** | bottom centre | Temporary pop-up confirmations/warnings (e.g. "entry saved", "undo", "sync complete"). Auto-dismiss; some carry an action button (Undo / + Savings). |
| **Demo Director drawer** | hidden; open via `?director=1` in the URL **or** holding the logo 3 s | Presenter control panel (see §12). Judges never see it unless opened. |
| **Sample-data tag** | on every data screen | Small pill "নমুনা ডেটা — sample data" reminding you the numbers are synthetic. |
| **404 page** | any unknown URL | Friendly "page not found" + a button back home. |
| **Error boundary** | if a screen crashes | Shows a calm error card with a home link and a collapsible "technical detail" (instead of a white screen). |

---

## 2. Landing page `/` (the marketing / editorial home)

A warm, editorial, scroll-animated page. Sections top→bottom:

1. **Floating pill navbar** — logo left; centre dark-teal pill with smooth-scroll anchors
   **হোম / সমস্যা ও সমাধান / ফিচার / যেভাবে কাজ করে / ভূমিকা** (the active section gets a sliding
   amber pill); right: language button + amber **ডেমো শুরু করুন** button (scrolls to the persona cards).
2. **Hero** — small badge "SDG Target 1.4 · offline-first microfinance & explainable AI"; big
   Bangla headline; sub-headline; three round buttons:
   - **মাঠকর্মী অ্যাপ (রিনা)** → `/officer`
   - **শাখা ব্যবস্থাপক ড্যাশবোর্ড** → `/manager`
   - **ঋণগ্রহীতা পাসবই ও ফোন** → `/sim/phone`
   plus two text links: **নমুনা পাসবই দেখুন** → a sample passbook, and **এই ডেমো যেভাবে কাজ করে →** → `/about-mockup`.
   Thin line-art drawings (passbook, Taka coin + seedling, feature phone, river) float gently in the margins.
3. **Expanding showcase** — a rounded preview card that *widens to full-screen as you scroll*.
   Inside is a **live mini collection grid** with three sample borrowers (রহিমা, করিমা আংশিক ৳৩০০,
   আমেনা) and the **4-state sync lights**. Buttons:
   - **tap a borrower tile** → cycles its light saved → sending → on-server;
   - **সব সিঙ্ক করুন** → animates all to synced (আমেনা ends in conflict/red, demonstrating the conflict state);
   - **রিসেট** → back to saved.
   A legend row explains the four lights: ⚪ ফোনে সংরক্ষিত → 🔵 পাঠানো হচ্ছে → 🟢 সার্ভারে জমা → 🔴 ম্যানেজার দেখবেন।
4. **Photo band** — full-width photo of borrowers holding passbooks, fading into the page.
5. **"সমস্যা ও বাস্তবতা"** — a big statement that brightens as it scrolls into view, then a
   sticky left column (why offline-first matters, SDG 1.4) beside four scrolling stat cards
   (৩.৩৭ কোটি borrowers, ৮২% paper-based, ৪৬% button phones, ৭৯% income to repayment).
6. **Proof bento** — left light card: a sample Bangla voice line + three ✓ validation checks;
   right dark card: a mock "agentic pipeline" execution log (`parse_bangla_voice · 140ms`,
   `check_entry_guard · 12ms`, …) labelled as sample data.
7. **Four-step workflow** — numbered ০১–০৪ cards (visit plan → offline collection → SMS receipt &
   passbook → risk radar & disaster mode), fading up on scroll.
8. **Persona cards + spotlight** — three bordered cards (officer / borrower / manager) each with
   a button opening that persona; below, one dark "tamper-proof ledger" spotlight card + three
   feature cards (explainable risk radar, entry guard & conflicts, disaster mode).
9. **Footer** — columns of links (personas, section anchors, about, sample passbook), the honest
   mockup disclosure, and a giant faded "টাকার খবর" watermark clipped at the bottom edge.

---

## 3. About page `/about-mockup`

Explains *what is real vs simulated*. Contains:
- a **back-home** link;
- a **20-row table**: each feature, whether it is "real frontend logic" or "scripted/pre-written",
  and the method (e.g. voice = pre-written transcript + real name/amount checks; risk = pre-written
  scores; sync = simulated network + real state machine);
- a **"four rules" card** (nothing leaves the browser; no AI before the build window; everything
  simulated is labelled; same data shapes as the real product);
- a **"labels" card** showing the exact honesty tags used across the app.

---

## 4. Officer — Today `/officer`

The field officer's (রিনা) home for the day.
- **Sub-header:** persona label, **network chip** (click → toast explaining network is controlled
  from the Director; shows Online/Offline/Weak), and an **unsynced counter** badge.
- **Greeting + date** from the demo clock.
- **Centre cards** for centres meeting today (০১ at 8:00, ০২ at 10:30): each shows
  "২৫ জনের মধ্যে ০ জন সংগ্রহ" and a progress bar; **click a card** → that centre's collection grid.
- **Visit-plan card:** if no plan, a button **আজকের পরিকল্পনা তৈরি করুন** → `/officer/plan`;
  if approved, shows the approval stamp.
- **Cash-match card:** button → `/officer/cash` (note: normally opens after 6 PM; available now in demo).
- **Bottom tab bar** (phone-style): **আজ** (`/officer`), **সিঙ্ক** (`/officer/sync`, with unsynced
  count badge), **ক্যাশ মিল** (`/officer/cash`), **ভিজিট প্ল্যান** (`/officer/plan`).

## 5. Officer — Collection grid `/officer/centre/:centreId`

The heart of the demo: record a whole centre round, offline.
- **Header:** centre name, weekday, meeting time, counters (paid / partial / missed / remaining), sample tag.
- **Search box:** filter by Bangla name, English name, or member number.
- **"বাকি" filter chip:** show only members not yet recorded today.
- **Borrower tiles** (in member-number order). Each shows avatar, name, guardian, this week's due
  (or a teal **বিরতি অনুমোদিত** badge if the week is deferred/paused), arrears badge, status chip,
  plan marker, and a **sync light**. Interactions:
  - **Tap tile** = record the **full instalment**. If arrears exist, a toast asks whether to include
    them (default no) with an action to record due+arrears.
  - **Long-press (½ s)** or the **আংশিক button** = open the **keypad sheet** for a partial amount.
  - **Swipe left** or the **দেয়নি button** = record **missed** (amount 0), with a **3-second Undo toast**.
    (Hidden/disabled for deferred weeks — a paused week can't be marked missed.)
  - **Tap an already-recorded tile** (or **এন্ট্রি দেখুন button**) = open the **entries sheet** listing
    today's entries for that member, each with **বাতিল (undo)** *only while still saved on the phone*.
  - After a plain tap, a success toast offers **+ সঞ্চয়** for ~5 s → opens the savings sheet.
- **Keypad sheet:** shows due / arrears / total collectable; a Bangla-digit keypad (digits, ⌫ delete,
  clear); live "বাকি থাকবে: X টাকা"; **savings quick chips ১০/২০/৫০/১০০ + custom amount**; **confirm**.
  Rules enforced live: 0 → confirm-missed; < due → partial; = due → full; ≤ due+arrears → catch-up;
  ≤ due+arrears+one week → advance (needs confirm); more → **blocked** with a message.
- **Savings sheet:** quick chips + custom; saving creates a separate savings entry (never changes loan balance).
- **Voice entry** (mic button **বলুন**): press-and-hold → recording animation → release. Offline: the clip
  waits as "শব্দ থেকে লেখা বাকি"; online: "শুনছি… বুঝছি…" then a **confirmation modal**. A caption shows
  the scripted sentence to say. **লিখুন** mode: type text or pick one of five sample sentences; anything
  else shows "only sample sentences are understood in the demo".
  - **Confirmation modal:** one card per parsed draft with the transcript + "ডেমো: স্ক্রিপ্ট করা
    ট্রান্সক্রিপ্ট" label; **name disambiguation** (two রহিমা → a picker showing guardian + member no.);
    live checks (amount vs due, "said full but amount short" warning, stated-remaining check,
    already-recorded warning); **Save** disabled until every card is confirmable. Nothing enters the
    queue without Save.

## 6. Officer — Sync `/officer/sync`

- **Network chip**, **last successful sync time**.
- **এখনই পাঠান (Sync now)** big button — disabled with a reason when offline.
- **Queue list** grouped by state, **conflicts first**: each row = member, type, amount, recorded time,
  and a labelled sync light (saved / sending / on-server / manager-will-review / cancelled).
- **Tap a conflict row** → one-sentence explanation ("Shapla already recorded Salma this week; the manager will decide").
- **Pending voice clips** section and **pending cash records** section.
- Sync also happens automatically: on reconnect, ~3 s after a new entry when online, and every 20 s.

## 7. Officer — Cash match `/officer/cash`

Count the day's physical cash and compare to what was recorded.
- **Expected cash** (from the phone view) shown at top.
- **Denomination rows** ৳1000/500/200/100/50/20/10, each with **− / + steppers and a number field**;
  plus a **খুচরা (coins)** field; a running **counted total**.
- **Result:** variance = counted − expected → **মিলেছে** (matched) / **কম X টাকা** (short, lists today's
  entries to check) / **বেশি X টাকা** (over, with a shortcut to record a payment).
- **Unsynced warning** if some of today's entries haven't been sent.
- **Save** → stores a cash record on the phone; after sync the server computes its own expected value;
  a difference (e.g. a held conflict entry) shows as a **cash gap** on the manager dashboard.
- **Director-only "fill counts to match"** button (visible only when the Director is open) for rehearsals.

## 8. Officer — Visit plan `/officer/plan`

- If empty: **generate** button (offline shows "plan needs internet; the grid still works").
- **Generation animation** shows the four agentic steps (gather → draft → validate → await approval).
- **Review:** summary line, centres in order with meeting times, priority borrowers each with an
  **action dropdown** (collect / home visit / reminder / talk-to-manager / welfare), a one-line reason,
  **up/down reorder**, **remove**, and **add-member** (centre select + member select + add).
  In a disaster centre only **welfare (খোঁজখবর নিন)** is selectable.
- **অনুমোদন (approve)** → stamps "approved, <time>", marks plan members on grid tiles;
  **পুনরায় তৈরি (regenerate)** alternates variants; **বাতিল (reject)** clears it.
- **কিস্তি সহায়তা যাচাই (Feature #21 field check):** rows for "uncertain" re-plan proposals with a
  **reason dropdown** (illness / lost work / family expense / crop / other), an optional **note**, and a
  **যাচাই করেছি (verified)** button → status becomes field-verified.
- Labelled "ডেমো: পূর্বলিখিত AI পরিকল্পনা".

---

## 9. Borrower — Passbook lookup `/p`

- **Passbook code** field and **last-4-phone-digits** field, **পাসবই খুলুন (open)** button.
- **Demo convenience:** *any* input (even `abc / abc`, or empty) opens the single demo passbook; a real
  matching code+number opens that member. An info banner says "enter anything for demo".
- A privacy note explains that in the real product QR links are unguessable and short codes need a second check.

## 10. Borrower — Passbook `/p/:token`

A large-type, Bangla-first digital passbook (server view).
- Header: name, guardian, centre, member number, sample tag; **snapshot line** if opened via a QR hash.
- **Summary rows:** loan, service charge, total payable, total paid, total remaining, arrears (if any), savings.
- **Next instalment** line (amount + date) or "all paid".
- **History table:** week, date, due, paid, status chip. Corrections show the original **struck through**
  plus the new amount tagged **সংশোধিত**. Deferred/paused weeks show a teal **বিরতি** badge.
- **Feature #21 support line** (if re-planned): "কিস্তি সহায়তা অনুমোদিত, কোনো অতিরিক্ত চার্জ নেই" plus a
  collapsible **আগের সময়সূচি (previous schedule)** table.
- **Collapsible savings history.**
- **QR দেখান button** → modal with a QR code. The QR encodes a URL whose `#hash` carries a *snapshot* of
  live changes, so scanning on another phone reproduces today's payments **without any server**.
- **প্রিন্ট করুন link** → the print slip; the passbook code is shown; footer last-updated time.
- Never shows phone number, risk band, flags, or officer notes.

## 11. Borrower — Print slip `/p/:token/print`

A half-A4, black-and-white slip: name/guardian/member/centre, summary figures, last 8 weeks with
**symbols** (✓ paid, ◐ partial, ✕ missed) instead of colours, big next-due, a QR (with snapshot hash),
passbook code, printed date (demo clock), sample label. **প্রিন্ট করুন button** opens the browser print
dialog (Save-as-PDF works). Print styles hide all chrome.

## 12. Borrower — Simulated phone `/sim/phone`

A feature-phone-styled screen showing what a button-phone borrower experiences.
- **Borrower selector** (default করিমা).
- **Inbox** (newest first): receipts, reminders, disaster messages, re-plan messages, balance replies.
  **Tap a message** → full-text detail with a back button.
- **Voice rows:** a play button. For আমেনা and জোহরা it plays a short local demo audio clip (labelled);
  others show text + "sample audio only for 2 people".
- **Balance check box:** choose **sender** (the borrower's own number or "unknown number"), type an SMS
  (e.g. `TK4821` or Bangla digits), **send**. Correct code + matching number → a balance reply (remaining,
  next due, arrears, savings); wrong number → privacy reply; no code → usage help. All logged as simulated.

---

## 13. Manager — Dashboard `/manager`

Live numbers from the **server view** (they move when the officer syncs).
- **Four headline cards** (each links to a screen): this week's collection %, cumulative collection %,
  total arrears (+ how many members), support-needed count (+ watch count).
- **Open items** card (conflicts + guard flags + cash gaps) and **Disaster mode** card.
- **Feature #21 cards:** weekly **deferral budget** (4 week-bars, % of expected collection deferred,
  safe/over indicator, active re-plan count) and **loan-class & provision** preview (labelled
  "আনুমানিক — ধারণাভিত্তিক হিসাব / estimate").
- **Arrears-by-centre bar chart** (disaster centres marked) and **12-week collection-rate line chart**
  (current live week highlighted).
- **Cash gaps** list (with reason, e.g. "because of the conflict").
- **Latest brief** card → link/generate the weekly brief.

## 14. Manager — Risk radar `/manager/risk`

- **Filters:** centre dropdown, band chips (support/watch/regular), "disaster area" chip.
- **Benchmark strip** (model vs baseline) — every value tagged **উদাহরণ / example**.
- **Rows sorted by probability:** name, centre, band badge, **Feature #21 class pill** + **প্রস্তাব দেখুন
  link** (if a re-plan proposal exists), 1–2 Bangla reasons, live arrears, last payment date.
- **"কেন? (why)" expander:** seven horizontal contribution bars (arrears, late, partial, trend, tenure,
  loan size, centre) showing the model's own arithmetic.
- Disaster-adjusted rows show "flood-week arrears excluded"; new-data rows show "score updates tonight".
- Supportive wording only — never "defaulter". Labelled "ডেমো: পূর্বলিখিত স্কোর…".

## 15. Manager — Entry guard `/manager/guard`

- Explain alert: rule flags are real logic; model flags are pre-written demo.
- **Flag rows:** member, week, amount, officer, time, layer chip (নিয়ম / মডেল—ডেমো), Bangla reason.
  - **ঠিক আছে (dismiss)** → mark dismissed.
  - **সংশোধন করুন (correct)** → modal prefilled for typos ("৩০ → ৩০০?") with a **required note** →
    appends a reversal + correct entry, marks corrected, sends a corrected receipt SMS.
- **Model flags** grouped per officer (e.g. "Shapla — 24 entries at 11:40 PM"), revealed at startup or via Director.

## 16. Manager — Conflicts `/manager/conflicts`

- **Open conflicts** as side-by-side cards: committed (server, e.g. Shapla 7:15) vs incoming (phone, Rina),
  plus the member's last 6 weeks and both officers' cash records today.
- **Three decisions:** **আগেরটি রাখুন (keep committed)**; **পরেরটি নিন (accept incoming)** (reverses the
  committed entry, appends the incoming one); **দুটোই রাখুন (keep both)** (confirm dialog: borrower paid
  twice). The last two require a note. Resolved conflicts are listed and cannot be re-resolved.
- The officer's red light turns green/cancelled at the next sync refresh.

## 17. Manager — Weekly brief `/manager/brief`

- **সাপ্তাহিক সারাংশ তৈরি করুন (generate)** → 3-step animation (numbers → writing → verify) → a Bangla
  paragraph whose **numbers are filled from live KPIs** (so they always match the dashboard), tagged
  "সংখ্যা যাচাইকৃত ✓" and "ডেমো: AI লেখার নমুনা". Includes Feature #21 re-plan counts/deferred Taka.
- **ভুল খসড়া দেখান (show wrong draft)** → loads a deliberately wrong number; a real digit-check highlights
  it in red; a button returns to the verified version. (Previews the real verifier.)

## 18. Manager — Disaster mode `/manager/disaster`

- **Four centre toggles** + a **সিমুলেটেড বন্যা সতর্কতা (simulated flood warning)** button (reads the mock
  river gauge: Jamuna at Sirajganj, 45 cm above danger → centre ০২) and an **off** button.
- Turning on: banners appear, risk uses flood-adjusted scores, visit plan switches to welfare-only,
  reminders use supportive/pause templates, off-day rule skipped for that centre.
- **Payment pauses:** list the disaster centre's members with suggested pause (2 weeks; 4 for support band),
  checkboxes + **বিরতি অনুমোদন (approve)** → recorded as `disaster_hold` amendments; passbooks show paused
  weeks and a moved next-due. Approved pauses listed below.

## 19. Manager — Message log `/manager/messages`

- Top label "সিমুলেটেড — আসল SMS পাঠানো হয়নি".
- **Filters:** centre dropdown, member/text search, kind chips (receipt / reminder / disaster / balance / inbound…).
- **Table:** kind badge, member, time, message text, channel (SMS / voice / slip). **Click a row** → full
  detail with back button; voice rows show the labelled audio player; "no phone" rows say "give a slip".

## 20. Manager — Reports / CSV `/manager/reports`

- **Month dropdown** (default 2026-12), export row count.
- **ডাউনলোড করুন (download)** → builds a CSV in the browser: UTF-8 BOM (Bangla reads in Excel), CRLF,
  quoted commas/quotes, formula-injection protection, ASCII numbers, `is_sample=true`, plus Feature #21
  columns (`replanned, replan_type, vouchers_used, days_overdue, loan_class`). Filename
  `takarkhobor_sirajganj_2026-12_sample.csv`.

## 21. Manager — Kisti Sahayak `/manager/replan` (Feature #21)

Adaptive, rule-bound instalment relief. Three stages: pre-written cause classification → deterministic
safe-option selection → human approval.
- **প্রস্তাব তৈরি করুন (generate)** button (also in Director).
- **Budget card:** next 4 weeks, deferred Taka vs expected collection, % and safe/over indicator, ceiling %,
  active re-plan count. **Provision card:** current vs 4-week without/with plan (estimate label).
- **Priority-sorted table:** member, centre, **class pill** (temporary_shock / uncertain / chronic_overload /
  anomaly_review), arrears, days overdue, loan class (regular/watchful/substandard/doubtful/bad), proposed
  option, status (proposed / queued_over_budget / field_verified / approved / rejected / expired), and a
  **বিস্তারিত (detail)** button (anomaly rows link to Entry Guard instead).
- **Detail panel:** before/after table for the next 8 weeks, weekly cash cost, provision estimate, field
  note, and buttons **অনুমোদন (approve)** / **পরিবর্তন (change template/recovery)** / **বাতিল (reject, note
  required)** / **রদ করুন (revoke an approved amendment)** / close.
- **Over-budget approve** opens a confirm dialog: "সীমা ছাড়িয়ে যাবে — নিশ্চিত?".
- Templates: **deferral_voucher** (1–2 weeks moved to loan end; eligibility gate: ≥8 clean weeks, <2 vouchers
  this cycle, arrears ≤ one instalment, no open guard flag, not in disaster), **step_down** (half instalment
  4 weeks, recovered at 1.5× over next 4 weeks or 2 tail weeks — manager chooses), **disaster_hold**.
  Guardrails: total payable never changes; existing arrears stay; only future weeks move; weekly deferred
  Taka ≤ ceiling (default 10%, Director slider); greedy priority selection; over-ceiling → queued_over_budget.
- Approving appends an **append-only amendment**, writes a **REPLAN_VOUCHER / REPLAN_STEPDOWN** simulated SMS
  (+ voice row if preferred), and every screen derives from the single effective-schedule function.

---

## 22. The hidden Demo Director (`?director=1` or hold logo 3 s)

Presenter-only slide-out drawer:
- **Network:** chips Auto / Online / Offline / Flaky (flaky fails exactly the first batch); **Server asleep**
  toggle (next request takes ~6 s with a cold-start message).
- **Clock:** reset to 7:30 AM / jump to 6 PM / jump to next morning.
- **Second officer (Shapla):** **শাপলার ফোন সিঙ্ক করুন** (creates the reversed-role conflict) and
  **রাতের এন্ট্রি দেখান** (reveal night-burst model flags).
- **Disaster:** simulated flood warning / off.
- **Messages:** **পরের দিনের রিমাইন্ডার** (creates tomorrow's reminders; dedup per member+template+date).
- **Speed:** Normal / Fast (halves latencies).
- **Script checklist:** auto-ticks demo milestones (entries recorded, synced, conflict, resolved, corrected,
  flood, pauses, reminders, plan approved, brief, re-plan generated/verified/approved) + average entry time.
- **Kisti Sahayak:** generate proposals (4-step ~2 s animation) + **weekly ceiling % slider**.
- **সব রিসেট (reset everything):** reloads fixtures, clears live entries/proposals/amendments, resets clock & network.

---

## 23. Cross-cutting mechanics & honesty labels

- **Sync lights (4 states + cancelled):** ⚪ saved on phone → 🔵 sending → 🟢 on server → 🔴 manager will
  review; cancelled = struck-through "manager decision". Always text-labelled, not colour-only.
- **Idempotent sync:** pressing Sync repeatedly never duplicates entries (replay check by client id).
- **QR snapshot:** `#s=` hash carries live changes so a second device shows today's payments with no server.
- **Labels you'll see:** "নমুনা ডেটা — sample data"; "সিমুলেটেড — আসল SMS পাঠানো হয়নি";
  "ডেমো: স্ক্রিপ্ট করা ট্রান্সক্রিপ্ট"; "ডেমো: পূর্বলিখিত AI পরিকল্পনা"; "ডেমো: AI লেখার নমুনা";
  "ডেমো: পূর্বলিখিত AI শ্রেণিবিভাগ"; "উদাহরণ" on benchmark metrics; "আনুমানিক — ধারণাভিত্তিক হিসাব" on
  provision; "(নমুনা বার্তা)" inside every simulated SMS.
- **Compliance (rule 5.3):** no fetch/axios/WebSocket, no localStorage/sessionStorage/IndexedDB, no
  speech/microphone APIs, no AI SDKs, no backend. Enforced by ESLint restricted-globals/imports and a
  features-may-not-import-mock boundary. Only the demo-clock module reads the device clock.
- **Reduced motion:** all landing/scroll animations respect `prefers-reduced-motion`.
- **Reload = reset:** everything is in memory; refreshing returns to the initial demo state.

---

## 24. Suggested 2-minute demo path

1. `/` → scroll the landing, play with the expanding sync-light showcase.
2. Open Director (`?director=1`) → Network **Offline**.
3. `/officer` → centre ০১ → tap রহিমা, keypad করিমা ৳৩০০, swipe আমেনা, tap সালমা → 4 grey lights; manager unchanged.
4. Director → **Online** → lights go green, সালমা red; receipts appear.
5. `/manager` → dashboard moved; `/manager/conflicts` → accept incoming; `/manager/guard` → correct ফাতেমা ৩০→৩০০.
6. `/manager/replan` → generate → approve সুফিয়া's voucher → see budget rise + SMS; officer tile shows বিরতি.
7. `/p` → type anything → passbook; QR → open on another device; `/sim/phone` → receipts + balance check.
8. Director → flood warning → disaster mode changes risk/plan/reminders; **reset** to start over.
