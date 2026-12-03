import { describe, expect, it } from 'vitest';
import { type Draft, type MissedRun, type Schedule, type State, emptyState } from '../lib/state.ts';
import { activityItems, filterActivity } from '../web/lib/activity.ts';

const NOW = new Date('2026-01-15T10:00:00Z');
const draft = (extra: Partial<Draft>): Draft => ({
  id: 'd', type: 'image', status: 'draft', revision: 1, created_at: '2026-01-10T00:00:00Z',
  source: { name: 'photo.jpg' }, text: 'Hello', preview: null, ...extra,
});
const schedule = (extra: Partial<Schedule> = {}): Schedule => ({
  id: 's1', created_at: '2026-01-01T00:00:00Z', name: 'Morning', type: 'image', mode: 'draft',
  timezone: 'Asia/Jerusalem', time: '09:00', days: [0, 1, 2, 3, 4, 5, 6], enabled: true, ...extra,
});
const stateWith = (extra: Partial<State>): State => ({ ...emptyState(NOW), ...extra });

describe('activityItems', () => {
  it('leaves out deleted posts, and lists plain drafts only under the Drafts filter', () => {
    const items = activityItems(stateWith({ drafts: [draft({ id: 'a' }), draft({ id: 'b', status: 'deleted' })] }), NOW);
    expect(items.map(i => i.id)).toEqual(['a']);
    expect(filterActivity(items, 'drafts').map(i => i.id)).toEqual(['a']);
    expect(filterActivity(items, 'all')).toEqual([]);
    expect(filterActivity(items, 'attention')).toEqual([]);
  });

  it('shows every plain draft under the Drafts filter', () => {
    const drafts = ['a', 'b', 'c', 'd', 'e'].map(id => draft({ id }));
    expect(filterActivity(activityItems(stateWith({ drafts }), NOW), 'drafts')).toHaveLength(5);
  });

  it('puts published posts first by date and does not flag them', () => {
    const items = activityItems(stateWith({ drafts: [
      draft({ id: 'old', status: 'published', published_at: '2026-01-11T00:00:00Z' }),
      draft({ id: 'new', status: 'published', published_at: '2026-01-14T00:00:00Z' }),
    ] }), NOW);
    expect(items.map(i => i.id)).toEqual(['new', 'old']);
    expect(items.every(i => !i.attention)).toBe(true);
  });

  it('marks a scheduled post that is over 5 minutes late as overdue and needing attention', () => {
    const [item] = activityItems(stateWith({ drafts: [draft({ status: 'scheduled', scheduled_at: '2026-01-15T09:00:00Z' })] }), NOW);
    expect(item?.status).toBe('overdue');
    expect(item?.attention).toBe(true);
  });

  it('does not mark a scheduled post as overdue within 5 minutes of its time', () => {
    const [item] = activityItems(stateWith({ drafts: [draft({ status: 'scheduled', scheduled_at: '2026-01-15T09:56:00Z' })] }), NOW);
    expect(item?.status).not.toBe('overdue');
  });

  it('flags a published post when Instagram failed', () => {
    const [item] = activityItems(stateWith({ drafts: [draft({ status: 'published', instagram: { status: 'failed' } })] }), NOW);
    expect(item?.attention).toBe(true);
  });

  it('shows a missed run as a task, and as the recovered post once a draft exists', () => {
    const run: MissedRun = { id: 'm1', schedule_id: 's1', slot: '2026-01-13@09:00', name: 'Morning', type: 'image', mode: 'draft',
      timezone: 'Asia/Jerusalem', scheduled_at: '2026-01-13T07:00:00Z', created_at: '2026-01-14T00:00:00Z', status: 'missed' };
    const base = { schedules: [schedule({ enabled: false })], missed_runs: [run] };
    const missed = activityItems(stateWith(base), NOW);
    expect(missed[0]).toMatchObject({ kind: 'task', status: 'missed', attention: true, missedId: 'm1' });

    const recovered = activityItems(stateWith({ ...base, drafts: [draft({ id: 'm1', status: 'failed' })] }), NOW);
    expect(recovered[0]).toMatchObject({ kind: 'post', id: 'm1' });
  });

  it('reads missed runs from the operation log of older installations', () => {
    const items = activityItems(stateWith({
      schedules: [schedule({ enabled: false })],
      operations: [{ id: 'o1', action: 'missed_schedule', status: 'complete', created_at: '2026-01-13T08:00:00Z', schedule_id: 's1', slot: '2026-01-13@09:00' }],
    }), NOW);
    expect(items[0]).toMatchObject({ kind: 'task', status: 'missed', scheduleId: 's1' });
  });

  it('adds the next run of an enabled schedule', () => {
    const items = activityItems(stateWith({ schedules: [schedule({ last_slot: '2026-01-15@09:00', last_status: 'published' })] }), NOW);
    expect(items[0]).toMatchObject({ kind: 'task', id: 'next:s1', status: 'scheduled', attention: false });
  });
});

describe('filterActivity', () => {
  const items = activityItems(stateWith({
    drafts: [
      draft({ id: 'p', status: 'published', published_at: '2026-01-14T00:00:00Z' }),
      draft({ id: 'f', status: 'failed', created_at: '2026-01-13T00:00:00Z' }),
      draft({ id: 's2', status: 'scheduled', scheduled_at: '2026-01-20T00:00:00Z' }),
      draft({ id: 's1', status: 'scheduled', scheduled_at: '2026-01-18T00:00:00Z' }),
    ],
  }), NOW);

  it('keeps everything for "all"', () => expect(filterActivity(items, 'all')).toHaveLength(4));
  it('keeps published posts', () => expect(filterActivity(items, 'published').map(i => i.id)).toEqual(['p']));
  it('keeps what needs attention', () => expect(filterActivity(items, 'attention').map(i => i.id)).toEqual(['f']));
  it('lists upcoming work in the order it happens', () =>
    expect(filterActivity(items, 'scheduled').map(i => i.id)).toEqual(['s1', 's2']));
});
