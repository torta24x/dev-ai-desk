// CRD-T7 [sev:medium] Dev Desk T-0324: the style rules that keep one title line, a head that covers nothing and a whole asks table.
// Owner words (2026-12-29, verbatim): "dev desk, board view, and more importantly the card view inside of it. This is too much of text. We need to make
// categories of text, what category each is, and that goes across all of them, and then the details should be very
// well laid out. As of now it's very confusing. The hierarchy in which we follow top to down has to be most important
// to least important. That is not how it is right now. You decide a solution and you implement a solution."
// A source match of public/board.css only: it cannot see another sheet win. The proof on a real page is e2e/card-view-page.mjs, steps 01, 04 and 05.
// CRD-T7 s1 no part of the drawer shrinks. s2 the title of a tile is one line. s3 the new rules use tokens only. s4 on a phone a press target is 44 px.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pub } from './helpers/crd-fixture.mjs';

const css = pub('board.css').replace(/\/\*[\s\S]*?\*\//g, ''); const plainCss = css.replace(/url\("[^"]*"\)/g, 'url(x)');
// [selector, body, media] of every rule, one level of @media deep
const RULES = []; { let media = ''; let depth = 0; for (const m of plainCss.matchAll(/([^{};]+)\{|([^{}]*)\}/g)) { if (m[1] !== undefined) { const s = m[1].trim(); if (s.startsWith('@')) { media = s; depth = 1; } else { RULES.push([s.replace(/\s+/g, ' '), null, media]); } } else if (RULES.length && RULES.at(-1)[1] === null) RULES.at(-1)[1] = m[2].trim(); else if (depth) { media = ''; depth = 0; } } }
const tight = (s) => s.replace(/\s*([>,:;])\s*/g, '$1'); const bodies = (pick, media = false) => RULES.filter(([s, , m]) => Boolean(m) === media && tight(s).split(',').some(pick)).map(([, b]) => tight(b)).join(';');

test('CRD-T7 s1 the head of the drawer and each section keep their height; the body scrolls', () => {
  assert.match(bodies((s) => s === '.panel>header.phead'), /(^|;)flex:none(;|$)/); assert.match(bodies((s) => s === '.panel>header.phead'), /min-height:auto/); assert.match(bodies((s) => s === '.panel>.pbody>*'), /(^|;)flex:none(;|$)/); assert.match(bodies((s) => /(^|[ >])\.pbody$/.test(s)), /overflow(-y)?:auto/);
});
test('CRD-T7 s2 the title of a tile is one line with an ellipsis, at the size of a row', () => {
  const b = bodies((s) => /\.ctitle$/.test(s)); assert.match(b, /white-space:nowrap/); assert.match(b, /text-overflow:ellipsis/); assert.match(b, /overflow:hidden/); assert.doesNotMatch(b, /line-clamp/); assert.ok(RULES.some(([s]) => /\.board \.card \.ctitle/.test(s)), 'stronger than the rule of ui.css');
  const shrink = (c) => Math.max(...[...bodies((s) => new RegExp(`\\.${c}$`).test(s)).matchAll(/(?:^|;)flex:\d+ (\d+)/g)].map((m) => Number(m[1]))); assert.ok(shrink('cauto') >= 10 * shrink('crun'), 'the reason of the auto-move gives way first'); assert.ok(shrink('crun') >= 10 * shrink('cstate'), 'then the word running'); assert.ok(shrink('cstate') > 0, 'the state last');
});
test('CRD-T7 s3 the new rules take colour, type and space from the tokens', () => {
  const NEW = /\.(cline|c1|c2|c3|cstate|cwho|cmark|crw|crn|cbranch|cat|cath|clamp|more|addrow|qstat)(?![\w-])/; const mine = RULES.filter(([s]) => NEW.test(s)); assert.ok(mine.length >= 12, `${mine.length} rules for the new parts`);
  for (const [s, b] of mine) { assert.doesNotMatch(b, /#[0-9a-f]{3,8}\b/i, `a hex colour in ${s}`); assert.doesNotMatch(b, /font(-size)?:[^;]*\b\d+(\.\d+)?px(?![^;]*var\(--fs)/, `a px size of type in ${s}`); assert.doesNotMatch(b, /\brgba?\(/, `a fixed colour in ${s}`); }
  for (const c of ['cstate', 'cwho', 'cmark', 'crw', 'cbranch', 'cath', 'clamp', 'more', 'addrow', 'qstat']) assert.ok(mine.some(([s]) => new RegExp(`\\.${c}(?![\\w-])`).test(s)), `no rule for .${c}`);
});
test('CRD-T7 s4 on a phone the state, Close, More and + are 44 px high', () => {
  const phone = RULES.filter(([, , m]) => /max-width:\s*640px/.test(m) && true); const tall = phone.filter(([, b]) => /min-height:\s*44px/.test(b)).map(([s]) => s).join(','); for (const c of ['pill', 'x', 'more', 'addrow']) assert.match(tall, new RegExp(`\\.${c}(?![\\w-])`), `.${c}`);
});
