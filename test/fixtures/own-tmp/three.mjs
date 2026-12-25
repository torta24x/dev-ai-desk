// Used by TST-T3. A test file that makes 3 temp folders and removes none.
import { test } from 'node:test';
import { make, note, ours } from './note.mjs';
if (ours) test('three folders', () => { make(); make(); make(); note('three'); });
