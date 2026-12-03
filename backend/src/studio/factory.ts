// Put the real pieces together: the disk store, saved keys, the posting services and the studio.
import type { FileStore } from '../store.js';
import type { Env } from '../secrets.js';
import { MediaService } from './media.js';
import { applyModel } from './models.js';
import { Studio, type StudioOptions } from './service.js';
import { effectiveEnv, loadConfig } from './settings.js';

/** A studio on `store`. Saved keys win over `env`, and are read again for every command. */
export function createStudio(store: FileStore, env: Env = process.env, options: StudioOptions = {}): Studio {
  const live = (): Env => effectiveEnv(env);
  return new Studio(store, async () => {
    const { state } = await store.read();
    return new MediaService(applyModel(loadConfig(live()), state), store, { gatewayUrl: () => live().STUDIO_GATEWAY_URL });
  }, { env: live, ...options });
}
