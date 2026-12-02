// Schedules, the "is it due" check and missed runs (src/server/studio/scheduler.ts, missed.ts).
// Python twins: tests/test_runner_due.py and tests/test_studio.py.
import { describe, expect, it } from 'vitest';
import type { Draft, Schedule, State } from '../../../src/shared/state.js';
import { emptyState } from '../../../src/shared/state.js';
import { captureMissed, findMissed, runId } from '../../../src/server/studio/missed.js';
import {
  dueSlot, draftTargets, isDue, missedSlot, parseFuture, recentSlots, validateSchedule, validateTargets, zonedTime,
} from '../../../src/server/studio/scheduler.js';

const SCHEDULE: Schedule = {
  id: 's1', name: 'Daily', type: 'image', mode: 'draft', timezone: 'UTC', time: '10:00',
  days: [0, 1, 2, 3, 4, 5, 6], enabled: true, created_at: '2026-01-01T00:00:00+00:00',
};
const at = (hour: number, minute: number, day = 5): Date => new Date(Date.UTC(2026, 0, day, hour, minute));
const stateWith = (schedules: Schedule[], drafts: Draft[] = []) => ({ drafts, schedules });

describe('isDue (the poster runs when something is due)', () => {
  it('a schedule is due only from its time', () => {
    const state = stateWith([{ ...SCHEDULE, last_slot: '2026-01-04@10:00' }]);
    expect(isDue(state, at(9, 59))).toBe(false);
    expect(isDue(state, at(10, 0))).toBe(true);
  });

  it('done, disabled and empty are not due', () => {
    expect(isDue(stateWith([{ ...SCHEDULE, last_slot: '2026-01-05@10:00' }]), at(10, 5))).toBe(false);
    expect(isDue(stateWith([{ ...SCHEDULE, enabled: false }]), at(10, 5))).toBe(false);
    expect(isDue({ drafts: [], schedules: [] }, at(10, 5))).toBe(false);
    expect(isDue(null, at(10, 5))).toBe(false);
    expect(isDue({} as State, at(10, 5))).toBe(false);
  });

  it('a missed time is caught up', () => {
    // Yesterday's slot is older than 24 hours at 10:05, and was never run.
    const old = { ...SCHEDULE, days: [3], last_slot: '2025-12-31@10:00' };
    const now = at(10, 5, 5); // Monday 5 January: Thursday 1 January 10:00 is the slot.
    expect(dueSlot(old, now)).toBeNull();
    expect(missedSlot(old, now)).toBe('2026-01-01@10:00');
    expect(isDue(stateWith([old]), now)).toBe(true);
    // Once recorded as missed, it is no longer a reason to run.
    expect(isDue(stateWith([{ ...old, last_missed_slot: '2026-01-01@10:00' }]), now)).toBe(false);
  });

  it('an approved draft with a time is due from that time', () => {
    const draft = { id: 'd', status: 'scheduled', scheduled_at: '2026-01-05T10:00:00+00:00' } as Draft;
    const state = stateWith([], [draft]);
    expect(isDue(state, at(9, 59))).toBe(false);
    expect(isDue(state, at(10, 0))).toBe(true);
    expect(isDue(stateWith([], [{ ...draft, status: 'draft' }]), at(10, 0))).toBe(false);
  });

  it('does not change the state it reads', () => {
    const state = stateWith([{ ...SCHEDULE }]);
    const before = JSON.stringify(state);
    isDue(state, at(10, 5));
    expect(JSON.stringify(state)).toBe(before);
  });
});

describe('slots', () => {
  it('lists local slots newest first and skips times before the schedule started', () => {
    const slots = recentSlots({ ...SCHEDULE, days: [0, 1, 2, 3, 4, 5, 6] }, at(12, 0), 2);
    expect(slots.map(([slot]) => slot)).toEqual(['2026-01-05@10:00', '2026-01-04@10:00', '2026-01-03@10:00']);
    const late = recentSlots({ ...SCHEDULE, starts_at: '2026-01-04T12:00:00+00:00' }, at(12, 0), 2);
    expect(late.map(([slot]) => slot)).toEqual(['2026-01-05@10:00']);
  });

  it('skips a time that does not exist when clocks spring forward, and takes the earlier repeat', () => {
    expect(zonedTime({ year: 2026, month: 3, day: 27, hour: 2, minute: 30 }, 'Asia/Jerusalem')).toBeNull();
    const repeated = zonedTime({ year: 2026, month: 10, day: 25, hour: 1, minute: 30 }, 'Asia/Jerusalem');
    expect(repeated?.toISOString()).toBe('2026-10-24T22:30:00.000Z');
  });

  it('does not run again after the last slot, and not after more than 24 hours', () => {
    expect(dueSlot(SCHEDULE, at(10, 0))).toBe('2026-01-05@10:00');
    expect(dueSlot({ ...SCHEDULE, last_slot: '2026-01-05@10:00' }, at(10, 0))).toBeNull();
    expect(dueSlot({ ...SCHEDULE, days: [0] }, at(10, 1, 7))).toBeNull();
  });
});

describe('validateSchedule and helpers', () => {
  const base = { name: 'Morning', type: 'image', time: '09:00', timezone: 'UTC', mode: 'draft', days: [2, 0, 0] };

  it('cleans a good schedule and only keeps source, post type and targets when sent', () => {
    const value = validateSchedule({ ...base, instructions: '  Sign.  ' });
    expect(value).toEqual({ name: 'Morning', type: 'image', mode: 'draft', timezone: 'UTC', time: '09:00',
      days: [0, 2], enabled: true, instructions: 'Sign.' });
    expect(validateSchedule({ ...base, source_id: '' }).source_id).toBeNull();
    expect(validateSchedule({ ...base, post_type_id: 'pt-1', targets: ['instagram', 'facebook'] }))
      .toMatchObject({ post_type_id: 'pt-1', targets: ['facebook', 'instagram'] });
    expect(() => validateSchedule({ ...base, source_id: 'bad id!' })).toThrow(/Choose a source/);
    expect(() => validateSchedule({ ...base, post_type_id: 5 })).toThrow(/Choose a post type/);
    expect(() => validateSchedule({ ...base, targets: [] })).toThrow(/Facebook, Instagram/);
  });

  it('refuses bad schedules with the Python messages', () => {
    expect(() => validateSchedule({ ...base, name: ' ' })).toThrow(/name of 1–100/);
    expect(() => validateSchedule({ ...base, days: [] })).toThrow(/at least one weekday/);
    expect(() => validateSchedule({ ...base, days: [true] })).toThrow(/at least one weekday/);
    expect(() => validateSchedule({ ...base, time: '25:00' })).toThrow(/does not match format/);
    expect(() => validateSchedule({ ...base, timezone: 'Mars/Base' })).toThrow('Unknown time zone.');
    expect(() => validateSchedule({ ...base, instructions: 'x'.repeat(2001) })).toThrow(/up to 2,000/);
  });

  it('checks targets and parses a future time', () => {
    expect(validateTargets(['instagram'])).toEqual(['instagram']);
    expect(draftTargets({})).toEqual(['facebook']);
    expect(draftTargets({ targets: ['instagram'] })).toEqual(['instagram']);
    const now = at(10, 0);
    expect(parseFuture('2026-01-05T11:00:00Z', now)).toBe('2026-01-05T11:00:00+00:00');
    expect(() => parseFuture('2026-01-05T11:00:00', now)).toThrow(/include a timezone/);
    expect(() => parseFuture('2026-01-05T09:00:00Z', now)).toThrow(/in the future/);
    expect(() => parseFuture('soon', now)).toThrow(/valid publication/);
  });
});

describe('missed runs', () => {
  it('keeps older slots as records and marks the schedule', async () => {
    const state = emptyState(at(0, 0));
    state.schedules.push({ ...SCHEDULE, days: [0, 1, 2, 3, 4, 5, 6], last_slot: '2026-01-02@10:00' });
    await captureMissed(state, at(12, 0));
    // 3 Jan and 4 Jan are older than the newest slot (5 Jan), so they are missed.
    expect(state.missed_runs?.map(r => r.slot).sort()).toEqual(['2026-01-03@10:00', '2026-01-04@10:00']);
    expect(state.schedules[0]?.last_missed_slot).toBe('2026-01-04@10:00');
    expect(state.operations[0]).toMatchObject({ action: 'missed_schedule', status: 'failed', schedule_id: 's1' });
    const first = state.missed_runs?.[0];
    expect(first?.id).toBe(await runId('s1', first?.slot ?? ''));
    expect(findMissed(state, first?.id ?? '')).toBe(first);
    expect(() => findMissed(state, 'nope')).toThrow(/not available/);
    // A second pass changes nothing.
    await captureMissed(state, at(12, 1));
    expect(state.missed_runs).toHaveLength(2);
  });

  it('retiring a schedule saves its pending slot too', async () => {
    const state = emptyState(at(0, 0));
    const schedule = { ...SCHEDULE, last_slot: '2026-01-04@10:00' };
    state.schedules.push(schedule);
    await captureMissed(state, at(12, 0), { onlySchedule: schedule, retiring: true });
    expect(state.missed_runs?.map(r => r.slot)).toEqual(['2026-01-05@10:00']);
  });
});
