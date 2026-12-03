import { describe, expect, it } from 'vitest';
import type { Draft, Schedule } from '../lib/state.ts';
import { dueTasks, inZone, instagramProblem, newsUrl, nextOccurrence, postTargets, scheduleRun, sourceUrl } from '../web/lib/utils.ts';

const schedule = (extra: Partial<Schedule> = {}): Schedule => ({
  id: 's1', created_at: '2026-01-01T00:00:00Z', name: 'Morning', type: 'image', mode: 'draft',
  timezone: 'Asia/Jerusalem', time: '09:00', days: [0, 1, 2, 3, 4, 5, 6], enabled: true, ...extra,
});
const draft = (extra: Partial<Draft> = {}): Draft => ({
  id: 'd1', type: 'image', status: 'draft', revision: 1, created_at: '2026-01-01T00:00:00Z',
  source: { name: 'photo.jpg' }, text: 'Hello', preview: null, ...extra,
});

describe('inZone', () => {
  it('turns local Israel time into the right moment, winter and summer', () => {
    expect(inZone('2026-01-15T09:00', 'Asia/Jerusalem').toISOString()).toBe('2026-01-15T07:00:00.000Z');
    expect(inZone('2026-07-15T09:00', 'Asia/Jerusalem').toISOString()).toBe('2026-07-15T06:00:00.000Z');
  });

  it('refuses a time that does not exist because the clocks jump forward', () => {
    expect(() => inZone('2026-03-27T02:30', 'Asia/Jerusalem')).toThrow(/does not exist/);
  });

  it('takes the first of a repeated time when the clocks go back', () => {
    // 2026-10-25 01:30 happens twice in Israel; the first one is still summer time (UTC+3).
    expect(inZone('2026-10-25T01:30', 'Asia/Jerusalem').toISOString()).toBe('2026-10-24T22:30:00.000Z');
  });
});

describe('schedules', () => {
  it('finds the next run after now', () => {
    const next = nextOccurrence(schedule(), new Date('2026-01-15T08:00:00Z'));
    expect(next?.toISOString()).toBe('2026-01-16T07:00:00.000Z');
  });

  it('only uses the chosen days (0 is Monday)', () => {
    // 2026-01-15 is a Thursday (3); a Monday-only schedule next runs on 2026-01-19.
    const next = nextOccurrence(schedule({ days: [0] }), new Date('2026-01-15T08:00:00Z'));
    expect(next?.toISOString()).toBe('2026-01-19T07:00:00.000Z');
  });

  it('tells waiting, overdue and missed runs apart', () => {
    const s = schedule({ starts_at: '2026-01-01T00:00:00Z', days: [3] });
    expect(scheduleRun(s, [], new Date('2026-01-15T07:04:00Z'))?.status).toBe('waiting');
    expect(scheduleRun(s, [], new Date('2026-01-15T07:06:00Z'))?.status).toBe('overdue');
    expect(scheduleRun(s, [], new Date('2026-01-15T08:00:00Z'))?.status).toBe('overdue');
    expect(scheduleRun(s, [], new Date('2026-01-17T00:00:00Z'))?.status).toBe('missed');
  });

  it('reports the draft status once the slot was handled', () => {
    const s = schedule({ last_slot: '2026-01-15@09:00', last_draft_id: 'd1' });
    const run = scheduleRun(s, [draft({ status: 'published' })], new Date('2026-01-15T10:00:00Z'));
    expect(run?.status).toBe('published');
  });

  it('lists due drafts and schedule runs, oldest first', () => {
    const state = {
      drafts: [draft({ status: 'scheduled', scheduled_at: '2026-01-15T06:00:00Z' })],
      schedules: [schedule()],
    };
    const due = dueTasks(state, new Date('2026-01-15T07:10:00Z'));
    expect(due.map(task => task.kind)).toEqual(['draft', 'schedule']);
  });
});

describe('small helpers', () => {
  it('defaults old posts to Facebook only', () => {
    expect(postTargets({})).toEqual(['facebook']);
    expect(postTargets({ targets: ['instagram', 'facebook'] })).toEqual(['facebook', 'instagram']);
  });

  it('flags failed or unconfirmed Instagram results', () => {
    expect(instagramProblem(draft({ instagram: { status: 'failed' } }))).toBe(true);
    expect(instagramProblem(draft({ instagram: { status: 'published' } }))).toBe(false);
  });

  it('only allows links to known sites', () => {
    expect(sourceUrl('https://www.facebook.com/x/posts/1')).toBe('https://www.facebook.com/x/posts/1');
    expect(sourceUrl('http://www.facebook.com/x')).toBe('');
    expect(sourceUrl('https://evil.example/x')).toBe('');
    expect(sourceUrl('javascript:alert(1)')).toBe('');
  });

  it('refuses news links to private addresses', () => {
    expect(newsUrl('https://news.example.com/a')).toBe('https://news.example.com/a');
    expect(newsUrl('https://192.168.1.5/a')).toBe('');
    expect(newsUrl('https://printer.local/a')).toBe('');
    expect(newsUrl('https://user:pw@news.example.com/a')).toBe('');
    expect(newsUrl('http://news.example.com/a')).toBe('');
  });
});
