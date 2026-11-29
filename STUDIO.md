# Alfred Studio

A single-user Facebook and Instagram publishing dashboard. The static website runs on GitHub
Pages; GitHub Actions runs the existing Python scripts. Drafts and schedules are
JSON files in a private Git branch. A small serverless gateway checks the studio
password and connects to GitHub. There is no database.

The same studio can also run entirely on Cloudflare (website, gateway, and a
JavaScript copy of the server in one Worker). The two installations are separate:
each has its own drafts, schedules, and credentials. See
[Cloudflare installation](#cloudflare-installation).

## Repositories

- **Website and source:** `kourgeorge/alfred_posts` (public)
- **Private worker and state:** `kourgeorge/alfred_posts_automation`
- **Website:** https://alfstudio.kour.me (GitHub Pages custom domain; the old
  address https://kourgeorge.github.io/alfred_posts/ forwards to it)

Only `dist/` is deployed to Pages. The website includes sample demo content but
never includes service credentials or real drafts. The private worker checks out
the Python code from the public source repository's `main` branch. Keep write
access to that repository restricted to people you trust to run the automation.

## Open the studio

Use the language selector on the sign-in page or in the top bar to choose
**English**, **עברית**, or **العربية**. Hebrew and Arabic use a right-to-left layout,
with translated controls, dialogs, feedback, and dates. The initial language follows
the browser when supported. A selected language is stored as the public
`alfred-ui-language` preference; authentication stays in memory only.
Switching languages preserves in-progress edits and selected uploads. It changes
the interface language; captions, saved writing instructions, filenames, credentials,
and scheduling timezones keep their values.

Open the website, enter your studio password, and select **Open studio**. No GitHub
access key or GitHub sign-in is needed in the dashboard. The password is configured
as the gateway's `STUDIO_PASSWORD` runtime secret; it is never embedded in the public
website, configuration file, or source repository.

A successful login creates a signed session valid for up to eight hours. The browser
holds it only in memory: refreshing, closing the tab, or choosing **Lock studio**
clears it. No session is stored in localStorage, sessionStorage, or cookies. Expired
sessions return to the login screen. Locking clears this browser's copy; already
issued tokens expire at their original deadline. Changing the server password or
session signing secret invalidates all sessions.

The public shell and sample demo contain no private drafts. All real data, commands,
and credential updates require gateway authentication. The gateway accepts only
specific studio operations against the fixed private automation repository, with
CORS restricted to the website origin. Login attempts are limited per running Worker
instance; this is best-effort protection, not a global rate limiter.

## Password gateway

The gateway is a Cloudflare Worker at https://alfred-studio-gateway.kourgeorge.workers.dev.
Its source is `gateway/worker.js` and its settings are in `gateway/wrangler.jsonc`.
Deploy it with `npx wrangler deploy -c gateway/wrangler.jsonc`. Runtime secrets are set with
`npx wrangler secret put NAME -c gateway/wrangler.jsonc`:

- `STUDIO_PASSWORD`: the one password used to open the dashboard.
- `SESSION_SECRET`: a random server-side signing secret (at least 32 random bytes).
- `GITHUB_TOKEN`: the server's GitHub connection, never returned to a browser.

To change the login password, update `STUDIO_PASSWORD` in the gateway's environment
settings and redeploy its saved version. Facebook/OpenAI credentials are changed
inside the dashboard's **Settings** page as before.

For a new installation, use a fine-grained GitHub token restricted to the private
automation repository with **Actions: read/write**, **Contents: read/write**, and
**Secrets: read/write**. The current installation uses the owner's existing GitHub
connection stored as a runtime secret. The gateway cannot proxy arbitrary GitHub
URLs, repositories, branches, workflows, or secret names.

To package a gateway update, run `python3 scripts/package_gateway.py`. The archive
contains only the Worker entrypoint (`index.js`) and hosting metadata. Commit
and push the exact source state to the Sites source repository, save that version
with the archive, then deploy it. The Sites audience is public so the GitHub Pages
client can reach the API; the application password protects every private endpoint.
The gateway can also run as a standard Cloudflare Worker with these three secrets.

## Create, review, and publish

Under **Existing resources**, choose one of your post types (see AI prompts below),
for example **Photo** or your own **Simulator posts**. Its prompt writes the caption,
and the **Source** starts as the post type's own folder; you can pick another one for
this post. The draft remembers which post type made it. If you have more than one
news post type, **News Post** lets you choose which one to use.

- **Photo:** selects a Drive image and generates a Hebrew caption.
- **Video:** selects a Drive video under 50 MB and generates a matching caption.
- **Question:** selects an illustrated question from Google Forms. The original
  question and every answer option are inserted exactly; AI writes only the introduction.
- **News Post:** searches recent Israeli and international transport news and
  prepares an attributed caption with the selected article/video's preview.
- Generate a draft, edit its caption, and review the Facebook preview.
- **Save draft** keeps the edited text without publishing.
- **Replace photo or video** swaps a draft's media for a file from your device, keeping
  its caption (including unsaved edits) and any scheduled time. It works for photo, video,
  and question drafts; a photo can become a video and back. News posts share the original
  link, so their media cannot be replaced.
- **Publish now** publishes that draft after the in-app confirmation.
- **Schedule post** schedules that exact caption and selected source for one time.
- Drafts are limited to 30 unfinished items; delete or publish old drafts to make room.

Photo/question previews are small JPEG thumbnails kept in private state. Original
media stays on Google Drive/Forms. Published posts retain their captions and previews;
**Activity → Published** shows every post published through Alfred Studio, with its
saved content, full-post view, and Facebook link. Posts created directly on Facebook
are not imported. Video playback uses an embedded Drive preview
and may require your Google account to have access. Source checksums are verified
before publishing; if a file or question changed after preview, create a fresh draft.

### Choose a caption style

Before generating a manual post, choose **Caption style**: **Neutral**, **Funny**,
**Friendly**, **Professional**, **Educational**, **Motivational**, **Storytelling**,
or **Promotional**. **Saved style** uses your existing writing instructions as-is.
Each option includes a short description and works with Drive photos, videos,
Google Forms questions, and your own uploads.

The selected style changes the tone of the next generated caption, while retaining
the saved instructions' language, content requirements, links, and accuracy rules.
For questions, it applies only to the introduction; the source question and answers
remain exact. The generated style is recorded on the draft for reference.
Changing the picker does not rewrite a caption already generated or edited.
Recurring schedules continue to use your saved instructions. Demo mode provides
sample wording for each style without calling AI.

### News Post

In **Create a post**, choose **News Post**, choose a caption style, then select
**Find news & prepare post**. Tavily searches the past week across Israeli and
international news sources for road safety and accidents, regulation changes,
new cars and technology, and public/general transportation. Alfred selects an
interesting report, finds an image from that article, and writes an attributed
Hebrew caption. Article pages with video are identified in the preview when their
publisher supplies video metadata.

Review the caption, linked source, and source date before publishing. Source dates
come from Tavily and can reflect a page update, rather than the event's date.
The model is instructed to distinguish proposals from enacted regulations and
foreign rules from Israeli rules, and to cover accidents respectfully regardless
of caption style. These are generation instructions, not independent fact-checking.
The exact source title and link are appended by the worker.

News posts publish the original article/video **link** with your reviewed caption;
Facebook controls the final link-preview image or video presentation. Publisher
media is not reuploaded. The dashboard saves a small JPEG preview, the source URL,
and the source date. Already-used article URLs are skipped. News generation is
manual; an already-reviewed news draft can use the existing one-time scheduling.
Recurring news generation is not offered.

Set **Settings → Tavily API key** to enable searches. The key is encrypted through
the gateway and stored as `TAVILY_API_KEY` in the private automation repository's
GitHub Secrets; it never enters public frontend configuration. The shared model
in **Settings → AI model** handles both news selection and writing (the existing
photo model remains the fallback until a shared model is saved). **AI prompts →
News Post** has separate **Select news** and **Write caption** editors. Selection
instructions control editorial priorities; the per-draft caption style affects
writing only. **Edit news prompts** in the composer opens these editors.

Deployment requires the frontend/Python source, updated gateway secret/prompt
allowlists, and the `TAVILY_API_KEY` environment entry in `deployment/studio.yml`.
Each generation makes four advanced Tavily searches and two model requests when
a suitable story with a usable image is found. Failures appear in Activity and
do not create or publish a post. Demo news is explicitly fictional sample content.

### Upload your own photo or video

In **Create a post**, choose **Upload image or video**, select or drop a file, and
describe it in a few words. **Generate caption** combines this description with
your saved Photo or Video writing instructions. The AI receives text only; it
does not inspect images, video frames, or audio. Review the caption and original
media, then publish or schedule the draft as usual. **Existing resources** keeps
the Drive/Forms generation flow available.

Supported uploads: still JPG, PNG, or WebP images up to 10 MiB, and MP4 or MOV
videos up to 50 MiB. Descriptions can contain up to 2,000 characters. Browser video
playback depends on the file's codec; the preview also offers a download link.

Original files are saved as 2 MiB parts and an immutable manifest under
`uploads/<id>/` on the private `studio-state` branch, outside `state.json`. The
gateway needs Contents write permission for uploads. A failed transfer can be
retried during the same session without replacing parts already saved. Incomplete
uploads remain private and are not published. Files and private Git history are
retained when drafts are deleted, just like existing state history; large upload
libraries will grow the repository and may eventually need dedicated media storage.

Every part is stored before caption generation is requested. The worker checks the
file type, size, and whole-file checksum before generating a caption and checks the
checksum again before publication. Scheduled uploads therefore work after the browser
is closed. Video playback reads authenticated parts; object URLs and the current
file selection are cleared when the studio is locked. Demo uploads stay in the browser.

Deploy both `gateway/worker.js` and the frontend/Python source for this feature.
The private workflow already checks out the current Python source and needs no
new secrets or workflow changes. Uploaded posts do not require Drive credentials.

## Telegram bot

Send a photo or video to a private Telegram bot, chat with the AI about the
caption, and approve it with a button. For example: send a photo with
"Student passed her test today, post tomorrow at 18:00", ask "make it shorter",
then tap **Approve**.

The bot can also do what the website does with posts and schedules:

- **See your posts:** "What is scheduled this week?", "Show my drafts",
  "What needs attention?" (failed, overdue, and missed schedule runs).
- **Change a saved post:** its caption, its time ("move the previous post to the 19th
  at 18:00"), publish it now, move it back to drafts, or replace its photo or video
  with one you send in the chat. No new photo is needed to change a time or caption.
- **Delete a post**, or **create a new draft** from your Drive folder, Google Forms or
  the news, in any caption style ("make a funny news post").
- **Recurring schedules:** list them with their next run, create one, change its days,
  time, format or mode, pause, resume or delete it.
- **Missed runs:** prepare the post for a missed run, or run the schedule check now.

- **The AI sees the photo.** For a video it sees one still frame (Telegram's
  thumbnail) plus your words, so describe what happens in the video.
- **Nothing changes until you tap Approve.** Questions are answered straight away,
  but every change is shown first: the caption and when it will be posted, or what
  will change in a post or schedule. One change waits at a time. Only the newest
  suggestion can be approved, once, within 24 hours. **Cancel** changes nothing.
- After **Approve**, the usual GitHub Actions job runs the same command as the
  website, then sends the result to the chat (about a minute). The post
  appears in Alfred Studio like any upload, with the same checks before publishing.
- Captions use your saved **Photo** or **Video** writing instructions and the shared
  **AI model** (or the bot's own model, `TELEGRAM_OPENAI_MODEL`). For a photo or video you send, ask the bot for a tone; new drafts from Drive, Forms or the news can use a caption style.
- `/start` explains the bot. `/reset` starts a new conversation. One photo or video
  per post: from an album, only the first is used.
- **Limits:** Telegram lets bots download files up to 20 MB, so larger videos must
  be uploaded in Alfred Studio. Photos up to 10 MB. Telegram compresses photos sent the
  normal way; send a photo **as a file** to keep the original quality.

The bot answers only the Telegram accounts you list, in private chats. Anyone else
who sends `/start` gets a message with their own user ID; nothing else is answered. The conversation (last 20
messages, without images) is saved in `telegram/` on the private `studio-state`
branch. Each message is a small OpenAI request (photos cost a little more).

### Manage the bot in Settings

**Settings → Telegram bot** shows whether the bot is connected, Telegram's last
delivery error, and a **Reconnect** button. There you can also:

- turn the bot on or off (when off, it replies that it is paused);
- change who can use it (Telegram user IDs);
- choose the bot's AI model, or use the same model as the studio;
- replace the bot token or the bot's OpenAI key. Keys are encrypted by the gateway
  (with its `SETTINGS_KEY` secret), saved in `telegram/settings.json` on the private
  `studio-state` branch, and never returned to the page. A new token is checked with
  Telegram and connected automatically. A new OpenAI key saved in **Connections** also
  updates the bot's copy.

Changes apply to the next message. Saved values take priority over the gateway
secrets of the same name, which remain the defaults.

### Set up the bot

1. In Telegram, open **@BotFather**, send `/newbot`, and copy the bot token.
2. Create a random webhook secret, for example `openssl rand -hex 32`.
3. Add these gateway secrets (see [Password gateway](#password-gateway)):
   - `TELEGRAM_BOT_TOKEN`: the bot token.
   - `TELEGRAM_WEBHOOK_SECRET`: the random secret.
   - `TELEGRAM_ALLOWED_USER_IDS`: the Telegram user IDs allowed to use the bot,
     separated by commas. To find yours, deploy with any value, send `/start` to
     the bot, and it replies with your ID.
   - `OPENAI_API_KEY`: a copy of the OpenAI key. The gateway cannot read GitHub
     Secrets, so it needs its own copy. **Changing the key in Settings does not
     update this copy**; update both.
   - `SETTINGS_KEY`: a random secret (at least 32 characters) that encrypts keys saved
     in **Settings → Telegram bot**.
   - Optional `TELEGRAM_OPENAI_MODEL`: a model for the bot only, instead of the shared
     **AI model** from Settings. Optional `OPENAI_MODEL`: used only when neither is set.
4. In the private automation repository, add the Actions secret `TELEGRAM_BOT_TOKEN`
   (the same token) so the job can send results to the chat, and install the updated
   `deployment/studio.yml`.
5. Deploy the gateway (`npx wrangler deploy -c gateway/wrangler.jsonc`).
6. Connect Telegram to the gateway:

   ```bash
   TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... \
     npm run telegram:setup -- https://alfred-studio-gateway.kourgeorge.workers.dev
   ```

   Run it without the address to check the connection and see the last error.

The bot is available in the GitHub installation only, not in the Cloudflare installation.

## Instagram

Each post can go to Facebook, Instagram, or both. This works in the GitHub
installation only. The Cloudflare installation does not support Instagram yet, and
its website does not show the Instagram choices.

A post type can set default networks (Facebook, Instagram or both) for the posts made from it;
a schedule or draft can still choose its own, including Instagram only. A post type can also
have "Instagram caption lines" (for example hashtags). With them, Instagram-only posts follow
those lines, and if "write a separate Instagram caption" is on, a post to both gets a second
caption written from the first and the lines, which you can edit in the composer. Otherwise
one shared caption is used, as before.

### Set up Instagram

1. Make the Instagram account a **Business** or **Creator** account (in the Instagram
   app: Settings → Account type).
2. Link it to your Facebook Page (Page settings → Linked accounts).
3. If Meta asks for **Page Publishing Authorization**, complete it. Until then,
   Instagram cannot publish.
4. Make a new Page token. Run `.venv/bin/python scripts/facebook_page_token.py` again. In
   the Graph API Explorer, give the short-lived token the permissions
   `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `instagram_basic`
   and `instagram_content_publish`. The script saves the Page token as
   `FB_PAGE_ACCESS_TOKEN` and the linked Instagram account's ID as `IG_USER_ID`
   in `.env`. Instagram uses the same Page token as Facebook.
5. Save `IG_USER_ID` in **Settings → Instagram → Instagram account ID** (numbers only),
   and save the new Page token in **Settings → Facebook**. Or add both as Actions
   secrets in the private automation repository (`IG_USER_ID`,
   `FB_PAGE_ACCESS_TOKEN`). The helper `scripts/configure_automation.py` also uploads them
   from `.env`.
6. Redeploy the gateway by hand (see below).

The gateway must be redeployed after this update, for the media link, the post
targets and the Telegram changes:

```bash
npx wrangler deploy -c gateway/wrangler.jsonc
```

### How it works

- **Per-post choice.** The editor has **Facebook** and **Instagram** checkboxes
  (**Post to**). Recurring schedules have the same choice. Posts and schedules made
  before this update stay Facebook only.
- **Link posts skip Instagram.** News posts are links, and Instagram cannot post
  links. They go to Facebook only, and the result shows "Skipped on Instagram".
- **Caption limit.** Instagram captions can have at most 2,200 characters (Facebook
  allows more). The editor shows a counter and will not publish a longer caption to
  Instagram.
- **Photo shape.** Instagram only accepts photos between 4:5 (tall) and 1.91:1
  (wide). Other photos are padded with borders to fit and sent as JPEG.
- **Temporary public link.** Instagram downloads the media from a web address, so the
  studio saves a copy under a long random name and serves it from the gateway at
  `/media/<random name>.jpg` (`.mp4` for videos). Only someone who has the link can
  open it. It expires on its own (videos get up to 6 hours) and is removed after
  Instagram finishes. Videos are published as Reels.
- **Facebook first.** Facebook publishes first and its result is saved. If Facebook
  is uncertain, Instagram is not tried.
- **Problems are warnings.** If Instagram fails after Facebook worked, the post stays
  **published** with an Instagram warning, and it shows under **Activity → Needs
  attention**. Instagram is never retried by itself: check the Instagram account
  before posting again.
- **Telegram bot.** Say where to post ("post it on Instagram too"). The bot shows the
  choice before you tap **Approve**, and the result message says what happened on each
  network.

## Recurring schedules

Choose the post type, weekdays, preferred time, timezone, and action. The post type
gives the format, the caption prompt and the default **Source**; you can choose
another source for this schedule. Schedules made before post types existed use the
built-in post type of their format (for example **Photo**) and keep their source, so
they work as before. Schedule cards, the weekly calendar and **Coming up next** show
the post type's name.

- **Prepare a draft:** creates a preview to review later.
- **Publish automatically:** generates new content and posts without manual review.

**Extra instructions (optional)** lets one schedule steer its own posts, for example
the audience, the topic, or a signature (up to 2,000 characters; line breaks are
kept). They are added after the post type's prompt, only for posts made by this
schedule, and before any per-post caption style; where they conflict, the schedule's instructions win.
The automatic accuracy rules, quiz answers and links still apply. Manual and
Telegram posts are not affected, and editing a schedule from the Telegram bot keeps
its extra instructions.

Pause, edit, or remove schedules from the dashboard. Schedules only apply to future
slots when created, edited, or resumed. The worker checks twice an hour at minutes
7 and 37. Times are the earliest intended publication time, not a precise SLA;
GitHub can delay or occasionally drop scheduled workflow starts. The latest eligible
recurring slot catches up at the next successful check for up to 24 hours, even if
that is the following local day. Only the latest slot runs after an outage, so a
backlog does not publish all at once. Older expired slots are recorded as missed
in Activity and need manual review. One-time posts are retained until the next
successful check, even if it is later.

The dashboard keeps a waiting or overdue occurrence visible until a worker claims
it. Schedule cards show the latest run result, and the schedule page shows the
last completed check. A missed occurrence is visible even before the next worker
starts; once a worker returns, it saves the missed run in a persistent list separate
from the bounded command log. Missed runs survive schedule edits and deletion.
Editing or pausing a schedule also preserves any unclaimed occurrence already due.
The 30-minute interval is a request to GitHub, not a promise of on-time execution.
The catch-up fix uses the existing private workflow without another hosting service.
Increasing cron frequency alone cannot guarantee exact-minute publishing.

To start a check yourself, open **Schedule → Run due tasks now**, review the list,
and select **Run due tasks**. This dispatches the GitHub worker immediately instead
of waiting for cron; GitHub still needs to start and finish the job. Due one-time
posts publish their saved captions, recurring publish tasks generate and publish,
and draft-only tasks prepare drafts. Future, paused, expired, and already-claimed
recurring slots are not forced to run. The button stays disabled while the request
is pending, then the dashboard shows completion and updated results. Posting
errors remain visible in Schedule and Activity. Demo mode only simulates the check.

While a request is pending, a notice stays visible as you scroll. It shows whether
the request is being sent, waiting for GitHub, or running, plus elapsed time and a
link to GitHub Actions. Longer waits get an updated message automatically. Keep
the tab open to receive the result; the elapsed time is not a completion estimate.

**Activity → Needs attention** includes overdue tasks, missed runs, failures, and
recovered drafts awaiting review. Upcoming posts and tasks waiting within the normal
30-minute check interval appear under **Scheduled**. One-time posts also become
overdue after that interval. Rescheduling a recovered draft moves it back to Scheduled. Select
**Prepare missed draft** to recover a missed occurrence for review; this never
publishes automatically, even if its original schedule used automatic publication.
Repeated recovery opens the same draft. Publish it explicitly after reviewing its
caption and preview. An uncertain Facebook result is never reset or retried by
recovery. GitHub delays can still happen; these records keep work visible for recovery.

The default timezone is `Asia/Jerusalem`; daylight saving is handled by IANA timezone
rules. The calendar displays each recurring task's chosen local time. Individual
post dates in the dashboard are shown in Israel time.

## AI prompts

Open **Settings → AI prompts** to see your **post types**. A post type is a kind of
post with its own name, prompt and Google Drive source, built on one of the four
formats (photo, video, question, news). For example "Arabic videos" (video format)
or "Simulator posts" (photo format, its own folder of simulator photos).

The first time you open it you get four post types, **Photo**, **Video**,
**Question** and **News**, made from your saved prompts (or the defaults) and the
first source of each kind, so nothing changes. **Add a post type** asks for a name
and a format; it starts with that format's built-in prompt and first source. Pick a
post type to rename it, edit its prompt, choose its source, or delete it. A post type
a schedule still uses cannot be deleted; the message names those schedules. Schedules
and **Create a post** choose a post type; old schedules and the Telegram bot use the
first post type of their format. Choose one, edit the instructions, and select **Save prompt**. Each
post type is saved separately.
The save runs through the automation worker; wait for the saved confirmation.
Prompts can contain up to 8,000 characters and support Hebrew and other languages.
For news post types, save each stage independently: **Select news** ranks the search
results (one shared setting for all news); **Write caption** phrases the selected report. Search source/date filters,
the ranking JSON contract, source links, and accuracy instructions still apply.

**Restore default** loads the original instructions into the editor; select
**Save prompt** to apply them. **Discard changes** reloads the current saved
instructions. Unsaved edits survive switching formats or dashboard pages during
the session. Locking or refreshing the studio clears unsaved edits.

Saved prompts apply to the next manual or recurring generation. Existing drafts
and one-time scheduled captions keep their reviewed text. A generation already
in progress uses the prompt it started with. Use **Preview a new post** to open
the composer, then generate a draft to review the result.

The date and media details are supplied automatically. The question prompt controls
the introduction; the original question, all answer choices, and course links are
assembled separately. The existing accuracy instructions are still appended.

Post types (`post_types`), custom prompts and their revisions live in private
`state.json`, without a database (code: `server/post_types.js` and
`studio/post_types.py`). Concurrent edits to the same post type are rejected instead of overwriting
newer instructions. Defaults in `prompts.json` are shared by the editor and Python
generator. Standalone command-line posting uses those defaults; dashboard overrides
apply to the private automation worker.

## Shared AI model

Open **Settings → AI model**, select **Refresh models**, choose a model, then
**Save model**. The private worker runs `scripts/openai-models.mjs` with Node.js 22
to fetch the current account's `GET https://api.openai.com/v1/models` list.
Only model IDs and the retrieval timestamp return to the browser; the OpenAI key
stays in GitHub Secrets. Refreshing may take a minute while Actions starts.

The API does not return endpoint capabilities. Discovery filters standard GPT
and reasoning model names to exclude specialized image/audio/search/Codex and
known Responses-only variants. Before saving, the worker rechecks availability
and makes a small Chat Completions request with the same message roles used for
captions. This check incurs a small API charge. An unavailable/incompatible model
or failed request leaves the previous setting active and preserves the selection
for retry. Future model naming or capability changes may require updating the
filter. Demo options are samples and make no OpenAI calls.

The selected model and revision are saved in private `state.json`. It overrides
the three legacy environment model settings for every Studio caption, upload,
news-ranking request, and future scheduled generation. Until a choice is saved,
the existing per-format models remain active. Existing drafts keep their text;
a worker that already initialized generation keeps its model. Stale concurrent
model edits are rejected. The standalone CLI keeps its environment configuration.

## Using LiteLLM

Studio can talk to LiteLLM, or any other OpenAI-compatible server, instead of
OpenAI. In **Settings → OpenAI**:

1. Type the server address in **API base URL (optional)**, for example
   `https://litellm.example.com/v1`.
2. Paste the key for that server in **API key**. The same key field is used,
   whichever server is set.
3. Select **Save credentials**, then **Test**.

**Test** asks the saved server for `GET {base}/models` with the saved key. It
shows *OK* and the number of models, or says in plain words what is wrong: the
key was rejected (401), the address could not be reached, or the server did not
return a model list. The key is never shown. Save first; the test uses the
saved values. The model list under **Choose the model for all posts** loads
from the same server; another server may name models freely, so it shows every
model that is not clearly image, audio, embedding or search.

Rules for the address: it must start with `https://`; `http://` is allowed only
for `localhost`, `127.0.0.1` and `[::1]`. A trailing `/` is removed. Empty means
`https://api.openai.com/v1`, which is what Studio used before. Blank fields keep
the saved value, so to go back to OpenAI enter `https://api.openai.com/v1`.
The same address is used for captions, news ranking and the Telegram bot. The
command-line scripts read `OPENAI_BASE_URL` from `.env` (see `.env.example`).

Studio only uses the **Chat Completions** endpoint (`POST {base}/chat/completions`)
and **Models** (`GET {base}/models`). It does not use the Responses API, so the
server must expose these two. In LiteLLM both are available by default.

On the GitHub installation the worker reads the address from its environment, so
the workflow template (`deployment/studio.yml`) already includes the line
`OPENAI_BASE_URL: ${{ secrets.OPENAI_BASE_URL }}` next to `OPENAI_API_KEY`. An
existing installation must add that line by hand under `env:` in its own studio
workflow, or the saved address is ignored and OpenAI is used. The Cloudflare installation
needs no change. Code: `server/openai_base.js` and `config.py` (`openai_base_url`)
check the address the same way; both are covered by `tests/parity/cases.json`.

## Credentials

Settings can replace the Facebook Page token, Page ID, Instagram account ID
(see [Instagram](#instagram)), OpenAI API key, Google
service account JSON. Blank fields leave existing values in
place. Existing secret values cannot be retrieved through the website.

### Test the Facebook and Instagram connection

Select **Test connection** in the Facebook or Instagram section of Settings.
The worker asks Facebook about the saved token and shows a list of checks,
each marked ✓ or ✗ with what to do if it failed:

- the token is valid and not expired (with its expiry date, if it has one);
- the token belongs to the Page `FB_PAGE_ID` (a Page token, or a user token
  that can manage that Page);
- the permissions `pages_manage_posts`, `pages_read_engagement` and
  `pages_show_list`, and for Instagram `instagram_basic` and
  `instagram_content_publish` (`instagram_manage_insights` is optional and only
  needed later for post stats);
- `IG_USER_ID` is set and is the Instagram business account linked to the Page.

The token itself is never shown, saved in the result or logged. Save new
settings before testing; the test uses the saved values. The Cloudflare
installation checks Facebook only and says Instagram is not supported there.
The code is `studio/connection.py` and `server/connection.js`.

### Google Drive sources

**Settings → Google Drive & Forms → Sources** lists the shared Drive folders posts
are picked from. Each source has a name, a folder link and what it holds (photos,
videos or question forms). Paste a folder share link
(`https://drive.google.com/drive/folders/<ID>?usp=sharing`, also the `/u/0/` form)
or a bare folder ID; anything else is refused. Add, rename, change the link, or
delete a source there. A source that a schedule still reads from cannot be
deleted (or switched to another post type); the dialog names those schedules.

The schedule form and **Create a post** (Existing resources) have a **Source**
choice listing the sources of the chosen post type. Schedules save it as
`source_id`. A schedule without one (older schedules) uses the first source of its
type. Share every source folder, and each question form, with the service account.

The list is saved in private `state.json` (`sources`). Until it is first changed,
the studio shows sources made from the old `DRIVE_FOLDER_ID`, `DRIVE_FOLDER_ID_VIDEO`
and `DRIVE_FOLDER_ID_QUESTIONS` settings ("Photos", "Videos", "Questions", only
those that are set), and posts keep reading from those folders. The first change
saves those sources plus your change. The same variables still seed the list on
GitHub Actions and Cloudflare runs when no list is saved.

Page ID appears as an editable saved value. Models are managed in the
separate **AI model** section. The worker copies eight allowlisted non-secret fields
(including the legacy model values for migration) into private state at
the beginning of each run. **Refresh saved values** requests a worker check to load
the current values; it does not publish posts. The timestamp shows when the values
were read. Saving a changed field refreshes that snapshot automatically. Unchanged
prefilled fields are not sent again when replacing a credential.

**Show / Hide** on the Page token and OpenAI key fields reveals only the replacement
typed in that field. Stored keys and tokens are never returned to the website, and
replacement fields are cleared after a successful save or when locking the studio.

The browser uses GitHub's public encryption key and libsodium sealed boxes to
encrypt each replacement before sending it through the gateway to the GitHub Secrets API. Credentials
are only available to the private Actions worker at execution time. Running jobs
retain the credentials they started with.

Initial installation from the existing local `.env`:

```bash
.venv/bin/python scripts/configure_automation.py kourgeorge/alfred_posts_automation
```

This uploads configuration and the existing posted-content history without printing
credential values, then installs `deployment/studio.yml` into the private repo.
The local `.env`, service-account files, and posted history are ignored by Git.
The helper requires an authenticated `gh` CLI and the target repo must be private.
History is imported when the private state branch is first initialized. Subsequent
command-line runs maintain their own local history independently of the dashboard.

## How state and retries work

The worker initializes an orphan `studio-state` branch containing `state.json`.
GitHub Contents API commits use the current blob SHA for compare-and-swap writes.
Conflicts reload state and retry the mutation. No single workflow concurrency group
is used: GitHub's single-pending-job behavior could otherwise discard user commands.

Commands have unique IDs and receipts. Before a Facebook API call, the draft is
durably reserved. A replay or another request cannot publish that draft again.
Source-download failures leave a failed draft for review. An ambiguous publication
error leaves **Check Facebook** status and is never retried automatically. Video
uploads remain **Processing** until Facebook confirms publishing is complete.

If a runner is interrupted while a post is Preparing/Publishing, inspect its Actions
run and the Facebook page before intervening. The receipt is logged when available.
Do not reset state and retry a publication whose outcome is unknown. State and
operation logs are private, and old versions remain in the private Git history.

## Costs

The serverless password gateway uses the Sites hosting account and its limits.
Public Pages hosting and standard public repository build runners are free. The
private worker uses the account's Actions allowance (GitHub Free includes 2,000
minutes/month). Twice-hourly checks consume roughly 1,440–1,488 one-minute runs per
month **before** manual requests, generation time, and other account usage. Longer
runs consume more minutes. Change the cron in the private workflow to `17 * * * *`
for hourly checks if needed; update the dashboard timing copy to match. OpenAI API
usage is billed separately. GitHub billing settings control any overage spending.

## Cloudflare installation

A second, independent installation where everything runs on Cloudflare's free plan:

| Part | GitHub installation | Cloudflare installation |
|---|---|---|
| Website | GitHub Pages | the Worker's static assets (`dist/`) |
| Gateway | `gateway/worker.js` on Sites | `cloudflare/worker.js` (same `gateway/core.js`) |
| Server | Python in GitHub Actions (`studio/`) | JavaScript in Cloudflare Workflows (`server/`) |
| Schedule check | Actions cron `7,37 * * * *` | Cron Trigger `7,37 * * * *` |
| Drafts, uploads | `studio-state` Git branch | R2 bucket `alfred-studio` |
| Credentials | Actions secrets (sealed in the browser) | `secrets.json` in R2, AES-GCM encrypted with `CREDENTIALS_KEY` |

Requests start within seconds instead of waiting for an Actions runner. The JavaScript
server mirrors the Python one: `tests/parity/cases.json` holds the Python answers for
URL keys, schedules (including daylight-saving changes), validation messages, caption
styles and error messages, and both `tests/test_parity.py` and `tests/server/` check them.
When changing server behaviour, change both `studio/` and `server/`.

Differences: image checks and previews use the Cloudflare Images binding instead of
Pillow, so preview bytes differ slightly; news page fetches rely on Cloudflare's
network to block private addresses instead of resolving DNS first.

### Set up

1. In the Cloudflare dashboard, enable **R2** and create a bucket named `alfred-studio`.
2. **Workers & Pages → Create → Import a repository**, choose `kourgeorge/alfred_posts`, and set:
   - Project name: `alfred-studio` (must match `name` in `wrangler.jsonc`)
   - Build command: `npm run build:cloudflare`
   - Deploy command: `npx wrangler deploy`
   - Build variables: `NODE_VERSION` = `22`, and optionally `SKIP_DEPENDENCY_INSTALL` = `1`
     with build command `npm ci && npm run build:cloudflare` (the Python packages are not needed).
3. After the first deploy, open the Worker → **Settings → Variables and Secrets** and add
   three secrets: `STUDIO_PASSWORD`, `SESSION_SECRET` and `CREDENTIALS_KEY` (each
   `SESSION_SECRET` / `CREDENTIALS_KEY` at least 32 random characters, e.g. `openssl rand -base64 32`).
   Changing `CREDENTIALS_KEY` makes saved credentials unreadable; enter them again.
4. Open the Worker's address, sign in, and enter the Facebook, OpenAI, Google and Tavily
   values on **Settings**. Optional Worker variables: `GOOGLE_API_KEY`, `FB_GRAPH_VERSION`,
   `TIMEZONE`, `INITIAL_POSTED_HISTORY`, and `ALLOWED_ORIGINS` (extra comma-separated
   website origins allowed to use the gateway).

Only one installation should publish for a given Facebook page: pause the recurring
schedules (or the Actions cron) of the one you are not using, so posts are not sent twice.

### Free-plan limits

Each Workflow step may use 10 ms of CPU time and 50 outside requests. Long jobs are
split into steps (news search, ranking, each preview, the caption), and waiting for
Facebook or OpenAI does not count as CPU time. Large files are the risk: a big image or a
50 MB video may exceed the CPU limit while it is checked and sent. If a job fails that way,
the Workers Paid plan ($5/month) raises the limit without code changes. Steps are never
retried automatically, so an interrupted Facebook call is marked **Check Facebook**, as on GitHub.

### Develop locally

```bash
printf 'STUDIO_PASSWORD="local"\nSESSION_SECRET="%s"\nCREDENTIALS_KEY="%s"\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .dev.vars
npm run build:cloudflare
npx wrangler dev --test-scheduled   # visit /__scheduled to run the schedule check
npm run test:server
```

## Development and verification

```bash
npm install
npx playwright install webkit
npm run dev
npm run build
.venv/bin/python -m unittest discover -s tests -p 'test_*.py'
npm run test:browser
npm run test:gateway
npm run test:server
```

Browser checks use locally installed Chrome plus Playwright WebKit for mobile
coverage and exercise the demo plus mocked gateway API calls. They verify sealed-box
credential encryption, auth, exact-caption publishing, schedules, and desktop/mobile
layouts without making a real post. Touch checks cover 320–844 px screens, portrait
and landscape layouts, uploads, dialogs, and preserving edits when using the mobile menu.
Gateway tests cover authentication, session expiry, origin checks, endpoint restrictions,
and safe upstream failures. Python tests cover timezone rules, source verification, state transitions,
idempotency, and ambiguous Facebook results. CI runs Python and gateway tests and builds the site.
`Publish website` deploys the built static assets on relevant pushes to `main`.

For a different installation, change the gateway repository/origin constants,
`web/public/config.json`, the CSP origin in `web/index.html`, the checkout source
in `deployment/studio.yml`, and the repository condition in the Pages workflow.

## Instagram stats

Posts published to Instagram in the last 30 days get a snapshot of likes, comments, reach, views, saved and shares (`instagram.media_stats`), saved as `instagram.stats` with `fetched_at` on the draft. The scheduled check refreshes it at most every 3 hours; the "Refresh stats" button in Activity (`refresh_stats`) forces it. Insights need the `instagram_manage_insights` permission; without it the likes and comments are kept and the page shows a note. A stats error never stops publishing or the schedule check.
