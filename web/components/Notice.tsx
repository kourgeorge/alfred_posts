// The two shared pieces for telling the owner what is happening:
//  - ProgressNotice: "working on it" (with the step, a percent and the time) and "finished".
//  - ErrorNotice: a plain-English problem with a Details toggle, a Retry button (network problems) and Dismiss.
import { useEffect, useState, type ReactElement } from 'react';
import { Icon } from './icons.tsx';
import { locale, number, t } from '../i18n/i18n.ts';
import type { Explained } from '../lib/errors.ts';

export interface ProgressNoticeProps {
  /** What the owner asked for ("Creating your draft…"), or what finished. */
  title: string;
  /** What the studio is doing right now, in plain words. */
  step?: string;
  /** 0-100 when the work can be measured (uploads). */
  percent?: number;
  /** When the work started (ms). Shows the elapsed time. */
  started?: number;
  /** A small heading above the title, for example "In progress". */
  stage?: string;
  /** The work is finished: a check mark instead of a spinner. */
  done?: boolean;
  id?: string;
  className?: string;
  /** A button for stopping the work (uploads). */
  onCancel?: () => void;
}

export function ProgressNotice({ title, step, percent, started, stage, done = false, id, className = '', onCancel }: ProgressNoticeProps): ReactElement {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (done || started === undefined) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [done, started]);
  const seconds = started === undefined ? null : Math.max(0, Math.floor((now - started) / 1000));
  const elapsed = seconds === null ? '' : t('Elapsed {minutes}m {seconds}s', { minutes: number(Math.floor(seconds / 60)),
    seconds: new Intl.NumberFormat(locale(), { minimumIntegerDigits: 2 }).format(seconds % 60) });
  return (
    <aside id={id} className={`progress-notice ${done ? 'done' : 'working pending-banner'} ${className}`} aria-label={t('Request progress')} aria-busy={!done}>
      {done ? <span className="notice-icon" aria-hidden="true"><Icon name="check" /></span> : <span className="spinner" aria-hidden="true"></span>}
      <div className="pending-copy" role="status" aria-live="polite" aria-atomic="true">
        {stage && <span className="pending-stage">{stage}</span>}
        <strong>{title}</strong>
        {step && <p className="pending-message">{step}</p>}
        {percent !== undefined && !done && (
          <div className="progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)} aria-label={title}><i style={{ width: `${Math.max(0, Math.min(100, percent))}%` }}></i></div>)}
      </div>
      {(elapsed || onCancel) && <div className="pending-meta">
        {elapsed && <span className="pending-elapsed" role="timer" aria-live="off">{elapsed}</span>}
        {onCancel && <button type="button" className="text-link" data-action="cancel-upload" onClick={onCancel}>{t('Cancel upload')}</button>}</div>}
    </aside>
  );
}

export interface ErrorNoticeProps {
  error: Explained;
  /** Shown only for problems where trying again can help (the studio could not be reached). */
  onRetry?: () => void;
  onDismiss: () => void;
}

export function ErrorNotice({ error, onRetry, onDismiss }: ErrorNoticeProps): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <div className="error-notice" role="alert">
      <span className="notice-icon" aria-hidden="true"><Icon name="info" /></span>
      <div className="error-notice-copy">
        <p className="error-notice-message" dir="auto">{error.message}</p>
        {error.details && open && <pre className="error-notice-details" dir="auto" tabIndex={0}>{error.details}</pre>}
        <div className="error-notice-actions">
          {onRetry && <button type="button" className="btn secondary" data-action="retry" onClick={() => { onDismiss(); onRetry(); }}>{t('Retry')}</button>}
          {error.details && <button type="button" className="text-link" data-action="error-details" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t('Hide details') : t('Details')}</button>}
        </div>
      </div>
      <button type="button" className="icon-btn" data-action="dismiss-error" aria-label={t('Dismiss')} onClick={onDismiss}><Icon name="close" /></button>
    </div>
  );
}
