// Named Google Drive sources (src/server/studio/sources.ts). Python twin: tests/test_sources.py.
import { describe, expect, it } from 'vitest';
import type { Schedule, State } from '../../../src/shared/state.js';
import { validateSchedule } from '../../../src/server/studio/scheduler.js';
import {
  deleteSource, folderFor, parseDriveFolder, saveSource, seedSources, sourceList,
} from '../../../src/server/studio/sources.js';

const ID = '1AbC-dEf_GhIjKlMnOpQrStUvWxYz0123';
const OTHER = '9ZyXwVuTsRqPoNmLkJiHgFeDcBa98765';
const link = (id: string): string => `https://drive.google.com/drive/folders/${id}`;
const schedule = (extra: Partial<Schedule> = {}): Schedule => ({
  id: 's1', name: 'Morning', type: 'image', time: '09:00', timezone: 'UTC', mode: 'draft', days: [0],
  enabled: true, created_at: '2026-01-01T00:00:00+00:00', ...extra,
});

describe('Drive folders', () => {
  it('accepts folder share links and bare folder IDs, and refuses other links', () => {
    for (const value of [`https://drive.google.com/drive/folders/${ID}?usp=sharing`, link(ID),
      `https://drive.google.com/drive/u/0/folders/${ID}?usp=drive_link`, `  ${link(ID)}/  `, ID])
      expect(parseDriveFolder(value), value).toBe(ID);
    for (const value of ['https://example.com/drive/folders/' + ID, `http://drive.google.com/drive/folders/${ID}`,
      `https://drive.google.com/file/d/${ID}/view`, `https://docs.google.com/forms/d/${ID}/edit`, 'short', '',
      `${ID} extra`, 42, null])
      expect(() => parseDriveFolder(value), String(value)).toThrow(/Google Drive folder link/);
  });

  it('turns the three old settings into sources, and only those that are set', () => {
    expect(seedSources({ DRIVE_FOLDER_ID: ID, DRIVE_FOLDER_ID_QUESTIONS: OTHER })).toEqual([
      { id: 'drive-image', name: 'Photos', kind: 'image', folder_id: ID, link: link(ID) },
      { id: 'drive-question', name: 'Questions', kind: 'question', folder_id: OTHER, link: link(OTHER) }]);
    expect(seedSources({})).toEqual([]);
    const state: Partial<State> = { schedules: [], connection_settings: { values: { DRIVE_FOLDER_ID_VIDEO: OTHER } } };
    expect(sourceList(state).map(s => s.id)).toEqual(['drive-video']);
    expect(folderFor(state, 'video', null)).toBe(OTHER);
    expect(folderFor({ schedules: [] }, 'image', null)).toBeNull(); // Nothing seeded: config's own setting.
    state.sources = [];
    expect(() => folderFor(state, 'video', null)).toThrow(/Choose a source/);
  });
});

describe('save and delete', () => {
  it('the first change saves the migrated list, then adds the new source', () => {
    const state: Partial<State> = { schedules: [],
      connection_settings: { values: { DRIVE_FOLDER_ID: ID, DRIVE_FOLDER_ID_VIDEO: OTHER } } };
    saveSource(state, { id: 'source-add-1', source: { name: ' Lesson photos ', kind: 'image', link: `${link(OTHER)}?usp=sharing` } });
    expect(state.sources?.map(s => [s.id, s.name, s.kind, s.folder_id])).toEqual([
      ['drive-image', 'Photos', 'image', ID], ['drive-video', 'Videos', 'video', OTHER],
      ['source-add-1', 'Lesson photos', 'image', OTHER]]);
    saveSource(state, { id: 'source-edit-1', source_id: 'drive-image', source: { name: 'Old photos', kind: 'image', link: ID } });
    expect(state.sources?.[0]?.name).toBe('Old photos');
    expect(() => saveSource(state, { id: 'b1', source: { name: 'X', kind: 'image', link: 'https://example.com/x' } })).toThrow(/Google Drive folder link/);
    expect(() => saveSource(state, { id: 'b2', source: { name: '', kind: 'image', link: ID } })).toThrow(/name of 1–100/);
    expect(() => saveSource(state, { id: 'b3', source: { name: 'X', kind: 'news', link: ID } })).toThrow(/photos, videos, or question/);
    expect(() => saveSource(state, { id: 'b4', source_id: 'nope', source: { name: 'X', kind: 'image', link: ID } })).toThrow(/no longer exists/);
  });

  it('a schedule with source_id is checked; an old schedule uses the first source of its type', () => {
    expect(() => validateSchedule({ ...schedule(), source_id: 'bad id!' })).toThrow(/Choose a source/);
    expect(validateSchedule({ ...schedule(), source_id: '' }).source_id).toBeNull();
    expect(Object.hasOwn(validateSchedule(schedule()), 'source_id')).toBe(false);
    const state: Partial<State> = { sources: [
      { id: 'first', name: 'First', kind: 'image', folder_id: ID, link: '' },
      { id: 'second', name: 'Second', kind: 'image', folder_id: OTHER, link: '' }] };
    expect(folderFor(state, 'image', 'second')).toBe(OTHER);
    expect(folderFor(state, 'image', null)).toBe(ID);
    expect(folderFor(state, 'image', 'gone')).toBe(ID);
  });

  it('deleting a source a schedule still uses is refused and names the schedules', () => {
    const state: Partial<State> = {
      sources: [{ id: 'first', name: 'First', kind: 'image', folder_id: ID, link: '' },
        { id: 'second', name: 'Second', kind: 'image', folder_id: OTHER, link: '' }],
      schedules: [schedule({ id: 's1', name: 'Picks second', source_id: 'second' }), schedule({ id: 's2', name: 'Old one' })] };
    expect(() => deleteSource(state, { source_id: 'second' })).toThrow(/used by: Picks second\./);
    // An old schedule without source_id reads from the first source of its type.
    expect(() => deleteSource(state, { source_id: 'first' })).toThrow(/used by: Old one\./);
    state.schedules = [];
    deleteSource(state, { source_id: 'second' });
    expect(state.sources?.map(s => s.id)).toEqual(['first']);
    expect(() => deleteSource(state, { source_id: 'second' })).toThrow(/no longer exists/);
    // Changing the kind of a source in use is refused the same way.
    state.schedules = [schedule({ id: 's3', name: 'Photos run' })];
    expect(() => saveSource(state, { id: 'k', source_id: 'first', source: { name: 'First', kind: 'video', link: ID } })).toThrow(/used by: Photos run\./);
  });
});
