# Decisions log

- **2026-12-05 07:30 (Asia/Dhaka)** — Mockup built locally in `frontend/` only (no `apps/web`),
  JavaScript + React + Tailwind v4, no TypeScript. All 20 features and all routes implemented.
- Repo seam = `src/data/repo.js` (DemoRepo) + `src/data/hooks.js`; screens never import `src/mock`.
- Allocation rule: a payment settles its tagged week first, excess spills oldest-first
  (keeps the ফাতেমা typo week at ৩০ until corrected; catch-up covers arrears).
- Pre-history weeks (before the 12-week pattern) assumed paid so story arrears match hand calcs.
- Audio: locally synthesized demo tones (no human voice available, no AI TTS used); labelled honestly.
- Fonts self-hosted (Newsreader, Noto Serif Bengali, Inter, Hind Siliguri) downloaded at build time;
  no runtime network calls.
- `express` removed from dependencies (server library not allowed in a frontend-only submission).
- No git operations, no deployment, no video (out of scope for this local build).
- Sign-off: local lint + test + build pass; dev-server routes verified.
