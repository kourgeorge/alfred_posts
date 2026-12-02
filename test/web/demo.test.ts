import { describe, expect, it } from 'vitest';
import { demoCommand, demoState } from '../../src/web/demo.js';
import { postTypeList, sourceList } from '../../src/web/postTypes.js';

let counter = 0;
const run = (state: ReturnType<typeof demoState>, command: Record<string, unknown>) =>
  demoCommand(state, { id: `cmd-${++counter}`, ...command } as { id: string; action: string });

describe('demo state', () => {
  it('has sample drafts, schedules, sources and post types', () => {
    const state = demoState();
    expect(state.drafts.map(d => d.id)).toEqual(['demo-photo', 'demo-video', 'demo-question', 'demo-published']);
    expect(state.schedules).toHaveLength(3);
    expect(sourceList(state).map(s => s.id)).toEqual(['drive-image', 'drive-video', 'drive-question']);
    expect(postTypeList(state).map(t => t.id)).toEqual(['type-image', 'type-video', 'type-question', 'type-news', 'demo-arabic-video']);
    expect(postTypeList(state)[0]?.prompt).toBeTruthy();
  });
});

describe('demo sources', () => {
  it('adds, changes and deletes a source, keeping the list the old folder settings made', () => {
    const state = demoState();
    run(state, { action: 'save_source', source: { name: 'Lesson photos', kind: 'image', link: 'https://drive.google.com/drive/folders/newFolder12345' } });
    expect(sourceList(state)).toHaveLength(4);
    const added = sourceList(state).find(s => s.name === 'Lesson photos')!;
    expect(added.folder_id).toBe('newFolder12345');
    run(state, { action: 'save_source', source_id: added.id, source: { name: 'Renamed', kind: 'image', link: added.link } });
    expect(sourceList(state).find(s => s.id === added.id)?.name).toBe('Renamed');
    run(state, { action: 'delete_source', source_id: added.id });
    expect(sourceList(state)).toHaveLength(3);
  });

  it('refuses a bad link, a missing name, and a source a schedule still uses', () => {
    const state = demoState();
    expect(() => run(state, { action: 'save_source', source: { name: 'X', kind: 'image', link: 'nope' } })).toThrow(/Google Drive folder link/);
    expect(() => run(state, { action: 'save_source', source: { name: ' ', kind: 'image', link: 'abcDEF1234567' } })).toThrow(/1–100/);
    expect(() => run(state, { action: 'delete_source', source_id: 'drive-image' })).toThrow(/used by: Morning driving tips/);
  });
});

describe('demo post types and prompts', () => {
  it('adds a post type with the built-in prompt and refuses a repeated name', () => {
    const state = demoState();
    const id = run(state, { action: 'save_post_type', post_type: { name: 'Simulator posts', format: 'video' } })!;
    const added = postTypeList(state).find(t => t.id === id)!;
    expect(added).toMatchObject({ name: 'Simulator posts', format: 'video', source_id: 'drive-video', revision: 0 });
    expect(added.prompt).toBeTruthy();
    expect(() => run(state, { action: 'save_post_type', post_type: { name: 'simulator POSTS', format: 'image' } })).toThrow('Another post type already has this name.');
  });

  it('saves changes only from the revision the page started from', () => {
    const state = demoState();
    const body = { name: 'Arabic videos', format: 'video', prompt: 'New prompt' };
    expect(() => run(state, { action: 'save_post_type', post_type_id: 'demo-arabic-video', revision: 5, post_type: body })).toThrow(/changed in another session/);
    run(state, { action: 'save_post_type', post_type_id: 'demo-arabic-video', revision: 0, post_type: body });
    expect(postTypeList(state).find(t => t.id === 'demo-arabic-video')).toMatchObject({ prompt: 'New prompt', revision: 1 });
  });

  it('deletes a post type no schedule uses and keeps one that is in use', () => {
    const state = demoState();
    run(state, { action: 'delete_post_type', post_type_id: 'demo-arabic-video' });
    expect(postTypeList(state).some(t => t.id === 'demo-arabic-video')).toBe(false);
    expect(() => run(state, { action: 'delete_post_type', post_type_id: 'type-image' })).toThrow(/used by: Morning driving tips/);
  });

  it('saves the shared news prompt and the model, each with its revision', () => {
    const state = demoState();
    run(state, { action: 'save_prompt', type: 'news_selection', prompt: ' Pick road safety stories ', revision: 0 });
    expect(state.prompts?.news_selection).toBe('Pick road safety stories');
    expect(() => run(state, { action: 'save_prompt', type: 'news_selection', prompt: 'x', revision: 0 })).toThrow(/This prompt changed/);
    run(state, { action: 'save_model', model: 'gpt-4.1', revision: 0 });
    expect(state.ai_settings).toEqual({ model: 'gpt-4.1', revision: 1 });
    expect(() => run(state, { action: 'save_model', model: 'gpt-5-mini', revision: 0 })).toThrow(/changed in another session/);
  });
});

describe('demo schedules and checks', () => {
  it('saves, pauses and deletes a schedule', () => {
    const state = demoState();
    const schedule = { name: 'Evening', type: 'image', post_type_id: 'type-image', time: '18:00', timezone: 'UTC', mode: 'draft', days: [1], enabled: true };
    run(state, { action: 'save_schedule', schedule });
    expect(state.schedules).toHaveLength(4);
    run(state, { action: 'toggle_schedule', schedule_id: 'demo-s1', enabled: false });
    expect(state.schedules.find(s => s.id === 'demo-s1')?.enabled).toBe(false);
    run(state, { action: 'delete_schedule', schedule_id: 'demo-s2' });
    expect(state.schedules.map(s => s.id)).not.toContain('demo-s2');
  });

  it('shows sample results for the connection, OpenAI and model checks', () => {
    const state = demoState();
    run(state, { action: 'check_connection' });
    expect(state.connection_check?.ok).toBe(true);
    run(state, { action: 'test_openai' });
    expect(state.openai_test).toMatchObject({ ok: true, models: 3 });
    run(state, { action: 'refresh_models' });
    expect(state.model_catalog?.ids).toContain('gpt-4.1-mini');
  });

  it('records each command as a finished operation', () => {
    const state = demoState();
    run(state, { action: 'refresh' });
    expect(state.operations[0]).toMatchObject({ action: 'refresh', status: 'complete' });
  });
});
