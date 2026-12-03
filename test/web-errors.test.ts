// Raw server and network errors become plain messages, with the raw text kept for Details.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, explainError, isNetworkError } from '../web/lib/errors.ts';
import { api } from '../web/api.ts';

afterEach(() => { vi.unstubAllGlobals(); });

describe('explainError', () => {
  it('keeps the save-the-keys instruction as the server wrote it', () => {
    const text = 'Save the Facebook page access token, the Facebook page ID and the OpenAI API key, then test the connection again.';
    expect(explainError(new Error(text)).message).toBe(text);
  });

  it('turns "Failed to fetch" into one friendly network message and keeps the raw text', () => {
    const result = explainError(new TypeError('Failed to fetch'));
    expect(result.network).toBe(true);
    expect(result.message).toBe('Could not reach the studio. Check your internet connection, then try again.');
    expect(result.details).toBe('Failed to fetch');
  });

  it('treats Safari and Firefox network wording the same way', () => {
    for (const text of ['Load failed', 'NetworkError when attempting to fetch resource.', 'Network request failed'])
      expect(explainError(new Error(text)).network).toBe(true);
  });

  it('treats a timed out call and an ApiError marked as network as network problems', () => {
    expect(isNetworkError(new DOMException('signal timed out', 'TimeoutError'))).toBe(true);
    expect(explainError(new ApiError('The studio connection is unavailable.', { network: true, detail: '/state: HTTP 502' })))
      .toMatchObject({ network: true, details: '/state: HTTP 502' });
  });

  it('says what to do when Facebook rejects the key', () => {
    const result = explainError(new Error('Facebook access token is invalid or expired. Update it in Settings.'));
    expect(result).toMatchObject({ network: false, message: 'Facebook rejected the key. Check it in Settings → Connections, then try again.' });
    expect(result.details).toContain('invalid or expired');
  });

  it('explains Instagram, OpenAI and Google problems', () => {
    expect(explainError(new Error('Instagram access token is invalid or expired. Update the Page token in Settings.')).message).toMatch(/^Instagram rejected the key/);
    expect(explainError(new Error('OpenAI request failed: 401 Incorrect API key provided')).message).toMatch(/^OpenAI rejected the key/);
    expect(explainError(new Error('OpenAI request failed: 429 You exceeded your current quota')).message).toMatch(/^OpenAI is busy or out of credit/);
    expect(explainError(new Error('Google Drive request failed: 403 permission denied')).message).toMatch(/^Google Drive refused access/);
  });

  it('explains a slow service and a generic server failure', () => {
    expect(explainError(new Error('The request timed out')).message).toMatch(/took too long/);
    expect(explainError(new Error('The operation failed. Check credentials and the workflow log, then refresh the dashboard.')).message)
      .toMatch(/^Something went wrong on the studio side/);
  });

  it('shows a message that is already clear as it is, with no Details', () => {
    const text = 'This draft changed in another session. Reload it and try again.';
    expect(explainError(new Error(text))).toEqual({ network: false, message: text, details: '' });
    const unsure = 'Instagram result is unclear. Check Instagram before taking any further action. This post will not be retried automatically.';
    expect(explainError(new Error(unsure)).message).toBe(unsure);
  });

  it('never shows an empty message', () => {
    expect(explainError(new Error('')).message).toBe('Something went wrong. Please try again.');
    expect(explainError(undefined).message).toBe('Something went wrong. Please try again.');
  });
});

describe('api errors', () => {
  it('a failed fetch becomes a network ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    const error = await api('/state').catch(e => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(explainError(error)).toMatchObject({ network: true });
    expect(explainError(error).details).toContain('Failed to fetch');
  });

  it('a server answer keeps its message and the HTTP status for Details', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'Facebook access token is invalid or expired. Update it in Settings.' }), { status: 400 })));
    const error = await api('/commands', { method: 'POST', body: '{}' }).catch(e => e);
    expect((error as ApiError).status).toBe(400);
    expect(explainError(error).message).toMatch(/^Facebook rejected the key/);
    expect(explainError(error).details).toContain('HTTP 400');
  });

  it('an error page that is not JSON counts as the studio being unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>Bad gateway</html>', { status: 502 })));
    const error = await api('/state').catch(e => e);
    expect(explainError(error).network).toBe(true);
  });
});
