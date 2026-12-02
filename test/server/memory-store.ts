// A store kept in memory for the studio tests. Like the disk store, a change is made on a copy and
// only kept when it finishes without an error, and inline draft images move out into previews/.
import { randomBytes } from 'node:crypto';
import { emptyState, nowIso, splitPreviews, StoreError, mediaUrl } from '../../src/server/store.js';

type Json = Record<string, any>;

export class MemoryStore {
  state: Json;
  files: Record<string, Uint8Array> = {};
  private tail: Promise<unknown> = Promise.resolve();

  constructor(state: Json = emptyState()) {
    this.state = state;
  }

  async read(): Promise<{ state: Json; sha: string }> {
    return { state: structuredClone(this.state), sha: 'test' };
  }

  change<T>(mutate: (state: any) => T | Promise<T>): Promise<T> {
    const run = this.tail.then(async () => {
      const state = structuredClone(this.state);
      const result = await mutate(state);
      state.updated_at = nowIso();
      Object.assign(this.files, splitPreviews(state));
      this.state = state;
      return result;
    });
    this.tail = run.catch(() => undefined);
    return run;
  }

  async readFile(path: string, limit: number): Promise<Uint8Array> {
    const data = this.files[path];
    if (!data) throw new StoreError('The uploaded file is incomplete or unavailable. Upload it again.');
    if (data.length > limit) throw new StoreError('The uploaded file is too large.');
    return data;
  }

  async stageMedia(data: Uint8Array, contentType: string, ttl = 3600): Promise<string> {
    mediaUrl('https://x.example', '0'.repeat(32), contentType); // Same type check as the disk store.
    const token = randomBytes(16).toString('hex');
    this.files[`media/${token}/part-00.bin`] = data;
    this.files[`media/${token}/manifest.json`] = Buffer.from(JSON.stringify({ type: contentType, ttl }));
    return token;
  }

  async removeMedia(token: string): Promise<boolean> {
    const names = Object.keys(this.files).filter(name => name.startsWith(`media/${token}/`));
    for (const name of names) delete this.files[name];
    return names.length > 0;
  }

  /** The staged public links that are still there. */
  staged(): string[] {
    return Object.keys(this.files).filter(name => name.startsWith('media/'));
  }
}
