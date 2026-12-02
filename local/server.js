// The local web service: listens on 127.0.0.1 behind nginx and serves
// /api/*, /media/<token> and /telegram/webhook through the shared gateway.
//   STUDIO_PORT (default 8787), STUDIO_STATE_DIR, STUDIO_PASSWORD, SESSION_SECRET
import http from 'node:http';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { createGateway } from '../gateway/core.js';
import { localBackend } from './backend.js';
import { createRunnerSchedule } from './scheduler.js';

const MAX_REQUEST = 4 * 1024 * 1024;

export function createServer(env = process.env) {
  const handle = createGateway(localBackend);
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (!['/', '/telegram/webhook'].includes(url.pathname) && !/^\/(api|media)\//.test(url.pathname)) {
        res.writeHead(404).end();
        return;
      }
      // nginx sends the public host and scheme; the browser's Origin is compared with them.
      const proto = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim() || 'http';
      const host = req.headers.host || '127.0.0.1';
      const chunks = []; let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_REQUEST) { res.writeHead(413).end(); return; }
        chunks.push(chunk);
      }
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) if (value !== undefined) headers.set(name, String(value));
      const hasBody = !['GET', 'HEAD'].includes(req.method) && size > 0;
      const response = await handle(new Request(`${proto}://${host}${req.url}`,
        { method: req.method, headers, body: hasBody ? Buffer.concat(chunks) : undefined }), env, {});
      const out = {};
      response.headers.forEach((value, name) => { out[name] = value; });
      res.writeHead(response.status, out);
      if (response.body && req.method !== 'HEAD') Readable.fromWeb(response.body).pipe(res); else res.end();
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.STUDIO_PORT || 8787);
  createServer().listen(port, '127.0.0.1', () => console.log(`Alfred Studio listening on 127.0.0.1:${port}`));
  createRunnerSchedule().start();
}
