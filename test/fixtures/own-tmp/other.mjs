// Used by TST-T3. The second test file of one run.
import { test } from 'node:test';
import { make, note } from './note.mjs';
test('one folder', () => { make(); note('other'); });
