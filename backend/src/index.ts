// The Alfred Studio server: listens on 127.0.0.1 behind nginx and serves the dashboard, /api/*,
// /media/<token> and /telegram/webhook. It also runs the studio itself (the runner), so commands
// and the schedule check happen in this one process.
//   STUDIO_PORT (default 8787), STUDIO_STATE_DIR, STUDIO_PASSWORD, SESSION_SECRET, STUDIO_WEB_DIR
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { createApp } from './app.js';
import { Runner } from './runner.js';
import type { Env } from './secrets.js';
import { FileStore } from './store.js';
import { createStudio } from './studio/factory.js';

export interface Started {
  app: FastifyInstance;
  runner: Runner;
  port: number;
  stop(): Promise<void>;
}

/** Open the state folder, start the runner and listen. Never run it on a folder another copy is using. */
export async function start(env: Env = process.env): Promise<Started> {
  const stateDir = String(env.STUDIO_STATE_DIR ?? '').trim();
  if (!stateDir) throw new Error('STUDIO_STATE_DIR is not set.');
  const store = new FileStore(stateDir, { env });
  await store.initialize();
  const runner = new Runner(createStudio(store, env), store, { env: () => env });
  const app = await createApp({
    env, store,
    dispatch: command => { void runner.command(command); },
    webDir: env.STUDIO_WEB_DIR || path.resolve(process.cwd(), 'dist/web'),
  });
  await app.listen({ host: '127.0.0.1', port: Number(env.STUDIO_PORT || 8787) });
  const address = app.server.address();
  const port = typeof address === 'object' && address ? address.port : Number(env.STUDIO_PORT || 8787);
  runner.start();
  console.log(`Alfred Studio listening on 127.0.0.1:${port}`);
  return {
    app, runner, port,
    async stop() {
      runner.stop();
      await app.close();
      await runner.idle();
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  start().then(server => {
    const quit = (): void => { void server.stop().finally(() => process.exit(0)); };
    process.on('SIGTERM', quit);
    process.on('SIGINT', quit);
  }).catch(error => {
    console.error('Alfred Studio could not start:', (error as Error).message);
    process.exit(1);
  });
}
