// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorNotice, ProgressNotice } from '../web/components/Notice.tsx';
import { ProgressOverlay } from '../web/components/ProgressOverlay.tsx';

afterEach(cleanup);

describe('ProgressNotice', () => {
  it('shows what is happening, the step and the time while working', () => {
    render(<ProgressNotice stage="In progress" title="Creating your draft…" step="Writing the caption…" started={Date.now()} />);
    expect(screen.getByText('Creating your draft…')).toBeTruthy();
    expect(screen.getByText('Writing the caption…')).toBeTruthy();
    expect(screen.getByRole('timer').textContent).toContain('Elapsed');
    expect(document.querySelector('.spinner')).not.toBeNull();
    expect(document.querySelector('.progress-notice.working')).not.toBeNull();
  });

  it('shows a percent bar and a cancel button for an upload', () => {
    const cancel = vi.fn();
    render(<ProgressNotice title="Uploading your video… 40%" percent={40} onCancel={cancel} />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel upload' }));
    expect(cancel).toHaveBeenCalled();
  });

  it('shows a finished state without the spinner', () => {
    render(<ProgressNotice done title="Draft saved" />);
    expect(screen.getByText('Draft saved')).toBeTruthy();
    expect(document.querySelector('.spinner')).toBeNull();
    expect(document.querySelector('.progress-notice.working')).toBeNull();
  });
});

describe('ProgressOverlay', () => {
  const pending = { id: 'a', action: 'x', label: 'Creating your draft…', success: 'ok', started: Date.now(), phase: 'running' as const, openResult: false };
  const idle = { pending: null, uploading: null, demo: false, done: null, error: null, onDismiss: () => {} };

  it('stacks a running command and an upload, and the upload can be cancelled', () => {
    const controller = new AbortController();
    render(<ProgressOverlay {...idle} pending={pending} uploading={{ controller, progress: 40, kind: 'video' }} />);
    const host = document.querySelector('#toast')!;
    expect(host.getAttribute('aria-live')).toBeNull();
    expect(host.querySelectorAll('[aria-live="polite"]')).toHaveLength(2);
    expect(host.textContent).toContain('Creating your draft…');
    expect(host.querySelector('#upload-progress [role="progressbar"]')!.getAttribute('aria-valuenow')).toBe('40');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel upload' }));
    expect(controller.signal.aborted).toBe(true);
  });

  it('shows a finished message and an error that can be dismissed', () => {
    const dismiss = vi.fn();
    render(<ProgressOverlay {...idle} done="Draft saved" error={{ error: { message: 'It failed.', details: 'why', network: false } }} onDismiss={dismiss} />);
    expect(screen.getByText('Draft saved')).toBeTruthy();
    expect(screen.getByText('It failed.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(dismiss).toHaveBeenCalled();
  });
});

describe('ErrorNotice', () => {
  const error = { message: 'Facebook rejected the key. Check it in Settings → Connections, then try again.', details: 'HTTP 400 code 190', network: false };

  it('shows the plain message, and the technical text only after pressing Details', () => {
    render(<ErrorNotice error={error} onDismiss={() => {}} />);
    expect(screen.getByRole('alert').textContent).toContain('Facebook rejected the key');
    expect(screen.queryByText('HTTP 400 code 190')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Details' }));
    expect(screen.getByText('HTTP 400 code 190')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hide details' }));
    expect(screen.queryByText('HTTP 400 code 190')).toBeNull();
  });

  it('has no Retry unless trying again can help, and no Details when there is nothing more to show', () => {
    render(<ErrorNotice error={{ message: 'Plain.', details: '', network: false }} onDismiss={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Details' })).toBeNull();
  });

  it('Retry dismisses the message and tries again; Dismiss only dismisses', () => {
    const retry = vi.fn(), dismiss = vi.fn();
    render(<ErrorNotice error={{ message: 'Could not reach the studio.', details: 'Failed to fetch', network: true }} onRetry={retry} onDismiss={dismiss} />);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(dismiss).toHaveBeenCalledTimes(2);
  });
});
