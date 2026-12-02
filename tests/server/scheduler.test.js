import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRunnerSchedule } from '../../local/scheduler.js';

function setup(env = {}) {
  const clock = { t: new Date(2026, 0, 1, 10, 0, 0) };
  const logs = []; const calls = []; const children = [];
  const spawn = (cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    const child = new EventEmitter(); children.push(child); return child;
  };
  const schedule = createRunnerSchedule({ env: { STUDIO_PYTHON: 'fakepy', STUDIO_CODE_DIR: '/code', ...env },
    now: () => clock.t, spawn, log: line => logs.push(line) });
  const at = (h, m, s = 0) => { clock.t = new Date(2026, 0, 1, h, m, s); return schedule.tick(); };
  return { schedule, at, logs, calls, children };
}

test('runs at :07 and :37 only, once per slot', () => {
  const { at, calls, children } = setup();
  assert.equal(at(10, 6, 59), false);
  assert.equal(at(10, 7, 0), true);
  assert.equal(at(10, 7, 20), false);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].args, ['-m', 'studio.runner']);
  assert.equal(calls[0].cmd, 'fakepy');
  assert.equal(calls[0].opts.cwd, '/code');
  children[0].emit('exit', 0, null);
  assert.equal(at(10, 8), false);
  assert.equal(at(10, 37), true);
  children[1].emit('exit', 0, null);
  assert.equal(at(11, 7), true);
  assert.equal(calls.length, 3);
});

test('skips when the last run is still going', () => {
  const { at, calls, logs, children } = setup();
  at(10, 7);
  assert.equal(at(10, 37), false);
  assert.equal(calls.length, 1);
  assert.equal(logs.filter(l => l.includes('skipping')).length, 1);
  children[0].emit('exit', 0, null);
  assert.equal(at(11, 7), true);
});

test('survives a failing run and a missing command', () => {
  const { at, logs, children, calls } = setup();
  at(10, 7);
  children[0].emit('exit', 3, null);
  assert.ok(logs.some(l => l.includes('exit code 3')));
  at(10, 37);
  children[1].emit('error', new Error('ENOENT'));
  assert.ok(logs.some(l => l.includes('could not start')));
  assert.equal(at(11, 7), true);
  assert.equal(calls.length, 3);
  const throwing = createRunnerSchedule({ env: {}, now: () => new Date(2026, 0, 1, 10, 7), log: () => {},
    spawn: () => { throw new Error('boom'); } });
  assert.doesNotThrow(() => throwing.tick());
});

test('STUDIO_RUNNER=off never runs', () => {
  const { at, calls, schedule } = setup({ STUDIO_RUNNER: 'off' });
  assert.equal(at(10, 7), false);
  assert.equal(calls.length, 0);
  assert.equal(schedule.enabled, false);
});
