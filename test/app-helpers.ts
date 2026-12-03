// Helpers for the web server tests: an app on a temporary COPY of the sample state folder
// (never the real data/ folder), and small request helpers that use fastify.inject.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach } from 'vitest';
import { createApp, type AppOptions } from '../server.ts';
import type { Env } from '../lib/secrets.ts';
import { FileStore } from '../lib/store.ts';

type Json = Record<string, any>;

const FIXTURE = path.resolve(import.meta.dirname, 'fixtures/sample-state');
const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const clean of cleanups.splice(0)) await clean();
});

export interface TestApp {
  app: FastifyInstance;
  store: FileStore;
  dir: string;
  env: Env;
  /** Commands that were handed to the runner. */
  dispatched: Json[];
  call(url: string, options?: CallOptions): Promise<LightMyRequestResponse>;
  login(): Promise<string>;
  json(response: LightMyRequestResponse): Json;
}

export interface CallOptions {
  method?: string;
  value?: unknown;
  text?: string;
  token?: string | null;
  headers?: Record<string, string>;
  ip?: string;
}

export const PASSWORD = 'test-password';
let client = 0;

/** A server on a copy of the sample state folder. `empty` starts with no state file content. */
export async function makeApp(extra: { env?: Env; options?: Partial<AppOptions>; web?: string; sample?: boolean } = {}): Promise<TestApp> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-app-'));
  if (extra.sample !== false) fs.cpSync(FIXTURE, dir, { recursive: true });
  const secretsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-secrets-'));
  const env: Env = { STUDIO_PASSWORD: PASSWORD, SESSION_SECRET: 'test-signing-secret', STUDIO_STATE_DIR: dir, STUDIO_SECRETS_DIR: secretsDir, ...extra.env };
  const store = new FileStore(dir, { env });
  await store.initialize();
  const dispatched: Json[] = [];
  const app = await createApp({ env, store, dispatch: command => { dispatched.push(command); }, webDir: extra.web,
    log: () => {}, ...extra.options });
  cleanups.push(async () => { await app.close(); fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(secretsDir, { recursive: true, force: true }); });

  const call: TestApp['call'] = (url, { method = 'GET', value, text, token = null, headers = {}, ip } = {}) => {
    const payload = text !== undefined ? text : value === undefined ? undefined : JSON.stringify(value);
    return app.inject({ method: method as any, url, payload,
      headers: { ...(payload === undefined ? {} : { 'content-type': 'application/json' }),
        'x-real-ip': ip ?? `client-${++client}`, ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers } });
  };
  const json = (response: LightMyRequestResponse): Json => response.json();
  const login = async (): Promise<string> => {
    const response = await call('/api/login', { method: 'POST', value: { password: PASSWORD } });
    if (response.statusCode !== 200) throw new Error(`Login failed: ${response.statusCode}`);
    return json(response).token;
  };
  return { app, store, dir, env, dispatched, call, login, json };
}
