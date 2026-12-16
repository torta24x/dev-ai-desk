// SHIP-T10 [sev:med] Dev Desk ship 12-16: the one tab bar header stays one row at 1366 (T-0120 F8, e2e DSK-E16).
// Owner words (T-0120): "one tab bar". Lead ruling 12-16: "E16 at 1366 shows a one-row header".
// §1 Measured at 1366 (scratch probe): the views row shrank and wrapped Accounts to a 2nd line, header 67 px.
//    With the row kept whole (flex none, from 641 px up) the header is 44 px; phones keep the r14 wrap (DCI-T19).
// §2 Under 1500 px the Mac note in the flow switch ellipsizes at 8ch, so the CI tab (when on) still fits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'ui.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const media = (q) => [...css.matchAll(/@media\s*\(([^)]*)\)\s*\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/g)].filter((m) => m[1].replace(/\s/g, '') === q).map((m) => m[2]).join('');

test('SHIP-T10 §1 from 641 px up the views row never shrinks or wraps', () => {
  const body = /body > header nav\.tabs\s*\{([^}]*)\}/.exec(media('min-width:641px'))?.[1] ?? '';
  assert.match(body, /flex:\s*none/); assert.match(body, /flex-wrap:\s*nowrap/);
});

test('SHIP-T10 §2 under 1500 px the Mac note is at most 8ch', () => {
  const body = /#flowSw \[data-flow-mac\]\s*\{([^}]*)\}/.exec(media('max-width:1499px'))?.[1] ?? '';
  const ch = Number(/max-width:\s*(\d+)ch/.exec(body)?.[1]);
  assert.ok(ch > 0 && ch <= 8, `max-width ${ch}ch`);
});
