// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Layout } from '../web/components/Layout.tsx';

beforeEach(() => { window.scrollTo = vi.fn(); });
afterEach(cleanup);

describe('Layout', () => {
  it('shows the studio as connected, then as failed when the last refresh failed', () => {
    const view = render(<Layout page="overview" onLanguage={vi.fn()} onLock={vi.fn()}>x</Layout>);
    expect(screen.getByText('Studio connected')).toBeTruthy();
    expect(document.querySelector('.connection-status.failed')).toBeNull();
    view.rerender(<Layout page="overview" connectionFailed onLanguage={vi.fn()} onLock={vi.fn()}>x</Layout>);
    expect(screen.getByText('Studio not reachable. Retrying…')).toBeTruthy();
    expect(document.querySelector('.connection-status.failed')).not.toBeNull();
  });

  it('has a skip link that moves focus to the main content', () => {
    render(<Layout page="overview" onLanguage={vi.fn()} onLock={vi.fn()}>x</Layout>);
    screen.getByText('Skip to content').click();
    expect(document.activeElement).toBe(document.getElementById('main-content'));
  });
});
