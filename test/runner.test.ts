// The runner: a once-a-minute check of what is due, commands that start without waiting,
// and never two runs at once. Uses a fake clock, so no real minute passes.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Runner } from '../lib/runner.ts';
import { RunError } from '../lib/util.ts';
import { Studio, type StudioMedia } from '../lib/studio.ts';
import { MemoryStore } from './memory-store.ts';

type Json = Record<string, any>;
const MINUTE = 60_000;

let store: MemoryStore;
let logs: string[];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  store = new MemoryStore();
  logs = [];
});
afterEach(() => { vi.useRealTimers(); });

const schedule = (extra: Json = {}): Json => ({ id: 'ten-oclock', name: 'Ten', type: 'image', mode: 'draft', timezone: 'UTC',
  time: '10:00', days: [0, 1, 2, 3, 4, 5, 6], enabled: true, created_at: '2026-01-01T00:00:00+00:00',
  starts_at: '2026-01-01T00:00:00+00:00', last_slot: '2026-01-04@10:00', ...extra });
const at = (hour: number, minute: number, second = 0): Date => new Date(Date.UTC(2026, 0, 5, hour, minute, second));
const runner = (studio: any, options: Json = {}) =>
  new Runner(studio, store, { env: () => ({}), settingsEnv: () => ({}), log: text => logs.push(text), notify: async () => {}, ...options });

/** A studio double that records runs and lets a test hold a run open. */
function fakeStudio() {
  const events: string[] = [];
  let running = 0;
  let overlap = false;
  let hold: Promise<void> | null = null;
  const enter = async (label: string, work?: () => Promise<void>) => {
    running++;
    overlap ||= running > 1;
    events.push(`start ${label}`);
    try { await (work ? work() : hold); } finally { events.push(`end ${label}`); running--; }
  };
  return {
    events,
    get overlap() { return overlap; },
    holdRuns(promise: Promise<void> | null) { hold = promise; },
    tick: vi.fn(async (now: Date) => enter(`tick ${now.toISOString()}`)),
    command: vi.fn(async (command: Json) => enter(`command ${command.id}`)),
  };
}

describe('the clock', () => {
  it('runs a schedule due at 10:00 within a minute, and not before', async () => {
    store.state.schedules = [schedule()];
    vi.setSystemTime(at(9, 58, 30));
    const studio = fakeStudio();
    const r = runner(studio);
    expect(r.start()).toBe(true);
    await r.idle();
    // A whole minute and more, still before 10:00: nothing runs.
    await vi.advanceTimersByTimeAsync(MINUTE);
    await r.idle();
    expect(new Date().toISOString()).toBe(at(9, 59, 30).toISOString());
    expect(studio.tick).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(29_000);
    await r.idle();
    expect(studio.tick).not.toHaveBeenCalled(); // 09:59:59
    // The next look is 10:00:30: the slot at 10:00:00 is due and runs.
    await vi.advanceTimersByTimeAsync(31_000);
    await r.idle();
    expect(studio.tick).toHaveBeenCalledTimes(1);
    expect(studio.tick.mock.calls[0]![0].toISOString()).toBe(at(10, 0, 30).toISOString());
    r.stop();
  });

  it('with a real studio the post is made within the minute and the slot is used only once', async () => {
    store.state.schedules = [schedule()];
    vi.setSystemTime(at(9, 59, 30));
    const media = { prepare: async () => ({ text: 'Caption', source: { key: 'k', name: 'N', sha256: 'x' }, preview: null }) };
    const studio = new Studio(store, () => media as unknown as StudioMedia, { log: () => {} });
    const r = runner(studio);
    r.start();
    await r.idle();
    expect(store.state.drafts).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(MINUTE);
    await r.idle();
    expect(store.state.drafts).toHaveLength(1);
    expect(store.state.schedules[0].last_slot).toBe('2026-01-05@10:00');
    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    await r.idle();
    expect(store.state.drafts).toHaveLength(1);
    r.stop();
  });

  it('pause all: nothing runs while it is on, it resumes after, and each schedule keeps its own state', async () => {
    store.state.schedules = [schedule(), schedule({ id: 'off', name: 'Off', enabled: false })];
    store.state.drafts = [{ id: 'd1', status: 'scheduled', scheduled_at: '2026-01-05T10:00:00+00:00', revision: 0 }];
    vi.setSystemTime(at(10, 5));
    const media = { prepare: async () => ({ text: 'Caption', source: { key: 'k', name: 'N', sha256: 'x' }, preview: null }) };
    const studio = new Studio(store, () => media as unknown as StudioMedia, { log: () => {} });
    const r = runner(studio);
    await r.command({ id: 'pause-on-1', action: 'set_pause_all', paused: true });
    expect(store.state.publishing_paused).toBe(true);
    await r.check();
    await studio.tick(); // even a direct tick does nothing
    expect(store.state.drafts).toHaveLength(1);
    expect(store.state.drafts[0].status).toBe('scheduled');
    expect(store.state.schedules[0].last_slot).toBe('2026-01-04@10:00');
    expect(store.state.schedules.map((s: Json) => s.enabled)).toEqual([true, false]);
    await r.command({ id: 'pause-off-2', action: 'set_pause_all', paused: false });
    expect(store.state.publishing_paused).toBe(false);
    expect(store.state.schedules.map((s: Json) => s.enabled)).toEqual([true, false]);
    await r.check();
    expect(store.state.schedules[0].last_slot).toBe('2026-01-05@10:00');
    expect(store.state.drafts.length).toBeGreaterThan(1);
  });

  it('an approved post with a time is published when its time comes', async () => {
    store.state.drafts = [{ id: 'd1', status: 'scheduled', scheduled_at: '2026-01-05T10:00:00+00:00' }];
    vi.setSystemTime(at(9, 59, 0));
    const studio = fakeStudio();
    const r = runner(studio);
    r.start();
    await vi.advanceTimersByTimeAsync(30_000);
    await r.idle();
    expect(studio.tick).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(31_000);
    await r.idle();
    expect(studio.tick).toHaveBeenCalledTimes(1);
    r.stop();
  });

  it('nothing due means no run', async () => {
    store.state.schedules = [schedule({ enabled: false })];
    vi.setSystemTime(at(10, 30));
    const studio = fakeStudio();
    const r = runner(studio);
    r.start();
    await vi.advanceTimersByTimeAsync(10 * MINUTE);
    await r.idle();
    expect(studio.tick).not.toHaveBeenCalled();
    r.stop();
  });

  it('a failing run never stops the clock', async () => {
    store.state.schedules = [schedule()];
    vi.setSystemTime(at(10, 0, 5));
    const studio = fakeStudio();
    studio.tick.mockRejectedValueOnce(new Error('secret-token-in-error'));
    const r = runner(studio);
    r.start();
    await r.idle();
    expect(studio.tick).toHaveBeenCalledTimes(1);
    expect(logs.join('\n')).toContain('Studio run failed');
    expect(logs.join('\n')).not.toContain('secret-token');
    await vi.advanceTimersByTimeAsync(MINUTE); // Still due (the fake never recorded it): it tries again.
    await r.idle();
    expect(studio.tick).toHaveBeenCalledTimes(2);
    r.stop();
  });

  it('a scheduled check that breaks is saved as a failed run with a safe reason, so Activity can show it', async () => {
    store.state.schedules = [schedule()];
    vi.setSystemTime(at(10, 0, 5));
    const studio = fakeStudio();
    studio.tick.mockRejectedValueOnce(new Error('secret-token-in-error'));
    const r = runner(studio);
    r.start();
    await r.idle();
    const failed = store.state.operations.filter((op: Json) => op.status === 'failed');
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({ action: 'run_due', status: 'failed' });
    expect(failed[0].error).toBeTruthy();
    expect(JSON.stringify(failed)).not.toContain('secret-token');
    r.stop();
  });

  it('STUDIO_RUNNER=off turns the clock off, but commands still run', async () => {
    store.state.schedules = [schedule()];
    vi.setSystemTime(at(10, 5));
    const studio = fakeStudio();
    const r = runner(studio, { env: () => ({ STUDIO_RUNNER: 'off' }) });
    expect(r.start()).toBe(false);
    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    await r.idle();
    expect(studio.tick).not.toHaveBeenCalled();
    void r.command({ id: 'still-works-1', action: 'refresh' });
    await r.idle();
    expect(studio.command).toHaveBeenCalledTimes(1);
  });

  it('stop ends the clock', async () => {
    store.state.schedules = [schedule()];
    vi.setSystemTime(at(9, 0));
    const studio = fakeStudio();
    const r = runner(studio);
    r.start();
    await r.idle(); // The look at start-up.
    r.stop();
    vi.setSystemTime(at(10, 5));
    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    await r.idle();
    expect(studio.tick).not.toHaveBeenCalled();
  });
});

describe('never two runs at once', () => {
  it('the clock skips its look while a run is going, and a due check waits for the next minute', async () => {
    store.state.schedules = [schedule()];
    vi.setSystemTime(at(10, 0, 1));
    const studio = fakeStudio();
    let release!: () => void;
    studio.holdRuns(new Promise<void>(resolve => { release = resolve; }));
    const r = runner(studio);
    r.start();
    await vi.advanceTimersByTimeAsync(3 * MINUTE); // Three more looks while the first run is still open.
    expect(studio.tick).toHaveBeenCalledTimes(1);
    expect(r.busy).toBe(true);
    release();
    await r.idle();
    expect(studio.overlap).toBe(false);
    expect(r.busy).toBe(false);
    r.stop();
  });

  it('a dashboard command starts without waiting and waits its turn behind a running poster', async () => {
    store.state.schedules = [schedule()];
    vi.setSystemTime(at(10, 0, 1));
    const studio = fakeStudio();
    let release!: () => void;
    studio.holdRuns(new Promise<void>(resolve => { release = resolve; }));
    const r = runner(studio);
    r.start();
    await vi.advanceTimersByTimeAsync(1);
    const started = r.command({ id: 'dashboard-cmd-1', action: 'refresh' }); // Returns at once.
    void r.command({ id: 'dashboard-cmd-2', action: 'refresh' });
    expect(started).toBeInstanceOf(Promise);
    expect(studio.events.filter(e => e.startsWith('start'))).toHaveLength(1);
    studio.holdRuns(null);
    release();
    await r.idle();
    expect(studio.events.filter(e => e.startsWith('start'))).toHaveLength(3);
    expect(studio.events.map(e => e.split(' ')[0])).toEqual(['start', 'end', 'start', 'end', 'start', 'end']);
    expect(studio.overlap).toBe(false);
    r.stop();
  });

  it('commands run one after another, in the order they came', async () => {
    const studio = fakeStudio();
    const r = runner(studio);
    for (const id of ['cmd-one-0001', 'cmd-two-0002', 'cmd-three-003']) void r.command({ id, action: 'refresh' });
    await r.idle();
    expect(studio.events).toEqual(['start command cmd-one-0001', 'end command cmd-one-0001', 'start command cmd-two-0002',
      'end command cmd-two-0002', 'start command cmd-three-003', 'end command cmd-three-003']);
  });
});

describe('commands', () => {
  it('tells the Telegram chat how a command ended, and a failure carries the safe message', async () => {
    const notices: [Json, string | null | undefined][] = [];
    const studio = fakeStudio();
    studio.command.mockImplementationOnce(async () => undefined as any);
    studio.command.mockImplementationOnce(async () => { throw new RunError('Facebook rejected the request'); });
    const r = runner(studio, { notify: async (command: Json, error?: string | null) => { notices.push([command, error]); } });
    void r.command({ id: 'chat-command-1', action: 'run_due', notify_chat_id: '42' });
    void r.command({ id: 'chat-command-2', action: 'run_due', notify_chat_id: '42' });
    await r.idle();
    expect(notices.map(([command, error]) => [command.id, error ?? null])).toEqual([
      ['chat-command-1', null], ['chat-command-2', 'Facebook rejected the request']]);
  });

  it('a request that cannot run is logged and never stops the line', async () => {
    const studio = fakeStudio();
    studio.command.mockImplementationOnce(async () => { throw new Error('bad id'); });
    const notices: unknown[] = [];
    const r = runner(studio, { notify: async (command: Json) => { notices.push(command.id); } });
    void r.command({ id: 'x', action: 'refresh' });
    void r.command({ id: 'next-command-1', action: 'refresh' });
    await r.idle();
    expect(studio.command).toHaveBeenCalledTimes(2);
    expect(logs.join('\n')).toContain('Command was not run');
    expect(notices).toEqual(['next-command-1']); // the chat is not told the failed request worked
  });

  it('the posting services are built again for every command, so new keys and models are used', async () => {
    let built = 0;
    const media = { config: {} } as any;
    const s = new Studio(store, () => { built++; return media; }, { log: () => {}, checkConnection: (async () => ({})) as any });
    await s.command({ id: 'check-0001', action: 'check_connection' }).catch(() => {});
    await s.command({ id: 'check-0002', action: 'check_connection' }).catch(() => {});
    expect(built).toBe(2);
  });

  it('records the saved settings before a command, without starting the posting services', async () => {
    const strict = new Studio(store, () => { throw new Error('No posting service needed'); }, { log: () => {} });
    const r = runner(strict, { settingsEnv: () => ({ FB_PAGE_ID: '123456', OPENAI_MODEL: 'example-model', OPENAI_API_KEY: 'private-key' }) });
    void r.command({ id: 'settings-refresh-001', action: 'refresh' });
    await r.idle();
    expect(store.state.connection_settings.values.FB_PAGE_ID).toBe('123456');
    expect(store.state.operations[0].status).toBe('complete');
    expect(JSON.stringify(store.state)).not.toContain('private-key');
  });

  it('a problem reading the saved keys is logged and the command still runs', async () => {
    const studio = fakeStudio();
    const r = runner(studio, { settingsEnv: () => { throw new Error('keys unreadable'); } });
    void r.command({ id: 'keys-broken-0001', action: 'refresh' });
    await r.idle();
    expect(studio.command).toHaveBeenCalledTimes(1);
    expect(logs.join('\n')).toContain('Could not save the settings snapshot.');
  });
});
