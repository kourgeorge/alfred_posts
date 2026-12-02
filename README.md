# Alfred Studio

A private website to make, schedule and publish Facebook and Instagram posts (photo, video, question
and news posts). It can also take posts from a private Telegram bot. Everything is TypeScript: a
Fastify server in `src/server`, a React website in `src/web` and shared types in `src/shared`.

```bash
npm ci
npm test         # type check and unit tests
npm run build    # server into dist/server, website into dist/web
npm start        # run the server
```

- [STUDIO.md](STUDIO.md): what it does, Instagram, Telegram and Google Drive setup.
- [docs/SERVER.md](docs/SERVER.md): running it on the Ubuntu server.
- `prompts.json` and `caption_styles.json`: the default AI prompts and caption styles.
- `.env.example` and `deploy/studio.env.example`: the settings the server reads.
