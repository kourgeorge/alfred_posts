import { describe, expect, it } from 'vitest';
import { emptyState, type State } from '../lib/state.ts';
import type { BotStatus } from '../web/api.ts';
import { botChanges, botStatusText, changedValues, checkConnectionValues, checkKind, checkText, nameTaken, openaiTestText, parseBotUsers, parseDriveFolder, postTypeNameError, promptCountText, promptReady, scheduleFromForm } from '../web/lib/forms.ts';
import { DRIVE_FOLDER_ERROR, parseDriveFolder as sharedParseDriveFolder, schedulesUsingPostType, schedulesUsingSource } from '../web/lib/postTypes.ts';
import { demoCommand, demoState } from '../web/lib/demo.ts';
import { parseDriveFolder as serverParseDriveFolder } from '../lib/schedule.ts';

const state = (): State => ({
  ...emptyState(),
  connection_settings: { values: { DRIVE_FOLDER_ID: 'photoFolder01', DRIVE_FOLDER_ID_VIDEO: 'videoFolder01' } },
  schedules: [
    { id: 's1', created_at: '2026-01-01T00:00:00Z', name: 'Morning tips', type: 'image', mode: 'draft', timezone: 'Asia/Jerusalem', time: '09:00', days: [0], enabled: true },
  ],
});

const form = {
  name: ' Evening ', postTypeId: 'type-image', time: '18:30', timezone: 'Asia/Jerusalem', mode: 'publish' as const, days: [1, 3],
  instructions: ' mention the course ', sourceId: 'drive-image', targets: ['facebook' as const],
};

describe('scheduleFromForm', () => {
  it('builds the schedule the server expects', () => {
    const schedule = scheduleFromForm(form, state(), undefined);
    expect(schedule).toMatchObject({ name: 'Evening', type: 'image', post_type_id: 'type-image', time: '18:30', mode: 'publish', days: [1, 3],
      instructions: 'mention the course', enabled: true, targets: ['facebook'] });
  });

  it('only saves a source that differs from the post type, so the schedule follows its post type', () => {
    expect(scheduleFromForm(form, state(), undefined).source_id).toBeNull();
    const s = state();
    s.sources = [
      { id: 'a', name: 'A', kind: 'image', folder_id: 'folderAAAAAA', link: '' },
      { id: 'b', name: 'B', kind: 'image', folder_id: 'folderBBBBBB', link: '' },
    ];
    s.post_types = [{ id: 'pt', name: 'Tips', format: 'image', prompt: null, source_id: 'a', targets: null, instagram_caption: null, revision: 0 }];
    expect(scheduleFromForm({ ...form, postTypeId: 'pt', sourceId: 'a' }, s, undefined).source_id).toBeNull();
    expect(scheduleFromForm({ ...form, postTypeId: 'pt', sourceId: 'b' }, s, undefined).source_id).toBe('b');
  });

  it('keeps a paused schedule paused when it is edited', () => {
    const paused = { ...state().schedules[0]!, enabled: false };
    expect(scheduleFromForm(form, state(), paused).enabled).toBe(false);
  });

  it('refuses the same mistakes the old page did, in the same order', () => {
    expect(() => scheduleFromForm({ ...form, days: [] }, state(), undefined)).toThrow('Choose at least one day.');
    expect(() => scheduleFromForm({ ...form, timezone: 'Nowhere/City' }, state(), undefined)).toThrow();
    expect(() => scheduleFromForm({ ...form, targets: [] }, state(), undefined)).toThrow('Choose Facebook, Instagram, or both.');
    expect(() => scheduleFromForm({ ...form, postTypeId: 'gone' }, state(), undefined)).toThrow('Choose a post type for this schedule.');
  });
});

describe('post type names and prompts', () => {
  it('refuses empty, long and repeated names', () => {
    const s = state();
    expect(postTypeNameError(s, '  ', null)).toMatch(/1–100/);
    expect(postTypeNameError(s, 'x'.repeat(101), null)).toMatch(/1–100/);
    expect(postTypeNameError(s, 'photo', null)).toMatch(/already has this name/);
    expect(postTypeNameError(s, 'photo', 'type-image')).toBe('');
    expect(postTypeNameError(s, 'Arabic videos', null)).toBe('');
    expect(nameTaken(s, 'VIDEO', null)).toBe(true);
  });

  it('counts characters and tells when a prompt can be saved', () => {
    expect(promptCountText(1234)).toBe('1,234 / 8,000 characters');
    expect(promptReady('Write a caption', 'Photo')).toBe(true);
    expect(promptReady('   ', 'Photo')).toBe(false);
    expect(promptReady('Write', ' ')).toBe(false);
  });

  it('finds the schedules that use a source or a post type', () => {
    const s = state();
    expect(schedulesUsingSource(s, 'drive-image').map(x => x.id)).toEqual(['s1']);
    expect(schedulesUsingSource(s, 'drive-video')).toEqual([]);
    expect(schedulesUsingPostType(s, 'type-image').map(x => x.id)).toEqual(['s1']);
    expect(schedulesUsingPostType(s, 'type-video')).toEqual([]);
  });
});

describe('Google Drive folder links', () => {
  it('takes a share link or a bare folder ID', () => {
    expect(parseDriveFolder('https://drive.google.com/drive/folders/abcDEF1234567?usp=sharing')).toBe('abcDEF1234567');
    expect(parseDriveFolder('https://drive.google.com/drive/u/0/folders/abcDEF1234567')).toBe('abcDEF1234567');
    expect(parseDriveFolder(' abcDEF1234567 ')).toBe('abcDEF1234567');
  });
  it('refuses anything else', () => {
    expect(() => parseDriveFolder('https://example.com/folders/abcDEF1234567')).toThrow(/Google Drive folder link/);
    expect(() => parseDriveFolder('short')).toThrow(/Google Drive folder link/);
  });
  it('is one shared check, the same as the server, used by the Settings form and the demo', () => {
    expect(parseDriveFolder).toBe(sharedParseDriveFolder);
    const cases = ['https://drive.google.com/drive/folders/abcDEF1234567?usp=sharing', 'https://drive.google.com/drive/u/12/folders/abcDEF1234567/',
      ' abcDEF1234567 ', 'abc', 'x'.repeat(201), 'https://drive.google.com/drive/folders/abcDEF1234567 extra', 'http://drive.google.com/drive/folders/abcDEF1234567', ''];
    const outcome = (parse: (value: string) => string, value: string) => { try { return parse(value); } catch (error) { return `error: ${(error as Error).message}`; } };
    for (const value of cases) expect(outcome(sharedParseDriveFolder, value), value).toBe(outcome(serverParseDriveFolder, value));
    expect(() => sharedParseDriveFolder('nope')).toThrow(new Error(DRIVE_FOLDER_ERROR));
    const demo = demoState();
    expect(() => demoCommand(demo, { id: 'c1', action: 'save_source', source: { name: 'X', kind: 'image', link: 'nope' } })).toThrow(new Error(DRIVE_FOLDER_ERROR));
    expect(() => demoCommand(demo, { id: 'c2', action: 'save_source', source: { name: 'X', kind: 'image', link: 42 } })).toThrow(new Error(DRIVE_FOLDER_ERROR));
  });
});

describe('credentials form', () => {
  it('sends only settings that changed and replacement keys that were typed', () => {
    expect(changedValues({
      FB_PAGE_ID: { value: '123', saved: '123' }, IG_USER_ID: { value: ' 456 ', saved: '789' },
      OPENAI_API_KEY: { value: ' sk-new ' }, TAVILY_API_KEY: { value: '   ' },
    })).toEqual({ IG_USER_ID: '456', OPENAI_API_KEY: 'sk-new' });
  });

  it('asks for a change when nothing was typed', () => {
    expect(() => checkConnectionValues({})).toThrow('Change a setting or enter a replacement credential to save.');
  });

  it('checks ids, the base URL and the Google JSON', () => {
    expect(() => checkConnectionValues({ FB_PAGE_ID: '12a' })).toThrow('The Facebook page ID should contain only numbers.');
    expect(() => checkConnectionValues({ IG_USER_ID: 'abc' })).toThrow('The Instagram account ID should contain only numbers.');
    expect(() => checkConnectionValues({ OPENAI_BASE_URL: 'http://litellm.example.com' })).toThrow('The API base URL is not valid');
    expect(() => checkConnectionValues({ OPENAI_BASE_URL: 'https://user:pw@litellm.example.com' })).toThrow('The API base URL is not valid');
    expect(() => checkConnectionValues({ GOOGLE_SERVICE_ACCOUNT_JSON: 'not json' })).toThrow('Enter a valid Google service account JSON file.');
    expect(() => checkConnectionValues({ GOOGLE_SERVICE_ACCOUNT_JSON: '{"type":"service_account"}' })).toThrow('Enter a valid Google service account JSON file.');
    const json = JSON.stringify({ type: 'service_account', private_key: 'k', client_email: 'a@b.iam' });
    expect(checkConnectionValues({ GOOGLE_SERVICE_ACCOUNT_JSON: json })).toEqual({ GOOGLE_SERVICE_ACCOUNT_JSON: json });
  });

  it('cleans the base URL and allows http only for this computer', () => {
    expect(checkConnectionValues({ OPENAI_BASE_URL: 'https://litellm.example.com/v1/' })).toEqual({ OPENAI_BASE_URL: 'https://litellm.example.com/v1' });
    expect(checkConnectionValues({ OPENAI_BASE_URL: 'http://localhost:4000/v1' })).toEqual({ OPENAI_BASE_URL: 'http://localhost:4000/v1' });
  });
});

describe('connection check text', () => {
  it('says what passed and what to do when it did not', () => {
    expect(checkText({ id: 'token_valid', ok: true })).toEqual(['The token works and does not expire.', '']);
    expect(checkText({ id: 'token_valid', ok: true, expires_at: '2027-01-01T00:00:00Z' })[0]).toMatch(/expires on .*2027/);
    expect(checkText({ id: 'token_invalid', ok: false })[1]).toMatch(/Graph API Explorer/);
    expect(checkText({ id: 'page_access', ok: true, page_name: 'Alfred' })[0]).toBe('The token can post to the page Alfred.');
    expect(checkText({ id: 'permission', ok: false, permission: 'pages_manage_posts' })).toEqual([
      'Permission pages_manage_posts is missing.', 'Make a new token with pages_manage_posts ticked, then save it here.']);
    expect(checkText({ id: 'permission', ok: false, permission: 'instagram_manage_insights', optional: true })[1]).toMatch(/Not needed to post/);
    expect(checkText({ id: 'permission', ok: null, permission: 'x' })[0]).toBe('Permission x was not checked.');
    expect(checkText({ id: 'something_new' })).toEqual(['something_new', '']);
  });

  it('marks rows as pass, fail, warning or not checked', () => {
    expect(checkKind({ id: 'a', ok: true })).toBe('pass');
    expect(checkKind({ id: 'a', ok: false })).toBe('fail');
    expect(checkKind({ id: 'a', ok: false, optional: true })).toBe('warn');
    expect(checkKind({ id: 'a', ok: null })).toBe('skip');
  });

  it('explains the OpenAI test result', () => {
    expect(openaiTestText({ ok: true, models: 3 })).toBe('OK. 3 models available.');
    expect(openaiTestText({ ok: false, reason: 'unauthorized', status: 401 })).toBe('The server rejected the key (401). Check the API key.');
    expect(openaiTestText({ ok: false, reason: 'no_key' })).toBe('Save an API key first, then test.');
    expect(openaiTestText({ ok: false, reason: 'unknown' })).toMatch(/did not return a model list/);
  });
});

describe('Telegram bot form', () => {
  const bot: BotStatus = { revision: 4, enabled: true, users: ['1', '2'], model: '', token_set: true, openai_key_set: false };
  const same = { users: '1, 2', model: '', token: '', openai: '' };

  it('reads user IDs separated by commas or spaces', () => {
    expect(parseBotUsers('1, 2  3,,4')).toEqual(['1', '2', '3', '4']);
    expect(parseBotUsers('')).toEqual([]);
    expect(() => parseBotUsers('12, abc')).toThrow('Telegram user IDs contain only numbers. Add up to 20.');
    expect(() => parseBotUsers('1'.repeat(21))).toThrow('Telegram user IDs contain only numbers');
  });

  it('sends only what changed, with the revision it started from', () => {
    expect(botChanges(bot, { ...same, users: '1, 2, 3' })).toEqual({ revision: 4, users: ['1', '2', '3'] });
    expect(botChanges(bot, { ...same, model: 'gpt-4.1', token: ' 123:abc ', openai: ' sk-x ' }))
      .toEqual({ revision: 4, model: 'gpt-4.1', TELEGRAM_BOT_TOKEN: '123:abc', OPENAI_API_KEY: 'sk-x' });
  });

  it('asks for a change when nothing changed', () => {
    expect(() => botChanges(bot, same)).toThrow('Change a setting or enter a replacement key to save.');
  });

  it('tells the state of the bot in one line', () => {
    expect(botStatusText({ ...bot, token_set: false })).toBe('Add a bot token to start.');
    expect(botStatusText({ ...bot, connected: true })).toBe('Connected. Messages to the bot reach your studio.');
    expect(botStatusText({ ...bot, connected: true, enabled: false })).toMatch(/paused/);
    expect(botStatusText({ ...bot, webhook_elsewhere: true })).toMatch(/another address/);
    expect(botStatusText(bot)).toBe('Not connected yet. Select Reconnect.');
    expect(botStatusText({ ...bot, telegram_error: 'Telegram said no.' })).toBe('Telegram said no.');
  });
});
