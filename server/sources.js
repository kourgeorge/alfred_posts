// Named Google Drive sources: shared folders the owner adds in Settings, each for one
// post type. Schedules and the composer pick one by id. Mirrors studio/sources.py.
// The dashboard (web/app.js) uses the same functions to check links before sending.
import { TYPES } from './scheduler.js';
import { UserError, get, pyLen, pyStr, pyStrip } from './util.js';

export const SOURCE_LIMIT = 30;
export const NAME_ERROR = 'Give the source a name of 1–100 characters.';
export const LINK_ERROR = 'Paste a Google Drive folder link (https://drive.google.com/drive/folders/…) or a folder ID.';
export const KIND_ERROR = 'Choose whether this source holds photos, videos, or question forms.';
export const LIMIT_ERROR = 'A maximum of 30 sources is supported.';
export const MISSING_ERROR = 'This source no longer exists.';
export const CHOOSE_ERROR = 'Choose a source for this post format.';

const FOLDER_ID = '[A-Za-z0-9_-]{10,200}';
// A folder share link, also the /u/0/ form and with ?usp=sharing or other query text.
const LINK = new RegExp(`^https://drive\\.google\\.com/drive/(?:u/[0-9]{1,2}/)?folders/(${FOLDER_ID})/?(?:[?#][!-~]*)?$`);
const BARE = new RegExp(`^(${FOLDER_ID})$`);
const SOURCE_ID = /^[A-Za-z0-9_-]{1,100}$/;

// The three old settings, in the order they become sources.
export const LEGACY = [
  ['image', 'DRIVE_FOLDER_ID', 'Photos'],
  ['video', 'DRIVE_FOLDER_ID_VIDEO', 'Videos'],
  ['question', 'DRIVE_FOLDER_ID_QUESTIONS', 'Questions'],
];

/** The folder ID inside a Drive folder share link, or a bare folder ID. Anything else is refused. */
export function parseDriveFolder(value) {
  if (typeof value !== 'string') throw new UserError(LINK_ERROR);
  const text = pyStrip(value);
  const match = text.match(LINK) || text.match(BARE);
  if (!match) throw new UserError(LINK_ERROR);
  return match[1];
}

export const folderLink = folderId => `https://drive.google.com/drive/folders/${folderId}`;

export function validSourceId(value) {
  return typeof value === 'string' && SOURCE_ID.test(value);
}

export function validateSource(value) {
  const name = pyStrip(pyStr(get(value, 'name', '')));
  if (!name || pyLen(name) > 100) throw new UserError(NAME_ERROR);
  const kind = get(value, 'kind', null);
  if (!TYPES.includes(kind)) throw new UserError(KIND_ERROR);
  const folderId = parseDriveFolder(get(value, 'link', null));
  return { name, kind, folder_id: folderId, link: folderLink(folderId) };
}

/** Sources made from the old DRIVE_FOLDER_ID* settings or environment variables. */
export function seedSources(values) {
  const sources = [];
  for (const [kind, setting, name] of LEGACY) {
    const raw = pyStrip(String(values?.[setting] ?? ''));
    if (!raw) continue;
    let folderId = raw;
    try { folderId = parseDriveFolder(raw); } catch { /* An old value keeps working as it was. */ }
    sources.push({ id: `drive-${kind}`, name, kind, folder_id: folderId, link: folderLink(folderId) });
  }
  return sources;
}

/** The saved list, or (until one is saved) the sources seeded from the old settings. */
export function sourceList(state) {
  return Array.isArray(state?.sources) ? state.sources : seedSources(state?.connection_settings?.values);
}

/** Save the seeded list once, the first time the owner changes sources. */
export function migrateSources(state) {
  if (!Array.isArray(state.sources)) state.sources = seedSources(state.connection_settings?.values);
  return state.sources;
}

/** The chosen source of this type, else the first source of that type, else null. */
export function resolveSource(sources, type, sourceId) {
  const ofKind = sources.filter(source => source.kind === type);
  return ofKind.find(source => source.id === sourceId) ?? ofKind[0] ?? null;
}

/**
 * The source a schedule picks from: its own choice, else its post type's source
 * (the first post type of its format for old schedules), else the first of its type.
 * (server/post_types.js imports this file, so the post type lookup is repeated here.)
 */
export function scheduleSourceId(state, schedule) {
  if (schedule.source_id) return schedule.source_id;
  if (!Array.isArray(state?.post_types)) return null;
  const ofFormat = state.post_types.filter(type => type.format === schedule.type);
  return (ofFormat.find(type => type.id === schedule.post_type_id) ?? ofFormat[0])?.source_id ?? null;
}

/** The schedules that would read from this source, including old ones without source_id. */
export function schedulesUsing(state, sourceId) {
  const sources = sourceList(state);
  return (state.schedules ?? []).filter(schedule =>
    resolveSource(sources, schedule.type, scheduleSourceId(state, schedule))?.id === sourceId);
}

export const inUseError = schedules =>
  `This source is used by: ${schedules.map(s => s.name).join(', ')}. Choose another source for those schedules first.`;

/**
 * The Drive folder a post of this type reads from. null means the old setting
 * (config) is used, because no source list was saved yet.
 */
export function folderFor(state, type, sourceId) {
  const source = resolveSource(sourceList(state), type, sourceId ?? null);
  if (source) return source.folder_id;
  if (Array.isArray(state.sources)) throw new UserError(CHOOSE_ERROR);
  return null;
}

/** save_source: add or change one source. Returns its id. */
export function saveSource(state, command) {
  const value = validateSource(command.source ?? {});
  const sources = migrateSources(state);
  const sourceId = command.source_id || command.id;
  if (!validSourceId(sourceId)) throw new UserError(MISSING_ERROR);
  const existing = sources.find(source => source.id === sourceId);
  if (existing) {
    if (existing.kind !== value.kind) {
      const users = schedulesUsing(state, existing.id).filter(s => s.type === existing.kind);
      if (users.length) throw new UserError(inUseError(users));
    }
    Object.assign(existing, value);
  } else {
    if (command.source_id) throw new UserError(MISSING_ERROR);
    if (sources.length >= SOURCE_LIMIT) throw new UserError(LIMIT_ERROR);
    sources.push({ id: sourceId, ...value });
  }
  return sourceId;
}

/** delete_source: refused while a schedule still reads from it. */
export function deleteSource(state, command) {
  const sources = migrateSources(state);
  const item = sources.find(source => source.id === command.source_id);
  if (!item) throw new UserError(MISSING_ERROR);
  const users = schedulesUsing(state, item.id);
  if (users.length) throw new UserError(inUseError(users));
  sources.splice(sources.indexOf(item), 1);
}
