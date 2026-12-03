import { useState, type ReactElement } from 'react';
import type { Network } from '../../lib/state.ts';
import { t } from '../i18n/i18n.ts';
import { NetworkIcon, networkNames } from './Shared.tsx';
import { NETWORKS } from '../lib/utils.ts';

/** The Facebook and Instagram checkboxes. At least one stays on. */
export function NetworkChoices({ targets, onChange, idPrefix, disabled = false, news = false }: {
  targets: Network[]; onChange: (targets: Network[]) => void; idPrefix: string; disabled?: boolean; news?: boolean;
}): ReactElement {
  const [error, setError] = useState('');
  return (
    <fieldset className="target-picker"><legend>{t('Post to')}</legend>
      <div className="target-options">{NETWORKS.map(network => {
        const off = disabled || (news && network === 'instagram');
        return (
          <label className="target-option" htmlFor={`${idPrefix}-${network}`} key={network}>
            <input id={`${idPrefix}-${network}`} type="checkbox" value={network} aria-label={networkNames[network]} disabled={off}
              checked={targets.includes(network) && !(news && network === 'instagram')}
              onChange={event => {
                const chosen = NETWORKS.filter(n => n === network ? event.target.checked : targets.includes(n));
                if (!chosen.length) { setError(t('Choose Facebook, Instagram, or both.')); return; }
                setError(''); onChange(chosen);
              }} />
            <span><NetworkIcon network={network} /> {networkNames[network]}</span>
          </label>);
      })}</div>
      {news && <p className="field-hint target-note">{t("Instagram skipped: link posts can't go to Instagram")}</p>}
      <p id={`${idPrefix}-error`} className="form-error" role="alert">{error}</p>
    </fieldset>
  );
}
