# TakarKhobor mockup — screen-builder contract

Everything below already exists and MUST be reused. Do not modify shared files
(`src/components`, `src/data`, `src/domain`, `src/store`, `src/mock`, `src/app`, `src/lib`).
Create ONLY the feature files assigned to you.

## Hard rules (ESLint enforces; lint must pass on your files)
- JavaScript `.jsx` only, no TypeScript.
- `src/features/**` and `src/components/**` may NOT import from `src/mock/**`.
  Data comes from `@/data/hooks` and `@/data/repo` only.
- Forbidden globals anywhere: fetch, XMLHttpRequest, WebSocket, localStorage,
  sessionStorage, indexedDB, SpeechRecognition, webkitSpeechRecognition, speechSynthesis.
- Forbidden: `Date.now()` and `new Date()` (no-arg) outside `src/lib/clock`.
  Use `useDemoNow()` / `repo` timestamps. `new Date(isoString)` and
  `performance.now()` ARE allowed.
- No `console.log` (warn/error allowed). No unused vars (prefix `_` to ignore).
- React hooks rules apply. Keep components pure; effects cleaned up.

## Design system (TypeUI Organic — from plan PDF)
Use these existing CSS classes (defined in `src/index.css`), plus Tailwind utilities
with the token names: `bg-page bg-card bg-control bg-brand bg-brand-light bg-brand-soft
bg-brand-softer bg-teal bg-band text-ink text-body text-muted text-cream
text-success-strong text-warning-strong text-danger-strong border-hairline
rounded-md rounded-xl rounded-xxl rounded-band rounded-full font-serif font-sans`.
- Headings: `.h1 .h2 .h3 .h4 .h5 .h6` (serif, weight ≤500, tight tracking). Body: `.body-lg .body .sm .xs`.
- Buttons: `<Button variant="primary|secondary|outline|ghost|link|success|warning|danger" size="sm|lg" block>` from `@/components/Button`.
- Cards flat white + 1px hairline, ZERO shadow: `<Card>` / `<Panel>` (24px). Only Modal/Drawer/Sheet float.
- Badges `<Badge tone="success|warning|danger|neutral|brand|teal|outline">`, chips `<Chip active>`.
- Alerts `<Alert tone="info|success|warning|danger" onDismiss>`.
- Overlays: `<Modal open onClose title footer wide>`, `<Drawer … side>`, `<Sheet …>` from `@/components/Overlays`.
- Fields: `<Field label error hint><Input …/></Field>`, `<Select>`, `<Textarea>`, `<Stepper value onChange>` from `@/components/Fields`.
- `<Tabs tabs={[{id,label}]} active onChange pill>`, `<Toggle checked onChange label description>`, `<Checkbox>` from `@/components/Controls`.
- `<ProgressBar value max tone>`, `<StatCard label value sub to tone>`, `<EmptyState title body action>`,
  `<PageHeader title sub actions tag>`, `<Avatar name size>`, `<StatusChip status label>` from `@/components/Display`.
- `<SyncLight state withLabel>`, `<NetworkChip onClick>`, `<SampleTag>`, `<DemoLabel text>`,
  `<Keypad value onChange>` (ASCII digits in/out, Bangla display), `<QrCode value size>`,
  `<AudioPlayer src label note>`, `<SearchInput value onChange placeholder>`, `<Logo>`, `<PersonaSwitcher>`, `<LangToggle>`.
- Tables: `<table className="tbl">` with thead/th + tbody/td.
- Sentence case everywhere; never uppercase chrome; never white text on amber.
- Status pairs: success #0E7A41 on #E9F9F0; warning #A64E0B on #FFF3E6; danger #C73737 on #FDECEB.

## Data hooks (`@/data/hooks`)
useRepo(), useDemoNow(), useReference(), useCentres(), useBorrowers(centreId), useBorrower(id),
useAccount(borrowerId, view='server'|'phone'), useCentreSummary(centreId, view),
useQueue(phoneId), usePhone(phoneId), useVoiceQueue(), useCashQueue(), useUnsyncedCount(),
useNetwork(), useEffectiveNetwork(), useMessages(), useConflicts(), useFlags(), useCashRecords(),
useCashGaps(), useDisasterEvents(), useDisasterCentreIds(), usePauses(), useRiskList(), useKpis(),
useWeeklySeries(), usePlan(), useApprovedPlan(), useBrief(), useToasts(), usePersona(), useLang(),
useDirectorOpen(), useScript(), useEntryTimings(), usePassbook(token, hash).
`useAccount` returns `{ weeks:[{week,due,paid,status,paused,date}], arrears, arrearsWeeks, totalPaid,
totalDueToDate, remaining, savings, weekRemaining, nextDue:{week,date,amount}|null, paidWeeks }`.
Week status: paid|partial|missed|pending|paused|upcoming.

## Repo (`@/data/repo`, default export; also `useRepo()`)
Reads: reference(), centres(), borrowers(centreId), borrower(id), borrowerByToken(token), schedule(id),
currentWeek(id), officer(id), phoneEvents(borrowerId, phoneId), serverEvents(borrowerId),
account(id, view), accounts(view), centreSummary(centreId, view), expectedCashToday(phoneId),
queue(), voiceQueue(), cashQueue(), unsyncedCount(), network(), messages(), conflicts(), flags(),
cashRecords(), cashGaps(), disasterEvents(), disasterCentreIds(), pauses(), pausedWeeks(id),
riskList(), kpis(), weeklySeries(), plan(), approvedPlan(), brief(), planVariants(),
voiceUtterances(), nextUtterance(), passbook(token, hash), qrUrl(token), lookup(code, last4), csvRows(month).
Writes: recordEntry({borrowerId, amount, savings, source, note, timingMs, savingsOnly}) → {items, classification} | {error},
recordMissed(id, source), addSavings(id, amount), undo(itemId), syncNow(), addVoiceClip(utterance),
confirmVoice(clipId, resolvedDrafts[{borrowerId, amount, savings, source, transcript}]), discardVoice(clipId),
resolveConflict(id, 'keep_committed'|'accept_incoming'|'keep_both', note), dismissFlag(id),
correctFlag(id, newAmount, note), saveCash({counts, coins}), generatePlan({regenerate}) (async ~2.5s),
editPlan(patch), approvePlan(), rejectPlan(), generateBrief() (async ~2s), lastWeekNumbers(),
showWrongDraft(), verifyBrief() → {ok, wrong[]}, sendBalanceSms({senderBorrowerId, text}), exportCsv(month).
director: triggerFlood(), endFlood(), shaplaSyncPath2(), revealNightBurst(), createReminders(),
approvePauses(ids), jumpEvening(), jumpNextMorning(), resetClockOnly(), fillCashCounts() → {counts, coins},
setMode(m), setColdStart(b), setSpeed(s), reset(), activeDisasterCentreIds(), phoneViewEvents(st, phoneId).
Store UI actions (allowed via `useStore` from '@/store'): pushToast({kind, textBn, action:{label, onClick}, ms}),
dismissToast(id), setDirectorOpen(b).

## Domain helpers importable by features
`@/domain/ledger`: classifyAmount(amount, due, arrears, weekly) → {kind, type, confirmNeeded, blocked, labelBn, blockReasonBn}, weekStatusLabelBn(status).
`@/domain/normalize`: matchCandidates(query, borrowers), normalizeName, firstName, parseBalanceCode.
`@/domain/cash`: DENOMINATIONS, countTotal, emptyCounts.
`@/domain/schedule`: dueForWeek, dueDateForWeek.
`@/lib/bn`: toBnDigits, toAsciiDigits, formatMoney, formatNumber, formatPercent, formatDate, formatTime,
formatDateTime, formatShortDate, dateISO, addDaysISO, weekdayOfISO, BN_DAYS, BN_MONTHS.
`@/lib/i18n` dictionaries: use `useTranslation()` `t('…')` for chrome; plan-mandated Bangla strings stay literals.

## Mandatory honesty labels (exact text)
SampleTag = "নমুনা ডেটা — sample data" on every data screen.
"সিমুলেটেড — আসল SMS পাঠানো হয়নি" (messages), "ডেমো: স্ক্রিপ্ট করা ট্রান্সক্রিপ্ট" (voice),
"ডেমো: পূর্বলিখিত AI পরিকল্পনা" (plan), "ডেমো: AI লেখার নমুনা" (brief),
"ডেমো: পূর্বলিখিত স্কোর; আসল মডেল ১১ ডিসেম্বরের পর" + "উদাহরণ" on benchmark (risk),
"সিমুলেটেড সতর্কতা" (disaster), audio label t('borrower.audioLabel').
Borrower-facing screens (passbook/print/sim phone): ALL digits Bangla, always Bangla text.

## Self-check before finishing
Run: `npx eslint src/features/<your folders>` from `frontend/` and fix every error/warning.
Do NOT run build/test/dev server; do NOT touch files outside your assignment.
