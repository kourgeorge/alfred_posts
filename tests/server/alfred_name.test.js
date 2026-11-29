import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL(`../../web/${name}`, import.meta.url), 'utf8');

test('the name is spelled "Alfred Kour" in app.js and translations.js', () => {
  for (const file of ['app.js', 'translations.js']) {
    assert.doesNotMatch(read(file), /Alfred Kor(?!our)(?!u)/, `${file} has the old spelling`);
  }
  assert.match(read('translations.js'), /"Made for Alfred Kour": \[/);
});
