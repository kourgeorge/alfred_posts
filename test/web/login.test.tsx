// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyState } from '../../src/shared/state.js';
import type { State } from '../../src/shared/state.js';
import { App } from '../../src/web/App.js';
import { Login } from '../../src/web/Login.js';

beforeEach(() => { window.scrollTo = vi.fn(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); location.hash = ''; });

const typePassword = (value: string) => {
  fireEvent.change(screen.getByLabelText('Password'), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: /Open studio/ }));
};

describe('Login page', () => {
  it('asks for a password and sends it', async () => {
    const onSubmit = vi.fn(async () => {});
    render(<Login onSubmit={onSubmit} onLanguage={() => {}} />);
    expect(screen.getByRole('heading', { name: 'A space of your own.' })).toBeTruthy();
    typePassword('open sesame');
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith('open sesame'));
  });

  it('shows the error and lets the owner try again', async () => {
    const onSubmit = vi.fn(async () => { throw new Error('That password is not right.'); });
    render(<Login onSubmit={onSubmit} onLanguage={() => {}} />);
    typePassword('wrong');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('That password is not right.'));
    const button = screen.getByRole('button', { name: /Open studio/ }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
  });

  it('offers the three interface languages', () => {
    render(<Login onSubmit={async () => {}} onLanguage={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Interface language/ }));
    expect(screen.getAllByRole('menuitemradio').map(o => o.textContent)).toEqual(['English', 'עברית', 'العربية']);
  });
});

describe('App sign in', () => {
  const state: State = {
    ...emptyState(),
    drafts: [{ id: 'd1', type: 'image', status: 'draft', revision: 1, created_at: '2026-01-10T00:00:00Z', source: { name: 'photo.jpg' }, text: 'A caption', preview: null }],
  };
  function stubServer(login: Response) {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === '/api/login') return login.clone();
      if (url === '/api/state') return new Response(JSON.stringify(state));
      return new Response('null', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('opens the Overview after a good password, using same-origin calls only', async () => {
    const fetchMock = stubServer(new Response(JSON.stringify({ token: 'abc', backend: 'local' })));
    render(<App />);
    typePassword('right');
    await screen.findByRole('heading', { name: 'Your content, on autopilot.' });
    expect(fetchMock.mock.calls.map(c => c[0])).toEqual(['/api/login', '/api/state']);
    expect(screen.getByText('photo.jpg')).toBeTruthy();
  });

  it('stays on the login page and shows the server message after a bad password', async () => {
    stubServer(new Response(JSON.stringify({ error: 'Wrong password.' }), { status: 401 }));
    render(<App />);
    typePassword('nope');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Wrong password.'));
    expect(screen.queryByRole('heading', { name: 'Your content, on autopilot.' })).toBeNull();
  });

  it('shows a saved draft on the Create page and the Activity page', async () => {
    stubServer(new Response(JSON.stringify({ token: 'abc' })));
    location.hash = '#create';
    render(<App />);
    typePassword('right');
    await screen.findByRole('heading', { name: 'Good ideas, ready to share.' });
    expect(screen.getByRole('button', { name: /Generate photo draft/ })).toBeTruthy();

    location.hash = '#activity';
    fireEvent(window, new HashChangeEvent('hashchange'));
    await screen.findByRole('heading', { name: 'Every post has a story.' });
    expect(screen.getByText('Nothing here right now')).toBeTruthy();
  });

  it('opens a draft from the Overview in the Create page', async () => {
    stubServer(new Response(JSON.stringify({ token: 'abc' })));
    render(<App />);
    typePassword('right');
    fireEvent.click(await screen.findByRole('button', { name: /photo\.jpg/ }));
    const caption = await screen.findByLabelText(/Post caption/);
    expect((caption as HTMLTextAreaElement).value).toBe('A caption');
    fireEvent.change(caption, { target: { value: 'A better caption' } });
    expect(screen.getByText('Unsaved changes')).toBeTruthy();
  });
});
