import { defineConfig } from '@playwright/test';

// The browser tests run against `vite preview` of the new dashboard build (dist/web). The server is not
// needed: every test either uses the demo or answers the /api calls itself.
const port = 5189;

export default defineConfig({
  testDir: './test/browser',
  timeout: 30000,
  fullyParallel: true,
  use: { baseURL: `http://127.0.0.1:${port}`, headless: true, screenshot: 'only-on-failure' },
  projects: [
    { name: 'chrome', use: { channel: 'chrome' } },
    { name: 'mobile-webkit', testMatch: ['mobile.spec.ts', 'i18n.spec.ts', 'camera.spec.ts', 'caption-styles.spec.ts', 'news.spec.ts', 'models.spec.ts'], use: { browserName: 'webkit' } },
  ],
  webServer: {
    command: `npx vite build --config src/web/vite.config.ts && npx vite preview --config src/web/vite.config.ts --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}`, reuseExistingServer: false, timeout: 120000,
  },
});
