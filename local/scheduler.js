// Runs the poster (`$STUDIO_PYTHON -m studio.runner`) at minute 7 and 37 of every hour,
// as a child process of the web service. STUDIO_RUNNER=off turns it off.
import { spawn as nodeSpawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CODE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MINUTES = [7, 37];

// `now`, `spawn` and `log` can be replaced in tests. Call tick() often (at least every
// 30 seconds); it starts a run once per scheduled minute.
export function createRunnerSchedule({ env = process.env, now = () => new Date(), spawn = nodeSpawn,
  log = line => console.log(line) } = {}) {
  let running = false;
  let lastSlot = '';
  const enabled = String(env.STUDIO_RUNNER ?? '').trim().toLowerCase() !== 'off';

  function tick() {
    if (!enabled) return false;
    const d = now();
    if (!MINUTES.includes(d.getMinutes())) return false;
    const slot = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}-${d.getHours()}:${d.getMinutes()}`;
    if (slot === lastSlot) return false;
    lastSlot = slot;
    if (running) { log('runner: previous run still going, skipping this one'); return false; }
    running = true;
    const done = (message) => { if (!running) return; running = false; log(message); };
    try {
      log('runner: starting');
      const child = spawn(env.STUDIO_PYTHON || 'python3', ['-m', 'studio.runner'],
        { cwd: env.STUDIO_CODE_DIR || CODE_DIR, env: { ...process.env, ...env }, stdio: 'inherit' });
      child.on('error', error => done(`runner: could not start (${error.message})`));
      child.on('exit', (code, signal) => done(`runner: finished, exit code ${code ?? `signal ${signal}`}`));
    } catch (error) {
      done(`runner: could not start (${error.message})`);
    }
    return true;
  }

  function start(intervalMs = 15000) {
    if (!enabled) { log('runner: schedule is off (STUDIO_RUNNER=off)'); return () => {}; }
    const timer = setInterval(tick, intervalMs);
    timer.unref?.();
    return () => clearInterval(timer);
  }

  return { tick, start, enabled };
}
