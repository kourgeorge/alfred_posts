// JavaScript port of tests/test_connection_check.py, with the Graph API mocked.
import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { checkConnection } from '../../server/connection.js';
import { CONNECTION_SETTINGS_ERROR, CommandFailed, Studio } from '../../server/service.js';
import { MemoryStore } from '../../server/store.js';
import { validateCommand } from '../../gateway/core.js';

afterEach(() => mock.restoreAll());

const TOKEN = 'SECRET-PAGE-TOKEN-123';
const NOW = new Date(Date.UTC(2026, 10, 29));
const config = extra => ({ fb_graph_version: 'v23.0', fb_page_access_token: TOKEN, fb_page_id: '111', ...extra });

function graph({ debug, page, debugStatus = 200, pageStatus = 200 } = {}) {
  debug ??= { data: { is_valid: true, type: 'PAGE', profile_id: '111', expires_at: 0,
    scopes: ['pages_manage_posts', 'pages_read_engagement', 'pages_show_list'] } };
  page ??= { id: '111', name: 'Alfred' };
  const calls = [];
  mock.method(globalThis, 'fetch', async url => {
    url = new URL(url); calls.push(url);
    if (url.pathname.endsWith('/debug_token')) return Response.json(debug, { status: debugStatus });
    if (url.pathname.endsWith('/111')) return Response.json(page, { status: pageStatus });
    throw new Error(`Unexpected request to ${url.pathname}`);
  });
  return { calls, debug, page };
}
const find = (result, id, permission) => result.checks.find(c => c.id === id && c.permission === permission);

test('all good: valid Page token, permissions granted; Instagram not supported here', async () => {
  graph();
  const result = await checkConnection(config(), { now: NOW });
  assert.equal(result.ok, true);
  assert.equal(find(result, 'token_valid').expires_at, null);
  assert.equal(find(result, 'page_access').page_name, 'Alfred');
  assert.deepEqual(result.checks.filter(c => c.id === 'permission').map(c => [c.permission, c.ok]),
    [['pages_manage_posts', true], ['pages_read_engagement', true], ['pages_show_list', true]]);
  assert.equal(find(result, 'ig_unsupported').ok, null);
});

test('the expiry date is shown', async () => {
  const { debug } = graph();
  debug.data.expires_at = Date.UTC(2027, 0, 1) / 1000;
  assert.equal(find(await checkConnection(config(), { now: NOW }), 'token_valid').expires_at, '2027-01-01T00:00:00Z');
});

test('expired and invalid tokens fail and skip the other checks', async () => {
  const { calls } = graph({ debug: { data: { is_valid: false, expires_at: NOW.getTime() / 1000 - 60 } } });
  let result = await checkConnection(config(), { now: NOW });
  assert.equal(result.ok, false);
  assert.equal(find(result, 'token_expired').ok, false);
  assert.equal(find(result, 'permission', 'pages_manage_posts').ok, null);
  assert.equal(calls.length, 1);
  mock.restoreAll();
  graph({ debug: { error: { code: 190, message: `Bad ${TOKEN}` } }, debugStatus: 400 });
  result = await checkConnection(config(), { now: NOW });
  assert.equal(result.ok, false);
  assert.equal(find(result, 'token_invalid').ok, false);
});

test('a missing permission is named', async () => {
  const { debug } = graph();
  debug.data.scopes = ['pages_read_engagement', 'pages_show_list'];
  const result = await checkConnection(config(), { now: NOW });
  assert.equal(result.ok, false);
  assert.deepEqual(result.checks.filter(c => c.ok === false).map(c => c.permission), ['pages_manage_posts']);
});

test('a token for another Page fails; a user token with Page access passes', async () => {
  const { debug } = graph();
  debug.data.profile_id = '222';
  assert.equal(find(await checkConnection(config(), { now: NOW }), 'page_no_access').ok, false);
  mock.restoreAll();
  const user = graph({ page: { id: '111', name: 'Alfred', access_token: 'OTHER-SECRET' } });
  Object.assign(user.debug.data, { type: 'USER', profile_id: '5' });
  const result = await checkConnection(config(), { now: NOW });
  assert.equal(result.ok, true);
  assert.ok(!JSON.stringify(result).includes('OTHER-SECRET'));
});

test('Instagram not linked to the Page, or linked to another account', async () => {
  graph({ page: { id: '111', name: 'Alfred' } });
  let result = await checkConnection(config({ ig_user_id: '999' }), { now: NOW, instagram: true });
  assert.equal(result.ok, false);
  assert.equal(find(result, 'ig_not_linked').ok, false);
  mock.restoreAll();
  const { debug } = graph({ page: { id: '111', name: 'Alfred', instagram_business_account: { id: '888' } } });
  debug.data.scopes.push('instagram_basic', 'instagram_content_publish');
  result = await checkConnection(config({ ig_user_id: '999' }), { now: NOW, instagram: true });
  assert.equal(find(result, 'ig_mismatch').linked_id, '888');
  assert.equal(find(result, 'permission', 'instagram_manage_insights').ok, false);
});

test('the token is never in the output, the saved state or the failure message', async () => {
  for (const options of [{}, { debug: { error: { message: TOKEN } }, debugStatus: 400 }, { page: { error: { message: TOKEN } }, pageStatus: 400 }]) {
    mock.restoreAll(); graph(options);
    assert.ok(!JSON.stringify(await checkConnection(config(), { now: NOW })).includes(TOKEN));
  }
  mock.restoreAll(); graph();
  const store = new MemoryStore();
  const app = new Studio(store, () => ({ config: config() }), { clock: () => NOW });
  await app.command({ id: 'check-connection-1', action: 'check_connection' });
  assert.equal(store.state.connection_check.ok, true);
  assert.equal(store.state.operations[0].status, 'complete');
  assert.ok(!JSON.stringify(store.state).includes(TOKEN));

  const broken = new Studio(store, () => { throw new Error(`Missing required setting ${TOKEN}`); });
  await assert.rejects(broken.command({ id: 'check-connection-2', action: 'check_connection' }),
    error => error instanceof CommandFailed && error.message === CONNECTION_SETTINGS_ERROR);
});

test('the gateway allows the check command', () => {
  assert.doesNotThrow(() => validateCommand({ id: 'check-1', action: 'check_connection' }));
});
