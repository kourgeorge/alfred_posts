import type { ReactElement } from 'react';
import type { Draft } from '../../lib/state.ts';
import { Icon } from './icons.tsx';
import { t } from '../i18n/i18n.ts';
import { Badge, TargetIcons, TypeIcon } from './Shared.tsx';
import { useStudio } from '../lib/studio.ts';
import { formatDate, postTargets, typeName } from '../lib/utils.ts';

/** One saved draft in a list; opens it in the editor. */
export function DraftRow({ draft }: { draft: Draft }): ReactElement {
  const { openDraft } = useStudio();
  return (
    <button className="draft-row" data-action="open-draft" data-id={draft.id} onClick={() => openDraft(draft.id)}>
      <TypeIcon type={draft.type} />
      <div className="draft-row-main"><strong dir="auto">{draft.source.name}</strong><span>{typeName(draft.type)} <b>·</b> {formatDate(draft.created_at)}</span></div>
      <TargetIcons targets={postTargets(draft)} /><Badge status={draft.status} draft={draft} />
      <span className="draft-open">{t('Review')} <Icon name="arrow" /></span>
    </button>
  );
}
