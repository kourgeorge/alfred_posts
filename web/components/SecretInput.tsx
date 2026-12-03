import type { ReactElement } from 'react';
import { t } from '../i18n/i18n.ts';
import { useStudio } from '../lib/studio.ts';

/**
 * A hidden key box with a Show / Hide button. Before the first Show, `load` (when given) fetches
 * the saved value; if that fails the box stays hidden and a notice offers to try again.
 */
export function SecretInput({ id, name, label, placeholder, value, onChange, show, onShow, load, disabled, dir, revealed }: {
  id: string; name: string; label: string; placeholder: string; value: string; onChange: (value: string) => void;
  show: boolean; onShow: (show: boolean) => void; load?: (() => Promise<void>) | undefined; disabled: boolean;
  dir?: 'ltr'; revealed?: string;
}): ReactElement {
  const { fail } = useStudio();
  async function toggle(): Promise<void> {
    if (!show && load) {
      try { await load(); } catch (failure) { fail(failure, () => void toggle()); return; }
    }
    onShow(!show);
  }
  return (
    <div className="secret-input"><input id={id} type={show ? 'text' : 'password'} name={name} dir={dir} placeholder={placeholder} autoComplete="new-password" disabled={disabled}
      value={value} data-revealed={revealed} onChange={e => onChange(e.target.value)} />
      <button type="button" className="text-link secret-toggle" data-action="toggle-secret" data-target={id} aria-controls={id} aria-pressed={show} disabled={disabled}
        aria-label={t(show ? 'Hide {label}' : 'Show {label}', { label: label.toLowerCase() })} onClick={() => void toggle()}>{show ? t('Hide') : t('Show')}</button></div>
  );
}
