import test from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeAdbInputText,
  normalizeAdbAscii,
  computeScrollCoords,
  chunkPromptLines,
  parseLsOutput
} from '../server/adb/adbClient.js';

test('escapeAdbInputText replaces spaces and escapes shell metacharacters', () => {
  assert.equal(escapeAdbInputText('hello world'), 'hello%sworld');
  assert.equal(escapeAdbInputText('a&b(c)$1'), 'a\\&b\\(c\\)\\$1');
});

test('normalizeAdbAscii transliterates accents and typography into ADB-safe ASCII', () => {
  assert.equal(
    normalizeAdbAscii('Part 1/23 · Saloth Sâr (1925–1998) — “Hello”'),
    'Part 1/23 - Saloth Sar (1925-1998) - "Hello"'
  );
});

test('computeScrollCoords computes proper feed directions and clamps distance', () => {
  const down = computeScrollCoords({ width: 1000, height: 2000 }, 'down', 50);
  // Scroll down swipes finger upward (y1 > y2)
  assert.equal(down.x1, 500);
  assert.equal(down.x2, 500);
  assert.ok(down.y1 > down.y2);
  assert.equal(down.y1 - down.y2, 1000);

  const up = computeScrollCoords({ width: 1000, height: 2000 }, 'up', 50);
  assert.ok(up.y1 < up.y2);

  const clamped = computeScrollCoords({ width: 1000, height: 2000 }, 'down', 999);
  assert.equal(clamped.y1 - clamped.y2, 1600); // clamped to 80%
});

test('chunkPromptLines splits multi-line long prompts into bounded chunks', () => {
  const longLine = 'A'.repeat(150);
  const lines = chunkPromptLines(`${longLine}\nsecond line`, 72);
  assert.equal(lines.length, 2);
  assert.deepEqual(lines[0].map((c) => c.length), [72, 72, 6]);
  assert.deepEqual(lines[1], ['second line']);
});

test('parseLsOutput parses directories, files, and symlinks cleanly', () => {
  const sample = `total 12
drwxrwx--x 4 root sdcard_rw 4096 2026-12-07 10:15 Movies
-rw-rw---- 1 root sdcard_rw 20480 2026-12-07 10:20 story.mp4
lrwxrwxrwx 1 root root 11 2026-12-07 09:00 self -> /proc/self/fd`;
  const entries = parseLsOutput(sample, '/sdcard');
  assert.equal(entries.length, 3);
  assert.equal(entries[0].type, 'dir');
  assert.equal(entries[0].path, '/sdcard/Movies');
  const fileEntry = entries.find((e) => e.name === 'story.mp4');
  const linkEntry = entries.find((e) => e.name === 'self');
  assert.equal(fileEntry?.type, 'file');
  assert.equal(fileEntry?.size, 20480);
  assert.equal(linkEntry?.type, 'link');
  assert.equal(linkEntry?.linkTarget, '/proc/self/fd');
});
