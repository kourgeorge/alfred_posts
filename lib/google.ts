// Google Drive + Forms with plain fetch and an RS256 service-account token. Ported from server/drive.js.
// Forms needs the service account; Drive can also use GOOGLE_API_KEY for a public folder.
import { createSign } from 'node:crypto';
import type { Fetch } from './openai.ts';

const SCOPES = 'https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/forms.body.readonly';
export const MAX_VIDEO_SIZE_BYTES = 50 * 1024 * 1024;
export const MAX_DOWNLOAD_BYTES = 50 * 1024 * 1024;
const MAX_QUESTION_FORM_ATTEMPTS = 10;

export class WorkflowError extends Error {}

export interface GoogleConfig {
  google_service_account_json?: string | null;
  google_api_key?: string | null;
  drive_folder_id_image?: string | null;
  drive_folder_id_video?: string | null;
  drive_folder_id_questions?: string | null;
}
export interface DriveFile { id: string; name?: string; mimeType?: string; size?: string }
export interface Question {
  form_id?: string; question_id: string | null; question: { text: string; image: string }; answers: (string | null)[];
}
export type PickedQuestion = Question & { form_title: string };

const base64url = (data: Buffer | string) => Buffer.from(data).toString('base64url');

export class Google {
  private token: { value: string; expires: number } | null = null;
  private config: GoogleConfig;
  private random: () => number;
  private request: Fetch;

  constructor(config: GoogleConfig, random: () => number = Math.random, request: Fetch = fetch) {
    this.config = config;
    this.random = random;
    this.request = request;
  }

  account(): { client_email: string; private_key: string } | null {
    if (!this.config.google_service_account_json) return null;
    try { return JSON.parse(this.config.google_service_account_json); }
    catch { throw new WorkflowError('The Google service account JSON is invalid.'); }
  }

  async accessToken(): Promise<string> {
    if (this.token && this.token.expires > Date.now() + 60000) return this.token.value;
    const account = this.account();
    if (!account) throw new WorkflowError('Question posts need GOOGLE_SERVICE_ACCOUNT_JSON — the Forms API doesn\'t support GOOGLE_API_KEY auth.');
    const now = Math.floor(Date.now() / 1000);
    const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claims = base64url(JSON.stringify({ iss: account.client_email, scope: SCOPES,
      aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
    let signature: string;
    try { signature = base64url(createSign('RSA-SHA256').update(`${header}.${claims}`).sign(account.private_key)); }
    catch { throw new WorkflowError('The Google service account JSON is invalid.'); }
    const response = await this.request('https://oauth2.googleapis.com/token', { method: 'POST', signal: AbortSignal.timeout(30000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${header}.${claims}.${signature}` }) });
    if (!response.ok) throw new WorkflowError('Google sign-in failed. Check the service account in Settings.');
    const result = await response.json() as { access_token: string; expires_in?: number };
    this.token = { value: result.access_token, expires: Date.now() + (result.expires_in ?? 3600) * 1000 };
    return this.token.value;
  }

  /** Drive requests use the API key when one is set. Forms always use the service account. */
  async driveRequest(url: string | URL, { forms = false } = {}): Promise<Response> {
    const target = new URL(url);
    const headers: Record<string, string> = {};
    if (!forms && this.config.google_api_key) target.searchParams.set('key', this.config.google_api_key);
    else headers.Authorization = `Bearer ${await this.accessToken()}`;
    const response = await this.request(target, { headers, signal: AbortSignal.timeout(300000) });
    if (!response.ok) {
      await response.body?.cancel();
      throw new WorkflowError(`Google request failed (${response.status}).`);
    }
    return response;
  }

  async listFiles(folderId: string, mimeClause: string, extraFields = ''): Promise<DriveFile[]> {
    const fields = `nextPageToken, files(id, name, mimeType${extraFields})`;
    const q = `'${folderId}' in parents and ${mimeClause} and trashed = false`;
    const files: DriveFile[] = [];
    let pageToken: string | undefined;
    do {
      const url = new URL('https://www.googleapis.com/drive/v3/files');
      url.searchParams.set('q', q);
      url.searchParams.set('fields', fields);
      if (pageToken) url.searchParams.set('pageToken', pageToken);
      const page = await (await this.driveRequest(url)).json() as { files?: DriveFile[]; nextPageToken?: string };
      files.push(...(page.files ?? []));
      pageToken = page.nextPageToken;
    } while (pageToken);
    if (!files.length) throw new WorkflowError(`No files found in Drive folder ${folderId}. `
      + 'Check the folder ID and, if using a service account, that the folder is shared with it.');
    return files;
  }

  /** The file's bytes. Refuses anything over 50 MB, by the announced size and while reading. */
  async download(fileId: string, limit = MAX_DOWNLOAD_BYTES): Promise<Uint8Array> {
    const tooBig = new WorkflowError(`The Drive file is larger than ${limit / 1024 / 1024} MB.`);
    const response = await this.driveRequest(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`);
    if (Number(response.headers.get('content-length') ?? 0) > limit) { await response.body?.cancel(); throw tooBig; }
    const reader = response.body?.getReader();
    if (!reader) return new Uint8Array();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw tooBig; }
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  }

  async form(formId: string): Promise<GoogleForm> {
    return (await this.driveRequest(`https://forms.googleapis.com/v1/forms/${encodeURIComponent(formId)}`, { forms: true })).json() as Promise<GoogleForm>;
  }

  private choice<T>(items: T[]): T { return items[Math.floor(this.random() * items.length)] as T; }

  /** folderId: the chosen source's Drive folder; empty means the old setting in config. */
  async pickImage(postedIds: Set<string>, folderId: string | null = null): Promise<DriveFile> {
    const files = await this.listFiles(folderId || this.config.drive_folder_id_image || '', "mimeType contains 'image/'");
    return this.choice(unposted(files, postedIds));
  }

  async pickVideo(postedIds: Set<string>, folderId: string | null = null): Promise<DriveFile> {
    const folder = folderId || this.config.drive_folder_id_video || '';
    const files = await this.listFiles(folder, "mimeType contains 'video/'", ', size');
    const small = files.filter(f => Number(f.size ?? 0) < MAX_VIDEO_SIZE_BYTES);
    if (!small.length) throw new WorkflowError(`No videos under ${MAX_VIDEO_SIZE_BYTES / 1024 / 1024}MB found in Drive folder ${folder}.`);
    return this.choice(unposted(small, postedIds));
  }

  async pickQuestion(postedIds: Set<string>, folderId: string | null = null): Promise<PickedQuestion> {
    const folder = folderId || this.config.drive_folder_id_questions || '';
    const forms = await this.listFiles(folder, "mimeType = 'application/vnd.google-apps.form'");
    const tried = new Set<string>();
    let fallback: PickedQuestion | null = null;
    const attempts = Math.min(MAX_QUESTION_FORM_ATTEMPTS, forms.length);
    for (let i = 0; i < attempts; i++) {
      const file = this.choice(forms.filter(f => !tried.has(f.id)));
      tried.add(file.id);
      const form = await this.form(file.id);
      const title = form.info?.title ?? 'Untitled Form';
      const questions = questionsWithImages(form);
      if (!questions.length) continue;
      for (const question of questions) question.form_id = file.id;
      const fresh = questions.filter(q => !postedIds.has(questionKey(q)));
      if (fresh.length) return { form_title: title, ...this.choice(fresh) };
      fallback ??= { form_title: title, ...this.choice(questions) };
    }
    if (fallback) return fallback;
    throw new WorkflowError(`No question with an image found after checking ${tried.size} form(s) in Drive folder ${folder}.`);
  }
}

export interface GoogleForm {
  info?: { title?: string };
  items?: { title?: string; questionItem?: {
    image?: { contentUri?: unknown };
    question?: { questionId?: string; choiceQuestion?: { options?: { value?: string }[] } };
  } }[];
}

/** Prefer files not yet posted; once everything in the pool has been used, allow repeats again. */
function unposted(files: DriveFile[], postedIds: Set<string>): DriveFile[] {
  const fresh = files.filter(f => !postedIds.has(f.id));
  return fresh.length ? fresh : files;
}

/** Keep only choice-question items that have both a title and a non-empty image. */
export function questionsWithImages(form: GoogleForm): Question[] {
  const questions: Question[] = [];
  for (const item of form.items ?? []) {
    const questionItem = item.questionItem ?? {};
    const question = questionItem.question;
    const imageUri = questionItem.image?.contentUri;
    if (!question || !item.title || typeof imageUri !== 'string' || !imageUri.trim()) continue;
    const options = question.choiceQuestion?.options ?? [];
    questions.push({ question_id: question.questionId ?? null, question: { text: item.title, image: imageUri },
      answers: options.map(option => option.value ?? null) });
  }
  return questions;
}

export const questionKey = (question: Question): string => `${question.form_id}:${question.question_id}`;
