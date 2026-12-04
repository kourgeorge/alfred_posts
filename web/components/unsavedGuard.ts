import type { DraftEdit } from '../lib/studio.ts';
import { t } from '../i18n/i18n.ts';

/** True when any draft has caption, network or Instagram-caption edits that are not saved yet. */
export function hasUnsavedEdits(edits: Record<string, DraftEdit>): boolean {
  return Object.values(edits).some(edit => edit.text !== undefined || edit.targets !== undefined || edit.instagramText !== undefined);
}

/** Ask before throwing unsaved edits away. Returns true when it is fine to go on. */
export function confirmLeave(edits: Record<string, DraftEdit>, ask: (message: string) => boolean = message => window.confirm(message)): boolean {
  return !hasUnsavedEdits(edits) || ask(t('You have unsaved caption changes. Leave without saving?'));
}
