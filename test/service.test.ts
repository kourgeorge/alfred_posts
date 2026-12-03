// The studio service with a store in memory and a fake media service.
// Python twin: tests/test_studio.py (the schedule maths alone is in studio/scheduler.test.ts).
import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { RunError } from '../lib/util.ts';
import { MediaService, digest, Studio, type StudioMedia } from '../lib/studio.ts';
import { captureMissed } from '../lib/schedule.ts';
import { MemoryStore } from './memory-store.ts';

type Json = Record<string, any>;
const utc = (...parts: [number, number, number, number, number]): Date => new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], parts[3], parts[4]));

class FakeMedia {
  posts: [Json, Uint8Array][] = [];
  fail = false;
  changed = false;
  ready = false;
  lastPrompt: unknown;
  prepareCalls = 0;
  async prepare(kind: string, _used: string[], options: Json = {}): Promise<Json> {
    this.lastPrompt = options.prompt;
    this.prepareCalls++;
    return { text: 'Original caption', source: { key: `${kind}-source`, name: 'A source', sha256: digest(Buffer.from('original')) }, preview: 'sample' };
  }
  async download(): Promise<Uint8Array> {
    if (this.changed) throw new Error('Source changed');
    return Buffer.from('original');
  }
  async publish(draft: Json, data: Uint8Array): Promise<Json> {
    this.posts.push([structuredClone(draft), data]);
    if (this.fail) throw new Error('Ambiguous result');
    return { id: '12345', post_id: draft.type === 'video' ? null : 'page_12345' };
  }
  async videoStatus(id: string): Promise<Json> {
    return { status: { publishing_phase: { publish_status: this.ready ? 'published' : 'pending' } }, permalink_url: `/reel/${id}/` };
  }
}

let store: MemoryStore;
let media: FakeMedia;
let app: Studio;
let now: Date;
const log: string[] = [];

beforeEach(() => {
  store = new MemoryStore();
  media = new FakeMedia();
  now = utc(2026, 10, 2, 5, 0);
  log.length = 0;
  app = new Studio(store, () => media as unknown as StudioMedia, { clock: () => now, log: text => { log.push(text); } });
});

const drafts = (): Json[] => store.state.drafts;
const generate = async (kind = 'image', id = 'generate-001'): Promise<Json> => {
  await app.command({ action: 'generate', type: kind, id });
  return drafts()[0]!;
};
const publish = (draft: Json, id = 'publish-001', extra: Json = {}) =>
  app.command({ id, action: 'publish', draft_id: draft.id, revision: draft.revision, ...extra });
const failsWith = (promise: Promise<unknown>, pattern?: RegExp) =>
  pattern ? expect(promise).rejects.toThrow(pattern) : expect(promise).rejects.toBeInstanceOf(RunError);

const saturday = (extra: Json = {}): Json => {
  const schedule = { id: 'saturday-1010', name: 'sat', time: '10:10', days: [5], timezone: 'Asia/Jerusalem', type: 'image',
    mode: 'publish', enabled: true, starts_at: '2026-10-03T07:06:46+00:00', ...extra };
  store.state.schedules = [schedule];
  return schedule;
};

describe('progress steps', () => {
  it('a running command says what it is doing, and the note is gone when it finishes', async () => {
    let seen: Json | undefined;
    media.prepare = async () => {
      seen = store.state.operations.find((op: Json) => op.id === 'generate-step');
      return { text: 'Caption', source: { key: 'k', name: 'N', sha256: digest(Buffer.from('original')) }, preview: 'sample' };
    };
    await app.command({ action: 'generate', type: 'image', id: 'generate-step' });
    expect(seen).toMatchObject({ status: 'running', step: 'Picking a file and writing the caption…' });
    const done = store.state.operations.find((op: Json) => op.id === 'generate-step');
    expect(done.status).toBe('complete');
    expect(done).not.toHaveProperty('step');
  });

  it('publishing names each network it is posting to', async () => {
    const draft = await generate();
    const steps: string[] = [];
    const original = media.publish.bind(media);
    media.publish = async (d: Json, data: Uint8Array) => {
      steps.push(store.state.operations.find((op: Json) => op.id === 'publish-step').step);
      return original(d, data);
    };
    await publish(draft, 'publish-step');
    expect(steps).toEqual(['Publishing to Facebook…']);
  });
});

describe('drafts and prompts', () => {
  it('inline draft images move out of the state', async () => {
    const image = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString('base64')}`;
    media.prepare = async () => ({ text: 'Caption', source: { key: 'k', name: 'N', sha256: digest(Buffer.from('original')) }, preview: image });
    const old = await generate('image', 'generate-old');
    old.preview = image; // Look like a draft saved before images moved out of state.json.
    store.state.drafts[0] = { ...old, preview: image, has_preview: false };
    store.files = {};
    await generate('image', 'generate-new');
    expect(JSON.stringify(store.state)).not.toContain('data:');
    expect(drafts()).toHaveLength(2);
    for (const draft of drafts()) {
      expect(draft.preview).toBeNull();
      expect(draft.has_preview).toBe(true);
      expect([...store.files[`previews/${draft.id}.jpg`]!]).toEqual([0xff, 0xd8, 0xff, 0xd9]);
    }
  });

  it('a preview makes a draft without publishing or marking history', async () => {
    const draft = await generate();
    expect(draft.status).toBe('draft');
    expect(media.posts).toEqual([]);
    expect(store.state.posted.image).toEqual([]);
  });

  it('all three formats generate, and news too', async () => {
    for (const kind of ['image', 'video', 'question', 'news']) expect((await generate(kind, `generate-${kind}`)).type).toBe(kind);
  });

  it('saved prompts are independent and only change future generation', async () => {
    const existing = structuredClone(await generate());
    for (const kind of ['image', 'video', 'question']) {
      const prompt = `Custom ${kind} instructions בעברית`;
      await app.command({ id: `save-prompt-${kind}`, action: 'save_prompt', type: kind, prompt, revision: 0 });
      await generate(kind, `custom-${kind}`);
      expect(media.lastPrompt).toBe(prompt);
    }
    expect(drafts().find(d => d.id === existing.id)).toEqual(existing);
    expect(store.state.prompt_revisions).toEqual({ image: 1, video: 1, question: 1 });
  });

  it('a stale prompt edit is rejected without overwriting the saved one', async () => {
    await app.command({ id: 'prompt-save-1', action: 'save_prompt', type: 'image', prompt: 'First save', revision: 0 });
    await failsWith(app.command({ id: 'prompt-save-2', action: 'save_prompt', type: 'image', prompt: 'Stale save', revision: 0 }), /another session/);
    expect(store.state.prompts.image).toBe('First save');
  });

  it('news prompt stages have independent revisions', async () => {
    for (const kind of ['news', 'news_selection'])
      await app.command({ id: `save-stage-${kind}`, action: 'save_prompt', type: kind, prompt: `Custom ${kind}`, revision: 0 });
    await failsWith(app.command({ id: 'stale-news', action: 'save_prompt', type: 'news_selection', prompt: 'Stale', revision: 0 }), /another session/);
    expect(store.state.prompt_revisions).toEqual({ news: 1, news_selection: 1 });
    expect(store.state.prompts).toEqual({ news: 'Custom news', news_selection: 'Custom news_selection' });
  });

  it('bad prompt settings do not save and need no provider credentials', async () => {
    const strict = new Studio(store, () => { throw new Error('Saving prompts must not start provider clients'); }, { log: () => {} });
    for (const [i, prompt] of [null, 123, '  ', 'x'.repeat(8001)].entries())
      await failsWith(strict.command({ id: `invalid-prompt-${i}`, action: 'save_prompt', type: 'image', prompt, revision: 0 }));
    expect(store.state.prompts).toBeUndefined();
    await strict.command({ id: 'valid-prompt-1', action: 'save_prompt', type: 'video', prompt: '  Write clearly.  ', revision: 0 });
    expect(store.state.prompts.video).toBe('Write clearly.');
  });

  it('a recurring run uses the latest saved prompt', async () => {
    store.state.schedules = [{ id: 'scheduled-prompt', name: 'Morning', type: 'image', mode: 'draft', days: [4], time: '09:00',
      timezone: 'Asia/Jerusalem', enabled: true }];
    await app.command({ id: 'scheduled-prompt-save', action: 'save_prompt', type: 'image', prompt: 'Scheduled instructions', revision: 0 });
    await app.command({ id: 'manual-funny-draft', action: 'generate', type: 'image', caption_style: 'funny' });
    expect(media.lastPrompt).toContain('Funny');
    await app.tick(utc(2026, 10, 2, 6, 37));
    expect(media.lastPrompt).toBe('Scheduled instructions');
    expect(drafts()[0]!.caption_style).toBe('default');
    expect(media.posts).toEqual([]);
  });

  it('a schedule edit without instructions keeps the saved ones', async () => {
    const base = { name: 'A', type: 'image', mode: 'draft', time: '16:00', days: [1] };
    await app.command({ id: 'sched-save-1', action: 'save_schedule', schedule: { ...base, instructions: 'Line 1\nLine 2' } });
    await app.command({ id: 'sched-save-2', action: 'save_schedule', schedule_id: 'sched-save-1', schedule: { ...base, time: '17:00' } });
    expect(store.state.schedules[0].instructions).toBe('Line 1\nLine 2');
    await app.command({ id: 'sched-save-3', action: 'save_schedule', schedule_id: 'sched-save-1', schedule: { ...base, instructions: '' } });
    expect(store.state.schedules[0].instructions).toBe('');
  });

  it('a schedule run adds its instructions to the prompt', async () => {
    store.state.schedules = [{ id: 'theory', name: 'קורס תיאוריה', type: 'image', mode: 'draft', days: [4], time: '09:00',
      timezone: 'Asia/Jerusalem', enabled: true, instructions: 'פנה למורי הנהיגה.\nחתימה: Easy Drive' }];
    await app.command({ id: 'saved-image', action: 'save_prompt', type: 'image', prompt: 'Saved image prompt', revision: 0 });
    await app.tick(utc(2026, 10, 2, 6, 37));
    expect(String(media.lastPrompt).startsWith('Saved image prompt\n\nInstructions for this scheduled post:\nפנה למורי הנהיגה.\nחתימה: Easy Drive\n')).toBe(true);
    expect(media.lastPrompt).toContain('these win');
    await app.command({ id: 'manual-after', action: 'generate', type: 'image' });
    expect(media.lastPrompt).toBe('Saved image prompt');
    store.state.schedules[0].instructions = '';
    await app.command({ id: 'empty-run', action: 'generate', type: 'image', schedule_id: 'theory' });
    expect(media.lastPrompt).toBe('Saved image prompt');
  });

  it('refuses 30 unfinished drafts and an unknown type', async () => {
    await failsWith(app.command({ id: 'bad-type-001', action: 'generate', type: 'poem' }), /Unknown post type/);
    for (let i = 0; i < 30; i++) await generate('image', `many-drafts-${i}`);
    await failsWith(app.command({ id: 'one-too-many', action: 'generate', type: 'image' }), /30 unfinished drafts/);
  });
});

describe('publishing', () => {
  it('publishes the edited caption and the same source', async () => {
    const draft = await generate();
    await publish(draft, 'publish-001', { text: 'My edited Hebrew caption שלום' });
    const [sent, data] = media.posts[0]!;
    expect(sent.text).toBe('My edited Hebrew caption שלום');
    expect(sent.source).toEqual(draft.source);
    expect(Buffer.from(data).toString()).toBe('original');
    expect(store.state.posted.image).toEqual(['image-source']);
    expect(drafts()[0]!.preview).toBe(draft.preview);
  });

  it('a replayed request does not publish twice', async () => {
    const draft = await generate();
    await publish(draft);
    await publish(draft);
    expect(media.posts).toHaveLength(1);
  });

  it('a new request cannot republish a published draft', async () => {
    const draft = await generate();
    await publish(draft);
    await failsWith(publish(draft, 'publish-002'));
    expect(media.posts).toHaveLength(1);
  });

  it('a stale edit is rejected', async () => {
    const draft = await generate();
    await app.command({ id: 'save-00001', action: 'save_draft', draft_id: draft.id, revision: 1, text: 'Changed' });
    await failsWith(publish(draft));
    expect(media.posts).toEqual([]);
  });

  it('an empty caption is rejected', async () => {
    const draft = await generate();
    await failsWith(publish(draft, 'publish-001', { text: '  ' }));
    expect(media.posts).toEqual([]);
  });

  it('a timeout is uncertain and never retried', async () => {
    const draft = await generate();
    media.fail = true;
    await failsWith(publish(draft));
    expect(drafts()[0]!.status).toBe('uncertain');
    await failsWith(publish(drafts()[0]!, 'retry-00001'));
    expect(media.posts).toHaveLength(1);
  });

  it('a changed source fails before the Facebook call', async () => {
    const draft = await generate();
    media.changed = true;
    await failsWith(publish(draft));
    expect(media.posts).toEqual([]);
    expect(drafts()[0]!.status).toBe('failed');
  });

  it('checks the media checksum', async () => {
    const config = { fbGraphVersion: 'v1', fbPageAccessToken: 't', fbPageId: 'p' } as any;
    const service = new MediaService(config, undefined, { google: () => ({ download: async () => Buffer.from('changed') }) as any });
    const draft = { type: 'image', source: { id: 'source', sha256: digest(Buffer.from('old')) } };
    await expect(service.download(draft)).rejects.toThrow(/changed after preview/);
  });

  it('a video is not published until Facebook confirms', async () => {
    const draft = await generate('video');
    await publish(draft);
    expect(drafts()[0]!.status).toBe('processing');
    media.ready = true;
    await app.refreshVideos();
    expect(drafts()[0]!.status).toBe('published');
    expect(drafts()[0]!.facebook_url).toBe('https://www.facebook.com/reel/12345/');
  });

  it('a one-time schedule survives checks and publishes once', async () => {
    const draft = await generate();
    await app.command({ id: 'schedule-001', action: 'schedule_draft', draft_id: draft.id, revision: 1,
      scheduled_at: '2099-01-05T07:00:00+00:00', text: 'Scheduled caption' });
    await app.tick(utc(2099, 1, 5, 7, 30));
    await app.tick(utc(2099, 1, 5, 8, 0));
    expect(media.posts).toHaveLength(1);
    expect(media.posts[0]![0].text).toBe('Scheduled caption');
  });

  it('cancelling a schedule returns the post to drafts', async () => {
    const draft = await generate();
    await app.command({ id: 'schedule-001', action: 'schedule_draft', draft_id: draft.id, revision: 1, scheduled_at: '2099-01-05T07:00:00+00:00' });
    await app.command({ id: 'cancel-00001', action: 'cancel_draft', draft_id: draft.id, revision: 2 });
    await app.tick(utc(2099, 1, 5, 7, 30));
    expect(media.posts).toEqual([]);
    expect(drafts()[0]!.status).toBe('draft');
  });

  it('saving a caption keeps the scheduled time', async () => {
    const draft = await generate();
    const date = '2099-01-05T07:00:00+00:00';
    await app.command({ id: 'schedule-001', action: 'schedule_draft', draft_id: draft.id, revision: 1, scheduled_at: date });
    await app.command({ id: 'save-edit-001', action: 'save_draft', draft_id: draft.id, revision: 2, text: 'Updated caption' });
    expect([drafts()[0]!.status, drafts()[0]!.scheduled_at]).toEqual(['scheduled', date]);
    await app.tick(utc(2099, 1, 5, 7, 30));
    expect(media.posts[0]![0].text).toBe('Updated caption');
  });

  it('a past time cannot be scheduled', async () => {
    const draft = await generate();
    await failsWith(app.command({ id: 'schedule-002', action: 'schedule_draft', draft_id: draft.id, revision: 1,
      scheduled_at: '2020-01-01T09:00:00Z' }), /future/);
  });

  it('delete_draft removes the preview and the time', async () => {
    const draft = await generate();
    await app.command({ id: 'delete-0001', action: 'delete_draft', draft_id: draft.id, revision: 1 });
    expect(drafts()[0]).toMatchObject({ status: 'deleted', preview: null, scheduled_at: null });
  });

  it('records a failed command with safe text and a complete one with its result', async () => {
    await app.command({ id: 'known-id-0001', action: 'refresh' });
    expect(store.state.operations[0]).toMatchObject({ id: 'known-id-0001', status: 'complete', result: null });
    media.prepare = async () => { throw new Error('https://graph.example/?access_token=SECRET'); };
    await failsWith(app.command({ id: 'secret-fail-1', action: 'generate', type: 'image' }), /operation failed/);
    expect(JSON.stringify(store.state)).not.toContain('SECRET');
    expect(store.state.operations[0]).toMatchObject({ status: 'failed' });
    await expect(app.command({ id: 'short', action: 'refresh' })).rejects.toThrow(/unique request ID/);
  });
});

describe('recurring schedules', () => {
  it('only claims a slot once', async () => {
    store.state.schedules = [{ id: 'schedule-one', name: 'Morning', time: '09:00', days: [0, 1, 2, 3, 4, 5, 6],
      timezone: 'Asia/Jerusalem', type: 'question', mode: 'publish', enabled: true }];
    const when = utc(2026, 10, 2, 6, 10);
    await app.tick(when);
    await app.tick(when);
    expect(media.posts).toHaveLength(1);
    expect(media.posts[0]![0].type).toBe('question');
  });

  it('a draft schedule never publishes', async () => {
    store.state.schedules = [{ id: 'schedule-one', name: 'Morning', time: '09:00', days: [4], timezone: 'Asia/Jerusalem',
      type: 'video', mode: 'draft', enabled: true }];
    await app.tick(utc(2026, 10, 2, 6, 10));
    expect(drafts()).toHaveLength(1);
    expect(media.posts).toEqual([]);
  });

  it('a delayed check catches up the Saturday post once', async () => {
    saturday();
    const when = utc(2026, 10, 3, 10, 19);
    await app.tick(when);
    await app.tick(when);
    expect(media.posts).toHaveLength(1);
    expect(media.posts[0]![0].schedule_id).toBe('saturday-1010');
    expect(store.state.schedules[0].last_status).toBe('published');
    expect(store.state.scheduler.last_finished_at).toBeTruthy();
  });

  it('a delayed draft-only schedule still needs review', async () => {
    saturday({ mode: 'draft' });
    await app.tick(utc(2026, 10, 3, 10, 19));
    expect(drafts()).toHaveLength(1);
    expect(media.posts).toEqual([]);
    expect(store.state.schedules[0].last_status).toBe('draft');
  });

  it('an expired run is reported once without publishing', async () => {
    saturday();
    const when = utc(2026, 10, 4, 7, 11);
    await app.tick(when);
    await app.tick(when);
    expect(media.posts).toEqual([]);
    const issues = store.state.operations.filter((op: Json) => op.action === 'missed_schedule');
    expect(issues).toHaveLength(1);
    expect(issues[0].slot).toBe('2026-10-03@10:10');
    expect(issues[0].error).toContain('Needs attention');
  });

  it('after a long outage only the latest daily slot publishes', async () => {
    saturday({ days: [0, 1, 2, 3, 4, 5, 6] });
    const when = utc(2026, 10, 6, 7, 30);
    await app.tick(when);
    await app.tick(when);
    expect(media.posts).toHaveLength(1);
    expect(store.state.schedules[0]).toMatchObject({ last_slot: '2026-10-06@10:10', last_missed_slot: '2026-10-05@10:10' });
  });

  it('a failed catch-up is visible and an unclear post is not retried', async () => {
    saturday();
    media.fail = true;
    const when = utc(2026, 10, 3, 10, 19);
    await app.tick(when);
    await app.tick(when);
    expect(media.posts).toHaveLength(1);
    expect(store.state.schedules[0].last_status).toBe('uncertain');
    expect(store.state.schedules[0].last_error).toBeTruthy();
  });

  it('a paused or resumed schedule does not catch up old slots', async () => {
    for (const extra of [{ enabled: false }, { starts_at: '2026-10-03T11:00:00+00:00' }]) {
      saturday(extra);
      await app.tick(utc(2026, 10, 3, 11, 30));
    }
    expect(media.posts).toEqual([]);
    expect(store.state.operations.some((op: Json) => op.action === 'missed_schedule')).toBe(false);
  });

  it('a manual check runs due saved and recurring posts once', async () => {
    const when = utc(2026, 10, 3, 10, 19);
    now = when;
    saturday();
    const saved = await generate();
    Object.assign(drafts()[0]!, { status: 'scheduled', scheduled_at: '2026-10-03T07:00:00+00:00', text: 'Reviewed caption' });
    const future = await generate('image', 'future-post');
    Object.assign(drafts()[0]!, { status: 'scheduled', scheduled_at: '2026-10-04T07:00:00+00:00' });
    await generate('image', 'unscheduled-draft');
    await app.command({ id: 'manual-run-001', action: 'run_due' });
    await app.command({ id: 'manual-run-001', action: 'run_due' });
    await app.command({ id: 'manual-run-002', action: 'run_due' });
    await app.tick(when);
    expect(media.posts).toHaveLength(2);
    expect(media.posts.find(([d]) => d.id === saved.id)![0].text).toBe('Reviewed caption');
    expect(drafts().find(d => d.id === future.id)!.status).toBe('scheduled');
    expect(drafts().find(d => d.id === 'unscheduled-draft')!.status).toBe('draft');
    expect(store.state.operations.find((op: Json) => op.id === 'manual-run-001').status).toBe('complete');
  });

  it('a manual check respects draft-only, paused and expired schedules', async () => {
    now = utc(2026, 10, 3, 10, 19);
    const original = saturday({ mode: 'draft' });
    store.state.schedules.push({ ...original, id: 'paused-run', enabled: false },
      { ...original, id: 'expired-run', days: [4], starts_at: '2026-10-01T00:00:00+00:00' });
    await app.command({ id: 'manual-modes-001', action: 'run_due', force: true });
    expect(media.posts).toEqual([]);
    expect(drafts()).toHaveLength(1);
    expect(drafts()[0]!.status).toBe('draft');
    expect(store.state.operations.some((op: Json) => op.action === 'missed_schedule')).toBe(true);
  });

  it('a failed manual check is recorded', async () => {
    app.tick = async () => { throw new Error('Unavailable'); };
    await failsWith(app.command({ id: 'manual-failed-001', action: 'run_due' }));
    expect(store.state.operations[0].status).toBe('failed');
  });
});

describe('missed runs', () => {
  it('survive the operation log and schedule removal, and recover once', async () => {
    saturday();
    await app.tick(utc(2026, 10, 4, 7, 11));
    const missed = structuredClone(store.state.missed_runs[0]);
    store.state.operations = [];
    store.state.schedules = [];
    await app.command({ id: 'recover-missed-001', action: 'recover_missed', missed_id: missed.id });
    await app.command({ id: 'recover-missed-002', action: 'recover_missed', missed_id: missed.id });
    expect(drafts()).toHaveLength(1);
    expect(media.posts).toEqual([]);
    expect(drafts()[0]!.status).toBe('draft');
    expect(store.state.missed_runs[0].draft_id).toBe(drafts()[0]!.id);
    await publish(drafts()[0]!, 'publish-recovery-001');
    expect(store.state.missed_runs[0].status).toBe('published');
  });

  it('every expired slot is kept after an outage longer than a week', async () => {
    saturday({ days: [0, 1, 2, 3, 4, 5, 6] });
    await app.tick(utc(2026, 10, 20, 7, 30));
    expect(store.state.missed_runs).toHaveLength(17);
    expect(new Set(store.state.missed_runs.map((r: Json) => r.slot)).size).toBe(17);
    expect(media.posts).toHaveLength(1);
    await app.tick(utc(2026, 10, 20, 8, 0));
    expect(store.state.missed_runs).toHaveLength(17);
  });

  it('a legacy missed receipt is imported without publishing', async () => {
    saturday();
    store.state.schedules[0].last_missed_slot = '2026-10-03@10:10';
    await store.change((s: Json) => captureMissed(s as any, utc(2026, 10, 4, 8, 0)));
    expect(store.state.missed_runs).toHaveLength(1);
    expect(media.posts).toEqual([]);
  });

  it('the previous daily slot is saved at exactly 24 hours', async () => {
    saturday({ days: [0, 1, 2, 3, 4, 5, 6] });
    await app.tick(utc(2026, 10, 4, 7, 10));
    expect(store.state.missed_runs.map((r: Json) => r.slot)).toEqual(['2026-10-03@10:10']);
    expect(media.posts).toHaveLength(1);
  });

  it('a failed generation survives the next run and the log rolling over', async () => {
    saturday({ days: [0, 1, 2, 3, 4, 5, 6] });
    const original = media.prepare.bind(media);
    media.prepare = async () => { throw new (await import('../lib/util.ts')).UserError('Source unavailable'); };
    await app.tick(utc(2026, 10, 3, 8, 0));
    const missed = structuredClone(store.state.missed_runs[0]);
    expect(missed.status).toBe('failed');
    await app.tick(utc(2026, 10, 4, 8, 0));
    store.state.operations = [];
    store.state.schedules = [];
    media.prepare = original;
    await app.command({ id: 'recover-failed-001', action: 'recover_missed', missed_id: missed.id });
    expect(drafts()[0]!.status).toBe('draft');
  });

  it('a schedule change keeps an unclaimed run inside the catch-up window', async () => {
    saturday();
    now = utc(2026, 10, 3, 8, 0);
    await app.command({ id: 'pause-pending-001', action: 'toggle_schedule', schedule_id: 'saturday-1010', enabled: false });
    expect(store.state.missed_runs.map((r: Json) => r.slot)).toEqual(['2026-10-03@10:10']);
    expect(media.posts).toEqual([]);
  });

  it('a generation failure is kept if the schedule is deleted meanwhile', async () => {
    saturday();
    media.prepare = async () => { store.state.schedules = []; throw new Error('Source unavailable'); };
    await app.tick(utc(2026, 10, 3, 8, 0));
    expect(store.state.missed_runs[0].status).toBe('failed');
    expect(media.posts).toEqual([]);
  });

  it('an unconfirmed recovery cannot publish again', async () => {
    saturday();
    await app.tick(utc(2026, 10, 4, 7, 11));
    const key = store.state.missed_runs[0].id;
    await app.command({ id: 'recover-once-001', action: 'recover_missed', missed_id: key });
    store.state.drafts[0].status = 'uncertain';
    await failsWith(app.command({ id: 'recover-once-002', action: 'recover_missed', missed_id: key }), /existing post/);
    expect(media.posts).toEqual([]);
  });

  it('a recovery cannot force a future slot', async () => {
    saturday();
    await failsWith(app.command({ id: 'recover-future-001', action: 'recover_missed', schedule_id: 'saturday-1010', slot: '2099-10-03@10:10' }), /not available/);
    expect(media.posts).toEqual([]);
    expect(drafts()).toEqual([]);
  });

  it('the run id of a slot is the first 32 characters of its sha256', async () => {
    saturday();
    await app.tick(utc(2026, 10, 3, 10, 19));
    expect(store.state.schedules[0].last_draft_id).toBe(createHash('sha256').update('saturday-1010:2026-10-03@10:10').digest('hex').slice(0, 32));
  });
});
