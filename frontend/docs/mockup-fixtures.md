# Fixture hand calculations (plan 3.2 verification)

Demo moment: **Monday 21 December 2026, 7:30 AM Asia/Dhaka**.
Centres ০১ (8:00) & ০২ (10:30) meet today; ০৩ met yesterday (Sun 20 Dec); ০৪'s current cycle
was last Tuesday (15 Dec). A borrower's `currentWeek = startWeeksAgo + 1`; the 12-letter pattern
covers weeks `currentWeek-12 … currentWeek-1`; weeks before that window are assumed paid in full
(pre-history) so arrears derive only from the pattern.

Schedule rule: `charge = round(principal × 0.12)`; `total = principal + charge`;
`weekly = round(total / 46 / 10) × 10`; `final = total − weekly × 45`.
principal 20500 → charge 2460, total 22960, weekly **500**, final 460.
principal 12500 → charge 1500, total 14000, weekly **300**, final 500.

## Story-borrower arrears (hand-checked, asserted in src/domain/__tests__/fixtures.test.js)

| Borrower | Pattern | Due | Short | Arrears hand-calc | Arrears |
|---|---|---|---|---|---|
| আমেনা খাতুন b-01-04 | PPPPPLSPSMSM | 500 | 300 | 2×500 (M) + 3×200 (S) | **1600** |
| নাসরিন আক্তার b-02-02 | PPPPPPPPMMSM | 500 | 300 | 3×500 (M) + 1×200 (S) | **1700** |
| ফাতেমা খাতুন b-01-06 | PPPPPTPPPPPP | 300 | — | 300−30 (T, week 9) | **270** |
| রহিমা খাতুন b-01-01 | PPPPPPPPPPPP | 500 | — | 0 | **0** |
| রহিমা বেগম b-01-02 | PPPPPPPPPPPP | 500 | — | 0 | **0** |
| করিমা আক্তার b-01-03 | PPPPPPPPPPPP | 500 | — | 0 (currentWeek 14) | **0** |
| সালমা বেগম b-01-05 | PPPPPPPPPPPP | 500 | — | 0 | **0** |
| জোহরা বেগম b-02-01 | PPPPPPPPPPPL | 500 | — | 0 (L paid) | **0** |

Savings: deposited only in P/L/C weeks. রহিমা খাতুন = (1 pre + 12) × 50 = 650.
আমেনা = (3 pre + 6 P + 1 L) × 20 = 200.

## The single hand-authored ledger event
শাপলা's `instalment_payment` 500 for সালমা (b-01-05), week 15, at **2026-12-21T07:15+06:00** —
after রিনা's 7:00 snapshot, so it is in the server view but not her phone view → the natural conflict.

## Determinism
Expanding the fixtures twice yields identical ids (`e-0001…`), amounts and timestamps
(asserted). Times: meeting time + memberNo × 40 s; late (L) at branch 15:00 three days later.
