// Timezone-aware schedules with explicit detection of missed occurrences.
// Mirrors studio/scheduler.py, including its daylight-saving rules.
import type { Network, Schedule, ScheduleMode, SourceKind, State } from '../../../shared/state.js';
import { UserError, get, isInt, isoUtc, parseIso, pyLen, pyStr, pyStrip } from './util.js';

export const TYPES: readonly SourceKind[] = ['image', 'video', 'question'];
export const NETWORKS: readonly Network[] = ['facebook', 'instagram'];
export const INSTRUCTIONS_LIMIT = 2000;
export const INSTRUCTIONS_ERROR = 'Extra instructions must be text of up to 2,000 characters.';
export const SOURCE_ERROR = 'Choose a source for this post format.';
export const POST_TYPE_ERROR = 'Choose a post type for this schedule.';
export const TARGETS_ERROR = 'Choose Facebook, Instagram, or both.';
export const LATE_LIMIT = 24 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const ID = /^[A-Za-z0-9_-]{1,100}$/;
const formatters = new Map<string, Intl.DateTimeFormat>();

/** The parts of a schedule the "is it due" rules read. */
export type SlotSchedule = Pick<Schedule, 'enabled' | 'timezone' | 'time' | 'days'>
  & Partial<Pick<Schedule, 'starts_at' | 'created_at' | 'last_slot' | 'last_missed_slot'>>;

export interface WallTime { year: number; month: number; day: number; hour: number; minute: number; second?: number }

function formatter(zone: string): Intl.DateTimeFormat {
  let found = formatters.get(zone);
  if (!found) {
    found = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    formatters.set(zone, found);
  }
  return found;
}

/** Wall-clock fields of an instant in an IANA zone. */
export function wallClock(date: Date, zone: string): Required<WallTime> {
  const parts: Record<string, string> = {};
  for (const part of formatter(zone).formatToParts(date)) parts[part.type] = part.value;
  return { year: +(parts.year ?? 0), month: +(parts.month ?? 0), day: +(parts.day ?? 0),
    hour: +(parts.hour ?? 0), minute: +(parts.minute ?? 0), second: +(parts.second ?? 0) };
}

const wallMs = (w: WallTime): number => Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second || 0);

/**
 * The UTC instant for a local wall time, like Python's replace(fold=0):
 * the earlier instant when the hour repeats, and null when the time is skipped.
 */
export function zonedTime(wall: WallTime, zone: string): Date | null {
  const local = wallMs(wall);
  const offsets = new Set([-DAY, 0, DAY].map(shift => {
    const probe = new Date(local + shift);
    return wallMs(wallClock(probe, zone)) - probe.getTime();
  }));
  const matches = [...offsets].map(offset => local - offset)
    .filter(utc => wallMs(wallClock(new Date(utc), zone)) === local).sort((a, b) => a - b);
  const first = matches[0];
  return first === undefined ? null : new Date(first);
}

export function validZone(zone: string): boolean {
  try { formatter(zone); return true; } catch { return false; }
}

const pad = (n: number): string => String(n).padStart(2, '0');
const repr = (value: unknown): string => `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** Python strptime(value, "%H:%M"): one or two digits each, with Python's own error text. */
function parseClock(value: unknown): [number, number] {
  if (typeof value !== 'string') throw new TypeError('strptime() argument must be str');
  const match = value.match(/^(\d{1,2}):(\d{1,2})$/);
  if (!match || +(match[1] ?? 0) > 23 || +(match[2] ?? 0) > 59)
    throw new UserError(`time data ${repr(value)} does not match format '%H:%M'`);
  return [+(match[1] ?? 0), +(match[2] ?? 0)];
}

/** The checked fields of a schedule from the dashboard. */
export interface ValidSchedule {
  name: string; type: SourceKind; mode: ScheduleMode; timezone: string; time: string;
  days: number[]; enabled: boolean; instructions: string;
  source_id?: string | null; post_type_id?: string | null; targets?: Network[];
}

/** Python validate_targets: facebook, instagram or both, each once. */
export function validateTargets(value: unknown): Network[] {
  if (!Array.isArray(value) || !value.length || new Set(value).size !== value.length
    || value.some(target => !NETWORKS.includes(target as Network))) throw new UserError(TARGETS_ERROR);
  return NETWORKS.filter(network => value.includes(network));
}

/** The networks a draft or schedule posts to; older ones without the field mean Facebook. */
export function draftTargets(item: { targets?: Network[] | null } | null | undefined): Network[] {
  return item?.targets?.length ? item.targets : ['facebook'];
}

function optionalId(value: object, key: string, message: string): string | null | undefined {
  if (!Object.hasOwn(value, key)) return undefined;
  const id = (value as Record<string, unknown>)[key];
  if (id !== null && id !== '' && (typeof id !== 'string' || !ID.test(id))) throw new UserError(message);
  return (id as string | null) || null;
}

export function validateSchedule(input: unknown): ValidSchedule {
  const value = (input ?? {}) as Record<string, unknown>;
  const name = pyStrip(pyStr(get(value, 'name', '')));
  if (!name || pyLen(name) > 100) throw new UserError('Give the schedule a name of 1–100 characters.');
  const type = value.type as SourceKind;
  if (!TYPES.includes(type)) throw new UserError('Choose a photo, video, or question.');
  const mode = value.mode as ScheduleMode;
  if (!['draft', 'publish'].includes(mode)) throw new UserError('Choose whether to prepare a draft or publish automatically.');
  const zone = get(value, 'timezone', 'Asia/Jerusalem');
  if (typeof zone !== 'string' || !validZone(zone)) throw new Error('Unknown time zone.');
  parseClock(get(value, 'time', ''));
  const days = get(value, 'days', []);
  if (!Array.isArray(days) || !days.length || days.some(d => !isInt(d) || d < 0 || d > 6))
    throw new UserError('Choose at least one weekday.');
  // Extra caption instructions for posts from this schedule only. Line breaks are kept.
  const raw = get(value, 'instructions', null);
  if (raw !== null && raw !== undefined && typeof raw !== 'string') throw new UserError(INSTRUCTIONS_ERROR);
  const instructions = pyStrip((raw as string | null | undefined) || '');
  if (pyLen(instructions) > INSTRUCTIONS_LIMIT) throw new UserError(INSTRUCTIONS_ERROR);
  const result: ValidSchedule = { name, type, mode, timezone: zone, time: value.time as string,
    days: [...new Set(days as number[])].sort((a, b) => a - b), enabled: Boolean(get(value, 'enabled', true)), instructions };
  // The Drive source to read from. Only schedules that send it get the field;
  // null or a missing field means the first source of the schedule's post type.
  const sourceId = optionalId(value, 'source_id', SOURCE_ERROR);
  if (sourceId !== undefined) result.source_id = sourceId;
  // The post type this schedule makes (its prompt and default source). Only schedules
  // that send it get the field; old ones use the first post type of their format.
  const postTypeId = optionalId(value, 'post_type_id', POST_TYPE_ERROR);
  if (postTypeId !== undefined) result.post_type_id = postTypeId;
  // Only schedules that choose networks get the field, so older ones stay identical.
  if (Object.hasOwn(value, 'targets')) result.targets = validateTargets(value.targets);
  return result;
}

/** Eligible local occurrences, newest first, as [slot, utcDate]. */
export function recentSlots(schedule: SlotSchedule, now: Date, daysBack = 7): [string, Date][] {
  if (!schedule.enabled) return [];
  const zone = schedule.timezone;
  const today = wallClock(now, zone);
  const [hour = 0, minute = 0] = schedule.time.split(':').map(Number);
  const startsValue = schedule.starts_at || schedule.created_at;
  const starts = startsValue ? parseIso(startsValue)?.date : null;
  const slots: [string, Date][] = [];
  for (let daysAgo = 0; daysAgo <= daysBack; daysAgo++) {
    const day = new Date(Date.UTC(today.year, today.month - 1, today.day - daysAgo));
    const weekday = (day.getUTCDay() + 6) % 7; // Python weekday(): Monday is 0.
    if (!schedule.days.includes(weekday)) continue;
    const wall = { year: day.getUTCFullYear(), month: day.getUTCMonth() + 1, day: day.getUTCDate(), hour, minute, second: 0 };
    const target = zonedTime(wall, zone);
    if (!target) continue; // A nonexistent spring-forward time is skipped.
    if (starts && target < starts) continue;
    if (target <= now) slots.push([`${wall.year}-${pad(wall.month)}-${pad(wall.day)}@${schedule.time}`, target]);
  }
  return slots;
}

/** The slot to run now: the newest one, at most 24 hours old, not yet run or marked missed. */
export function dueSlot(schedule: SlotSchedule, now: Date): string | null {
  const latest = recentSlots(schedule, now)[0];
  if (latest) {
    const [slot, target] = latest;
    if (+now - +target <= LATE_LIMIT && slot > (schedule.last_slot ?? '') && slot > (schedule.last_missed_slot ?? ''))
      return slot;
  }
  return null;
}

/** An older slot (over 24 hours late) that was never run and not yet recorded as missed. */
export function missedSlot(schedule: SlotSchedule, now: Date): string | null {
  for (const [slot, target] of recentSlots(schedule, now)) {
    if (+now - +target > LATE_LIMIT && slot > (schedule.last_slot ?? '') && slot > (schedule.last_missed_slot ?? ''))
      return slot;
  }
  return null;
}

/**
 * Whether the poster should run now (studio/runner.py `--due`): an approved draft
 * with a time that has come, a schedule that is due, or a missed time to catch up.
 * Pure: it only reads the state it is given.
 */
export function isDue(state: Pick<State, 'drafts' | 'schedules'> | null | undefined, now: Date): boolean {
  for (const draft of state?.drafts ?? []) {
    if (draft.status !== 'scheduled') continue;
    const at = parseIso(draft.scheduled_at);
    if (at && at.date <= now) return true;
  }
  return (state?.schedules ?? []).some(schedule => dueSlot(schedule, now) !== null || missedSlot(schedule, now) !== null);
}

export function parseFuture(value: unknown, now: Date): string {
  const parsed = typeof value === 'string' ? parseIso(value.replace('Z', '+00:00')) : null;
  if (!parsed) throw new UserError('Choose a valid publication date and time.');
  if (!parsed.aware || parsed.date <= now) throw new UserError('Publication time must be in the future and include a timezone.');
  return isoUtc(parsed.date);
}
