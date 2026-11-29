// Named Google Drive sources (server/sources.js). Python twin: tests/test_sources.py.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../../server/store.js';
import { Studio, CommandFailed } from '../../server/service.js';
import { MediaService } from '../../server/media.js';
import { Google } from '../../server/drive.js';
import { validateSchedule } from '../../server/scheduler.js';
import { folderFor, parseDriveFolder, seedSources, sourceList } from '../../server/sources.js';
import { encoder, sha256Hex } from '../../server/util.js';

const ID = '1AbC-dEf_GhIjKlMnOpQrStUvWxYz0123';
const OTHER = '9ZyXwVuTsRqPoNmLkJiHgFeDcBa98765';
const base = { name: 'Morning', type: 'image', time: '09:00', timezone: 'UTC', mode: 'draft', days: [0] };

class FakeMedia {
  constructor() { this.folders = []; }
  async prepare(kind, used, prompt, selection, folder) {
    this.folders.push(folder);
    return { text: 'Caption', source: { key: `${kind}-${this.folders.length}`, name: 'A source', sha256: await sha256Hex(encoder.encode('x')) }, preview: null };
  }
}

let store, media, app;
beforeEach(() => {
  store = new MemoryStore();
  media = new FakeMedia();
  app = new Studio(store, () => media);
});
const rejects = (promise, pattern) => assert.rejects(promise, error => error instanceof CommandFailed && pattern.test(error.message));

test('Drive folder share links and bare folder IDs are accepted; other links are refused', () => {
  for (const link of [`https://drive.google.com/drive/folders/${ID}?usp=sharing`, `https://drive.google.com/drive/folders/${ID}`,
    `https://drive.google.com/drive/u/0/folders/${ID}?usp=drive_link`, `  https://drive.google.com/drive/folders/${ID}/  `, ID])
    assert.equal(parseDriveFolder(link), ID, link);
  for (const link of ['https://example.com/drive/folders/' + ID, `http://drive.google.com/drive/folders/${ID}`,
    `https://drive.google.com/file/d/${ID}/view`, `https://docs.google.com/forms/d/${ID}/edit`, 'short', '', `${ID} extra`, 42, null])
    assert.throws(() => parseDriveFolder(link), /Google Drive folder link/, String(link));
});

test('the three old settings become sources, and only those that are set', () => {
  assert.deepEqual(seedSources({ DRIVE_FOLDER_ID: ID, DRIVE_FOLDER_ID_QUESTIONS: OTHER }), [
    { id: 'drive-image', name: 'Photos', kind: 'image', folder_id: ID, link: `https://drive.google.com/drive/folders/${ID}` },
    { id: 'drive-question', name: 'Questions', kind: 'question', folder_id: OTHER, link: `https://drive.google.com/drive/folders/${OTHER}` }]);
  assert.deepEqual(seedSources({}), []);
  // Until a list is saved, the settings snapshot (environment variables on GitHub/Cloudflare) seeds it.
  const state = { schedules: [], connection_settings: { values: { DRIVE_FOLDER_ID_VIDEO: OTHER } } };
  assert.deepEqual(sourceList(state).map(s => s.id), ['drive-video']);
  assert.equal(folderFor(state, 'video', null), OTHER);
  assert.equal(folderFor({ schedules: [] }, 'image', null), null); // Nothing seeded: config's own setting.
  state.sources = [];
  assert.throws(() => folderFor(state, 'video', null), /Choose a source/);
});

test('the first change saves the migrated list, then adds the new source', async () => {
  store.state.connection_settings = { values: { DRIVE_FOLDER_ID: ID, DRIVE_FOLDER_ID_VIDEO: OTHER } };
  await app.command({ id: 'source-add-1', action: 'save_source', source: { name: ' Lesson photos ', kind: 'image',
    link: `https://drive.google.com/drive/folders/${OTHER}?usp=sharing` } });
  assert.deepEqual(store.state.sources.map(s => [s.id, s.name, s.kind, s.folder_id]), [
    ['drive-image', 'Photos', 'image', ID], ['drive-video', 'Videos', 'video', OTHER], ['source-add-1', 'Lesson photos', 'image', OTHER]]);
  await app.command({ id: 'source-edit-1', action: 'save_source', source_id: 'drive-image', source: { name: 'Old photos', kind: 'image', link: ID } });
  assert.equal(store.state.sources[0].name, 'Old photos');
  await rejects(app.command({ id: 'source-bad-1', action: 'save_source', source: { name: 'X', kind: 'image', link: 'https://example.com/x' } }), /Google Drive folder link/);
  await rejects(app.command({ id: 'source-bad-2', action: 'save_source', source: { name: '', kind: 'image', link: ID } }), /name of 1–100/);
  await rejects(app.command({ id: 'source-bad-3', action: 'save_source', source: { name: 'X', kind: 'news', link: ID } }), /photos, videos, or question/);
});

test('a schedule with source_id picks media from that folder; an old schedule uses the first of its type', async () => {
  store.state.sources = [
    { id: 'first', name: 'First', kind: 'image', folder_id: ID, link: '' },
    { id: 'second', name: 'Second', kind: 'image', folder_id: OTHER, link: '' }];
  await app.command({ id: 'sched-src-1', action: 'save_schedule', schedule: { ...base, source_id: 'second' } });
  store.state.schedules.push({ ...store.state.schedules[0], id: 'old-schedule', name: 'Old' });
  delete store.state.schedules[1].source_id;
  assert.equal(store.state.schedules[0].source_id, 'second');
  await app.command({ id: 'gen-src-1', action: 'generate', type: 'image', schedule_id: 'sched-src-1' });
  await app.command({ id: 'gen-src-2', action: 'generate', type: 'image', schedule_id: 'old-schedule' });
  // The composer sends its own choice.
  await app.command({ id: 'gen-src-3', action: 'generate', type: 'image', source_id: 'second' });
  assert.deepEqual(media.folders, [OTHER, ID, OTHER]);
  // Editing without the field keeps it; a source of another type is refused.
  await app.command({ id: 'sched-src-2', action: 'save_schedule', schedule_id: 'sched-src-1', schedule: base });
  assert.equal(store.state.schedules[0].source_id, 'second');
  await rejects(app.command({ id: 'sched-src-3', action: 'save_schedule', schedule: { ...base, type: 'video', source_id: 'second' } }), /Choose a source/);
  assert.throws(() => validateSchedule({ ...base, source_id: 'bad id!' }), /Choose a source/);
  assert.equal(validateSchedule({ ...base, source_id: '' }).source_id, null);
  assert.ok(!Object.hasOwn(validateSchedule(base), 'source_id'));
});

test('deleting a source that a schedule still uses is refused and names the schedules', async () => {
  store.state.sources = [
    { id: 'first', name: 'First', kind: 'image', folder_id: ID, link: '' },
    { id: 'second', name: 'Second', kind: 'image', folder_id: OTHER, link: '' }];
  store.state.schedules = [{ id: 's1', ...base, name: 'Picks second', source_id: 'second', enabled: true },
    { id: 's2', ...base, name: 'Old one', enabled: true }];
  await rejects(app.command({ id: 'del-src-1', action: 'delete_source', source_id: 'second' }), /used by: Picks second\./);
  // An old schedule without source_id reads from the first source of its type.
  await rejects(app.command({ id: 'del-src-2', action: 'delete_source', source_id: 'first' }), /used by: Old one\./);
  store.state.schedules = [];
  await app.command({ id: 'del-src-3', action: 'delete_source', source_id: 'second' });
  assert.deepEqual(store.state.sources.map(s => s.id), ['first']);
  // Changing the post type of a source in use is refused the same way.
  store.state.schedules = [{ id: 's3', ...base, name: 'Photos run', enabled: true }];
  await rejects(app.command({ id: 'kind-src-1', action: 'save_source', source_id: 'first', source: { name: 'First', kind: 'video', link: ID } }), /used by: Photos run\./);
});

test('Drive pickers list the chosen folder, else the old setting', async () => {
  const config = { drive_folder_id_image: 'old-image', drive_folder_id_video: 'old-video', drive_folder_id_questions: 'old-questions' };
  const google = new Google(config, () => 0);
  const listed = [];
  google.listFiles = async folder => { listed.push(folder); return [{ id: 'f1', name: 'File', size: '10' }]; };
  await google.pickImage(new Set(), OTHER);
  await google.pickImage(new Set());
  await google.pickVideo(new Set(), ID);
  await google.pickVideo(new Set());
  assert.deepEqual(listed, [OTHER, 'old-image', ID, 'old-video']);
  // MediaService passes the folder on to the picker.
  const picked = [];
  const media = new MediaService(config, { google: { pickQuestion: async (posted, folder) => { picked.push(folder); throw new Error('stop'); } } });
  await assert.rejects(media.prepare('question', [], null, null, ID), /stop/);
  assert.deepEqual(picked, [ID]);
});
