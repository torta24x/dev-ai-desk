// SHIP-T06 [sev:med] Dev Desk ship 12-16: the T-0120 header flex order keeps the r14 right group on the right.
// Owner words (12-16): "Compplete all pending task for dev desk from the baord , quick , mass agents , ci and deploy".
// §1 T-0120 orders header children one by one; r14 (T-0135) wraps I am, New ticket, Sign out in .hright and adds the
//    #tabs CI row. Unordered (0) they jumped left of the views row and the spacer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Δ 2027-01-02 (T-0449, C1): "ui.css "Header: one row": drop the `order` numbers that the DOM order now says". The question stays (does .hright sit after the spacer, on the right); the answer is now the DOM order of index.html, not two numbers.
const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'index.html'), 'utf8');
const head = /<header>([\s\S]*?)<\/header>/.exec(html)?.[1] ?? '';

test('SHIP-T06 §1 .hright sits after the spacer, and the spacer after the views row', () => {
  const sp = head.indexOf('class="spacer"'), hr = head.indexOf('class="hright"'), views = head.indexOf('aria-label="Views"');
  assert.ok(views >= 0 && views < sp && sp < hr, `views ${views} < spacer ${sp} < hright ${hr}`);
  // Δ 2026-12-16: the #tabs CI row is gone (one tab bar, SHIP-T09)
});
