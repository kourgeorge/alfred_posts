import { defineConfig } from 'vitest/config';

// One test run for the whole project: everything in test/ (server, lib/ and the website).
// (The browser tests in test/browser are *.spec.ts and run with `npm run test:browser`.)
export default defineConfig({
  test: { include: ['test/*.test.{ts,tsx}'], environment: 'node' },
});
