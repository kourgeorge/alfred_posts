import { describe, expect, it } from 'vitest';
import { type Check, checkConnection } from '../../../src/server/providers/connection.js';
import type { GraphConfig } from '../../../src/server/providers/facebook.js';

const TOKEN = 'SECRET-PAGE-TOKEN-123';
const NOW = new Date('2026-11-29T00:00:00Z');
const ALL_SCOPES = [
  'pages_manage_posts',
  'pages_read_engagement',
  'pages_show_list',
  'instagram_basic',
  'instagram_content_publish',
  'instagram_manage_insights',
];
const config = (extra: Partial<GraphConfig> = {}): GraphConfig => ({
  fbGraphVersion: 'v23.0',
  fbPageAccessToken: TOKEN,
  fbPageId: '111',
  igUserId: '999',
  ...extra,
});

interface GraphOptions {
  debug?: any;
  page?: any;
  debugStatus?: number;
  pageStatus?: number;
}

function graph({ debug, page, debugStatus = 200, pageStatus = 200 }: GraphOptions = {}) {
  const debugBody = debug ?? {
    data: { is_valid: true, type: 'PAGE', profile_id: '111', expires_at: 0, scopes: [...ALL_SCOPES] },
  };
  const pageBody = page ?? { id: '111', name: 'Alfred', instagram_business_account: { id: '999' } };
  const calls: { path: string; query: Record<string, string> }[] = [];
  const fn = (async (url: string) => {
    const u = new URL(url);
    calls.push({ path: u.pathname, query: Object.fromEntries(u.searchParams) });
    if (u.pathname.endsWith('/debug_token')) return new Response(JSON.stringify(debugBody), { status: debugStatus });
    if (u.pathname.endsWith('/111')) return new Response(JSON.stringify(pageBody), { status: pageStatus });
    throw new Error(`Unexpected request ${url}`);
  }) as unknown as typeof fetch;
  return { fn, calls, debugBody };
}

const run = (g: ReturnType<typeof graph>, cfg = config(), options: { instagram?: boolean } = {}) =>
  checkConnection(cfg, { now: NOW, fetchFn: g.fn, ...options });
const byId = (result: { checks: Check[] }, id: string, permission?: string) =>
  result.checks.find((c) => c.id === id && c.permission === permission)!;

describe('checkConnection', () => {
  it('passes when everything is good', async () => {
    const result = await run(graph());
    expect(result.ok).toBe(true);
    expect(result.checks.every((c) => c.ok === true)).toBe(true);
    expect(result.checked_at).toBe('2026-11-29T00:00:00Z');
    expect(byId(result, 'token_valid').expires_at).toBeNull();
    expect(byId(result, 'page_access').page_name).toBe('Alfred');
    expect(byId(result, 'ig_linked').ig_user_id).toBe('999');
    expect(result.checks.filter((c) => c.id === 'permission').map((c) => c.permission)).toEqual(ALL_SCOPES);
  });

  it('shows the expiry date', async () => {
    const g = graph();
    g.debugBody.data.expires_at = Date.parse('2027-01-01T00:00:00Z') / 1000;
    expect(byId(await run(g), 'token_valid').expires_at).toBe('2027-01-01T00:00:00Z');
  });

  it('flags an expired token and skips the rest', async () => {
    const g = graph({
      debug: { data: { is_valid: false, expires_at: NOW.getTime() / 1000 - 60, scopes: ALL_SCOPES } },
    });
    const result = await run(g);
    expect(result.ok).toBe(false);
    expect(byId(result, 'token_expired').ok).toBe(false);
    expect(byId(result, 'permission', 'pages_manage_posts').ok).toBeNull();
    expect(g.calls).toHaveLength(1);
  });

  it('flags an invalid token', async () => {
    const result = await run(graph({ debug: { error: { code: 190, message: `Bad token ${TOKEN}` } }, debugStatus: 400 }));
    expect(result.ok).toBe(false);
    expect(byId(result, 'token_invalid').ok).toBe(false);
  });

  it('names a missing permission', async () => {
    const g = graph();
    g.debugBody.data.scopes = ALL_SCOPES.filter((s) => s !== 'pages_manage_posts');
    const result = await run(g);
    expect(result.ok).toBe(false);
    expect(result.checks.filter((c) => c.ok === false).map((c) => [c.id, c.permission])).toEqual([
      ['permission', 'pages_manage_posts'],
    ]);
  });

  it('still passes without the optional stats permission', async () => {
    const g = graph();
    g.debugBody.data.scopes = ALL_SCOPES.slice(0, -1);
    const result = await run(g);
    expect(result.ok).toBe(true);
    expect(byId(result, 'permission', 'instagram_manage_insights').ok).toBe(false);
  });

  it('flags a token for another page', async () => {
    const g = graph();
    g.debugBody.data.profile_id = '222';
    const result = await run(g);
    expect(result.ok).toBe(false);
    expect(byId(result, 'page_no_access').page_id).toBe('111');
  });

  it('accepts a user token that gets a page token, without keeping it', async () => {
    const g = graph({
      page: { id: '111', name: 'Alfred', access_token: 'OTHER-SECRET', instagram_business_account: { id: '999' } },
    });
    Object.assign(g.debugBody.data, { type: 'USER', profile_id: '5' });
    const result = await run(g);
    expect(result.ok).toBe(true);
    expect(JSON.stringify(result)).not.toContain('OTHER-SECRET');
    expect(g.calls[1]?.query.fields).toContain('access_token');
  });

  it('flags Instagram not linked, or linked to another account', async () => {
    const none = await run(graph({ page: { id: '111', name: 'Alfred' } }));
    expect(none.ok).toBe(false);
    expect(byId(none, 'ig_not_linked').ok).toBe(false);
    const other = await run(graph({ page: { id: '111', name: 'Alfred', instagram_business_account: { id: '888' } } }));
    expect(other.ok).toBe(false);
    expect(byId(other, 'ig_mismatch').linked_id).toBe('888');
  });

  it('flags a missing Instagram ID', async () => {
    expect(byId(await run(graph(), config({ igUserId: '' })), 'ig_id_missing').ok).toBe(false);
  });

  it('skips Instagram when asked', async () => {
    const result = await run(graph(), config(), { instagram: false });
    expect(byId(result, 'ig_unsupported').ok).toBeNull();
    expect(result.ok).toBe(true);
  });

  it('never puts the token in the result', async () => {
    const graphs = [
      graph(),
      graph({ debug: { error: { message: TOKEN } }, debugStatus: 400 }),
      graph({ page: { error: { message: TOKEN } }, pageStatus: 400 }),
    ];
    for (const g of graphs) expect(JSON.stringify(await run(g))).not.toContain(TOKEN);
  });
});
