// Checks the TypeScript studio rules against the Python worker's answers in
// test/fixtures/parity-cases.json (verified on the Python side by tests/test_parity.py).
// The "urls" and "safe_error" cases belong to later steps (news and the service).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { captionPrompt } from '../../../src/server/studio/content.js';
import { openaiBaseUrl } from '../../../src/server/studio/openai_base.js';
import { seedPostTypes, validatePostType } from '../../../src/server/studio/post_types.js';
import { dueSlot, recentSlots, validateSchedule } from '../../../src/server/studio/scheduler.js';
import { parseDriveFolder, seedSources } from '../../../src/server/studio/sources.js';
import { isoUtc, parseIso } from '../../../src/server/studio/util.js';

interface Cases {
  schedules: { now: string; schedule: Parameters<typeof dueSlot>[0]; due_slot: string | null; slots: [string, string][] }[];
  validate_schedule: ({ input: unknown; value: unknown } | { input: unknown; error: string })[];
  caption_prompt: { type: string; prompt: string | null; style: string; result: string | null }[];
  drive_links: ({ link: unknown; folder_id: string } | { link: unknown; error: string })[];
  seed_sources: { values: Record<string, string>; sources: unknown }[];
  validate_post_type: ({ input: unknown; value: unknown } | { input: unknown; error: string })[];
  seed_post_types: { state: Parameters<typeof seedPostTypes>[0]; post_types: unknown }[];
  openai_base_url: ({ input: string; value: string } | { input: string; error: string })[];
}
const CASES = JSON.parse(readFileSync('test/fixtures/parity-cases.json', 'utf8')) as Cases;

describe('cases.json', () => {
  it('schedule slots and due slots match Python, including daylight-saving changes', () => {
    expect(CASES.schedules.length).toBeGreaterThan(0);
    for (const c of CASES.schedules) {
      const now = parseIso(c.now)?.date as Date;
      expect(dueSlot(c.schedule, now), JSON.stringify(c)).toBe(c.due_slot);
      expect(recentSlots(c.schedule, now, 9).map(([slot, t]) => [slot, isoUtc(t)]), JSON.stringify(c)).toEqual(c.slots);
    }
  });

  it('schedule validation matches Python', () => {
    for (const c of CASES.validate_schedule) {
      if ('error' in c) expect(() => validateSchedule(c.input), JSON.stringify(c)).toThrow(new RegExp(`^${escape(c.error)}$`));
      else expect(validateSchedule(c.input)).toEqual(c.value);
    }
  });

  it('Drive folder links and sources seeded from the old settings match Python', () => {
    for (const c of CASES.drive_links) {
      if ('error' in c) expect(() => parseDriveFolder(c.link), JSON.stringify(c)).toThrow(new RegExp(`^${escape(c.error)}$`));
      else expect(parseDriveFolder(c.link), JSON.stringify(c)).toBe(c.folder_id);
    }
    for (const c of CASES.seed_sources) expect(seedSources(c.values)).toEqual(c.sources);
  });

  it('post type validation and the post types made from today\'s setup match Python', () => {
    for (const c of CASES.validate_post_type) {
      if ('error' in c) expect(() => validatePostType(c.input), JSON.stringify(c)).toThrow(new RegExp(`^${escape(c.error)}$`));
      else expect(validatePostType(c.input), JSON.stringify(c)).toEqual(c.value);
    }
    for (const c of CASES.seed_post_types) expect(seedPostTypes(c.state)).toEqual(c.post_types);
  });

  it('caption styles match Python', () => {
    expect(CASES.caption_prompt.length).toBeGreaterThan(0);
    for (const c of CASES.caption_prompt) expect(captionPrompt(c.type, c.prompt, c.style)).toBe(c.result);
  });

  it('OpenAI base URL cleaning and refusal match Python', () => {
    for (const c of CASES.openai_base_url) {
      if ('error' in c) expect(() => openaiBaseUrl(c.input), JSON.stringify(c)).toThrow(new RegExp(`^${escape(c.error)}$`));
      else expect(openaiBaseUrl(c.input), JSON.stringify(c)).toBe(c.value);
    }
  });
});

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
