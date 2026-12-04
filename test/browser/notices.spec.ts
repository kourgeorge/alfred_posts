// @ts-nocheck -- browser tests are written loosely (page.evaluate callbacks, sample state); running them is the check.
import { test, expect } from '@playwright/test';
import { demoState } from '../../web/lib/demo.ts';

test('a long action shows a busy state, then a finished message (demo)', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore the demo' }).click();
  await page.getByRole('link', { name: 'Create a post' }).click();
  const generate = page.getByRole('button', { name: 'Generate photo draft' });
  await generate.click();
  // Busy: the progress notice says what is happening and the button cannot be pressed again.
  const banner = page.locator('#toast .progress-notice.working');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('Creating your draft');
  await expect(banner.locator('.pending-message')).not.toBeEmpty();
  await expect(banner.locator('.pending-elapsed')).toContainText('Elapsed');
  await expect(generate).toBeDisabled();
  // Finished: the busy notice goes and a finished message appears.
  await page.clock.fastForward(600);
  await expect(page.locator('#toast .progress-notice.working')).toHaveCount(0);
  await expect(page.locator('#toast .progress-notice.done')).toContainText('(demo only)');
  // A success message fades by itself.
  await page.clock.fastForward(7000);
  await expect(page.locator('#toast .progress-notice')).toHaveCount(0);
});

test('a failed request shows a readable error with Details and Retry, and it stays until dismissed', async ({ page }) => {
  const remote = demoState();
  let commands = 0;
  await page.clock.install();
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/commands') {
      commands++;
      if (commands === 1) return route.abort('connectionfailed');
      return route.fulfill({ status: 204, body: '' });
    }
    const body = path === '/api/login' ? { token: 'test-session' } : remote;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto('/#create');
  await page.getByLabel('Password', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Open studio' }).click();
  await page.getByRole('button', { name: 'Generate photo draft' }).click();

  const error = page.locator('#toast .error-notice');
  await expect(error).toContainText('Could not reach the studio');
  await expect(error).not.toContainText('Failed to fetch');
  await expect(page.locator('#toast .progress-notice.working')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Generate photo draft' })).toBeEnabled();

  // Details: the technical text is behind a toggle.
  await error.getByRole('button', { name: 'Details' }).click();
  await expect(error.locator('.error-notice-details')).toContainText('/commands');
  await error.getByRole('button', { name: 'Hide details' }).click();
  await expect(error.locator('.error-notice-details')).toHaveCount(0);

  // Errors do not fade.
  await page.clock.fastForward(30000);
  await expect(error).toBeVisible();

  // Retry sends the same request again.
  await error.getByRole('button', { name: 'Retry' }).click();
  await expect.poll(() => commands).toBe(2);
  await expect(page.locator('#toast .error-notice')).toHaveCount(0);
  await expect(page.locator('#toast .progress-notice.working')).toBeVisible();
});

test('progress is a floating overlay that stays while you move between pages (demo)', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore the demo' }).click();
  await page.getByRole('link', { name: 'Create a post' }).click();
  await page.getByRole('button', { name: 'Generate photo draft' }).click();
  const working = page.locator('#toast .progress-notice.working');
  await expect(working).toContainText('Creating your draft');
  await page.getByRole('link', { name: 'Schedule' }).click();
  await expect(working).toContainText('Creating your draft');
  await expect(page.locator('main .progress-notice')).toHaveCount(0);
  await page.clock.fastForward(600);
  await expect(working).toHaveCount(0);
  await expect(page.locator('#toast .progress-notice.done')).toBeVisible();
});
