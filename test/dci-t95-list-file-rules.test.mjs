// DCI-T95 [sev:low] Dev Desk T-0329: the rules of the page files of the CI tab, for the new one too: elements only through makeH, no timer of its own, text as text, short lines. It guards the source; DCI-T88 s6 shows the effect.
// Owner words: none (a rule of the desk since T-0112: a name from outside is never markup).
// s1 public/ci-list.js. s2 no CI page file makes markup or a new colour; the root adds no side padding and no width of its own (the gutters are of the page).
// Mutant: one innerHTML in ci-list.js -> s1 red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8'); const code = (s) => s.replace(/^\s*\/\/.*$/gm, '');
test('DCI-T95 s1 ci-list.js', () => { const s = read('ci-list.js'); assert.match(code(s), /export function createList\(/); assert.doesNotMatch(code(s), /createElement|setInterval|setTimeout|innerHTML|outerHTML|insertAdjacentHTML|document\.write|\bwindow\b|\bfetch\(/); for (const [i, l] of s.split('\n').entries()) assert.ok(l.length <= 200, `line ${i + 1}: ${l.length} characters`); });
test('DCI-T95 s2 the CI files', () => {
  for (const f of ['ci.js', 'ci-log.js']) assert.doesNotMatch(code(read(f)), /innerHTML|outerHTML|insertAdjacentHTML/, f); const css = read('ci.css').replace(/\/\*[\s\S]*?\*\//g, '').replace(/url\("[^"]*"\)/g, 'url()'); assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b(?![^{]*\{)|\brgba?\(|\bhsla?\(/i, 'colours come from the tokens'); const root = /(?:^|\n)\.ci\{([^}]*)\}/.exec(css)?.[1]; assert.ok(root !== undefined, 'the rule of .ci'); assert.doesNotMatch(root, /padding|max-width/);
});
