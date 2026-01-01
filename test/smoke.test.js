import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';
import { finish } from '../src/clock.js';

test('kiln time and published page', () => {
  assert.equal(finish('08:00', 270), '12:30');
  assert.equal(finish('23:58', 4), '00:02');
  assert.equal(finish('', 4), '—');
  const page = readFileSync('public/index.html', 'utf8');
  for (const [, path] of page.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const output = readFileSync(`public${path}`, 'utf8');
    assert.ok(output.length);
    if (path.endsWith('.js')) new Script(output);
  }
});
