// Check the saved Facebook token: is it valid, does it reach the Page, and does it
// have the needed permissions. Mirrors studio/connection.py. This installation does
// not post to Instagram yet, so the Instagram part says "not supported here".
// The token is only sent to Facebook; it is never put in the result or logged.

export const FACEBOOK_PERMISSIONS = ['pages_manage_posts', 'pages_read_engagement', 'pages_show_list'];
export const INSTAGRAM_PERMISSIONS = ['instagram_basic', 'instagram_content_publish'];
// Not needed to post; needed later to read post stats.
export const OPTIONAL_PERMISSIONS = ['instagram_manage_insights'];

class GraphError extends Error {}

async function get(config, path, params) {
  const url = new URL(`https://graph.facebook.com/${config.fb_graph_version}/${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set('access_token', config.fb_page_access_token);
  let response, body = {};
  try { response = await fetch(url, { signal: AbortSignal.timeout(30000) }); }
  catch { throw new GraphError('Facebook request failed.'); }
  try { body = await response.json(); } catch { body = {}; }
  if (!response.ok || !body || typeof body !== 'object' || Array.isArray(body))
    throw new GraphError(`Facebook request failed (${response.status}).`);
  return body;
}

const iso = seconds => new Date(seconds * 1000).toISOString().replace('.000Z', 'Z');
const check = (network, id, ok, extra = {}) => ({ network, id, ok, ...extra });

/** Returns { checked_at, ok, checks: [...] }, the same shape as the Python worker. */
export async function checkConnection(config, { now = new Date(), instagram = false } = {}) {
  const pageId = String(config.fb_page_id ?? '').trim();
  const igUserId = String(config.ig_user_id ?? '').trim();
  const checks = [];
  let scopes = null, page = null, info = {};

  if (!config.fb_page_access_token) checks.push(check('facebook', 'token_missing', false));
  else {
    try { info = (await get(config, 'debug_token', { input_token: config.fb_page_access_token })).data ?? {}; }
    catch (error) { if (!(error instanceof GraphError)) throw error; info = {}; }
    const expires = info.expires_at || 0;
    const expired = Boolean(expires) && expires <= now.getTime() / 1000;
    if (info.is_valid && !expired) {
      checks.push(check('facebook', 'token_valid', true, { expires_at: expires ? iso(expires) : null }));
      scopes = new Set(info.scopes ?? []);
    } else if (expired) checks.push(check('facebook', 'token_expired', false, { expires_at: iso(expires) }));
    else checks.push(check('facebook', 'token_invalid', false));
  }

  if (scopes) {
    if (!pageId) checks.push(check('facebook', 'page_id_missing', false));
    else {
      const kind = String(info.type ?? '').toUpperCase();
      let fields = 'id,name' + (instagram ? ',instagram_business_account' : '');
      if (kind === 'USER') fields += ',access_token';
      try { page = await get(config, pageId, { fields }); }
      catch (error) { if (!(error instanceof GraphError)) throw error; page = null; }
      // A user token works only when Facebook gives it a token for this Page.
      const ok = kind === 'PAGE' ? String(info.profile_id ?? '') === pageId && page !== null
        : page !== null && Boolean(page.access_token);
      if (page) delete page.access_token; // Never keep the Page token around.
      checks.push(check('facebook', ok ? 'page_access' : 'page_no_access', ok,
        { page_id: pageId, page_name: ok ? page?.name ?? null : null, token_type: kind.toLowerCase() || null }));
      if (!ok) page = null;
    }
  }

  const wanted = FACEBOOK_PERMISSIONS.map(name => ['facebook', name, false]);
  if (instagram) wanted.push(...INSTAGRAM_PERMISSIONS.map(name => ['instagram', name, false]),
    ...OPTIONAL_PERMISSIONS.map(name => ['instagram', name, true]));
  for (const [network, name, optional] of wanted)
    checks.push(check(network, 'permission', scopes ? scopes.has(name) : null, { permission: name, optional }));

  if (!instagram) checks.push(check('instagram', 'ig_unsupported', null));
  else if (!igUserId) checks.push(check('instagram', 'ig_id_missing', false));
  else if (!page) checks.push(check('instagram', 'ig_skipped', null, { ig_user_id: igUserId }));
  else {
    const linked = String(page.instagram_business_account?.id ?? '');
    if (!linked) checks.push(check('instagram', 'ig_not_linked', false, { ig_user_id: igUserId }));
    else if (linked !== igUserId) checks.push(check('instagram', 'ig_mismatch', false, { ig_user_id: igUserId, linked_id: linked }));
    else checks.push(check('instagram', 'ig_linked', true, { ig_user_id: igUserId }));
  }

  const ok = checks.filter(c => !c.optional).every(c => c.ok !== false);
  return { checked_at: now.toISOString(), ok, checks };
}
