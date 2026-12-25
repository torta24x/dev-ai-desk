// Used by TST-T3. A test that fails after it made a temp folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { make, note } from './note.mjs';
test('fails on purpose', () => { make(); note('fail'); assert.equal(1, 2); });
