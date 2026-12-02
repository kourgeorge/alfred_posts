import { defineConfig } from '@playwright/test';

// The browser tests run against `vite preview` of the new dashboard build (dist/web). The server is not
// needed: every test either uses the demo or answers the /api calls itself.
const port = 5190;
// The old dashboard (web/) keeps its own specs in tests/browser, on port 5189, until it is removed.
const oldPort = 5189;

export default defineConfig({
  testDir: './test/browser',
  timeout: 30000,
  fullyParallel: true,
  use: { baseURL: `http://127.0.0.1:${port}`, headless: true, screenshot: 'only-on-failure' },
  projects: [
    { name: 'chrome', use: { channel: 'chrome' } },
    { name: 'mobile-webkit', testMatch: ['mobile.spec.ts', 'i18n.spec.ts', 'camera.spec.ts', 'caption-styles.spec.ts', 'news.spec.ts', 'models.spec.ts'], use: { browserName: 'webkit' } },
    { name: 'old-chrome', testDir: './tests/browser', use: { channel: 'chrome', baseURL: `http://127.0.0.1:${oldPort}` } },
    { name: 'old-mobile-webkit', testDir: './tests/browser', testMatch: ['mobile.spec.js', 'i18n.spec.js', 'camera.spec.js', 'caption-styles.spec.js', 'news.spec.js', 'models.spec.js'], use: { browserName: 'webkit', baseURL: `http://127.0.0.1:${oldPort}` } },
  ],
  webServer: [{
    command: `npx vite build --config src/web/vite.config.ts && npx vite preview --config src/web/vite.config.ts --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}`, reuseExistingServer: false, timeout: 120000,
  }, {
    command: `npm run preview -- --port ${oldPort} --strictPort`, url: `http://127.0.0.1:${oldPort}`, reuseExistingServer: false,
  }],
});
