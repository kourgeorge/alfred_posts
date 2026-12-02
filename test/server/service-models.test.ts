// OpenAI model settings. Python twin: tests/test_models.py.
import { beforeEach, describe, expect, it } from 'vitest';
import { RunError } from '../../src/server/studio/errors.js';
import { applyModel, openaiModels, type ModelsApi } from '../../src/server/studio/models.js';
import { Studio, type StudioMedia } from '../../src/server/studio/service.js';
import { UserError } from '../../src/server/studio/util.js';
import { MemoryStore } from './memory-store.js';

type Json = Record<string, any>;
const catalog = { ids: ['gpt-4.1-mini', 'gpt-5-mini'], refreshed_at: '2026-10-06T00:00:00Z' };

let store: MemoryStore;
let app: Studio;
let calls: (string | undefined)[];
let fetchModels: (model?: string) => Promise<Json>;

beforeEach(() => {
  store = new MemoryStore();
  calls = [];
  fetchModels = async () => catalog;
  const models: ModelsApi = {
    fetch: async model => { calls.push(model); return fetchModels(model); },
    test: async () => ({ ok: true, models: 2, checked_at: 'now' }),
  };
  app = new Studio(store, () => { throw new Error('Model settings must not start media or Facebook'); }, { models, log: () => {} });
});

describe('model settings', () => {
  it('a refresh replaces the catalog; a failure keeps the previous catalog and model', async () => {
    store.state.ai_settings = { model: 'gpt-4.1-mini', revision: 1 };
    await app.execute({ action: 'refresh_models' });
    fetchModels = async () => { throw new UserError('Could not load models'); };
    await expect(app.execute({ action: 'refresh_models' })).rejects.toThrow(UserError);
    expect(store.state.model_catalog).toEqual(catalog);
    expect(store.state.ai_settings.model).toBe('gpt-4.1-mini');
  });

  it('a save is checked, versioned and leaves existing drafts alone', async () => {
    store.state.drafts = [{ id: 'reviewed', text: 'Reviewed caption' }];
    const command = { action: 'save_model', model: 'gpt-5-mini', revision: 0 };
    await app.execute(command);
    expect(calls).toEqual(['gpt-5-mini']);
    await expect(app.execute(command)).rejects.toThrow(/another session/);
    expect(calls).toHaveLength(1); // The provider is not asked again for a stale save.
    expect(store.state.ai_settings).toEqual({ model: 'gpt-5-mini', revision: 1 });
    expect(store.state.drafts).toEqual([{ id: 'reviewed', text: 'Reviewed caption' }]);
    fetchModels = async () => { throw new UserError('Unavailable'); };
    await expect(app.execute({ ...command, model: 'gpt-4.1-mini', revision: 1 })).rejects.toThrow();
    expect(store.state.ai_settings.model).toBe('gpt-5-mini');
  });

  it('a bad model name is refused before any provider call', async () => {
    await expect(app.execute({ action: 'save_model', model: 'not a model!', revision: 0 })).rejects.toThrow(/refreshed OpenAI list/);
    expect(calls).toEqual([]);
  });

  it('a model changed meanwhile is not overwritten after the provider check', async () => {
    fetchModels = async () => {
      store.state.ai_settings = { model: 'another-model', revision: 1 };
      return catalog;
    };
    await expect(app.execute({ action: 'save_model', model: 'gpt-5-mini', revision: 0 })).rejects.toThrow(/another session/);
    expect(store.state.ai_settings.model).toBe('another-model');
  });

  it('the connection test is saved on the state', async () => {
    await app.command({ id: 'test-openai-1', action: 'test_openai' });
    expect(store.state.openai_test).toMatchObject({ ok: true, models: 2 });
  });

  it('runs through a command and a failure is saved as safe text', async () => {
    fetchModels = async () => { throw new Error('private-api-key'); };
    await expect(app.command({ id: 'refresh-models-1', action: 'refresh_models' })).rejects.toBeInstanceOf(RunError);
    expect(JSON.stringify(store.state)).not.toContain('private-api-key');
  });
});

describe('the OpenAI calls', () => {
  it('errors never copy the key or the provider text', async () => {
    const request = (async () => { throw new Error('private-api-key'); }) as any;
    const models = openaiModels(() => ({ OPENAI_API_KEY: 'private-api-key' }), request);
    const error = await models.fetch().catch(e => e);
    expect(error).toBeInstanceOf(UserError);
    expect(String(error.message)).not.toContain('private-api-key');
    expect(await models.test()).toMatchObject({ ok: false, reason: 'unreachable' });
  });

  it('lists models and tests the key with the saved base address', async () => {
    const urls: string[] = [];
    const request = (async (url: string) => { urls.push(url);
      return new Response(JSON.stringify({ data: [{ id: 'gpt-5-mini' }, { id: 'text-embedding-3' }] })); }) as any;
    const models = openaiModels(() => ({ OPENAI_API_KEY: 'k', OPENAI_BASE_URL: 'https://llm.example/v1' }), request);
    expect((await models.fetch()).ids).toEqual(['gpt-5-mini']);
    expect(await models.test()).toMatchObject({ ok: true, models: 2 });
    expect(urls).toEqual(['https://llm.example/v1/models', 'https://llm.example/v1/models']);
  });
});

describe('applyModel', () => {
  const config: any = { openai_model_image: 'photo', openai_model_video: 'video', openai_model_question: 'question', timezone: 'UTC' };

  it('keeps the old settings until a model is saved', () => {
    expect(applyModel(config, {})).toBe(config);
  });

  it('puts the shared model on every caption kind without changing the original', () => {
    const shared = applyModel(config, { ai_settings: { model: 'gpt-5-mini' } });
    expect([shared.openai_model_image, shared.openai_model_video, shared.openai_model_question]).toEqual(['gpt-5-mini', 'gpt-5-mini', 'gpt-5-mini']);
    expect(config.openai_model_video).toBe('video');
  });
});
