import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

// The browser tests run against `vite preview` of the dashboard build (dist/web). The server is not
// needed: every test either uses the demo or answers the /api calls itself.
// Run them from the project folder: `npm run test:browser`.
const port = 5190;
const projectDir = fileURLToPath(new URL('../../', import.meta.url));

export default defineConfig({
  testDir: '.',
  timeout: 30000,
  fullyParallel: true,
  use: { baseURL: `http://127.0.0.1:${port}`, headless: true, screenshot: 'only-on-failure' },
  projects: [
    { name: 'chrome', use: { channel: 'chrome' } },
    { name: 'mobile-webkit', testMatch: ['mobile.spec.ts', 'i18n.spec.ts', 'camera.spec.ts', 'caption-styles.spec.ts', 'news.spec.ts', 'models.spec.ts'], use: { browserName: 'webkit' } },
  ],
  webServer: {
    command: `npx vite build && npx vite preview --host 127.0.0.1 --port ${port} --strictPort`,
    cwd: projectDir,
    url: `http://127.0.0.1:${port}`, reuseExistingServer: false, timeout: 120000,
  },
});
