import { defineConfig } from 'vitest/config';

// One test run for the whole project: backend/test, frontend/test and shared/test.
// (The browser tests in frontend/test/browser are *.spec.ts and run with `npm run test:browser`.)
export default defineConfig({
  test: { include: ['{backend,frontend,shared}/test/**/*.test.{ts,tsx}'], environment: 'node' },
});
