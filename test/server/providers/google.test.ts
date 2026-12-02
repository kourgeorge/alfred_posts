// Google Drive and Forms with a fake fetch.
import { generateKeyPairSync, createVerify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Google, MAX_DOWNLOAD_BYTES, WorkflowError, questionKey, questionsWithImages } from '../../../src/server/providers/google.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const account = { client_email: 'bot@project.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString() };

function fake(routes: [string, (url: URL, options: RequestInit) => Response][]) {
  const calls: { url: URL; options: RequestInit }[] = [];
  const request = (async (input: string | URL | Request, options: RequestInit = {}) => {
    const url = new URL(String(input));
    calls.push({ url, options });
    for (const [prefix, reply] of routes) if (url.href.startsWith(prefix)) return reply(url, options);
    throw new Error(`Unexpected request to ${url.href}`);
  }) as typeof fetch;
  return { calls, request };
}
const token = ['https://oauth2.googleapis.com/token', () => Response.json({ access_token: 'tok', expires_in: 3600 })] as const;

describe('Google sign-in', () => {
  it('signs an RS256 token the public key can verify', async () => {
    const { calls, request } = fake([[token[0], token[1]]]);
    const google = new Google({ google_service_account_json: JSON.stringify(account) }, Math.random, request);
    expect(await google.accessToken()).toBe('tok');
    expect(await google.accessToken()).toBe('tok'); // cached
    expect(calls).toHaveLength(1);
    const assertion = String((calls[0]!.options.body as URLSearchParams).get('assertion'));
    const [header, claims, signature] = assertion.split('.') as [string, string, string];
    expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({ alg: 'RS256', typ: 'JWT' });
    expect(JSON.parse(Buffer.from(claims, 'base64url').toString()).iss).toBe(account.client_email);
    expect(createVerify('RSA-SHA256').update(`${header}.${claims}`).verify(publicKey, Buffer.from(signature, 'base64url'))).toBe(true);
  });

  it('gives clear errors without echoing the provider', async () => {
    await expect(new Google({}).accessToken()).rejects.toThrow(/GOOGLE_SERVICE_ACCOUNT_JSON/);
    await expect(new Google({ google_service_account_json: '{bad' }).accessToken()).rejects.toThrow(/invalid/);
    const denied = fake([[token[0], () => new Response('secret detail', { status: 400 })]]);
    await expect(new Google({ google_service_account_json: JSON.stringify(account) }, Math.random, denied.request).accessToken())
      .rejects.toThrow(/sign-in failed/);
  });
});

describe('Drive', () => {
  const files = (list: object[], next?: string) => Response.json({ files: list, nextPageToken: next });

  it('lists every page with the API key and no sign-in', async () => {
    let page = 0;
    const { calls, request } = fake([['https://www.googleapis.com/drive/v3/files', () => files([{ id: `f${++page}` }], page < 2 ? 'next' : undefined)]]);
    const google = new Google({ google_api_key: 'key' }, () => 0, request);
    expect((await google.listFiles('folder', "mimeType contains 'image/'")).map(f => f.id)).toEqual(['f1', 'f2']);
    expect(calls[0]!.url.searchParams.get('key')).toBe('key');
    expect(calls[0]!.url.searchParams.get('q')).toBe("'folder' in parents and mimeType contains 'image/' and trashed = false");
    expect(calls[1]!.url.searchParams.get('pageToken')).toBe('next');
    expect((calls[0]!.options.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('prefers files not yet posted, and falls back to repeats', async () => {
    const { request } = fake([['https://www.googleapis.com/drive/v3/files', () => files([{ id: 'a' }, { id: 'b' }])]]);
    const google = new Google({ google_api_key: 'key', drive_folder_id_image: 'f' }, () => 0, request);
    expect((await google.pickImage(new Set(['a']))).id).toBe('b');
    expect((await google.pickImage(new Set(['a', 'b']))).id).toBe('a');
  });

  it('skips videos at or over 50 MB', async () => {
    const { request } = fake([['https://www.googleapis.com/drive/v3/files', () => files([{ id: 'big', size: String(50 * 1024 * 1024) }, { id: 'ok', size: '1000' }])]]);
    expect((await new Google({ google_api_key: 'k' }, () => 0, request).pickVideo(new Set(), 'f')).id).toBe('ok');
    const none = fake([['https://www.googleapis.com/drive/v3/files', () => files([{ id: 'big', size: String(60 * 1024 * 1024) }])]]);
    await expect(new Google({ google_api_key: 'k' }, () => 0, none.request).pickVideo(new Set(), 'f')).rejects.toThrow(/No videos under 50MB/);
  });

  it('an empty folder is a clear error', async () => {
    const { request } = fake([['https://www.googleapis.com/drive/v3/files', () => files([])]]);
    await expect(new Google({ google_api_key: 'k' }, () => 0, request).pickImage(new Set(), 'f')).rejects.toThrow(/No files found/);
  });

  it('downloads a file, refusing more than 50 MB by header or while reading', async () => {
    const small = fake([['https://www.googleapis.com/drive/v3/files/a%2Fb?alt=media', () => new Response(new Uint8Array([1, 2, 3]))]]);
    expect([...await new Google({ google_api_key: 'k' }, Math.random, small.request).download('a/b')]).toEqual([1, 2, 3]);

    const announced = fake([['https://www.googleapis.com/', () => new Response('x', { headers: { 'content-length': String(MAX_DOWNLOAD_BYTES + 1) } })]]);
    await expect(new Google({ google_api_key: 'k' }, Math.random, announced.request).download('big')).rejects.toThrow(/larger than 50 MB/);

    // No content-length: the limit is applied while reading (a small limit keeps the test fast).
    const streamed = fake([['https://www.googleapis.com/', () => new Response(new Uint8Array(100))]]);
    await expect(new Google({ google_api_key: 'k' }, Math.random, streamed.request).download('big', 50)).rejects.toThrow(WorkflowError);
  });

  it('a failed Google request shows only the status', async () => {
    const { request } = fake([['https://www.googleapis.com/', () => new Response('private body', { status: 403 })]]);
    await expect(new Google({ google_api_key: 'k' }, Math.random, request).download('x')).rejects.toThrow(/^Google request failed \(403\)\.$/);
  });
});

describe('Forms', () => {
  const form = (title: string, items: object[]) => ({ info: { title }, items });
  const item = (title: string, id: string, image: unknown) => ({ title, questionItem: { image: { contentUri: image },
    question: { questionId: id, choiceQuestion: { options: [{ value: 'A' }, { value: 'B' }] } } } });

  it('keeps only choice questions that have a title and an image', () => {
    const questions = questionsWithImages(form('T', [item('Q1', 'q1', 'https://img/1'), item('', 'q2', 'https://img/2'),
      item('Q3', 'q3', '  '), item('Q4', 'q4', 5), { title: 'no question' }]));
    expect(questions).toEqual([{ question_id: 'q1', question: { text: 'Q1', image: 'https://img/1' }, answers: ['A', 'B'] }]);
  });

  it('picks a fresh question using the service account, and repeats when all were posted', async () => {
    const { calls, request } = fake([token as unknown as [string, () => Response],
      ['https://www.googleapis.com/drive/v3/files', () => Response.json({ files: [{ id: 'form1' }] })],
      ['https://forms.googleapis.com/v1/forms/form1', () => Response.json(form('Theory', [item('Q1', 'q1', 'https://img/1')]))]]);
    const google = new Google({ google_service_account_json: JSON.stringify(account), google_api_key: 'key' }, () => 0, request);
    const picked = await google.pickQuestion(new Set(), 'folder');
    expect(picked).toMatchObject({ form_title: 'Theory', form_id: 'form1', question_id: 'q1' });
    const formCall = calls.find(c => c.url.hostname === 'forms.googleapis.com')!;
    expect((formCall.options.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(formCall.url.searchParams.has('key')).toBe(false); // Forms never use the API key
    expect((await google.pickQuestion(new Set([questionKey(picked)]), 'folder')).question_id).toBe('q1');
  });

  it('fails clearly when no form has a usable question', async () => {
    const { request } = fake([token as unknown as [string, () => Response],
      ['https://www.googleapis.com/drive/v3/files', () => Response.json({ files: [{ id: 'form1' }] })],
      ['https://forms.googleapis.com/', () => Response.json(form('Empty', []))]]);
    const google = new Google({ google_service_account_json: JSON.stringify(account) }, () => 0, request);
    await expect(google.pickQuestion(new Set(), 'folder')).rejects.toThrow(/No question with an image found after checking 1 form/);
  });
});
