import { describe, expect, it } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const deploy = path.join(root, 'deploy');
const read = (name: string) => fs.readFileSync(path.join(deploy, name), 'utf8');

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'alfred-deploy-'));
}

describe('deploy files', () => {
  it('has no runner timer files', () => {
    expect(fs.existsSync(path.join(deploy, 'alfred-runner.timer'))).toBe(false);
    expect(fs.existsSync(path.join(deploy, 'alfred-runner.service'))).toBe(false);
  });

  it('deploy holds only the service file and the nginx file', () => {
    expect(fs.readdirSync(deploy).sort()).toEqual(['alfred-web.service', 'nginx-alfstudio.conf']);
  });

  it('web service has real values and runs dist/server/index.js on 9470', () => {
    const text = read('alfred-web.service');
    expect(text).not.toContain('@');
    expect(text).toContain('User=george');
    expect(text).toContain('WorkingDirectory=/home/george/repositories/alfred_posts');
    expect(text).toContain('EnvironmentFile=/home/george/repositories/alfred_posts/secrets/studio.env');
    expect(text).toContain('STUDIO_PORT=9470');
    expect(text).toContain('STUDIO_STATE_DIR=/home/george/repositories/alfred_posts/data');
    expect(text).toContain('ExecStart=/usr/bin/node dist/server/index.js');
    expect(text).toContain('Restart=always');
  });

  it('every bare package imported under backend/src is in package.json dependencies', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const deps = new Set(Object.keys(pkg.dependencies ?? {}));
    const used = new Set<string>();
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (p.endsWith('.ts')) {
          const text = fs.readFileSync(p, 'utf8');
          for (const m of text.matchAll(/^\s*(?:import|export)\b[^'";]*?\bfrom\s+['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]/gm)) {
            const spec = m[1] ?? m[2] ?? m[3] ?? '.';
            if (spec.startsWith('.') || spec.startsWith('/') || spec.startsWith('node:')) continue;
            const parts = spec.split('/');
            used.add(spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0] ?? spec);
          }
        }
      }
    };
    walk(path.join(root, 'backend', 'src'));
    expect(used.has('undici')).toBe(true);
    expect([...used].filter((n) => !deps.has(n))).toEqual([]);
  });

  it('server build stops on type errors', () => {
    // The type check runs first and the && stops the build when it fails.
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    expect(pkg.scripts.build).toMatch(/^tsc -p backend && /);
    expect(fs.existsSync(path.join(root, 'backend', 'tsconfig.json'))).toBe(true);
  });

  it('the project root holds only the expected files, and TypeScript only lives in backend, frontend and shared', () => {
    const git = spawnSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' });
    if (git.status === 0) {
      const files = git.stdout.split('\n').filter((f) => f && fs.existsSync(path.join(root, f)));
      const rootFiles = files.filter((f) => !f.includes('/'));
      expect(rootFiles.sort()).toEqual(['.env.example', '.gitignore', 'README.md', 'package-lock.json', 'package.json',
        'tsconfig.json', 'vitest.config.js']);
      expect(files.filter((f) => /\.tsx?$/.test(f) && !/^(backend|frontend|shared)\//.test(f))).toEqual([]);
    }
    for (const name of ['prompts.json', 'caption_styles.json']) expect(fs.existsSync(path.join(root, 'config', name))).toBe(true);
  });

  it('nginx sends alfstudio.kour.me to 127.0.0.1:9470', () => {
    const text = read('nginx-alfstudio.conf');
    expect(text).toContain('server_name alfstudio.kour.me;');
    expect(text).toContain('listen 80;');
    expect(text).toMatch(/location \/ \{[^}]*proxy_pass http:\/\/127\.0\.0\.1:9470;/);
    for (const h of ['Host', 'X-Forwarded-For', 'X-Real-IP', 'X-Forwarded-Proto']) expect(text).toContain(h);
    expect(text).toContain('$http_x_forwarded_proto');
    expect(text).not.toMatch(/X-Forwarded-Proto\s+\$scheme/);
    expect(text).not.toMatch(/real_ip|\broot\b|try_files/);
  });

  it('has no secret values', () => {
    for (const name of fs.readdirSync(deploy)) {
      for (const line of read(name).split('\n')) {
        expect(line).not.toMatch(/(sk-[A-Za-z0-9]{10,}|EAA[A-Za-z0-9]{20,}|\d{8,}:[A-Za-z0-9_-]{30,})/);
      }
    }
  });

  it('gitignore lists the local folders', () => {
    const lines = fs.readFileSync(path.join(root, '.gitignore'), 'utf8').split('\n');
    for (const entry of ['secrets/', 'data/']) expect(lines).toContain(entry);
  });
});

describe('built server', () => {
  it('npm run build makes dist/server/index.js, and it starts and answers', async () => {
    const build = spawnSync('npm', ['run', 'build'], { cwd: root, encoding: 'utf8' });
    expect(build.status, build.stdout + build.stderr).toBe(0);
    const entry = path.join(root, 'dist', 'server', 'index.js');
    expect(fs.existsSync(entry)).toBe(true);

    const dir = tmp();
    const web = path.join(dir, 'web');
    fs.mkdirSync(web);
    fs.writeFileSync(path.join(web, 'index.html'), '<html></html>');
    const port = 20000 + Math.floor(Math.random() * 20000);
    const child = spawn('node', [entry], {
      cwd: root,
      env: {
        PATH: process.env.PATH ?? '',
        STUDIO_STATE_DIR: path.join(dir, 'state'),
        STUDIO_RUNNER: 'off',
        STUDIO_PORT: String(port),
        STUDIO_WEB_DIR: web,
        STUDIO_PASSWORD: 'x',
        SESSION_SECRET: 'y'.repeat(32),
      },
    });
    let log = '';
    child.stdout.on('data', (d) => (log += d));
    child.stderr.on('data', (d) => (log += d));
    try {
      let home: Response | undefined;
      for (let i = 0; i < 100 && !home; i++) {
        if (child.exitCode !== null) break;
        home = await fetch(`http://127.0.0.1:${port}/`).catch(() => undefined);
        if (!home) await new Promise((r) => setTimeout(r, 100));
      }
      expect(home?.status, log).toBe(200);
      const session = await fetch(`http://127.0.0.1:${port}/api/session`);
      expect(session.status).toBe(401);
    } finally {
      child.kill('SIGTERM');
      await new Promise((r) => (child.exitCode !== null ? r(null) : child.once('exit', r)));
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 120000);
});

describe('studio.env.example', () => {
  it('studio.env.example lists every secret name the server reads', () => {
    const names = new Set<string>(['GOOGLE_SERVICE_ACCOUNT_FILE']);
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (p.endsWith('.ts')) for (const m of fs.readFileSync(p, 'utf8').matchAll(/\b[A-Z][A-Z0-9_]*_KEY\b/g)) names.add(m[0]);
      }
    };
    walk(path.join(root, 'backend', 'src'));
    const listed = new Set(fs.readFileSync(path.join(root, 'docs', 'studio.env.example'), 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => l.split('=')[0]));
    expect(names.has('STUDIO_SETTINGS_KEY')).toBe(true);
    // SETTINGS_KEY is only the old fallback name; MIN_KEY is not a secret.
    expect([...names].filter((n) => !listed.has(n) && !['SETTINGS_KEY', 'MIN_KEY'].includes(n))).toEqual([]);
    expect(listed.has('SETTINGS_KEY')).toBe(false);
  });
});
