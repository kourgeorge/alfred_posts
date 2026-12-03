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
- `deploy/`: the two server files: `alfred-web.service` (systemd) and `nginx-alfstudio.conf`.
- `docs/`: [STUDIO.md](docs/STUDIO.md) (what it does, Instagram, Telegram and Google Drive setup).

`.env.example` and `docs/studio.env.example` list the settings the server reads.

## Deploy

The server is george-ubuntu, user george, code in `/home/george/repositories/alfred_posts`.
The app listens on 0.0.0.0:9470 and nginx passes alfstudio.kour.me on port 80 to it.

First time (put your settings in `secrets/studio.env`, start from `docs/studio.env.example`):

```
npm ci && npm run build
sudo cp deploy/alfred-web.service /etc/systemd/system/alfred-web.service
sudo cp deploy/nginx-alfstudio.conf /etc/nginx/sites-available/alfstudio
sudo ln -sf /etc/nginx/sites-available/alfstudio /etc/nginx/sites-enabled/alfstudio
sudo systemctl daemon-reload
sudo systemctl enable --now alfred-web
sudo nginx -t && sudo systemctl reload nginx
```

Update:

```
git pull && npm ci && npm run build && sudo systemctl restart alfred-web
```
