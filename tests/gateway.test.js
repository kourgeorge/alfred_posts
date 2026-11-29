import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import worker from '../gateway/worker.js';

const env = { STUDIO_PASSWORD: 'test-password', SESSION_SECRET: 'test-signing-secret', GITHUB_TOKEN: 'server-only-github-key' };
let client = 0;
function request(path, { method = 'GET', value, token, origin = 'https://kourgeorge.github.io', ip = `client-${++client}` } = {}) {
  return new Request(`https://gateway.example${path}`, { method, headers: {
    'Content-Type': 'application/json', Origin: origin, 'CF-Connecting-IP': ip,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }, ...(value === undefined ? {} : { body: JSON.stringify(value) }) });
}
async function login() {
  const response = await worker.fetch(request('/api/login', { method: 'POST', value: { password: env.STUDIO_PASSWORD } }), env);
  assert.equal(response.status, 200);
  return (await response.json()).token;
}

test('every private route requires authentication; wrong passwords and missing configuration fail closed', async () => {
  const upstream = mock.method(globalThis, 'fetch', () => { throw new Error('Must not contact GitHub'); });
  try {
    for (const path of ['/api/state', '/api/commands', '/api/secrets', '/api/secrets/public-key', '/api/secrets/OPENAI_API_KEY'])
      assert.equal((await worker.fetch(request(path), env)).status, 401);
    assert.equal((await worker.fetch(request('/api/login', { method: 'POST', value: { password: 'wrong' } }), env)).status, 401);
    assert.equal((await worker.fetch(request('/api/state'), {})).status, 503);
    assert.equal(upstream.mock.callCount(), 0);
  } finally { upstream.mock.restore(); }
});

test('signed sessions reject tampering, expiry, and password rotation', async () => {
  const token = await login();
  const altered = token.slice(0, -8) + 'AAAAAAAA';
  for (const invalid of ['invented', altered]) assert.equal((await worker.fetch(request('/api/state', { token: invalid }), env)).status, 401);
  assert.equal((await worker.fetch(request('/api/state', { token }), { ...env, STUDIO_PASSWORD: 'changed' })).status, 401);
  const now = Date.now(); const clock = mock.method(Date, 'now', () => now + 9 * 60 * 60 * 1000);
  try { assert.equal((await worker.fetch(request('/api/state', { token }), env)).status, 401); }
  finally { clock.mock.restore(); }
});

test('only fixed repository endpoints and approved service secrets are available', async () => {
  const token = await login(); const calls = [];
  const upstream = mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({url,options});
    if (url.endsWith('/actions/secrets?per_page=100')) return Response.json({ secrets: [{name:'OPENAI_API_KEY'},{name:'IG_USER_ID'},{name:'UNRELATED_SECRET'}] });
    if (options.method === 'POST' || options.method === 'PUT') return new Response(null, { status: 204 });
    return Response.json({ drafts: [], schedules: [], operations: [] });
  });
  try {
    const response = await worker.fetch(request('/api/state', { token }), env);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://kourgeorge.github.io');
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(calls[0].url, 'https://api.github.com/repos/kourgeorge/alfred_posts_automation/contents/state.json?ref=studio-state');
    assert.equal(calls[0].options.headers.Authorization, `Bearer ${env.GITHUB_TOKEN}`);
    const command = {id:'request-123',action:'generate',type:'image',caption_style:'funny'};
    assert.equal((await worker.fetch(request('/api/commands', {method:'POST',token,value:command}), env)).status, 204);
    assert.deepEqual(JSON.parse(calls[1].options.body), {ref:'main',inputs:{command:JSON.stringify(command)}});
    const prompt = {id:'prompt-save-123',action:'save_prompt',type:'question',prompt:'Write a short intro. שלום',revision:0};
    assert.equal((await worker.fetch(request('/api/commands', {method:'POST',token,value:prompt}), env)).status, 204);
    assert.deepEqual(JSON.parse(JSON.parse(calls.at(-1).options.body).inputs.command), prompt);
    const runDue = {id:'run-due-123',action:'run_due'};
    assert.equal((await worker.fetch(request('/api/commands', {method:'POST',token,value:runDue}), env)).status, 204);
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), {ref:'main',inputs:{command:JSON.stringify(runDue)}});
    const recover = {id:'recover-missed-123',action:'recover_missed',missed_id:'missed-run-123'};
    assert.equal((await worker.fetch(request('/api/commands', {method:'POST',token,value:recover}), env)).status, 204);
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), {ref:'main',inputs:{command:JSON.stringify(recover)}});
    const uploaded = {id:'upload-generate-123',action:'generate_upload',type:'image',upload_id:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',description:'Parking practice',caption_style:'professional'};
    assert.equal((await worker.fetch(request('/api/commands', {method:'POST',token,value:uploaded}), env)).status, 204);
    assert.deepEqual(JSON.parse(JSON.parse(calls.at(-1).options.body).inputs.command), uploaded);
    const news = {id:'news-generate-123',action:'generate',type:'news',caption_style:'neutral'};
    assert.equal((await worker.fetch(request('/api/commands', {method:'POST',token,value:news}), env)).status, 204);
    assert.deepEqual(JSON.parse(JSON.parse(calls.at(-1).options.body).inputs.command), news);
    assert.equal((await worker.fetch(request('/api/commands', {method:'POST',token,value:{...prompt,type:'news'}}), env)).status, 204);
    assert.equal((await worker.fetch(request('/api/commands', {method:'POST',token,value:{...prompt,type:'news_selection'}}), env)).status, 204);
    for (const command of [{id:'models-refresh',action:'refresh_models'}, {id:'model-save',action:'save_model',model:'gpt-5-mini',revision:0}]) {
      assert.equal((await worker.fetch(request('/api/commands', {method:'POST',token,value:command}), env)).status, 204);
      assert.deepEqual(JSON.parse(JSON.parse(calls.at(-1).options.body).inputs.command),command);
    }
    const status = await worker.fetch(request('/api/secrets', {token}), env);
    assert.deepEqual(await status.json(), {secrets:[{name:'OPENAI_API_KEY'},{name:'IG_USER_ID'}]});
    assert.equal((await worker.fetch(request('/api/secrets/OPENAI_API_KEY', {method:'PUT',token,value:{key_id:'123',encrypted_value:'YWJjZA=='}}), env)).status, 204);
    assert.equal((await worker.fetch(request('/api/secrets/IG_USER_ID', {method:'PUT',token,value:{key_id:'123',encrypted_value:'YWJjZA=='}}), env)).status, 204);
    assert.equal((await worker.fetch(request('/api/secrets/TAVILY_API_KEY', {method:'PUT',token,value:{key_id:'123',encrypted_value:'YWJjZA=='}}), env)).status, 204);
    const count = calls.length;
    for (const invalid of [{model:''},{model:'../../private'},{model:123},{model:'x'.repeat(151)},{revision:-1},{revision:null}])
      assert.equal((await worker.fetch(request('/api/commands', {method:'POST',token,value:{id:'invalid-model',action:'save_model',model:'gpt-5-mini',revision:0,...invalid}}), env)).status, 400);
    for (const path of ['/repos/another/repository', '/api/secrets/GITHUB_TOKEN', '/api/secrets/INITIAL_HISTORY', '/api/secrets/%2e%2e'])
      assert.equal((await worker.fetch(request(path, {method:'PUT',token,value:{}}), env)).status, 404);
    assert.equal((await worker.fetch(request('/api/commands', {method:'POST',token,value:{id:'123',action:'run_shell'}}), env)).status, 400);
    for (const invalid of [{prompt:''},{prompt:'x'.repeat(8001)},{type:'unknown'},{revision:-1},{revision:null}])
      assert.equal((await worker.fetch(request('/api/commands', {method:'POST',token,value:{...prompt,...invalid}}), env)).status, 400);
    assert.equal(calls.length, count);
  } finally { upstream.mock.restore(); }
});

test('the studio address and the old GitHub Pages address can both sign in', async () => {
  for (const origin of ['https://alfstudio.kour.me', 'https://kourgeorge.github.io']) {
    const response = await worker.fetch(request('/api/login', { method: 'POST', origin, value: { password: env.STUDIO_PASSWORD } }), env);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
  }
  const home = await (await worker.fetch(new Request('https://gateway.example/'), env)).json();
  assert.equal(home.login, 'https://alfstudio.kour.me/');
});

test('foreign origins, repeated login attempts, and oversized requests are rejected', async () => {
  assert.equal((await worker.fetch(request('/api/login', {method:'POST',origin:'https://other.example',value:{password:env.STUDIO_PASSWORD}}), env)).status, 403);
  const preflight = await worker.fetch(request('/api/state', {method:'OPTIONS'}), env);
  assert.equal(preflight.status, 204);
  for (let i=0;i<10;i++) assert.equal((await worker.fetch(request('/api/login', {method:'POST',ip:'limited',value:{password:'wrong'}}), env)).status, 401);
  assert.equal((await worker.fetch(request('/api/login', {method:'POST',ip:'limited',value:{password:env.STUDIO_PASSWORD}}), env)).status, 429);
  assert.equal((await worker.fetch(request('/api/login', {method:'POST',value:{password:'x'.repeat(70000)}}), env)).status, 413);
});

test('upstream errors never expose credentials or response bodies', async () => {
  const token = await login();
  const upstream = mock.method(globalThis, 'fetch', async () => new Response(`sensitive: ${env.GITHUB_TOKEN}`, {status:403}));
  try {
    const response = await worker.fetch(request('/api/state', {token}), env);
    assert.equal(response.status, 502);
    assert.equal((await response.text()).includes(env.GITHUB_TOKEN), false);
  } finally { upstream.mock.restore(); }
});

const uploadId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const partPath = `/api/uploads/${uploadId}/parts/0`;
test('uploads require a private repository, persist exact chunks and retry without overwriting', async () => {
  const token = await login();
  const files = new Map(); let conflict = true; let privateRepo = true;
  const upstream = mock.method(globalThis, 'fetch', async (url, options) => {
    const path = new URL(url).pathname.replace('/repos/kourgeorge/alfred_posts_automation','');
    assert.equal(options.headers.Authorization, `Bearer ${env.GITHUB_TOKEN}`);
    if (!path) return Response.json({private:privateRepo});
    if (options.method === 'PUT') {
      const input = JSON.parse(options.body);
      assert.equal(input.branch,'studio-state');
      assert.equal(input.sha,undefined); // Never overwrite existing upload data.
      if (conflict) {conflict=false;return new Response('',{status:409});}
      if (files.has(path)) return new Response('',{status:422});
      const data = Buffer.from(input.content,'base64');
      const sha = createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
      files.set(path,{sha,size:data.length,content:input.content,encoding:'base64'});
      return Response.json({content:{sha}},{status:201});
    }
    if (path.startsWith('/git/blobs/')) return Response.json([...files.values()].find(file=>path.endsWith(file.sha)));
    const file = files.get(path);
    return file ? Response.json({...file,encoding:'none',content:''}) : new Response('',{status:404});
  });
  try {
    const payload = {content:Buffer.alloc(2*1024*1024,17).toString('base64')};
    assert.equal((await worker.fetch(request(partPath,{method:'PUT',value:payload}),env)).status,401);
    assert.equal(files.size,0);
    const first = await worker.fetch(request(partPath,{method:'PUT',token,value:payload}),env);
    assert.equal(first.status,200);
    assert.equal((await first.json()).size,2*1024*1024);
    assert.equal((await worker.fetch(request(partPath,{method:'PUT',token,value:payload}),env)).status,200);
    assert.equal((await worker.fetch(request(partPath,{method:'PUT',token,value:{content:'YQ=='}}),env)).status,409);
    assert.equal(files.size,1);
    const read = await worker.fetch(request(partPath,{token}),env);
    assert.equal((await read.json()).content,payload.content);
    const manifest = {name:'שיעור.png',type:'image',mime:'image/png',size:2*1024*1024,parts:1,sha256:'a'.repeat(64)};
    assert.equal((await worker.fetch(request(`/api/uploads/${uploadId}`,{method:'POST',token,value:manifest}),env)).status,201);
    assert.equal(files.size,2);
    privateRepo=false;
    assert.equal((await worker.fetch(request(partPath,{method:'PUT',token,value:payload}),env)).status,403);
  } finally {upstream.mock.restore();}
});

test('upload formats, limits, paths and descriptions are validated before contacting GitHub', async () => {
  const token = await login();
  const upstream = mock.method(globalThis,'fetch',()=>{throw new Error('Must not reach GitHub');});
  const manifest = {name:'photo.png',type:'image',mime:'image/png',size:20,parts:1,sha256:'a'.repeat(64)};
  try {
    for (const invalid of [{name:'../photo.png'},{mime:'image/svg+xml'},{type:'question'},{parts:2},{sha256:'invalid'}])
      assert.equal((await worker.fetch(request(`/api/uploads/${uploadId}`,{method:'POST',token,value:{...manifest,...invalid}}),env)).status,400);
    assert.equal((await worker.fetch(request(`/api/uploads/${uploadId}`,{method:'POST',token,value:{...manifest,size:11*1024*1024}}),env)).status,413);
    assert.equal((await worker.fetch(request(`/api/uploads/${uploadId}/parts/25`,{method:'PUT',token,value:{content:'YQ=='}}),env)).status,400);
    assert.equal((await worker.fetch(request(partPath,{method:'PUT',token,value:{content:'!bad'}}),env)).status,400);
    assert.equal((await worker.fetch(request(partPath,{method:'PUT',token,value:{content:'a'.repeat(3*1024*1024)}}),env)).status,413);
    for (const invalid of [{description:''},{description:'x'.repeat(2001)},{type:'question'},{upload_id:'../../state.json'}])
      assert.equal((await worker.fetch(request('/api/commands',{method:'POST',token,value:{id:'request-upload',action:'generate_upload',type:'image',upload_id:uploadId,description:'Parking practice',...invalid}}),env)).status,400);
    assert.equal(upstream.mock.callCount(),0);
  } finally {upstream.mock.restore();}
});

const mediaToken = '0123456789abcdef0123456789abcdef';
function mediaRepository(files) {
  const calls = [];
  const upstream = mock.method(globalThis, 'fetch', async (url, options) => {
    const address = new URL(url); calls.push(address.pathname);
    assert.equal(options.headers.Authorization, `Bearer ${env.GITHUB_TOKEN}`);
    assert.equal(options.headers.Accept, 'application/vnd.github.raw+json');
    assert.equal(address.searchParams.get('ref'), 'studio-state');
    const name = address.pathname.replace('/repos/kourgeorge/alfred_posts_automation/contents/', '');
    assert.match(name, /^media\/[0-9a-f]{32}\//); // Nothing outside media/ is ever read.
    return files.has(name) ? new Response(files.get(name)) : new Response('', {status:404});
  });
  return {calls, upstream};
}
function stage(files, token, bytes, {type='image/jpeg', expires=Math.floor(Date.now()/1000)+600, parts}={}) {
  const count = Math.ceil(bytes.length/(2*1024*1024));
  for (let i=0;i<count;i++) files.set(`media/${token}/part-${String(i).padStart(2,'0')}.bin`, bytes.subarray(i*2*1024*1024,(i+1)*2*1024*1024));
  files.set(`media/${token}/manifest.json`, JSON.stringify({type,size:bytes.length,parts:parts ?? count,expires_at:expires}));
}

test('a staged media link is served publicly with the right type, length and bytes', async () => {
  const files = new Map();
  const photo = Buffer.alloc(2*1024*1024+5); for (let i=0;i<photo.length;i++) photo[i]=i%251;
  stage(files, mediaToken, photo);
  const video = '1'.repeat(32); stage(files, video, Buffer.from('mp4 bytes'), {type:'video/mp4'});
  const {upstream} = mediaRepository(files);
  try {
    // No session, no browser origin: this is how Instagram's servers fetch the photo.
    const response = await worker.fetch(new Request(`https://gateway.example/media/${mediaToken}.jpg`), env);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), 'image/jpeg');
    assert.equal(response.headers.get('Content-Length'), String(photo.length));
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), photo);
    const clip = await worker.fetch(new Request(`https://gateway.example/media/${video}.mp4`), env);
    assert.equal(clip.status, 200);
    assert.equal(clip.headers.get('Content-Type'), 'video/mp4');
    assert.equal(await clip.text(), 'mp4 bytes');
    const head = await worker.fetch(new Request(`https://gateway.example/media/${mediaToken}.jpg`, {method:'HEAD'}), env);
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('Content-Length'), String(photo.length));
  } finally { upstream.mock.restore(); }
});

test('expired, unknown, mismatched and path-trick media links get a plain 404', async () => {
  const files = new Map();
  const expired = 'a'.repeat(32); stage(files, expired, Buffer.from('old'), {expires:Math.floor(Date.now()/1000)-1});
  const farFuture = 'b'.repeat(32); stage(files, farFuture, Buffer.from('x'), {expires:Math.floor(Date.now()/1000)+30*24*3600});
  const badParts = 'c'.repeat(32); stage(files, badParts, Buffer.from('x'), {parts:3});
  const missingPart = 'd'.repeat(32); stage(files, missingPart, Buffer.from('x')); files.delete(`media/${missingPart}/part-00.bin`);
  stage(files, mediaToken, Buffer.from('photo'));
  files.set('state.json', '{"secret":true}');
  const {calls, upstream} = mediaRepository(files);
  try {
    for (const path of [`/media/${expired}.jpg`, `/media/${farFuture}.jpg`, `/media/${badParts}.jpg`,
      `/media/${'e'.repeat(32)}.jpg`, `/media/${mediaToken}.mp4`, `/media/${mediaToken}.png`,
      `/media/${mediaToken.toUpperCase()}.jpg`, `/media/${mediaToken.slice(1)}.jpg`, `/media/${mediaToken}.jpg/x`,
      `/media/..%2fstate.json`, `/media/${mediaToken}%2f..%2f..%2fstate.json.jpg`,
      `/media/${mediaToken}/manifest.json`, '/media/']) {
      const response = await worker.fetch(new Request(`https://gateway.example${path}`), env);
      assert.equal(response.status, 404, path);
      assert.equal(await response.text(), '', path); // No detail leaked.
    }
    // Dot segments are resolved out of /media/ before routing, so they meet the signed-in API instead.
    assert.equal((await worker.fetch(new Request('https://gateway.example/media/%2e%2e/state.json'), env)).status, 401);
    assert.equal((await worker.fetch(new Request(`https://gateway.example/media/${mediaToken}.jpg`, {method:'PUT', body:'x'}), env)).status, 404);
    assert.equal((await worker.fetch(new Request(`https://gateway.example/media/${mediaToken}.jpg`), {})).status, 404);
    // A part gone missing stops the transfer instead of sending wrong bytes.
    const broken = await worker.fetch(new Request(`https://gateway.example/media/${missingPart}.jpg`), env);
    await assert.rejects(broken.arrayBuffer());
    assert.ok(calls.every(path => path.includes('/contents/media/')));
  } finally { upstream.mock.restore(); }
});

test('the public media address is built from the gateway address', async () => {
  const { mediaUrl } = await import('../gateway/core.js');
  assert.equal(mediaUrl('https://gateway.example/', mediaToken, 'image/jpeg'), `https://gateway.example/media/${mediaToken}.jpg`);
  assert.equal(mediaUrl('https://gateway.example', mediaToken, 'video/mp4'), `https://gateway.example/media/${mediaToken}.mp4`);
  for (const args of [['http://gateway.example', mediaToken, 'image/jpeg'], ['https://g', '../x', 'image/jpeg'], ['https://g', mediaToken, 'image/png']])
    assert.throws(() => mediaUrl(...args));
});

test('post targets accept facebook and instagram only, once each, and default when missing', async () => {
  const { validateCommand, HttpError } = await import('../gateway/core.js');
  const upload = {type:'image',upload_id:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',text:'Hello'};
  const withTargets = targets => (targets === undefined ? {} : {targets});
  const commands = [
    targets => ({id:'save-1',action:'save_draft',draft_id:'d1',...withTargets(targets)}),
    targets => ({id:'sched-1',action:'schedule_draft',draft_id:'d1',...withTargets(targets)}),
    targets => ({id:'pub-1',action:'publish',draft_id:'d1',...withTargets(targets)}),
    targets => ({id:'upl-1',action:'create_upload_draft',...upload,...withTargets(targets)}),
    targets => ({id:'rec-1',action:'save_schedule',schedule:{type:'image',...withTargets(targets)}}),
  ];
  for (const make of commands) {
    for (const targets of [undefined, ['facebook'], ['instagram'], ['facebook','instagram'], ['instagram','facebook']])
      assert.deepEqual(validateCommand(make(targets)), make(targets));
    for (const targets of [[], ['twitter'], ['facebook','facebook'], ['Facebook'], 'facebook', null, {}, ['facebook','instagram','facebook']])
      assert.throws(() => validateCommand(make(targets)), error => error instanceof HttpError && error.status === 400);
  }
});

test('Drive source commands and source choices are checked before dispatch', async () => {
  const { validateCommand, HttpError } = await import('../gateway/core.js');
  const source = { name: 'Lesson photos', kind: 'image', link: 'https://drive.google.com/drive/folders/1AbC-dEf_GhIjK?usp=sharing' };
  for (const command of [
    { id: 'src-1', action: 'save_source', source },
    { id: 'src-2', action: 'save_source', source_id: 'drive-image', source },
    { id: 'src-3', action: 'delete_source', source_id: 'drive-image' },
    { id: 'gen-1', action: 'generate', type: 'image', source_id: 'drive-image' },
    { id: 'gen-2', action: 'generate', type: 'image', source_id: null },
    { id: 'rec-1', action: 'save_schedule', schedule: { type: 'image', source_id: 'src-1' } },
  ]) assert.deepEqual(validateCommand(command), command);
  for (const command of [
    { id: 'src-4', action: 'save_source' },
    { id: 'src-5', action: 'save_source', source: { ...source, kind: 'news' } },
    { id: 'src-6', action: 'save_source', source: { ...source, name: ' ' } },
    { id: 'src-7', action: 'save_source', source: { ...source, link: 7 } },
    { id: 'src-8', action: 'save_source', source_id: 'bad id', source },
    { id: 'src-9', action: 'delete_source' },
    { id: 'gen-3', action: 'generate', type: 'image', source_id: '../x' },
    { id: 'rec-2', action: 'save_schedule', schedule: { type: 'image', source_id: 5 } },
  ]) assert.throws(() => validateCommand(command), error => error instanceof HttpError && error.status === 400, JSON.stringify(command));
});

test('post type commands are checked before dispatch', async () => {
  const { validateCommand, HttpError } = await import('../gateway/core.js');
  const postType = { name: 'Simulator posts', format: 'image', prompt: 'Write about the simulator.', source_id: 'drive-image' };
  for (const command of [
    { id: 'pt-1', action: 'save_post_type', post_type: { name: 'Arabic video', format: 'video' } },
    { id: 'pt-2', action: 'save_post_type', post_type_id: 'type-image', revision: 0, post_type: postType },
    { id: 'pt-3', action: 'save_post_type', post_type: { ...postType, format: 'news', source_id: null, targets: ['instagram'] } },
    { id: 'pt-4', action: 'delete_post_type', post_type_id: 'type-image' },
    // Schedules and new posts choose a post type; null means the first of the format.
    { id: 'pt-16', action: 'generate', type: 'image', post_type_id: 'simulator' },
    { id: 'pt-17', action: 'generate', type: 'news', post_type_id: null },
    { id: 'pt-18', action: 'save_schedule', schedule: { type: 'image', post_type_id: 'simulator', source_id: null } },
  ]) assert.deepEqual(validateCommand(command), command);
  for (const command of [
    { id: 'pt-5', action: 'save_post_type' },
    { id: 'pt-6', action: 'save_post_type', post_type: { ...postType, format: 'story' } },
    { id: 'pt-7', action: 'save_post_type', post_type: { ...postType, name: ' ' } },
    { id: 'pt-8', action: 'save_post_type', post_type: { ...postType, prompt: 'x'.repeat(8001) } },
    { id: 'pt-9', action: 'save_post_type', post_type: { ...postType, source_id: '../x' } },
    { id: 'pt-10', action: 'save_post_type', post_type: { ...postType, targets: ['twitter'] } },
    { id: 'pt-11', action: 'save_post_type', post_type_id: 'bad id', post_type: postType },
    { id: 'pt-12', action: 'save_post_type', revision: -1, post_type: postType },
    { id: 'pt-13', action: 'delete_post_type' },
    { id: 'pt-14', action: 'generate', type: 'image', post_type_id: '../x' },
    { id: 'pt-15', action: 'save_schedule', schedule: { type: 'image', post_type_id: 7 } },
  ]) assert.throws(() => validateCommand(command), error => error instanceof HttpError && error.status === 400, JSON.stringify(command));
});

test('state never carries inline draft images; each image is fetched on demand, old drafts included', async () => {
  const token = await login();
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const big = 'data:image/jpeg;base64,' + jpeg.toString('base64');
  const state = { drafts: [{ id: 'old1', preview: big, source: {} }, { id: 'new1', preview: null, has_preview: true }, { id: 'none', preview: null }] };
  const upstream = mock.method(globalThis, 'fetch', async url => {
    if (url.includes('/contents/state.json')) return new Response(JSON.stringify(state));
    if (url.includes('/contents/previews/new1.jpg')) return new Response(jpeg);
    return new Response(null, { status: 404 });
  });
  try {
    const body = await (await worker.fetch(request('/api/state', { token }), env)).text();
    assert.ok(!body.includes('data:image'));
    const drafts = JSON.parse(body).drafts;
    assert.deepEqual(drafts.map(d => !!d.has_preview), [true, true, false]);
    for (const id of ['old1', 'new1']) {
      const response = await worker.fetch(request(`/api/previews/${id}`, { token }), env);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('Content-Type'), 'image/jpeg');
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), jpeg);
    }
    assert.equal((await worker.fetch(request('/api/previews/none', { token }), env)).status, 404);
    assert.equal((await worker.fetch(request('/api/previews/x', { token: 'bad' }), env)).status, 401);
    // Large state is still plain JSON, never hand-compressed.
    state.drafts = Array.from({ length: 400 }, (_, i) => ({ id: `d${i}`, text: 'caption '.repeat(10) }));
    const zipped = new Request('https://gateway.example/api/state', { headers: { Origin: 'https://kourgeorge.github.io',
      Authorization: `Bearer ${token}`, 'Accept-Encoding': 'gzip', 'CF-Connecting-IP': 'zip' } });
    const response = await worker.fetch(zipped, env);
    assert.equal(response.headers.get('Content-Encoding'), null);
    assert.match(response.headers.get('Content-Type'), /json/);
    assert.equal(JSON.parse(await response.text()).drafts.length, 400);
  } finally { upstream.mock.restore(); }
});
