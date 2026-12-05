# TakarKhobor (টাকার খবর) — Frontend Context (deep explanation)

> This document explains the **entire demo frontend in depth**: what every page is for, what every
> button and control actually *does* (including what happens behind the scenes and which other
> screens change as a result), and the **complete flow of the website** from the first tap to the
> final report. It is written in plain language so a judge, a teammate, or a new developer can
> understand the whole product without reading a line of code.

---

## Part A — What this application is, and the ideas that shape everything

### A1. It is a demo, and it is honest about being a demo

TakarKhobor is a **frontend-only simulation** of a microfinance branch collection system. There is
no backend, no database, no network request, and no artificial intelligence running anywhere. Every
number you see is **synthetic sample data** that lives only in the browser's memory. The moment you
reload the page, everything returns to its starting state. This is deliberate: the submission is a
*mockup* meant to prove the product idea and the user flows before any real server is built.

Because of that, the app draws a hard line between two kinds of behaviour:

- **Real logic** — anything that can be computed honestly in the browser runs for real: loan
  schedules, balances, oldest-first allocation of payments, arrears, cash matching, entry-guard typo
  rules, conflict resolution, message templates, CSV building, the re-plan eligibility gate and cash
  ceiling. These are ordinary deterministic functions, not AI.
- **Simulated / pre-written** — anything that would need a server, a phone network, or a machine
  learning model in the real product is *replayed from pre-written sample data*: voice transcripts,
  risk scores, visit-plan variants, the weekly brief's sentence shapes, the flood warning, sync
  timing, and SMS "delivery". Every one of these carries a visible label such as
  "ডেমো: পূর্বলিখিত AI শ্রেণিবিভাগ" or "সিমুলেটেড — আসল SMS পাঠানো হয়নি", so nobody can mistake a
  sample for a real result.

A permanent teal banner at the very top of every page states this plainly, and small
"নমুনা ডেটা — sample data" pills appear on every screen that shows numbers.

### A2. The single most important idea: the phone and the server disagree until they sync

In the real product, a field officer's phone works **offline** in villages with no signal. The phone
keeps its own copy of the ledger plus a queue of new entries. The branch server keeps the authoritative
copy. They are *different* until a sync happens.

The demo reproduces this exactly with two in-memory views:

- **Phone view** = the snapshot the officer's phone last downloaded **plus** the entries still sitting
  in her unsent queue. This is what the officer's collection grid, sync screen and cash match read.
- **Server view** = the authoritative append-only ledger. This is what the manager's dashboard, risk
  radar, the borrower passbook and the SMS log read.

The consequence is the demo's central "aha": **while the officer is offline, recording payments changes
her screens but changes nothing on the manager's dashboard or the borrower's passbook.** The instant you
sync, the entries move to the server and *every* server-side screen updates at once. This is not a
trick; it falls out of having one source of truth per view and deriving all figures from it.

### A3. The ledger is append-only (tamper-proof)

No entry is ever edited or deleted. If a mistake is found (say ৳৩০ was typed instead of ৳৩০০), the fix
is to **append two new entries**: a *reversal* (−৩০, linked to the wrong entry) and a *correct* entry
(+৩০০). The wrong entry stays in history forever, shown struck-through, with the correction beside it.
Totals are computed from the sum, so ৩০ − ৩০ + ৩০০ = ৩০০. The same mechanism powers conflict resolution
and re-plan revocations. This is why a manager cannot "quietly change" a record — the audit trail is
the product.

### A4. The demo clock

The app never reads your computer's clock for business dates. A single demo-clock module defines
"now" as **Monday 21 December 2026, 7:30 AM, Asia/Dhaka**, and then advances with real elapsed time so
live entries get realistic stamps (7:31, 7:32…). Centres ০১ and ০২ meet on Mondays (today); centre ০৩ met
yesterday (Sunday); centre ০৪'s current cycle was last Tuesday. The Demo Director can jump the clock to
6 PM (for cash match / reminders) or to the next morning (for the visit plan), or reset it. Every date,
"today", "this week" and timestamp on screen comes from this clock, so the story is identical for every
viewer in every time zone.

### A5. One effective schedule, many screens

Loan maths lives in one place: a 46-week product with a 12% service charge; the weekly instalment is
rounded to a clean number and the final instalment absorbs the remainder. When a re-plan or a disaster
pause is approved, an **amendment** is appended, and a single `effectiveSchedule()` function applies all
amendments in order to produce the schedule every screen uses. That is why a deferred week shows
"বিরতি" on the officer tile, the passbook, the print slip and the reminders *consistently* — no screen
special-cases it.

---

## Part B — The whole flow of the website, end to end

This is the narrative of how the site actually behaves as you use it. Follow it once and every screen
makes sense.

### B1. Arrival and orientation

You land on `/`, an editorial marketing page. It sells the idea (offline-first microfinance, SDG 1.4)
and offers three doors: **officer**, **manager**, **borrower**. There is no login; choosing a persona
just sets which side of the story you view. A language button flips the entire interface between
Bangla and English at any time. The hidden Demo Director (opened with `?director=1` or by holding the
logo) is the presenter's remote control for network, clock, second officer, flood, and resets.

### B2. The officer's morning (offline collection)

1. The officer opens `/officer` (Today). She sees the centres meeting today and how many members are
   still uncollected, her unsynced counter, and cards for the visit plan and cash match.
2. She taps a centre → the **collection grid**: one tile per member, in member-number order, each
   showing the week's due, any arrears, today's status and a sync light.
3. She puts the phone in **airplane mode** (or the Director sets Offline). The network chip reads
   "অফলাইন". Nothing she records now can reach the server.
4. She works the round with one gesture per member:
   - **tap** = full instalment;
   - **long-press / আংশিক** = keypad for a partial amount;
   - **swipe left / দেয়নি** = missed, with a 3-second undo;
   - already-recorded members open a sheet of today's entries with undo-while-saved.
   Each action appends an entry to her **phone queue** with state *saved* (grey light). Her tiles and
   counters update instantly. **The manager dashboard does not move.**
5. She can also **speak** (hold the mic) or **type** a Bangla sentence. Offline, the clip waits as
   "waiting for transcription". Online, it is "transcribed" (pre-written) and a confirmation modal
   appears: it resolves the name (two রহিমা → a picker), checks the amount against the due, warns about
   mismatches, and only writes entries when she presses Save.
6. Savings are separate entries; they never change the loan balance.

### B3. Reconnection and sync (the payoff)

1. She turns the network back on (or Director → Online). Within a few seconds a **batch** of up to 50
   saved entries is marked *syncing* (blue, spinning), waits a realistic simulated latency, then is
   handed to the stand-in server.
2. The server, for each entry: checks for a **replay** (same client id → ignore, so double-tapping Sync
   never duplicates); checks for a **conflict** (another officer already recorded the same loan+week →
   hold it, red light, create a conflict for the manager); otherwise **appends** it, runs the live
   **entry-guard rules** (typo / unassigned officer / off-day), and writes a **Bangla receipt SMS** into
   the message log for every appended payment.
3. The phone then **refreshes its snapshot** from the server, so synced items show green and any held
   conflict shows red. Voice clips are transcribed and cash records are sent after the entries.
4. Now the **manager dashboard jumps**: this week's collection rises, arrears bars shift, the SMS log
   fills, and the borrower's passbook shows the new payment. This simultaneous update across personas is
   the demo's proof that all screens share one source of truth.

### B4. The conflict story

সালমা was already recorded by the *other* officer (Shapla) at 7:15, before Rina's phone downloaded its
7:00 snapshot. So when Rina records সালমা offline and syncs, the server sees two officers claiming the
same week → it **holds Rina's entry** (red) and opens a **conflict**. The manager opens
`/manager/conflicts`, sees both sides plus context, and chooses: keep the committed one, accept the
incoming one (which appends a reversal of the committed entry), or keep both (borrower paid twice, with
a confirm). The decision appends real entries and a corrected receipt; Rina's red light resolves at her
next sync refresh. A second, reversed-role conflict can be injected from the Director for rehearsal.

### B5. The correction story (entry guard)

ফাতেমা's history contains a typo week (৳৩০ instead of ৳৩০). At startup the same live typo rule flags it.
The manager opens `/manager/guard`, sees the flag, clicks **correct**, confirms "৩০ → ৩০০" with a note.
The app appends a reversal (−৩০) and a correct (+৩০০); the passbook now shows ৩০ struck through and ৩০০
tagged "সংশোধিত"; totals and arrears recompute; a corrected receipt SMS is written. Nothing was deleted.

### B6. The cash story

At day end the officer opens `/officer/cash`, counts physical notes by denomination, and the app compares
counted vs expected (from her phone view). A mismatch is explained; if some entries are unsynced it warns.
Saving stores a cash record; after sync the server computes its *own* expected value. If a conflict held an
entry, the two expectations differ and the manager sees a **cash gap** labelled "because of the conflict",
which closes when the conflict is resolved.

### B7. The borrower's side

The borrower receives a Bangla SMS receipt (simulated) and can open her **passbook** via QR or short code.
The passbook is derived from the server view, so it always matches the manager's numbers. The QR carries a
`#hash` **snapshot** of live changes, so scanning on a *different* phone reproduces today's payments with no
server. She can print a half-A4 slip, or use the **simulated feature phone** to read her inbox, play a voice
reminder, and check her balance by typing `TK4821` (correct code + matching number → balance reply; wrong
number → privacy reply; no code → usage help).

### B8. The manager's intelligence loop

- **Risk radar** lists who is struggling, with Bangla reasons and a "why" breakdown. Scores are pre-written
  samples, clearly labelled.
- **Kisti Sahayak (Feature #21)** takes those candidates, classifies the *cause* (pre-written), then runs
  *real* rules to propose small, safe relief: a 1–2 week deferral voucher for a clean-record borrower with a
  sudden slip, a 4-week half-instalment step-down for chronic/uncertain cases, or a disaster hold. A weekly
  cash ceiling (default 10% of expected collection) and a greedy priority selection decide what fits; the
  rest are queued over budget. The **manager approves / changes / rejects**; approval appends an amendment,
  writes a support SMS, and every screen (tile, passbook, reminders, dashboard budget, CSV, brief) reflects it
  through the single effective-schedule function. Revoking appends a revocation and restores the old schedule.
- **Disaster mode** (flood warning) switches the whole tone: banners, flood-adjusted risk, welfare-only visit
  plan, supportive/pause reminders, and approved instalment pauses.
- **Weekly brief** writes a Bangla summary whose numbers are filled from live KPIs (so they always match the
  dashboard), with a verifier demo that catches a deliberately wrong number.
- **CSV export** produces a real, Excel-friendly, sample-labelled report including re-plan columns.

### B9. Reset

Because everything is in memory, reloading the page (or Director → reset) returns the entire world to the
initial demo state. There is no persistence by design.

---

## Part C — Global chrome, explained

- **Disclaimer banner (top, teal):** permanent honesty notice. It is part of the layout on every route and
  never scrolls away into nothing; it exists so the mockup can never be mistaken for a live system.
- **Top navbar (all pages except landing):** the logo is a home link *and* a hidden trigger — holding it
  ~3 seconds opens the Demo Director. The centre pill links jump between personas and the about page. The
  right side has the **persona dropdown** (switch officer/manager/borrower without going home) and the
  **language button**, which re-renders the whole UI in the other language, switching digits between Bangla
  and ASCII. Simulated SMS bodies and people's names remain Bangla because they represent real message content.
- **Toasts:** transient feedback at the bottom. Some are actionable: a missed entry offers **Undo** for ~3 s;
  a successful tap offers **+ Savings** for ~5 s; an arrears situation offers "include arrears". Undo only
  works while the entry is still *saved* on the phone — once it has synced, it is part of the ledger and can
  only be corrected by a reversal, never deleted.
- **Sample tags / demo labels:** the small pills that mark synthetic data and pre-written AI output. They are
  the visual contract of the mockup's honesty.
- **404 and error boundary:** unknown routes show a friendly not-found with a home link; a rendering crash
  shows a calm error card (with a collapsible technical detail) instead of a blank page.

---

## Part D — Every page and every control, in depth

### D1. Landing `/`

Purpose: sell the idea and route the three personas. It is a scroll-driven editorial page.

- **Pill navbar anchors** (হোম / সমস্যা ও সমাধান / ফিচার / যেভাবে কাজ করে / ভূমিকা): smooth-scroll to sections;
  a sliding amber pill tracks the section currently in view (scroll-spy). The right **ডেমো শুরু করুন** button
  scrolls to the persona cards. The language button behaves as everywhere.
- **Hero persona buttons:** each navigates to that persona's home and sets the active persona, so the rest of
  the app knows who you are. The two text links open a sample passbook and the about page.
- **Expanding showcase:** a preview card that widens from a centred rounded rectangle to full-bleed as you
  scroll (with a subtle inner parallax). Inside, the three sample tiles are *interactive*: tapping one cycles
  its sync light saved→sending→on-server so you can feel the state machine without leaving the landing.
  **সব সিঙ্ক করুন** animates all three to synced, with আমেনা deliberately landing in the red conflict state to
  show that state exists; **রিসেট** returns them to saved. The legend row names all four lights.
- **Photo band, stat split, bento, workflow, persona/spotlight cards, footer:** narrative content. The stat
  cards and the illumination statement animate in on scroll; the persona cards' buttons navigate; the footer
  links jump to personas/sections/about/sample-passbook. The giant faded wordmark is decorative. All motion
  respects `prefers-reduced-motion`.

### D2. About `/about-mockup`

Purpose: transparency. The 20-row table tells, per feature, whether it is real frontend logic or scripted, and
the method. The "four rules" card restates the compliance boundary; the "labels" card shows the exact honesty
tags. The back-home link returns to `/`. Reading this page tells a judge precisely what is simulated.

### D3. Officer Today `/officer`

Purpose: the officer's dashboard for the day.
- **Network chip:** shows effective connectivity; clicking explains that network is controlled from the
  Director and that offline work stays safe on the phone.
- **Unsynced badge:** count of saved+syncing+conflict entries plus pending voice clips; it is the officer's
  "how much is still only on my phone" indicator.
- **Centre cards:** show collected/total for centres meeting today; clicking opens that centre's grid. The
  progress bar fills as she records.
- **Visit-plan card:** either a generate button (goes to the plan screen) or the approved plan stamp.
- **Cash card:** goes to cash match (with a note that it normally opens after 6 PM).
- **Bottom tabs:** persistent phone-style navigation across the four officer screens; the sync tab carries the
  unsynced count so it is visible everywhere.

### D4. Collection grid `/officer/centre/:id`

Purpose: record a whole round, offline, with one gesture per member.
- **Search box** filters tiles by Bangla/English name or member number; the **বাকি chip** hides already-recorded
  members so she can see what's left.
- **Tile tap (full):** computes the week's due from the effective schedule, appends a saved entry, updates the
  tile and counters, and nudges sync. If arrears exist, a toast asks whether to include them (default no) with an
  action to record due+arrears instead.
- **Long-press / আংশিক (keypad):** opens a sheet showing due, arrears, total collectable, a Bangla keypad, a live
  "will remain" figure, savings chips, and confirm. Classification rules run live: 0→confirm-missed, <due→partial,
  =due→full, ≤due+arrears→catch-up, ≤+one week→advance(confirm), above→blocked with a message. Confirming appends
  the entry (and a separate savings entry if set).
- **Swipe / দেয়নি (missed):** appends a zero-amount missed marker with a 3-second undo toast. Disabled for
  deferred/paused weeks (you cannot mark a approved pause as missed).
- **Recorded tile / এন্ট্রি দেখুন:** opens today's entries for that member; each offers undo only while saved.
- **Voice (বলুন hold) / type (লিখুন):** as described in B2; the confirmation modal enforces name disambiguation and
  amount checks before anything is written.
- **Sync light on each tile:** the member's latest queue state, so the officer sees at a glance what is safe on
  the phone vs on the server vs held.
- **Deferred badge:** a teal "বিরতি অনুমোদিত" replaces the due amount for re-planned/paused weeks; a voluntary
  payment is still accepted there as an advance.

### D5. Sync `/officer/sync`

Purpose: make the offline queue visible and trustworthy.
- **Sync now:** disabled with a reason when offline; otherwise runs a batch immediately.
- **Queue list grouped by state, conflicts first:** each row shows member, type, amount, time and a labelled light.
  Tapping a conflict row explains it in one sentence. This is where the officer sees exactly what is pending,
  sending, arrived, or held.
- **Pending voice / pending cash sections:** show clips awaiting transcription and cash records awaiting send.
- Automatic sync also fires on reconnect, ~3 s after a new entry when online, and every 20 s, so the queue drains
  without her thinking about it.

### D6. Cash match `/officer/cash`

Purpose: reconcile physical cash with recorded collections, fully offline.
- **Denomination steppers + coins field:** build the counted total; the running total updates live.
- **Result line:** matched / short (lists today's entries to re-check) / over (offers a shortcut to record a
  payment). The variance is counted − expected(phone view).
- **Unsynced warning:** reminds that some of today's entries haven't been sent (still allowed).
- **Save:** stores the cash record on the phone; after sync the server computes its own expected value and any
  difference becomes a manager-visible cash gap with a reason.
- **Director-only fill button:** auto-fills counts to match, for fast rehearsals; hidden from judges otherwise.

### D7. Visit plan `/officer/plan`

Purpose: show the agentic plan as the officer experiences it — generated, editable, approved.
- **Generate:** runs a ~2.5 s four-step animation (gather→draft→validate→await approval) then shows a pre-written
  variant (disaster variant if a flood is active). Offline it explains the plan needs internet but the grid still works.
- **Review/edit:** reorder items (up/down), change each action from the allowed set, remove items, add a member.
  In a disaster centre only welfare is selectable. These edits are real and stored.
- **Approve / regenerate / reject:** approve stamps the plan and marks members on grid tiles; regenerate alternates
  variants; reject clears it.
- **Feature #21 field-verification rows:** for "uncertain" re-plan proposals, a reason dropdown + optional note +
  "যাচাই করেছি" button set the proposal to field-verified, feeding the manager's decision.

### D8. Borrower lookup `/p`, passbook `/p/:token`, print `/p/:token/print`, phone `/sim/phone`

- **Lookup:** two fields + open button. Real matching is attempted, but *any* input opens the demo passbook (an info
  banner says so), so judges can never get stuck. A privacy note explains the real product's second factor.
- **Passbook:** large-type Bangla document derived from the server view: summary figures, next due, full history with
  struck-through corrections, paused weeks as বিরতি, a support line + collapsible previous schedule when re-planned,
  collapsible savings, QR modal (snapshot hash), print link, code, last-updated. It never leaks phone/risk/flags/notes.
- **Print slip:** black-and-white half-A4 with symbols instead of colours, last 8 weeks, big next due, QR with snapshot,
  code, printed date, sample label; the print button opens the browser dialog.
- **Simulated phone:** borrower selector, inbox, message detail, voice playback (labelled demo audio for two borrowers),
  and a balance-check sender/text/send box producing balance/privacy/usage replies. It demonstrates the feature-phone
  experience end to end.

### D9. Manager dashboard `/manager`

Purpose: live branch health from the server view. Headline cards link to their screens; open-items and disaster cards
summarise workload; the Feature #21 budget and provision cards show re-plan cost and estimated provisioning; the two
charts show arrears by centre and the 12-week collection trend; cash gaps and the latest brief complete the picture.
Because it reads the server view, it is the screen that visibly "jumps" when the officer syncs.

### D10. Risk radar `/manager/risk`

Purpose: explainable early warning. Filters narrow by centre/band/disaster; the benchmark strip is example-labelled;
rows show band, reasons, live arrears, last payment, a Feature #21 class pill + view-proposal link, and a "why" expander
with seven contribution bars. Disaster-adjusted and new-data notes keep it honest about what the mockup can and cannot do.

### D11. Entry guard `/manager/guard`

Purpose: the manager's "check and decide" queue. Rule flags (live) and model flags (pre-written) are listed with reasons.
Dismiss marks fine; correct opens a prefilled typo dialog requiring a note and appends reversal+correct entries plus a
corrected receipt. Model flags group per officer (night burst / drift).

### D12. Conflicts `/manager/conflicts`

Purpose: resolve two-officer double entries. Side-by-side committed vs incoming with context; three decisions (keep
committed / accept incoming / keep both) with required notes and a keep-both confirm; resolved items are immutable.
Decisions append real entries and update the officer's lights at next refresh.

### D13. Brief `/manager/brief`

Purpose: a readable weekly summary with guaranteed-correct numbers. Generate animates three steps then fills a pre-written
sentence shape from live KPIs (including re-plan counts). The wrong-draft button + digit verifier demonstrate the real
verifier catching an error; a button returns to the verified text.

### D14. Disaster `/manager/disaster`

Purpose: switch the branch into a flood posture. Centre toggles + simulated warning + off; turning on changes banners,
risk, plan, reminders and the off-day rule; pause checkboxes + approve create disaster_hold amendments (2 weeks, 4 for
support band) that move dues and show as paused in passbooks.

### D15. Messages `/manager/messages`

Purpose: the simulated SMS/voice log. Filters + a table of every simulated message; row click opens full detail with audio
for voice rows and "give a slip" for phone-less borrowers. The top label states no real SMS was sent.

### D16. Reports `/manager/reports`

Purpose: a real downloadable CSV. Month select + count + download; the file is built in-browser with BOM, CRLF, proper
quoting, formula-injection protection, ASCII numbers, is_sample=true and re-plan columns.

### D17. Kisti Sahayak `/manager/replan` (Feature #21)

Purpose: fair, rule-bound instalment relief. Generate produces priority-sorted proposals with pre-written cause classes;
the budget and provision cards show cost and estimated provisioning; the table shows class, arrears, days overdue, loan
class, option and status; the detail panel shows before/after weeks, cash cost, and approve/change/reject/revoke. Over-budget
approval requires a confirm. Approvals append amendments and write support SMS; everything downstream derives from the
effective schedule. The Director's ceiling slider changes which proposals fit.

---

## Part E — The Demo Director, control by control

- **Network chips (Auto/Online/Offline/Flaky):** Auto follows the real browser online/offline events (so airplane mode on a
  phone works); Online/Offline force it; Flaky fails exactly the first batch then succeeds, deterministically.
- **Server asleep:** makes the next simulated request take ~6 s and shows the cold-start message, demonstrating thought
  about free-tier hosting.
- **Clock buttons:** reset to 7:30 AM, jump to 6 PM, jump to next morning — drive cash match, reminders and the next-day plan.
- **Second officer:** "sync Shapla's phone" injects the reversed-role conflict; "reveal night entries" shows the pre-written
  night-burst model flags.
- **Disaster:** simulated flood warning / off.
- **Messages:** create tomorrow's reminders (dedup per member+template+date).
- **Speed:** Normal/Fast halves latencies for rehearsal.
- **Script checklist:** auto-ticks demo milestones and shows average entry time, keeping a presenter on track.
- **Kisti Sahayak:** generate proposals (4-step animation) + weekly ceiling % slider.
- **Reset everything:** rebuilds fixtures, clears live entries/proposals/amendments, resets clock and network.

---

## Part F — Mechanics worth understanding

- **Sync state machine:** saved → syncing → synced | conflict; discarded for manager-cancelled. Replay check by client id
  makes Sync idempotent. Going offline mid-batch returns items to saved (nothing lost). Snapshot refresh after each batch
  keeps the phone consistent with the server.
- **Oldest-first allocation:** a payment settles its own tagged week first; any excess spills to the oldest unpaid weeks
  (catch-up/advance). Arrears = unpaid past weeks. This keeps a typo week at ৳৩০ until corrected, and makes catch-up behave
  correctly.
- **Re-plan guardrails:** eligibility gate (clean streak, voucher cap, arrears ≤ one instalment, no open flag, not in
  disaster); weekly cash ceiling; greedy priority = remaining × (next tier rate − current tier rate) × risk prob ÷ cash cost;
  over-ceiling → queued_over_budget; total payable never changes; only future weeks move; revocation restores.
- **QR snapshot:** the `#s=` hash encodes version, borrower, time and live events; another device rebuilds fixtures + snapshot
  to show today's payments with no server.
- **i18n:** every UI string lives in Bangla+English dictionaries; the toggle re-renders everything and switches digit systems.
  Simulated message payloads and names stay Bangla as content.
- **Compliance:** ESLint forbids fetch/axios/WebSocket/storage/speech/AI imports and forbids screens importing the mock layer;
  only the demo-clock module reads the device clock. Reload resets because nothing is persisted.

---

## Part G — A guided 2-minute path (recap)

1. `/` → scroll, play with the expanding sync showcase.
2. Director → Offline. `/officer` → centre ০১ → tap রহিমা, keypad করিমা ৩০০, swipe আমেনা, tap সালমা → 4 grey lights; manager unchanged.
3. Director → Online → greens + one red; receipts appear; dashboard jumps.
4. `/manager/conflicts` → accept incoming; `/manager/guard` → correct ফাতেমা ৩০→৩০০.
5. `/manager/replan` → generate → approve সুফিয়া → budget rises, SMS written, officer tile shows বিরতি.
6. `/p` → any input → passbook; QR on another device; `/sim/phone` → inbox + balance check.
7. Director → flood → disaster posture; then reset.

This path touches every major mechanic: offline queue, sync, conflict, correction, cash, risk, re-plan, borrower transparency,
and disaster mode — the whole product in two minutes.
