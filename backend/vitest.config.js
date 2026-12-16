import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.js'],
    testTimeout: 60000,
    hookTimeout: 120000,
    fileParallelism: false, // each file seeds its own in-memory PGlite database
    pool: 'forks',
  },
});
