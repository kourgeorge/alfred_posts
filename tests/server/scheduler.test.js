import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRunnerSchedule, activeCommands } from '../../local/scheduler.js';

// A fake clock and a fake "is it due" answer: one schedule at 10:00 that is done once it ran.
function setup(env = {}, opts = {}) {
  const clock = { t: new Date(2026, 0, 1, 9, 58, 0) };
  const state = { slotDone: false };
  const logs = []; const calls = []; const children = [];
  const spawn = (cmd, args, o) => {
    calls.push({ cmd, args, opts: o });
    const child = new EventEmitter(); child.stdout = new EventEmitter(); children.push(child); return child;
  };
  const isDue = opts.isDue || (async () => clock.t >= new Date(2026, 0, 1, 10, 0, 0) && !state.slotDone);
  const schedule = createRunnerSchedule({ env: { STUDIO_PYTHON: 'fakepy', STUDIO_CODE_DIR: '/code', ...env },
    spawn, log: line => logs.push(line), isDue });
  const at = (h, m, s = 0) => { clock.t = new Date(2026, 0, 1, h, m, s); return schedule.tick(); };
  return { schedule, at, logs, calls, children, state };
}

test('a schedule due at 10:00 starts a run at 10:00, not before', async () => {
  const { at, calls, children, state } = setup();
  assert.equal(await at(9, 58), false);
  assert.equal(await at(9, 59), false);
  assert.equal(calls.length, 0);
  assert.equal(await at(10, 0), true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].args, ['-m', 'studio.runner']);
  assert.equal(calls[0].cmd, 'fakepy');
  assert.equal(calls[0].opts.cwd, '/code');
  state.slotDone = true;
  children[0].emit('exit', 0, null);
  assert.equal(await at(10, 1), false);
  assert.equal(await at(11, 7), false);
  assert.equal(calls.length, 1);
});

test('nothing runs when nothing is due', async () => {
  const { at, calls } = setup({}, { isDue: async () => false });
  for (let m = 0; m < 5; m++) assert.equal(await at(10, m), false);
  assert.equal(calls.length, 0);
});

test('skips while the last run or a dashboard command is going', async () => {
  const { at, calls, children } = setup();
  assert.equal(await at(10, 0), true);
  assert.equal(await at(10, 1), false);
  assert.equal(calls.length, 1);
  children[0].emit('exit', 0, null);
  activeCommands.count = 1;
  assert.equal(await at(10, 2), false);
  activeCommands.count = 0;
  assert.equal(await at(10, 3), true);
  assert.equal(calls.length, 2);
});

test('logs one line per run with reason and exit code, and survives failures', async () => {
  const { at, logs, children, calls } = setup();
  await at(10, 0);
  children[0].emit('exit', 3, null);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /something is due.*exit code 3/);
  await at(10, 1);
  children[1].emit('error', new Error('ENOENT'));
  assert.ok(logs.some(l => l.includes('could not start')));
  assert.equal(await at(10, 2), true);
  assert.equal(calls.length, 3);
  const throwing = createRunnerSchedule({ env: {}, log: () => {}, isDue: async () => true,
    spawn: () => { throw new Error('boom'); } });
  assert.equal(await throwing.tick(), true);
  assert.equal(await throwing.tick(), true);
  const broken = createRunnerSchedule({ env: {}, log: () => {}, isDue: async () => { throw new Error('x'); } });
  assert.equal(await broken.tick(), false);
});

test('STUDIO_RUNNER=off never runs', async () => {
  const { at, calls, schedule } = setup({ STUDIO_RUNNER: 'off' });
  assert.equal(await at(10, 0), false);
  assert.equal(calls.length, 0);
  assert.equal(schedule.enabled, false);
});

test('without a test answer it asks python --due and starts only on "yes"', async () => {
  for (const [answer, expected] of [['yes\n', 1], ['no\n', 0]]) {
    const calls = [];
    const spawn = (cmd, args) => {
      calls.push(args);
      const child = new EventEmitter(); child.stdout = new EventEmitter();
      if (args.includes('--due')) setImmediate(() => { child.stdout.emit('data', answer); child.emit('exit', 0, null); });
      return child;
    };
    const schedule = createRunnerSchedule({ env: {}, spawn, log: () => {} });
    assert.equal(await schedule.tick(), expected === 1);
    assert.equal(calls.filter(a => !a.includes('--due')).length, expected);
    assert.deepEqual(calls[0], ['-m', 'studio.runner', '--due']);
  }
});
