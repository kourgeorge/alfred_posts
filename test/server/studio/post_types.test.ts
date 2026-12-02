// Post types (src/server/studio/post_types.ts). Python twin: tests/test_post_types.py.
import { describe, expect, it } from 'vitest';
import type { PostType, Schedule, State } from '../../../src/shared/state.js';
import { DEFAULT_PROMPTS } from '../../../src/server/studio/prompts.js';
import {
  deletePostType, postTypeList, postTypePrompt, savePostType, schedulesUsingPostType, seedPostTypes,
  syncFormatPrompt, validatePostType,
} from '../../../src/server/studio/post_types.js';

const ID = '1AbC-dEf_GhIjKlMnOpQrStUvWxYz0123';
const OTHER = '9ZyXwVuTsRqPoNmLkJiHgFeDcBa98765';
const link = (id: string): string => `https://drive.google.com/drive/folders/${id}`;

describe('validatePostType', () => {
  it('cleans name, prompt, targets and Instagram caption', () => {
    expect(validatePostType({ name: '  Arabic video ', format: 'video', prompt: '  اكتب بالعربية  ' }))
      .toEqual({ name: 'Arabic video', format: 'video', prompt: 'اكتب بالعربية', source_id: null, targets: null, instagram_caption: null });
    expect(validatePostType({ name: 'News', format: 'news', source_id: 'drive-image', targets: ['instagram', 'facebook'] }))
      .toEqual({ name: 'News', format: 'news', prompt: null, source_id: null, targets: ['facebook', 'instagram'], instagram_caption: null });
    expect(validatePostType({ name: 'IG', format: 'image', targets: ['instagram'],
      instagram_caption: { separate: true, lines: '  Add 5 hashtags ' } }).instagram_caption)
      .toEqual({ separate: true, lines: 'Add 5 hashtags' });
  });

  it('refuses bad values', () => {
    expect(() => validatePostType({ name: 'N', format: 'news', targets: ['instagram'] })).toThrow(/cannot post/);
    expect(() => validatePostType({ name: 'X', format: 'image', instagram_caption: { separate: 'yes' } })).toThrow(/Instagram caption lines/);
    const bad: [unknown, RegExp][] = [
      [{ name: '', format: 'image' }, /name of 1–100/], [{ name: 'x'.repeat(101), format: 'image' }, /name of 1–100/],
      [{ name: 'X', format: 'story' }, /Choose a format/], [{ name: 'X' }, /Choose a format/],
      [{ name: 'X', format: 'image', prompt: '  ' }, /1–8,000/], [{ name: 'X', format: 'image', prompt: 'x'.repeat(8001) }, /1–8,000/],
      [{ name: 'X', format: 'image', prompt: 5 }, /1–8,000/], [{ name: 'X', format: 'image', source_id: 'a b' }, /same format/],
      [{ name: 'X', format: 'image', targets: [] }, /Facebook, Instagram/], [{ name: 'X', format: 'image', targets: ['x'] }, /Facebook, Instagram/],
    ];
    for (const [value, pattern] of bad) expect(() => validatePostType(value), JSON.stringify(value)).toThrow(pattern);
  });
});

describe('the list', () => {
  it('turns today\'s saved prompts and sources into four post types, changing nothing', () => {
    const state: Partial<State> = { schedules: [], prompts: { image: 'My photo voice', news: 'My news voice', news_selection: 'Pick local' },
      prompt_revisions: { image: 3 }, connection_settings: { values: { DRIVE_FOLDER_ID: ID, DRIVE_FOLDER_ID_QUESTIONS: OTHER } } };
    expect(seedPostTypes(state)).toEqual([
      { id: 'type-image', name: 'Photo', format: 'image', prompt: 'My photo voice', source_id: 'drive-image', targets: null, revision: 3 },
      { id: 'type-video', name: 'Video', format: 'video', prompt: DEFAULT_PROMPTS.video, source_id: null, targets: null, revision: 0 },
      { id: 'type-question', name: 'Question', format: 'question', prompt: DEFAULT_PROMPTS.question, source_id: 'drive-question', targets: null, revision: 0 },
      { id: 'type-news', name: 'News', format: 'news', prompt: 'My news voice', source_id: null, targets: null, revision: 0 }]);
    expect('post_types' in state).toBe(false);
    // Saved sources win over the old settings: the first source of each kind.
    state.sources = [{ id: 'v2', kind: 'video', name: 'B', folder_id: OTHER, link: link(OTHER) },
      { id: 'v1', kind: 'video', name: 'A', folder_id: ID, link: link(ID) }];
    expect(postTypeList(state).map(t => t.source_id)).toEqual([null, 'v2', null, null]);
    expect(postTypePrompt(state, 'image')).toBe('My photo voice');
    expect(postTypePrompt({}, 'question')).toBe(DEFAULT_PROMPTS.question);
  });
});

describe('save and delete', () => {
  it('a new post type starts with a copy of its format prompt and the first source of its kind', () => {
    const state: Partial<State> = { schedules: [], prompts: { image: 'My photo voice' },
      connection_settings: { values: { DRIVE_FOLDER_ID: ID } } };
    expect(savePostType(state, { id: 'pt-add-1', post_type: { name: 'Simulator posts', format: 'image' } })).toBe('pt-add-1');
    expect(state.post_types?.map(t => [t.id, t.name, t.format])).toEqual([
      ['type-image', 'Photo', 'image'], ['type-video', 'Video', 'video'], ['type-question', 'Question', 'question'],
      ['type-news', 'News', 'news'], ['pt-add-1', 'Simulator posts', 'image']]);
    expect(state.post_types?.[0]?.prompt).toBe('My photo voice');
    expect(state.post_types?.[4]).toEqual({ id: 'pt-add-1', name: 'Simulator posts', format: 'image',
      prompt: DEFAULT_PROMPTS.image, source_id: 'drive-image', targets: null, instagram_caption: null, revision: 0 });
    // Unique names, matching source kinds, a fixed format and fresh revisions.
    expect(() => savePostType(state, { id: 'd1', post_type: { name: ' simulator POSTS ', format: 'video' } })).toThrow(/already has this name/);
    expect(() => savePostType(state, { id: 'd2', post_type: { name: 'X', format: 'video', source_id: 'drive-image' } })).toThrow(/same format/);
    expect(() => savePostType(state, { id: 'd3', post_type_id: 'pt-add-1', revision: 0, post_type: { name: 'Sim', format: 'video' } })).toThrow(/keeps its format/);
    expect(() => savePostType(state, { id: 'd4', post_type_id: 'nope', revision: 0, post_type: { name: 'Sim', format: 'image' } })).toThrow(/no longer exists/);
    savePostType(state, { id: 'e1', post_type_id: 'pt-add-1', revision: 0,
      post_type: { name: 'Simulator', format: 'image', prompt: 'Simulator voice', source_id: 'drive-image' } });
    expect(() => savePostType(state, { id: 'e2', post_type_id: 'pt-add-1', revision: 0,
      post_type: { name: 'Stale', format: 'image', prompt: 'Stale' } })).toThrow(/another session/);
    expect(state.post_types?.[4]).toEqual({ id: 'pt-add-1', name: 'Simulator', format: 'image',
      prompt: 'Simulator voice', source_id: 'drive-image', targets: null, instagram_caption: null, revision: 1 });
  });

  it('caption prompts come from the post type, then the format prompt, then the built-in one', () => {
    const types: PostType[] = [
      { id: 'sim', name: 'Simulator posts', format: 'image', prompt: 'Simulator voice', source_id: null, targets: null, instagram_caption: null, revision: 0 },
      { id: 'type-image', name: 'Photo', format: 'image', prompt: 'Photo voice', source_id: null, targets: null, instagram_caption: null, revision: 0 }];
    const state: Partial<State> = { prompts: { image: 'Old photo voice' }, post_types: types };
    expect(postTypePrompt(state, 'image', 'type-image')).toBe('Photo voice');
    expect(postTypePrompt(state, 'image', 'missing')).toBe('Simulator voice');
    expect(postTypePrompt(state, 'video')).toBe(DEFAULT_PROMPTS.video);
    // An old dashboard saving the format prompt keeps the first post type in step.
    syncFormatPrompt(state, 'image', 'Saved the old way');
    expect(state.post_types?.[0]).toMatchObject({ prompt: 'Saved the old way', revision: 1 });
  });

  it('a post type a schedule still uses cannot be deleted; the message names the schedule', () => {
    const state: Partial<State> = { schedules: [{ id: 's1', name: 'Morning photos', type: 'image', mode: 'draft', days: [0],
      time: '09:00', timezone: 'UTC', enabled: true, created_at: '2026-01-01T00:00:00+00:00' } as Schedule] };
    savePostType(state, { id: 'pt-add-2', post_type: { name: 'Simulator posts', format: 'image' } });
    expect(schedulesUsingPostType(state, 'type-image').map(s => s.name)).toEqual(['Morning photos']);
    expect(() => deletePostType(state, { post_type_id: 'type-image' })).toThrow(/used by: Morning photos\./);
    deletePostType(state, { post_type_id: 'pt-add-2' });
    deletePostType(state, { post_type_id: 'type-video' });
    expect(state.post_types?.map(t => t.id)).toEqual(['type-image', 'type-question', 'type-news']);
    expect(() => deletePostType(state, { post_type_id: 'type-video' })).toThrow(/no longer exists/);
    // With no video post type left, videos use the format prompt.
    expect(postTypePrompt(state, 'video')).toBe(DEFAULT_PROMPTS.video);
  });
});
