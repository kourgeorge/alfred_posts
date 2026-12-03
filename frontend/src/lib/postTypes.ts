import type { PostFormat, PostType, Source, SourceKind, State } from '../../../shared/state.js';
import { t } from '../i18n/i18n.js';

// Post types and Drive sources, read-only. Until the owner saves a list the server
// shows the ones made from the old settings, and so does this file (same rules as
// the server: first of the format when the chosen one is missing).

export const BUILT_IN: [PostFormat, string][] = [['image', 'Photo'], ['video', 'Video'], ['question', 'Question'], ['news', 'News']];
const LEGACY: [SourceKind, string, string][] = [
  ['image', 'DRIVE_FOLDER_ID', 'Photos'],
  ['video', 'DRIVE_FOLDER_ID_VIDEO', 'Videos'],
  ['question', 'DRIVE_FOLDER_ID_QUESTIONS', 'Questions'],
];
type StateLike = Partial<State> | null | undefined;

export const folderLink = (folderId: string): string => `https://drive.google.com/drive/folders/${folderId}`;

export function sourceList(state: StateLike): Source[] {
  if (Array.isArray(state?.sources)) return state.sources;
  const values = state?.connection_settings?.values;
  return LEGACY.flatMap(([kind, setting, name]) => {
    const folderId = String(values?.[setting] ?? '').trim();
    return folderId ? [{ id: `drive-${kind}`, name, kind, folder_id: folderId, link: folderLink(folderId) }] : [];
  });
}

/** The chosen source of this kind, else the first of that kind, else null. */
export function resolveSource(sources: Source[], kind: string, sourceId: string | null | undefined): Source | null {
  const ofKind = sources.filter(source => source.kind === kind);
  return ofKind.find(source => source.id === sourceId) ?? ofKind[0] ?? null;
}

export function postTypeList(state: StateLike): PostType[] {
  if (Array.isArray(state?.post_types)) return state.post_types;
  return BUILT_IN.map(([format, name]) => ({
    id: `type-${format}`, name, format, prompt: state?.prompts?.[format] ?? null,
    source_id: format === 'news' ? null : sourceList(state).find(source => source.kind === format)?.id ?? null,
    targets: null, instagram_caption: null, revision: state?.prompt_revisions?.[format] ?? 0,
  }));
}

/** The chosen post type of this format, else the first of that format, else null. */
export function resolvePostType(types: PostType[], format: string, postTypeId: string | null | undefined): PostType | null {
  const ofFormat = types.filter(type => type.format === format);
  return ofFormat.find(type => type.id === postTypeId) ?? ofFormat[0] ?? null;
}

/** The four made from the old setup show translated names until the owner renames them. */
const builtIn = (type: PostType): boolean =>
  type.id === `type-${type.format}` && BUILT_IN.some(([format, name]) => format === type.format && name === type.name);
export const postTypeLabel = (type: PostType): string => builtIn(type) ? t(type.name) : type.name;
export const isBuiltIn = builtIn;

type Used = StateLike & { schedules?: State['schedules'] };

/** The schedules that would read from this Drive source (also old ones that follow their post type). */
export function schedulesUsingSource(state: Used, sourceId: string): State['schedules'] {
  const sources = sourceList(state);
  const types = postTypeList(state);
  return (state?.schedules ?? []).filter(schedule => {
    if (schedule.type === 'news') return false;
    const type = resolvePostType(types, schedule.type, schedule.post_type_id ?? null);
    return resolveSource(sources, schedule.type, schedule.source_id ?? type?.source_id ?? null)?.id === sourceId;
  });
}

/** The schedules that would use this post type. */
export function schedulesUsingPostType(state: Used, postTypeId: string): State['schedules'] {
  const types = postTypeList(state);
  return (state?.schedules ?? []).filter(schedule => resolvePostType(types, schedule.type, schedule.post_type_id ?? null)?.id === postTypeId);
}
