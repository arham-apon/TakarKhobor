# Rule 5.3 guardrails & pre-submission checklist (plan 1.2 / 2.2 / 8.2)

## Allowed (before 11 Dec 12:00 PM)
Static frontend code, in-memory state, frontend-only calculations, static data files, images,
pre-recorded audio clips, documentation, build configuration.

## Forbidden
- Backend / server / API route / serverless function / `functions/` folder / DB schema.
- Network calls for data: `fetch`, `axios`, WebSockets; third-party API keys.
- AI/ML implementation: LLM SDKs, AI service calls, in-browser models, browser
  speech-recognition/synthesis, risk "formula" pretending to be a model.
- Data-generator scripts in Python or Node (fixtures are hand-authored, expanded by a tiny frontend function).
- Browser storage: `localStorage`, `sessionStorage`, IndexedDB, cookies for data.

## Automatic enforcement
`eslint.config.js` configures:
- `no-restricted-globals`: fetch, XMLHttpRequest, WebSocket, localStorage, sessionStorage,
  indexedDB, SpeechRecognition, webkitSpeechRecognition, speechSynthesis.
- `no-restricted-imports`: HTTP/AI/storage/server packages; and `src/mock/**` inside
  `src/features/**` / `src/components/**` (architecture boundary).
- `no-restricted-syntax`: `Date.now()` / `new Date()` outside `src/lib/clock` (demo clock only).

## Pre-submission text searches (auditor runs these)
- `fetch(`, `XMLHttpRequest`, `WebSocket`, `localStorage`, `sessionStorage`, `indexedDB`,
  `SpeechRecognition`, `speechSynthesis` → none in `src/`.
- `api key`, `apiKey`, `API_KEY` → none.
- `functions/` folder → absent. `.py` files → absent. `.sql` → absent.
- `package.json` → no HTTP client, AI, database or persistence library (express removed).
- `npm run lint`, `npm run test`, `npm run build` → all pass.
- Every sample-data screen shows the tag; every pre-written AI output carries its ডেমো label;
  audio carries its label.

## Audio disclosure
The two clips in `public/audio/` are locally synthesized demo TONES (no human voice, no AI TTS).
Every player labels them: "নমুনা অডিও — ডেমো টোন, মানুষের কণ্ঠ নয়; চূড়ান্ত পণ্যে AI voice".
The full message text is always shown beside the player.

## AI-assisted creation disclosure (rule 7.2)
The mockup code and fixture data were authored with an AI coding assistant (DeepSeek Harness /
DeepSeek model). No AI service is called at runtime; no AI-generated media is used except the
locally synthesized demo tones described above.
