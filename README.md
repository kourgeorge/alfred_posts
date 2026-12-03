# Alfred Studio

A private website to make, schedule and publish Facebook and Instagram posts (photo, video, question
and news posts). It can also take posts from a private Telegram bot. Everything is TypeScript.

```bash
npm ci
npm run dev            # run the server from the source (backend/)
npm run dev:web        # run the website from the source (frontend/)
npm test               # type check and unit tests
npm run build          # server into dist/server, website into dist/web
npm start              # run the built server
npm run test:browser   # browser tests (needs Playwright browsers)
```

## Folders

- `backend/`: the Fastify server (`src/`), its tests (`test/`) and `scripts/telegram_setup.mjs`
  (`npm run telegram:setup`).
- `frontend/`: the React website: `src/pages/` (one file per page), `src/components/` (shared
  pieces), `src/lib/` (helpers), `src/i18n/` (translations), `src/styles/`, and its tests (`test/`).
- `shared/`: types and checks used by both sides.
- `config/`: `prompts.json` and `caption_styles.json`, the default AI prompts and caption styles.
- `deploy/`: the server files (systemd, nginx, deploy and backup scripts).
- `docs/`: [STUDIO.md](docs/STUDIO.md) (what it does, Instagram, Telegram and Google Drive setup)
  and [SERVER.md](docs/SERVER.md) (running and deploying it on the Ubuntu server).

`.env.example` and `deploy/studio.env.example` list the settings the server reads.

## Deploy

On the server run `deploy/deploy.sh`; see [docs/SERVER.md](docs/SERVER.md).
