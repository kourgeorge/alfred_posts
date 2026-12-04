// The one place where progress is shown: a floating overlay over every page.
// It lives in App (not in a page), so it keeps updating while the owner moves around.
// Running work (a command, an upload) shows a spinner or bar; a finished message fades by itself; a problem stays until dismissed.
import type { ReactElement } from 'react';
import { ErrorNotice, ProgressNotice } from './Notice.tsx';
import { number, t } from '../i18n/i18n.ts';
import type { Explained } from '../lib/errors.ts';
import type { Pending, UploadJob } from '../lib/studio.ts';

export interface OverlayError { error: Explained; retry?: () => void }

export interface ProgressOverlayProps {
  pending: Pending | null;
  uploading: UploadJob | null;
  demo: boolean;
  /** A finished message (already translated). */
  done: string | null;
  error: OverlayError | null;
  onDismiss: () => void;
}

function pendingNotice(pending: Pending, demo: boolean): ReactElement {
  const stage = demo ? t('Demo in progress') : pending.phase === 'sending' ? t('Sending request') : t('In progress');
  // The step comes from the studio while it works; until then a short plain line.
  const step = demo ? t('Simulating your request. No real post will be sent.') : pending.phase === 'sending' ? t('Sending your request to the studio. Please keep this tab open.')
    : t(pending.step || 'Working on it. The result will appear here when it is ready.');
  return <ProgressNotice id="pending-progress" stage={stage} title={t(pending.label)} step={step} started={pending.started} />;
}

function uploadNotice(job: UploadJob): ReactElement {
  const title = t(job.kind === 'video' ? 'Uploading your video… {progress}%' : 'Uploading your photo… {progress}%', { progress: number(job.progress) });
  const step = job.progress >= 100 ? t('Almost done. Saving your file…') : t('Keep this tab open until the upload finishes.');
  return <ProgressNotice id="upload-progress" percent={job.progress} title={title} step={step} onCancel={() => job.controller.abort()} />;
}

export function ProgressOverlay({ pending, uploading, demo, done, error, onDismiss }: ProgressOverlayProps): ReactElement {
  return (
    <div id="toast" className="progress-overlay" role="region" aria-label={t('Request progress')} aria-live="polite">
      {pending && <div className="overlay-item progress-item">{pendingNotice(pending, demo)}</div>}
      {uploading && <div className="overlay-item progress-item">{uploadNotice(uploading)}</div>}
      {error && <div className="overlay-item error"><ErrorNotice error={error.error} onDismiss={onDismiss} {...(error.retry ? { onRetry: error.retry } : {})} /></div>}
      {done && <div className="overlay-item"><ProgressNotice done title={done} /></div>}
    </div>
  );
}
