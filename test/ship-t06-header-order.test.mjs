// SHIP-T06 [sev:med] Dev Desk ship 12-16: the T-0120 header flex order keeps the r14 right group on the right.
// Owner words (12-16): "Compplete all pending task for dev desk from the baord , quick , mass agents , ci and deploy".
// §1 T-0120 orders header children one by one; r14 (T-0135) wraps I am, New ticket, Sign out in .hright and adds the
//    #tabs CI row. Unordered (0) they jumped left of the views row and the spacer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'ui.css'), 'utf8');
const orderOf = (sel) => {
  const esc = sel.replace(/[.#]/g, (c) => `\\${c}`);
  const m = [...css.matchAll(new RegExp(`(?:^|[},])\\s*body > header ${esc}\\s*[,{][^}]*?order:\\s*(-?\\d+(?:\\.\\d+)?)`, 'gm'))];
  return m.length ? Number(m.at(-1)[1]) : 0;
};

test('SHIP-T06 §1 .hright sits after the spacer; #tabs sits with the views row', () => {
  assert.ok(orderOf('.hright') > orderOf('.spacer'), `.hright order ${orderOf('.hright')} > spacer ${orderOf('.spacer')}`);
  assert.equal(orderOf('#tabs'), orderOf('nav.tabs'));
});
