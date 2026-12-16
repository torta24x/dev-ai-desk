// SHIP-T02 [sev:med] Dev Desk ship 12-16: the T-0040 export status line cancels the .act gap that is live after the merge.
// Owner words (12-16): "Compplete all pending task for dev desk from the baord , quick , mass agents , ci and deploy".
// §1 T-0120 ui-views.css (loaded after flow.css) sets the .act gap; #fexp-status must cancel that gap, not an older one,
//    or a written status line moves .fstage (EXP-T10p-geo checks flow.css only).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'ui-views.css'), 'utf8');
const body = (sel) => [...css.matchAll(new RegExp(`(?:^|[}\\s])${sel.replace(/\./g, '\\.')}\\{([^}]*)\\}`, 'gm'))].map((m) => m[1]).join(';');

test('SHIP-T02 §1 ui-views.css .fexpmsg margin-bottom is minus the ui-views .act gap', () => {
  const gap = /(?:^|;)\s*gap:([^;]+)/.exec(body('.act'))?.[1]?.trim();
  assert.ok(gap, 'ui-views .act has a gap');
  const mb = /(?:^|;)\s*margin-bottom:([^;]+)/.exec(body('.act .fexpmsg'))?.[1]?.trim();
  assert.equal(mb, `calc(-1 * ${gap})`);
});
