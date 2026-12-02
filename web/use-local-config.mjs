// Server build step: run after `npm run build` to make the built site talk to the same server.
// Usage: node web/use-local-config.mjs [dist-folder]   (default: dist)
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
const dist = process.argv[2] || 'dist';
copyFileSync(new URL('./public/config.local.json', import.meta.url), join(dist, 'config.json'));
console.log(`Wrote ${join(dist, 'config.json')} (same-origin, local mode)`);
