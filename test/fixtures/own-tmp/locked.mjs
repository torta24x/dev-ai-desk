// Used by TST-T3. A test that passes and leaves a folder nobody can remove.
import { test } from 'node:test';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { note, ours } from './note.mjs';
if (ours) test('leaves a locked folder', () => {
  const dir = join(tmpdir(), 'locked'); mkdirSync(dir); writeFileSync(join(dir, 'x'), 'x'); chmodSync(dir, 0o000); note('locked');
});
