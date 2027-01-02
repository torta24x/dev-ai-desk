// TOP-T14 [sev:medium] Dev Desk T-0449: on a wide window the row of the Docs page stands in the Ship strip, but only while no warning bar of My time is open between them.
// Owner words (2026-12-12): "the 70% is where the person should be working". Review 2027-01-03: with a warning open the Docs row lay on the warnings; a press on "close" hit a chip.
// s1 each rule of the block asks for the closed warning bar, and the page has the three in that order. Mutant: #mtBar[hidden] taken out of one rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const text = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
test('TOP-T14 s1 the Docs page moves up only when the warning bar is closed', () => {
  const css = text('docs.css'), lines = css.split('\n').filter((l) => l.includes('#shipStrip')).flatMap((l) => l.slice(0, l.indexOf('{')).split(',')); assert.ok(lines.length >= 4);
  for (const sel of lines) assert.match(sel.trim(), /^#shipStrip:not\(\[hidden\]\) ~ #mtBar\[hidden\] ~ #docsMain/, sel);
  const html = text('index.html'), at = ['shipStrip', 'mtBar', 'docsMain'].map((id) => html.indexOf(`id="${id}"`)); assert.ok(at.every((x) => x > 0)); assert.deepEqual([...at].sort((a, b) => a - b), at);
});
