# Alfred Studio

Alfred Studio is a private website for making and posting Facebook and Instagram posts. It is
written in TypeScript. One Node server (`src/server`) serves the website (`src/web`), the API,
the temporary media links, the Telegram bot webhook and the poster that runs schedules. Setup,
updating and logs are in [docs/SERVER.md](docs/SERVER.md).

## What you can do

- Make photo, video, question and news posts. Pick a caption style, edit the text, then publish now
  or schedule it.
- Upload your own photo or video (photos up to 10 MB, videos up to 50 MB).
- Make recurring schedules: post type, weekdays, time and timezone. A schedule either prepares a
  draft for you to review or publishes by itself.
- Edit the AI prompts, and choose one shared OpenAI model from a fresh list. Another
  OpenAI-compatible server (for example LiteLLM) can be used by setting its address in Settings.
- Replace credentials in Settings. They are saved encrypted on the server and are never shown again.
- Use **Test connection** in the Facebook and Instagram settings to check the token, the page and the
  permissions.

## Run it

```bash
npm ci
npm run build   # builds the server into dist/server and the website into dist/web
npm start       # runs node dist/server/index.js
```

The values it reads are listed in `deploy/studio.env.example` (copy it to `secrets/studio.env`).
The main ones are `STUDIO_PASSWORD`, `SESSION_SECRET`, `STUDIO_SETTINGS_KEY` (32 or more random
characters) and `STUDIO_GATEWAY_URL` (the public https address, used for Instagram media links).
Data is kept in `data/` (`state.json`, previews, uploads, `secrets.enc`). It is ignored by git.

For development use `npm run dev` (server) and `npm run dev:web` (website).

## Google Drive sources

**Settings, Google Drive & Forms, Sources** lists the shared Drive folders that posts are picked
from. Each source has a name, a folder link and what it holds (photos, videos or question forms).
Share every folder, and each Google Form, with the service account's email. A source that a schedule
still uses cannot be deleted.

## Instagram

Each post can go to Facebook, Instagram or both.

1. Make the Instagram account a Business or Creator account and link it to your Facebook Page.
2. Make a Page token in the Graph API Explorer with `pages_show_list`, `pages_read_engagement`,
   `pages_manage_posts`, `instagram_basic` and `instagram_content_publish`.
3. Save the token in **Settings, Facebook** and the Instagram account ID in **Settings, Instagram**.

How it works:

- Facebook publishes first. If Facebook is uncertain, Instagram is not tried.
- If Instagram fails after Facebook worked, the post stays published with a warning under
  **Activity, Needs attention**. Instagram is never retried by itself: check the account first.
- News posts are links, so they skip Instagram.
- Captions are limited to 2,200 characters on Instagram. Photos outside 4:5 to 1.91:1 get borders.
  Videos are published as Reels.
- Instagram downloads the media from a temporary public link (`/media/<random name>`) on
  `STUDIO_GATEWAY_URL`. The link expires on its own and is removed afterwards.

## Telegram bot

Send a photo or video to a private Telegram bot, chat about the caption, and tap **Approve**. The bot
can also list, change, publish and delete posts and schedules. Nothing changes until you tap Approve.

Set up:

1. In Telegram, ask **@BotFather** for `/newbot` and copy the token.
2. Make a random webhook secret (for example `openssl rand -hex 32`).
3. Put `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` and `TELEGRAM_ALLOWED_USER_IDS` (comma
   separated Telegram user IDs) in the env file. Send `/start` to the bot to see your own ID.
4. Connect the webhook: `TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... npm run telegram:setup -- https://your-site`.
   Run it without the address to see the current connection.

**Settings, Telegram bot** shows the connection, lets you turn the bot on or off, change who may use
it, choose its model, and replace its keys. The bot answers only the listed accounts. Telegram limits
bot downloads to 20 MB, so upload bigger videos on the website.

## How state and retries work

All state is in `data/state.json`, changed one step at a time inside the server. Before a post is
sent to Facebook or Instagram, the draft is saved as reserved, so a repeat cannot publish it again.
If the server stops during a publish, the draft stays in Preparing, Publishing or Uncertain. Check
Facebook and Instagram before you do anything, and never retry a post whose result is unknown.

## Tests

```bash
npm test               # type check and unit tests
npm run build          # must pass too
npm run test:browser   # browser tests (needs Playwright browsers)
```
