// Starts the poster (`$STUDIO_PYTHON -m studio.runner`) when something is due, as a child
// process of the web service. Once a minute it asks `python -m studio.runner --due` (the
// Python side owns the "is it due" rules; it prints yes or no and changes nothing).
// STUDIO_RUNNER=off turns it off.
import { spawn as nodeSpawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CODE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Runs started by dashboard commands (local/backend.js) count too, so two never overlap.
export const activeCommands = { count: 0 };

// `spawn`, `log` and `isDue` can be replaced in tests. `isDue(env)` resolves to true or false.
export function createRunnerSchedule({ env = process.env, spawn = nodeSpawn,
  log = line => console.log(line), isDue } = {}) {
  let running = false;
  const enabled = String(env.STUDIO_RUNNER ?? '').trim().toLowerCase() !== 'off';
  const python = env.STUDIO_PYTHON || 'python3';
  const options = () => ({ cwd: env.STUDIO_CODE_DIR || CODE_DIR, env: { ...process.env, ...env } });

  const askPython = () => new Promise(resolve => {
    try {
      const child = spawn(python, ['-m', 'studio.runner', '--due'], { ...options(), stdio: ['ignore', 'pipe', 'inherit'] });
      let out = '';
      child.stdout?.on('data', chunk => { out += chunk; });
      child.on('error', () => resolve(false));
      child.on('exit', code => resolve(code === 0 && out.trim() === 'yes'));
    } catch { resolve(false); }
  });
  const due = isDue || askPython;

  // Call once a minute. Resolves to true when it started a run.
  async function tick() {
    if (!enabled || running || activeCommands.count > 0) return false;
    running = true; // also covers the time spent asking
    let yes = false;
    try { yes = await due(env); } catch { yes = false; }
    if (!yes || activeCommands.count > 0) { running = false; return false; }
    const done = (message) => { if (!running) return; running = false; log(message); };
    try {
      const child = spawn(python, ['-m', 'studio.runner'], { ...options(), stdio: 'inherit' });
      child.on('error', error => done(`runner: could not start (${error.message})`));
      child.on('exit', (code, signal) =>
        done(`runner: finished, reason: something is due, exit code ${code ?? `signal ${signal}`}`));
    } catch (error) {
      done(`runner: could not start (${error.message})`);
    }
    return true;
  }

  function start(intervalMs = 60000) {
    if (!enabled) { log('runner: schedule is off (STUDIO_RUNNER=off)'); return () => {}; }
    const timer = setInterval(() => { tick().catch(() => {}); }, intervalMs);
    timer.unref?.();
    return () => clearInterval(timer);
  }

  return { tick, start, enabled };
}
