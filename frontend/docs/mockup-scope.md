# Mockup scope (plan 1.1)

**Core flow the mockup proves without help:** officer records payments offline → they sync →
borrower gets a receipt and sees her passbook → manager sees who needs support and why.

**Supporting flows:** voice entry with name disambiguation, conflicts, Entry Guard, Cash Match,
Visit Plan, Disaster Mode, weekly brief, CSV, print slip, balance-check SMS.

**Openly not done:** no real speech recognition, no real model, no real SMS, no persistence
between reloads, no real multi-device sync.

## Simulation method per feature

| # | Feature | In the mockup it is… | Method |
|---|---|---|---|
| 1 | One-tap collection | Real | in-memory event log; balances recompute |
| 2 | Voice & text entry | Scripted AI, real checks | pre-written transcripts; name/amount checks live |
| 3 | Offline + sync lights | Simulated network, real state machine | browser online/offline + manual switch |
| 4 | Smart Visit Plan | Scripted AI, real editing | pre-written variants; reorder/approve real |
| 5 | Cash Match | Real | computed from in-memory log |
| 6 | Savings deposit | Real | same as #1 |
| 7 | Passbook | Real | derived from log; QR carries snapshot |
| 8 | Print slip | Real | browser print |
| 9 | Receipt SMS | Real templates, simulated delivery | Bangla templates into in-memory log |
| 10 | Reminders + voice | Real templates; pre-recorded audio | template text; labelled local demo-tone clip |
| 11 | Balance check SMS | Real | pattern match on typed text |
| 12 | Risk Radar | Scripted ML | pre-written scores/bands/reasons; example benchmarks labelled |
| 13 | Entry Guard | Real rules + scripted model flags | typo rule live; drift flags pre-written |
| 14 | Conflict review | Scripted event, real resolution | Director injects second officer; resolution appends reversals |
| 15 | Dashboard + CSV | Real | KPIs live; CSV built in browser |
| 16 | Weekly brief | Scripted text, real numbers | sentence template filled from live KPIs |
| 17 | Disaster Mode | Scripted feed, real switching | flood warning; banners/templates/plan/risk switch |
| 18 | Tamper-proof record | Real | append-only log; corrections are new events |
| 19 | Loan schedule | Real | 46-week instalment maths |
| 20 | Sample-data labels | Real | global banner + per-screen tags |
