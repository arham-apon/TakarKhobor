import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';

/**
 * Rule 5.3 compliance guardrails (plan 2.2).
 * - Restricted globals: no network, storage or speech APIs anywhere in app code.
 * - Restricted imports: no HTTP / AI / persistence packages; features & components
 *   may never import from src/mock (the simulation layer is reached only via the Repo seam).
 * - The device clock may only be read inside src/lib/clock (demo clock, plan 3.4).
 */
const restrictedGlobals = [
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'SpeechRecognition',
  'webkitSpeechRecognition',
  'speechSynthesis',
].map((name) => ({
  name,
  message: `Mockup rule 5.3: no network or storage APIs before 11 Dec ("${name}" is forbidden).`,
}));

const forbiddenPackages = [
  'axios',
  'node-fetch',
  'cross-fetch',
  'ky',
  'superagent',
  'socket.io-client',
  'openai',
  'groq-sdk',
  '@anthropic-ai/sdk',
  '@google/generative-ai',
  '@google/genai',
  'langchain',
  '@langchain/core',
  '@langchain/langgraph',
  '@langchain/openai',
  '@tensorflow/tfjs',
  'onnxruntime-web',
  'idb',
  'idb-keyval',
  'dexie',
  'localforage',
  'pouchdb',
  'express',
  'http',
  'https',
  'net',
  'ws',
];

export default [
  { ignores: ['dist/**', 'node_modules/**', 'public/**', 'plan/**'] },
  js.configs.recommended,
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.browser },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'no-restricted-globals': ['error', ...restrictedGlobals],
      'no-restricted-imports': [
        'error',
        {
          paths: forbiddenPackages.map((name) => ({
            name,
            message: `Mockup rule 5.3: "${name}" is a network/AI/storage/server package and is forbidden before 11 Dec.`,
          })),
        },
      ],
    },
  },
  {
    // Folder boundary: screens and shared components never touch the simulation layer.
    files: ['src/features/**/*.{js,jsx}', 'src/components/**/*.{js,jsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: forbiddenPackages.map((name) => ({
            name,
            message: `Mockup rule 5.3: "${name}" is forbidden before 11 Dec.`,
          })),
          patterns: [
            {
              group: ['**/mock/**', '@/mock/**', '../mock/**', '../../mock/**', '../../../mock/**'],
              message: 'Architecture rule 1.3: features/ and components/ must use the Repo seam (src/data), never src/mock.',
            },
          ],
        },
      ],
    },
  },
  {
    // Only the demo clock may read the device clock (plan 3.4).
    files: ['src/**/*.{js,jsx}'],
    ignores: ['src/lib/clock/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
          message: 'Use the demo clock (src/lib/clock) instead of Date.now() — plan 3.4.',
        },
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: 'Use the demo clock (src/lib/clock) instead of new Date() — plan 3.4.',
        },
      ],
    },
  },
  {
    // Live mode (VITE_API_URL set): only the API client layer may use the network and storage.
    files: ['src/data/live/**/*.js'],
    rules: {
      'no-restricted-globals': ['error', ...restrictedGlobals.filter((g) => !['fetch', 'localStorage'].includes(g.name))],
    },
  },
  {
    files: ['*.config.js', 'src/**/__tests__/**/*.{js,jsx}'],
    languageOptions: { globals: { ...globals.node } },
    rules: {
      'no-restricted-syntax': 'off',
      'no-console': 'off',
    },
  },
];
