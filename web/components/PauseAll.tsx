import type { ReactElement } from 'react';
import { Icon } from './icons.tsx';
import { t } from '../i18n/i18n.ts';
import { useStudio } from '../lib/studio.ts';

/** A clear banner while the whole studio is paused. Shows nothing otherwise. */
export function PauseBanner(): ReactElement | null {
  const { state } = useStudio();
  if (!state.publishing_paused) return null;
  return (
    <div className="schedule-info schedule-warning pause-banner" role="status" data-testid="pause-banner"><Icon name="info" />
      <div><strong>{t('Paused')}</strong>
        <span>{t('Auto-publishing is paused for the whole studio. Nothing will be posted until you turn it back on.')}</span></div></div>
  );
}

/** One switch that pauses all auto-publishing. Each schedule keeps its own on/off state. */
export function PauseAllSwitch(): ReactElement {
  const { state, blocked, command } = useStudio();
  const paused = Boolean(state.publishing_paused);
  return (
    <label className="pause-all">
      <span>{t('Pause all auto-publishing')}</span>
      <button className={`switch ${paused ? 'on' : ''}`} role="switch" aria-checked={paused} aria-label={t('Pause all auto-publishing')}
        data-action="pause-all" disabled={blocked}
        onClick={() => void command({ action: 'set_pause_all', paused: !paused }, t('Updating your schedule…'), paused ? t('Auto-publishing resumed') : t('Auto-publishing paused'))}><span></span></button>
    </label>
  );
}
