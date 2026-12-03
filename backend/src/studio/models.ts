// OpenAI model list and the one private model setting (port of studio/models.py).
// The model list comes from providers/openai.ts in this process: no helper program is started.
import { modelRequest, testConnection, UserError as ProviderUserError } from '../providers/openai.js';
import type { Env } from '../secrets.js';
import { nowIso } from '../store.js';
import type { StudioConfig } from './settings.js';
import { UserError, isInt } from './util.js';

type Json = Record<string, any>;

export interface ModelsApi {
  /** The model list; with `model`, also checks the caption endpoint works with it. */
  fetch(model?: string): Promise<Json>;
  /** The Settings "Test" button. Never returns the key. */
  test(): Promise<Json>;
}

export interface ModelStore {
  read(): Promise<{ state: Json }>;
  change<T>(mutate: (state: any) => T | Promise<T>): Promise<T>;
}

const FAILED = 'OpenAI model request failed. Check your API key, model access and billing, then try again.';

export function openaiModels(env: () => Env, request: typeof fetch = fetch): ModelsApi {
  return {
    async fetch(model) {
      const { OPENAI_API_KEY: key, OPENAI_BASE_URL: base } = env();
      try {
        return await modelRequest(key, model, request, base ?? '');
      } catch (error) {
        // Our own checks have clear messages. Anything else (network, server) gets the plain one.
        if (error instanceof ProviderUserError) throw new UserError(error.message);
        throw new UserError(FAILED);
      }
    },
    async test() {
      const { OPENAI_API_KEY: key, OPENAI_BASE_URL: base } = env();
      let result: Json;
      try { result = await testConnection(key, base ?? '', request); } catch { result = { ok: false, reason: 'unreachable' }; }
      return { ...result, checked_at: nowIso() };
    },
  };
}

export async function saveModel(store: ModelStore, command: Json, models: ModelsApi): Promise<void> {
  const { model, revision } = command;
  if (typeof model !== 'string' || !/^[a-zA-Z0-9._-]{1,150}$/.test(model))
    throw new UserError('Choose a model from the refreshed OpenAI list.');
  const check = (state: Json): void => {
    if (!isInt(revision) || revision !== (state.ai_settings?.revision ?? 0))
      throw new UserError('The model changed in another session. Discard your change and choose again.');
  };
  check((await store.read()).state);
  const catalog = await models.fetch(model); // Fresh availability and a small caption-endpoint check.
  await store.change((state: Json) => {
    check(state);
    state.ai_settings = { model, revision: (revision as number) + 1 };
    state.model_catalog = catalog;
  });
}

/** One model for every caption, once the owner has saved a choice. Older installs keep their own. */
export function applyModel(config: StudioConfig, state: Json): StudioConfig {
  const model = state.ai_settings?.model;
  if (!model) return config;
  return { ...config, openai_model_image: model, openai_model_video: model, openai_model_question: model };
}
