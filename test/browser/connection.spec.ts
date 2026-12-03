// @ts-nocheck -- browser tests are written loosely (page.evaluate callbacks, sample state); running them is the check.
import { test, expect } from '@playwright/test';
import { demoState } from '../../web/lib/demo.ts';
import { translations } from '../../web/i18n/translations.ts';

const result = {
  checked_at: '2026-11-29T10:00:00Z', ok: false, checks: [
    { network: 'facebook', id: 'token_valid', ok: true, expires_at: '2027-01-01T00:00:00Z' },
    { network: 'facebook', id: 'page_access', ok: true, page_id: '1234567890', page_name: 'Alfred', token_type: 'page' },
    { network: 'facebook', id: 'permission', ok: false, permission: 'pages_manage_posts', optional: false },
    { network: 'facebook', id: 'permission', ok: true, permission: 'pages_read_engagement', optional: false },
    { network: 'instagram', id: 'permission', ok: true, permission: 'instagram_basic', optional: false },
    { network: 'instagram', id: 'ig_not_linked', ok: false, ig_user_id: '999' }] };

test('Test connection shows the pass and fail list', async ({ page }) => {
  const remote = demoState();
  const commands = [];
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/commands') {
      const command = route.request().postDataJSON(); commands.push(command);
      remote.connection_check = result;
      remote.operations.unshift({ id: command.id, action: command.action, status: 'complete', result: null });
      return route.fulfill({ status: 204, body: '' });
    }
    await route.fulfill({ json: path === '/api/login' ? { token: 'session', repository: 'kourgeorge/alfred_posts_automation' }
      : path === '/api/secrets' ? { secrets: [{ name: 'FB_PAGE_ACCESS_TOKEN' }] } : remote });
  });
  await page.goto('/#settings');
  await page.getByLabel('Password', { exact: true }).fill('password');
  await page.getByRole('button', { name: 'Open studio', exact: true }).click();
  const facebook = page.locator('.connection-test[data-network="meta"]');
  const instagram = facebook;
  await expect(page.getByRole('button', { name: 'Test connection', exact: true })).toHaveCount(1);
  await expect(facebook.locator('li')).toHaveCount(0);
  await facebook.getByRole('button', { name: 'Test connection', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('Connection test finished');
  expect(commands.map(c => c.action)).toEqual(['check_connection']);
  await expect(facebook.locator('li')).toHaveCount(6);
  await expect(facebook).toContainText('Some checks need attention.');
  await expect(facebook.locator('li.check-pass').first()).toContainText('The token works. It expires on');
  await expect(facebook.locator('li.check-pass').first()).toContainText('2027');
  await expect(facebook).toContainText('The token can post to the page Alfred.');
  await expect(facebook.locator('li.check-fail').first()).toContainText('Permission pages_manage_posts is missing.');
  await expect(facebook.locator('li.check-fail').first()).toContainText('Make a new token with pages_manage_posts ticked, then save it here.');
  await expect(facebook.locator('li.check-fail [role="img"]').first()).toHaveAttribute('aria-label', 'Failed');
  await expect(instagram.locator('li.check-fail').nth(1)).toContainText('The page has no linked Instagram business account.');

  // The same list in Hebrew.
  await page.locator('[data-language]').click();
  await page.getByRole('menuitemradio', { name: 'עברית', exact: true }).click();
  await expect(instagram.locator('li.check-fail').nth(1)).toContainText(translations['The page has no linked Instagram business account.'][0]);
});

test('every connection check string has Hebrew and Arabic', () => {
  for (const key of ['Test connection', 'Connection test finished', 'All checks passed.', 'Permission {name} is missing.',
    'The token expired on {date}.', 'Facebook did not accept the token.', 'The page has no linked Instagram business account.',
    'Instagram is not supported in this installation.', 'Missing (optional)', 'Passed',
    'Save the Facebook page access token, the Facebook page ID and the OpenAI API key, then test the connection again.']) {
    expect(translations[key], key).toHaveLength(2);
    expect(translations[key].every(text => text && text !== key), key).toBeTruthy();
  }
});
