'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

test('standalone artifact retains every distributed runtime license', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const notice = html.match(
    /<pre\b[^>]*id="third-party-notices"[^>]*>([\s\S]*?)<\/pre>/,
  );
  assert.ok(notice, 'missing offline third-party notices');
  const text = notice[1]
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
  for (const file of [
    'web/vendor/ANIME-LICENSE.md',
    'web/vendor/MOTION-PRIMITIVES-LICENSE.txt',
    'web/vendor/KOKONUT-LICENSE.txt',
    'web/fonts/MANROPE-OFL.txt',
    'web/fonts/IBM-PLEX-OFL.txt',
  ]) {
    assert.ok(
      text.includes(fs.readFileSync(path.join(root, file), 'utf8').trim()),
      file + ' was omitted',
    );
  }
  assert.ok(!html.includes('__NOTICES__'), 'unreplaced build placeholder');
});
