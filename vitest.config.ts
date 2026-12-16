import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Solo i nostri test: la demo generata contiene file *.test.js che non vanno eseguiti.
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/setup.ts'],
    testTimeout: 20_000,
  },
});
