import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { emptyState, isState } from '../../src/shared/state.js';
import type { PostType, Schedule, Source, State } from '../../src/shared/state.js';

interface Cases {
  schedules: { schedule: Partial<Schedule> }[];
  seed_sources: { sources: Source[] }[];
  seed_post_types: { state: Partial<State>; post_types: PostType[] }[];
}
const cases = JSON.parse(readFileSync('test/fixtures/parity-cases.json', 'utf8')) as Cases;

describe('state types', () => {
  it('makes an empty state the way studio/store.py does', () => {
    const state = emptyState(new Date('2026-10-06T10:22:01Z'));
    expect(state).toEqual({
      version: 1, updated_at: '2026-10-06T10:22:01.000Z', drafts: [], schedules: [], operations: [],
      posted: { image: [], video: [], question: [], news: [] },
    });
    expect(isState(state)).toBe(true);
    expect(isState(JSON.parse(JSON.stringify(state)))).toBe(true);
  });

  it('rejects things that are not a state', () => {
    for (const value of [null, [], 'x', {}, { version: 1, drafts: {}, schedules: [], operations: [], posted: {} }])
      expect(isState(value)).toBe(false);
  });

  it('reads the parity cases through the types', () => {
    expect(cases.schedules.length).toBeGreaterThan(0);
    for (const { schedule } of cases.schedules) {
      expect(typeof schedule.name).toBe('string');
      expect(schedule.days?.every(Number.isInteger)).toBe(true);
      expect(['draft', 'publish']).toContain(schedule.mode);
    }
    for (const { sources } of cases.seed_sources)
      for (const source of sources) {
        expect(['image', 'video', 'question']).toContain(source.kind);
        expect(source.folder_id).toMatch(/^[\w-]+$/);
      }
    const seeded = cases.seed_post_types.flatMap(item => item.post_types);
    expect(seeded.length).toBeGreaterThan(0);
    for (const postType of seeded) {
      expect(['image', 'video', 'question', 'news']).toContain(postType.format);
      expect(typeof postType.name).toBe('string');
    }
  });

  it('accepts a state that holds the seeded sources and post types', () => {
    const [item] = cases.seed_post_types;
    const state: State = { ...emptyState(), ...item?.state, post_types: item?.post_types };
    expect(isState(JSON.parse(JSON.stringify(state)))).toBe(true);
  });
});
