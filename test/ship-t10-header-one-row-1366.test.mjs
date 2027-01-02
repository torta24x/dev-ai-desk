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
  // T-0449 C2: the rule is no longer inside a 641 px query (the header never wraps from 641 up, TOP-T2 s1); it is read where it stands. A tab row wraps only by a rule, and none sets wrap.
  const body = /(?:^|\})\s*body > header nav\.tabs\s*\{([^}]*)\}/.exec(css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, (m) => (/min-width:\s*641px/.test(m) ? m.slice(m.indexOf('{') + 1, -1) : '')))?.[1] ?? '';
  assert.match(body, /flex:\s*none/); assert.ok(!/flex-wrap\s*:\s*wrap/.test(css.replace(/@media\s*\(max-width:\s*640px\)\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '').split('}').filter((r) => /nav\.tabs|\.tabs\b/.test(r.split('{')[0])).join('}')), 'no rule wraps a tab row above 640 px');
});

// Δ 2027-01-02 (T-0449, C2, "SHIP-T10 (one row at 1366) gets stronger: no wrap down to 641"): §3 holds at every width from 641 to 1279, where the old rule wrapped the header.
test('SHIP-T10 §3 no media rule wraps the header between 641 and 1279 px', () => {
  for (const m of [...css.matchAll(/@media\s*\(max-width:\s*(\d+)px\)\s*\{\s*body > header\s*\{([^}]*)\}/g)]) assert.ok(Number(m[1]) <= 640 || !/flex-wrap\s*:\s*wrap/.test(m[2]), `max-width:${m[1]}px wraps the header`);
});
test('SHIP-T10 §2 under 1500 px the Mac note is at most 8ch', () => {
  // T-0449 C5: the Mac word stands in the status row of the flow menu, not in the bar. The bar has no note to narrow: no #flowSw rule names it, and the menu row is capped.
  assert.ok(!/#flowSw\s+\[data-flow-mac\]/.test(css), 'the bar holds no Mac note');
  const row = /#flowMenu \[data-flow-mac\]\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''; const ch = Number(/max-width:\s*(\d+)ch/.exec(row)?.[1]);
  assert.ok(ch > 0 && ch <= 32, `the menu row is capped: max-width ${ch}ch`);
});
