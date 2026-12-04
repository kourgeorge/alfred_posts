import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = join(__dirname, '..', 'web', 'styles');
const files = readdirSync(dir).filter((f) => f.endsWith('.css'));
const style = readFileSync(join(dir, 'style.css'), 'utf8');

function token(name: string): string {
  const m = style.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{3,6})\\s*;`));
  if (!m) throw new Error(`missing colour variable --${name}`);
  return m[1] ?? '';
}

function luminance(hex: string): number {
  let h = hex.slice(1);
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const [r = 0, g = 0, b = 0] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const hi = Math.max(luminance(a), luminance(b));
  const lo = Math.min(luminance(a), luminance(b));
  return (hi + 0.05) / (lo + 0.05);
}

describe('style tokens', () => {
  it('has no font-size under 12px', () => {
    const small: string[] = [];
    for (const f of files) {
      const css = readFileSync(join(dir, f), 'utf8');
      for (const m of css.matchAll(/font(?:-size)?:\s*(\d+(?:\.\d+)?)px/g)) {
        if (Number(m[1]) < 12) small.push(`${f}: ${m[0]}`);
      }
    }
    expect(small).toEqual([]);
  });

  it('font-size variables are all 12px or more', () => {
    const sizes = [...style.matchAll(/--fs-[a-z0-9]+:\s*(\d+)px/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThanOrEqual(4);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);
  });

  it('main text colours reach 4.5:1 on the page background', () => {
    const bg = token('cream');
    for (const name of ['text', 'ink', 'muted', 'ok', 'warn', 'danger', 'info']) {
      expect(contrast(token(name), bg), `--${name}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('is laid out over many lines, not one long line', () => {
    const longest = Math.max(...style.split('\n').map((l) => l.length));
    expect(longest).toBeLessThan(300);
  });
});
