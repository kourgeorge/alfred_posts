import { describe, expect, it } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const deploy = path.join(root, 'deploy');
const read = (name: string) => fs.readFileSync(path.join(deploy, name), 'utf8');
const codeLines = (text: string) => text.split('\n').filter((l) => l.trim() && !l.trim().startsWith('#'));

function runInstall(home: string, extra: Record<string, string> = {}, script = path.join(deploy, 'install.sh')) {
  const env = {
    PATH: process.env.PATH ?? '',
    HOME: home,
    ALFRED_USER: 'george',
    ALFRED_OUT_DIR: path.join(home, 'gen'),
    ALFRED_GATEWAY_IP: '192.168.1.50',
    ALFRED_STATE_DIR: path.join(home, 'alfred-state'),
    ALFRED_BACKUP_DIR: path.join(home, 'alfred-backups'),
    ALFRED_ENV_FILE: path.join(home, 'alfred-config', 'studio.env'),
    ...extra,
  };
  const result = spawnSync('bash', [script], { encoding: 'utf8', env });
  expect(result.status, result.stderr).toBe(0);
  return result.stdout;
}

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'alfred-deploy-'));
}

describe('deploy files', () => {
  it('has no runner timer files', () => {
    expect(fs.existsSync(path.join(deploy, 'alfred-runner.timer'))).toBe(false);
    expect(fs.existsSync(path.join(deploy, 'alfred-runner.service'))).toBe(false);
  });

  it('web service runs the TypeScript server with no Python', () => {
    const text = read('alfred-web.service');
    expect(text).toContain('EnvironmentFile=@ENV_FILE@');
    expect(text).toContain('ExecStart=/usr/bin/node dist/server/index.js');
    expect(text).not.toContain('STUDIO_PYTHON');
    expect(text).not.toMatch(/pyth\w+|venv|local\/server\.js/i);
  });

  it('deploy.sh builds the TypeScript server, with no Python, venv or local-config step', () => {
    const text = read('deploy.sh');
    const code = codeLines(text).map((l) => l.trim()).filter((l) => !l.startsWith('echo'));
    expect(code).toContain('npm ci && npm run build');
    expect(code.filter((l) => /pyth\w+|venv|\bpip\b|use-local-config/i.test(l))).toEqual([]);
    expect(code.filter((l) => l.includes('sudo'))).toEqual([]);
    expect(text).toContain('sudo systemctl restart alfred-web.service');
  });

  it('deploy.sh is fully read before it runs, so git pull cannot change it mid-run', () => {
    const code = codeLines(read('deploy.sh')).map((l) => l.trim());
    const pull = code.findIndex((l) => l.startsWith('git pull'));
    const open = code.findIndex((l) => /^(function\s+)?main\s*(\(\))?\s*\{$/.test(l));
    const call = code.findIndex((l) => /^main\b.*$/.test(l) && !l.endsWith('{'));
    expect(open).toBeGreaterThanOrEqual(0);
    expect(pull).toBeGreaterThan(open);
    expect(call).toBeGreaterThan(pull);
    // The call and "exit" must be on the same line, and nothing may follow,
    // so bash never reads another line from the replaced file.
    expect(code[call]).toMatch(/^main\b[^;]*;\s*exit$/);
    expect(code.slice(call + 1)).toEqual([]);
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

  it('nginx sends everything to 127.0.0.1:8787', () => {
    const text = read('nginx-alfred.conf');
    expect(text).toMatch(/location \/ \{[^}]*proxy_pass http:\/\/127\.0\.0\.1:8787;/);
    expect(text).toContain('X-Forwarded-For');
    expect(text).not.toMatch(/\broot\b|try_files/);
  });

  it('has no secret values', () => {
    for (const name of fs.readdirSync(deploy)) {
      read(name).split('\n').forEach((line, i) => {
        if (name === 'studio.env.example' && line.trim() && !line.startsWith('#')) {
          const [key, ...value] = line.split('=');
          expect(key).toMatch(/^[A-Z0-9_]+$/);
          expect(value.join('='), `${name}:${i + 1}`).toBe('');
        }
        expect(line).not.toMatch(/(sk-[A-Za-z0-9]{10,}|EAA[A-Za-z0-9]{20,}|\d{8,}:[A-Za-z0-9_-]{30,})/);
      });
    }
  });

  it('scripts parse', () => {
    for (const name of ['deploy.sh', 'backup.sh', 'install.sh']) {
      const r = spawnSync('bash', ['-n', path.join(deploy, name)], { encoding: 'utf8' });
      expect(r.status, r.stderr).toBe(0);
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

describe('install.sh', () => {
  it('keeps every path inside the code folder by default', () => {
    const dir = tmp();
    try {
      const app = path.join(dir, 'app');
      fs.cpSync(deploy, path.join(app, 'deploy'), { recursive: true });
      const home = path.join(dir, 'home');
      fs.mkdirSync(home);
      const r = spawnSync('bash', [path.join(app, 'deploy', 'install.sh')], {
        encoding: 'utf8',
        env: { PATH: process.env.PATH ?? '', HOME: home },
      });
      expect(r.status, r.stderr).toBe(0);
      const gen = path.join(app, 'secrets', 'generated');
      for (const name of ['alfred-web.service', 'alfred-backup.service']) {
        const text = fs.readFileSync(path.join(gen, name), 'utf8');
        for (const p of text.match(/(?<![\w.])\/(?:[\w.-]+\/)*[\w.-]+/g) ?? []) {
          if (p.startsWith('/usr/bin/') || p.startsWith('/bin/')) continue;
          expect(p.startsWith(app), `${name}: ${p} is outside the repo`).toBe(true);
        }
      }
      const web = fs.readFileSync(path.join(gen, 'alfred-web.service'), 'utf8');
      expect(web).toContain(`EnvironmentFile=${app}/secrets/studio.env`);
      expect(web).toContain(`STUDIO_STATE_DIR=${app}/data`);
      const nginx = fs.readFileSync(path.join(gen, 'nginx-alfred.conf'), 'utf8');
      expect(nginx).not.toContain('real_ip');
      expect(nginx).not.toContain('@');
      expect(fs.readdirSync(home)).toEqual([]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('nginx trusts only the gateway', () => {
    const home = tmp();
    try {
      runInstall(home);
      const nginx = fs.readFileSync(path.join(home, 'gen', 'nginx-alfred.conf'), 'utf8');
      expect(nginx).toContain('set_real_ip_from 192.168.1.50;');
      expect(nginx).toContain('real_ip_header X-Forwarded-For;');
      expect(nginx).toContain('real_ip_recursive on;');
      expect(nginx).not.toContain('@GATEWAY_IP@');
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
    }
  });

  it('fills in the paths', () => {
    const home = tmp();
    try {
      const out = runInstall(home, { ALFRED_APP_DIR: '/srv/app', ALFRED_USER: 'bob', ALFRED_LOCK_FILE: '/srv/x.lock' });
      const gen = path.join(home, 'gen');
      const web = fs.readFileSync(path.join(gen, 'alfred-web.service'), 'utf8');
      const backup = fs.readFileSync(path.join(gen, 'alfred-backup.service'), 'utf8');
      expect(web).toContain('User=bob');
      expect(web).toContain('WorkingDirectory=/srv/app');
      expect(web).toContain(`STUDIO_STATE_DIR=${home}/alfred-state`);
      expect(web).not.toContain('@');
      expect(backup).toContain('ExecStart=/srv/app/deploy/backup.sh');
      expect(backup).toContain(`BACKUP_DIR=${home}/alfred-backups`);
      expect(out).toContain('sudo systemctl daemon-reload');
      expect(fs.statSync(path.join(home, 'alfred-state')).isDirectory()).toBe(true);
      for (const name of fs.readdirSync(gen)) {
        expect(fs.readFileSync(path.join(gen, name), 'utf8')).not.toMatch(/(sk-[A-Za-z0-9]{10,}|EAA[A-Za-z0-9]{20,})/);
      }
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
    }
  });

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
    const listed = new Set(read('studio.env.example').split('\n').filter((l) => l.includes('=')).map((l) => l.split('=')[0]));
    expect(names.has('STUDIO_SETTINGS_KEY')).toBe(true);
    // SETTINGS_KEY is only the old fallback name; MIN_KEY is not a secret.
    expect([...names].filter((n) => !listed.has(n) && !['SETTINGS_KEY', 'MIN_KEY'].includes(n))).toEqual([]);
    expect(listed.has('SETTINGS_KEY')).toBe(false);
  });
});
