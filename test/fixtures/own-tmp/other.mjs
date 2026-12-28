// Used by TST-T3. The second test file of one run.
import { test } from 'node:test';
import { make, note, ours } from './note.mjs';
if (ours) test('one folder', () => { make(); note('other'); });
