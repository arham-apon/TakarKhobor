# Scenario walkthrough checklist (plan 8.1) — run by hand on the local dev server

| # | Step | Expected |
|---|---|---|
| S1 | Open `/` | Banner, three persona buttons |
| S2 | Officer → centre ০১, Director → Offline | Chip "অফলাইন" |
| S3 | Tap রহিমা খাতুন, long-press করিমা → ৩০০, swipe আমেনা, tap সালমা | 4 grey lights, counter ৪; manager dashboard unchanged |
| S4 | Voice v1 offline | Clip pending, counter ৫ |
| S5 | Director → Online | Blue then green for 3; সালমা red; v1 transcribed; picker for রহিমা |
| S6 | Pick রহিমা বেগম, confirm v1 | New green entries (payment + savings) |
| S7 | Manager → messages | Receipts for রহিমা খাতুন, রহিমা বেগম (with savings), করিমা; none for আমেনা or সালমা |
| S8 | Passbook করিমা → QR → open on second device/window | Shows ৩০০ partial today |
| S9 | Manager → conflicts → accept incoming | Reversal + entry; সালমা green on officer phone; corrected receipt |
| S10 | Guard → correct ফাতেমা ৩০ → ৩০০ | History shows correction; totals right |
| S11 | Risk Radar → why for আমেনা | Reasons + contributions; example labels |
| S12 | Director → flood warning | Banners, নাসরিন band change, plan variant C |
| S13 | Approve pause, reminders | Disaster messages; জোহরা audio plays with label |
| S14 | Cash Match at 6 PM (Director jump) | Matches or shows the conflict-related gap explained |
| S15 | Brief → generate | Numbers equal dashboard; verified badge |
| S16 | CSV → download | Bangla readable, ASCII numbers, BOM |
| S17 | Reload | Everything back to the start state |

Unit tests (`npm run test`) cover: schedule maths (3+ loan sizes), story arrears, oldest-first
allocation + catch-up, correction totals, cash-match example, typo rule ৩০/৩০০ & ৫০০০/৫০০,
digit conversion + lakh grouping, QR snapshot round-trip, CSV comma/quote escaping, KPI hand set.
