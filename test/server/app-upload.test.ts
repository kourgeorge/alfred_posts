// A full 2 MiB upload part: checked as text without decoding, stored byte for byte, and cheap.
// Port of tests/gateway-upload-cpu.test.js, using fastify.inject on a temporary copy of the sample folder.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { UPLOAD_CHUNK, base64Size } from '../../src/server/auth.js';
import { makeApp } from './app-helpers.js';

const uploadId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const partUrl = (n = 0) => `/api/uploads/${uploadId}/parts/${n}`;

describe('one upload part', () => {
  it('a full 2 MiB part is stored byte for byte, accepted again when identical, and read back', async () => {
    const { call, login, dir } = await makeApp();
    const token = await login();
    const bytes = randomBytes(UPLOAD_CHUNK);
    const content = bytes.toString('base64');
    const response = await call(partUrl(), { method: 'PUT', token, value: { content } });
    expect(response.statusCode).toBe(200);
    expect(response.json().size).toBe(UPLOAD_CHUNK);
    expect(fs.readFileSync(path.join(dir, 'uploads', uploadId, 'part-00.bin')).equals(bytes)).toBe(true);
    // Sending the same part again is accepted (the file already holds these bytes).
    expect((await call(partUrl(), { method: 'PUT', token, value: { content } })).statusCode).toBe(200);
    expect((await call(partUrl(), { method: 'GET', token })).json().content).toBe(content);
    // No session: nothing is written.
    expect((await call(partUrl(1), { method: 'PUT', value: { content } })).statusCode).toBe(401);
    expect(fs.existsSync(path.join(dir, 'uploads', uploadId, 'part-01.bin'))).toBe(false);
  });

  it('a part is checked without decoding it, and one part costs little time', async () => {
    const { call, login } = await makeApp();
    const token = await login();
    const text = JSON.stringify({ content: randomBytes(UPLOAD_CHUNK).toString('base64') });
    const started = performance.now();
    const response = await call(partUrl(2), { method: 'PUT', token, text });
    const elapsed = performance.now() - started;
    expect(response.statusCode).toBe(200);
    expect(elapsed).toBeLessThan(2000); // Generous: it only guards against something very slow.
  });

  it('the cheap base64 check accepts exactly what a base64 writer produces', async () => {
    for (const length of [1, 2, 3, 4, 5, 6, 100]) expect(base64Size(randomBytes(length).toString('base64'))).toBe(length);
    for (const invalid of ['', 'YQ', 'YQ=', 'Y===', 'YR==', 'YWJ=', 'YQ==YQ==', '=YQ=', 'YQ =', 'YQ\n==', '!bad', 'YW-_', 'é===', null, 12])
      expect(base64Size(invalid), String(invalid)).toBe(-1);
    const { call, login, dir } = await makeApp();
    const token = await login();
    for (const content of ['YR==', 'YQ=', 'YQ==YQ==', ' YQ=', 'YQ'])
      expect((await call(partUrl(), { method: 'PUT', token, value: { content } })).statusCode, content).toBe(400);
    const tooLarge = Buffer.alloc(UPLOAD_CHUNK + 3).toString('base64');
    const response = await call(partUrl(), { method: 'PUT', token, value: { content: tooLarge } });
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe('This upload part is invalid.');
    expect(fs.existsSync(path.join(dir, 'uploads'))).toBe(false);
  });
});
