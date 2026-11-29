// Post types (server/post_types.js). Python twin: tests/test_post_types.py.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../../server/store.js';
import { Studio, CommandFailed } from '../../server/service.js';
import DEFAULT_PROMPTS from '../../prompts.json' with { type: 'json' };
import { postTypeList, postTypePrompt, schedulesUsingPostType, seedPostTypes, validatePostType } from '../../server/post_types.js';
import { encoder, sha256Hex } from '../../server/util.js';

const ID = '1AbC-dEf_GhIjKlMnOpQrStUvWxYz0123';
const OTHER = '9ZyXwVuTsRqPoNmLkJiHgFeDcBa98765';
const link = id => `https://drive.google.com/drive/folders/${id}`;

class FakeMedia {
  async prepare(kind, used, prompt) {
    this.last_prompt = prompt;
    return { text: 'Caption', source: { key: `${kind}-${Math.random()}`, name: 'A source', sha256: await sha256Hex(encoder.encode('x')) }, preview: null };
  }
}

let store, media, app;
beforeEach(() => {
  store = new MemoryStore();
  media = new FakeMedia();
  app = new Studio(store, () => media);
});
const rejects = (promise, pattern) => assert.rejects(promise, error => error instanceof CommandFailed && pattern.test(error.message));

test('post types are validated: name, format, prompt, source and targets', () => {
  assert.deepEqual(validatePostType({ name: '  Arabic video ', format: 'video', prompt: '  اكتب بالعربية  ' }),
    { name: 'Arabic video', format: 'video', prompt: 'اكتب بالعربية', source_id: null, targets: null });
  assert.deepEqual(validatePostType({ name: 'News', format: 'news', source_id: 'drive-image', targets: ['instagram', 'facebook'] }),
    { name: 'News', format: 'news', prompt: null, source_id: null, targets: ['facebook', 'instagram'] });
  for (const [value, pattern] of [
    [{ name: '', format: 'image' }, /name of 1–100/], [{ name: 'x'.repeat(101), format: 'image' }, /name of 1–100/],
    [{ name: 'X', format: 'story' }, /Choose a format/], [{ name: 'X' }, /Choose a format/],
    [{ name: 'X', format: 'image', prompt: '  ' }, /1–8,000/], [{ name: 'X', format: 'image', prompt: 'x'.repeat(8001) }, /1–8,000/],
    [{ name: 'X', format: 'image', prompt: 5 }, /1–8,000/], [{ name: 'X', format: 'image', source_id: 'a b' }, /same format/],
    [{ name: 'X', format: 'image', targets: [] }, /Facebook, Instagram/], [{ name: 'X', format: 'image', targets: ['x'] }, /Facebook, Instagram/],
  ]) assert.throws(() => validatePostType(value), pattern, JSON.stringify(value));
});

test('today\'s saved prompts and sources become four post types, without changing anything', () => {
  const state = { schedules: [], prompts: { image: 'My photo voice', news: 'My news voice', news_selection: 'Pick local' },
    prompt_revisions: { image: 3 }, connection_settings: { values: { DRIVE_FOLDER_ID: ID, DRIVE_FOLDER_ID_QUESTIONS: OTHER } } };
  assert.deepEqual(seedPostTypes(state), [
    { id: 'type-image', name: 'Photo', format: 'image', prompt: 'My photo voice', source_id: 'drive-image', targets: null, revision: 3 },
    { id: 'type-video', name: 'Video', format: 'video', prompt: DEFAULT_PROMPTS.video, source_id: null, targets: null, revision: 0 },
    { id: 'type-question', name: 'Question', format: 'question', prompt: DEFAULT_PROMPTS.question, source_id: 'drive-question', targets: null, revision: 0 },
    { id: 'type-news', name: 'News', format: 'news', prompt: 'My news voice', source_id: null, targets: null, revision: 0 }]);
  assert.ok(!('post_types' in state));
  // Saved sources win over the old settings: the first source of each kind.
  state.sources = [{ id: 'v2', kind: 'video', name: 'B', folder_id: OTHER, link: link(OTHER) },
    { id: 'v1', kind: 'video', name: 'A', folder_id: ID, link: link(ID) }];
  assert.deepEqual(postTypeList(state).map(t => t.source_id), [null, 'v2', null, null]);
  assert.equal(postTypePrompt(state, 'image'), 'My photo voice');
  assert.equal(postTypePrompt({}, 'question'), DEFAULT_PROMPTS.question);
});

test('a new post type starts with a copy of its format prompt and the first source of its kind', async () => {
  store.state.prompts = { image: 'My photo voice' };
  store.state.connection_settings = { values: { DRIVE_FOLDER_ID: ID } };
  const id = await app.command({ id: 'pt-add-1', action: 'save_post_type', post_type: { name: 'Simulator posts', format: 'image' } });
  assert.equal(id, 'pt-add-1');
  assert.deepEqual(store.state.post_types.map(t => [t.id, t.name, t.format]), [
    ['type-image', 'Photo', 'image'], ['type-video', 'Video', 'video'], ['type-question', 'Question', 'question'],
    ['type-news', 'News', 'news'], ['pt-add-1', 'Simulator posts', 'image']]);
  assert.equal(store.state.post_types[0].prompt, 'My photo voice');
  assert.deepEqual(store.state.post_types[4], { id: 'pt-add-1', name: 'Simulator posts', format: 'image',
    prompt: DEFAULT_PROMPTS.image, source_id: 'drive-image', targets: null, revision: 0 });
  // Unique names, matching source kinds, a fixed format and fresh revisions.
  await rejects(app.command({ id: 'pt-dup-1', action: 'save_post_type', post_type: { name: ' simulator POSTS ', format: 'video' } }), /already has this name/);
  await rejects(app.command({ id: 'pt-src-1', action: 'save_post_type', post_type: { name: 'X', format: 'video', source_id: 'drive-image' } }), /same format/);
  await rejects(app.command({ id: 'pt-fmt-1', action: 'save_post_type', post_type_id: 'pt-add-1', revision: 0, post_type: { name: 'Sim', format: 'video' } }), /keeps its format/);
  await rejects(app.command({ id: 'pt-gone-1', action: 'save_post_type', post_type_id: 'nope', revision: 0, post_type: { name: 'Sim', format: 'image' } }), /no longer exists/);
  await app.command({ id: 'pt-edit-1', action: 'save_post_type', post_type_id: 'pt-add-1', revision: 0,
    post_type: { name: 'Simulator', format: 'image', prompt: 'Simulator voice', source_id: 'drive-image' } });
  await rejects(app.command({ id: 'pt-edit-2', action: 'save_post_type', post_type_id: 'pt-add-1', revision: 0,
    post_type: { name: 'Stale', format: 'image', prompt: 'Stale' } }), /another session/);
  assert.deepEqual(store.state.post_types[4], { id: 'pt-add-1', name: 'Simulator', format: 'image',
    prompt: 'Simulator voice', source_id: 'drive-image', targets: null, revision: 1 });
});

test('caption prompts come from the post type, with the automatic rules still added', async () => {
  store.state.prompts = { image: 'Old photo voice' };
  store.state.post_types = [
    { id: 'sim', name: 'Simulator posts', format: 'image', prompt: 'Simulator voice', source_id: null, targets: null, revision: 0 },
    { id: 'type-image', name: 'Photo', format: 'image', prompt: 'Photo voice', source_id: null, targets: null, revision: 0 }];
  assert.equal(postTypePrompt(store.state, 'image', 'type-image'), 'Photo voice');
  assert.equal(postTypePrompt(store.state, 'image', 'missing'), 'Simulator voice');
  assert.equal(postTypePrompt(store.state, 'video'), DEFAULT_PROMPTS.video);
  await app.command({ id: 'gen-pt-1', action: 'generate', type: 'image' });
  assert.equal(media.last_prompt, 'Simulator voice');
  await app.command({ id: 'gen-pt-2', action: 'generate', type: 'image', caption_style: 'funny' });
  assert.match(media.last_prompt, /^Simulator voice\n\n.*Funny/s);
  // An old dashboard saving the format prompt keeps the post type in step.
  await app.command({ id: 'old-save-1', action: 'save_prompt', type: 'image', prompt: 'Saved the old way', revision: 0 });
  assert.equal(store.state.post_types[0].prompt, 'Saved the old way');
  assert.equal(store.state.post_types[0].revision, 1);
});

test('a post type a schedule still uses cannot be deleted; the message names the schedule', async () => {
  store.state.schedules = [{ id: 's1', name: 'Morning photos', type: 'image', mode: 'draft', days: [0], time: '09:00', timezone: 'UTC', enabled: true }];
  await app.command({ id: 'pt-add-2', action: 'save_post_type', post_type: { name: 'Simulator posts', format: 'image' } });
  assert.deepEqual(schedulesUsingPostType(store.state, 'type-image').map(s => s.name), ['Morning photos']);
  await rejects(app.command({ id: 'pt-del-1', action: 'delete_post_type', post_type_id: 'type-image' }), /used by: Morning photos\./);
  await app.command({ id: 'pt-del-2', action: 'delete_post_type', post_type_id: 'pt-add-2' });
  await app.command({ id: 'pt-del-3', action: 'delete_post_type', post_type_id: 'type-video' });
  assert.deepEqual(store.state.post_types.map(t => t.id), ['type-image', 'type-question', 'type-news']);
  await rejects(app.command({ id: 'pt-del-4', action: 'delete_post_type', post_type_id: 'type-video' }), /no longer exists/);
  // With no video post type left, videos use the format prompt.
  assert.equal(postTypePrompt(store.state, 'video'), DEFAULT_PROMPTS.video);
});
