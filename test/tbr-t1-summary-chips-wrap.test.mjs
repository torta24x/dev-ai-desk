// TBR-T1 [sev:high] Dev Desk T-0127: the summary chip row wraps at narrow widths, no inner scrollbar, need you stays last
// Owner words (T-0127, origin T-0122 final r3 S3, verbatim): "at 1280 the summary chips scroll inside their own scrollbar and the last visible one is cut; need you (the chip asking the owner to act) is the hidden one. Fix: move need you first and let the row wrap at narrow widths." Lead ruling F1=A: wrap only, 12-04 order kept (need you stays LAST).
// TBR-T1 §1 .ftsec .fwin wraps and never scrolls inside itself (red at ec795bb: nowrap + overflow-x:auto)
// TBR-T1 §2 guards: chips never shrink (flex:none), scrollbar-width:thin kept (FLW-T59), line 2 stays nowrap (FLW-T55)
// TBR-T1 §3 order guard (ruling F1=A): windowPoints still ends with need you
// Seams: text of public/flow.css; windowPoints() exported by public/flow.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { windowPoints } from '../public/flow.js';

const CSS = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'flow.css'), 'utf8');
const fwin = [...CSS.matchAll(/\.ftsec \.fwin\{([^}]*)\}/g)].map((m) => m[1]).join(';');

test('TBR-T1 §1 the chip row wraps and has no inner scroll', () => {
  assert.ok(fwin.length > 0, 'found .ftsec .fwin rules');
  assert.match(fwin, /flex-wrap:wrap/);
  assert.doesNotMatch(fwin, /flex-wrap:nowrap/);
  assert.doesNotMatch(fwin, /overflow-x:auto|overflow-x:scroll|overflow:auto/);
});

test('TBR-T1 §2 guards: chips never shrink, thin scrollbar kept, line 2 nowrap', () => {
  assert.match(CSS, /\.ftsec \.fwin > \*\{[^}]*flex:none/);
  assert.match(fwin, /scrollbar-width:thin/);
  assert.match(/\.ftline2\{[^}]*\}/.exec(CSS)?.[0] ?? '', /flex-wrap:nowrap/);
});

test('TBR-T1 §3 need you stays the last chip', () => {
  const ws = { chains: { total: 3, started: 2, done: 1, failed: 1, running: 1 }, models: [{ model: 'claude-opus-5-5', colour: 'green', count: 2 }], tasksDone: 4, failures: [] };
  const pts = windowPoints(ws, { active: 3, tokens: 1520000, needYou: 4 });
  assert.equal(pts.at(-1).k, 'need you');
});
