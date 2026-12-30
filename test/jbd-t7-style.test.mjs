// JBD-T7 [sev:medium] Dev Desk T-0396: the style rules of the roomy card: all under one scope, tokens only, one column width, a head and a stop that stay.
// Owner words (2026-12-30, verbatim): "For the board, let's take more inspiration from Jira. Right now it is compact, but it is too compact to understand what is happening. So let's take inspiration from design perspective, feature perspective from Jira board and implement it here. When moving a board or task, author should have the animation, should have the details in the card, the way Jira shows it, or have the configuration for it. Don't make it too complicated. Make it slightly more spacious, isolated, so that things are readable. They are not crammed into each other."
// A source match of public/board.css only: it cannot see another sheet win. The proof on a real page is e2e/board-like-jira.mjs.
// JBD-T7 s1 no new selector ends in .ctitle (CRD-T7 s2 reads those) and none starts with a bare .card. s2 every new look rule stands under the Comfortable scope, but the 4 shared ones and the bar.
// JBD-T7 s3 blocked, you, droppable, over and nodrop are written again inside that scope (ui.css wins at equal strength). s4 one --board-col with a clamp; the tracks read --board-cols.
// JBD-T7 s5 a sticky head, a stop in the flow that is sticky under it; Compact gets neither. s6 tokens only. s7 the card box. s8 the title clamp, the phone bar.
// Planted fault: a raw 12px gap in a new rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pub, ROOT, rulesOf, tight } from './helpers/jbd-kit.mjs';

const head = rulesOf(pub('board.css'));
const baseCss = (() => { if (process.env.JBD_BASE_CSS) return readFileSync(process.env.JBD_BASE_CSS, 'utf8'); try { return execFileSync('git', ['-C', ROOT, 'show', '9799140:public/board.css'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return process.env.JBD_BASE === '1' ? pub('board.css') : null; } })();
assert.ok(baseCss !== null, 'cannot read the base of this ticket, 9799140: public/board.css');
const baseKeys = new Map(); for (const [s, b, m] of rulesOf(baseCss)) { const k = `${m}|${s}|${b}`; baseKeys.set(k, (baseKeys.get(k) ?? 0) + 1); }
const fresh = head.filter(([s, b, m]) => !/^@keyframes/.test(m)).filter(([s, b, m]) => { const k = `${m}|${s}|${b}`; const n = baseKeys.get(k) ?? 0; if (n) { baseKeys.set(k, n - 1); return false; } return true; });
const SCOPE = /\.board\[data-density=["']?comfortable["']?\]/; const BOARD = /\.board\[data-density=["']?comfortable["']?\]$/;
const parts = (s) => { const out = []; let depth = 0, at = 0; for (let i = 0; i < s.length; i++) { if (s[i] === '(' || s[i] === '[') depth++; else if (s[i] === ')' || s[i] === ']') depth--; else if (s[i] === ',' && !depth) { out.push(s.slice(at, i).trim()); at = i + 1; } } out.push(s.slice(at).trim()); return out; };
const SHARED = [/^\.board \.card\.(lift|dragging|sent)\b/, /^\.board \.col\.over\b/];          // the 4 of R10
const BAR = /(^|[ >.#])(bbar|fieldsBtn|densSeg|fmenu|menu|jmenu|jbar)\b|#fieldsBtn|#densSeg|^\.dbody ?> ?\.filters/;   // the bar and the menu are not part of a card
const inScope = ([s]) => parts(s).every((p) => SCOPE.test(p));
const bodyOf = (pick) => fresh.filter(([s]) => parts(s).some(pick)).map(([, b]) => tight(b)).join(';');
const isBar = ([s]) => parts(s).every((p) => BAR.test(p) || SHARED.some((r) => r.test(p)));

test('JBD-T7 s1 no new selector ends in .ctitle, none starts with a bare .card; the block is there', () => {
  assert.ok(fresh.length >= 20, `${fresh.length} new rules`);
  assert.deepEqual(fresh.filter(([s]) => parts(s).some((p) => /\.ctitle$/.test(p))).map(([s]) => s), [], 'CRD-T7 s2 reads each rule that ends in .ctitle and refuses line-clamp');
  assert.deepEqual(fresh.filter(([s]) => parts(s).some((p) => /^\.card\b/.test(p))).map(([s]) => s), [], 'a bare .card would reach Accounts too');
});
test('JBD-T7 s2 every new look rule is under the Comfortable scope, but the four shared ones and the bar and its menu', () => {
  const loose = fresh.filter((r) => !inScope(r) && !isBar(r)).map(([s, , m]) => `${m} ${s}`.trim()); assert.deepEqual(loose, [], 'rules outside the scope: they would change Compact');
  const shared = fresh.filter(([s]) => parts(s).some((p) => SHARED.some((r) => r.test(p)))); assert.ok(shared.length >= 3, 'the lift, dragging, sent and over rules apply to both densities');
  assert.ok(fresh.some(([s, b]) => /#boardMain:has\(> ?\.board\[data-density=["']?comfortable["']?\]\)/.test(s) && /overflow:\s*visible/.test(b)), 'the scroller change is under the scope too');
});
test('JBD-T7 s3 blocked, you, droppable, over and nodrop are written again inside the scope', () => {
  for (const c of ['blocked', 'you', 'droppable', 'over', 'nodrop']) assert.ok(fresh.filter(inScope).some(([s]) => new RegExp(`\\.${c}(?![\\w-])`).test(s)), `no rule for .${c} in the Comfortable scope`);
  assert.ok(fresh.filter(inScope).some(([s, b]) => /\.card\.blocked/.test(s) && /(border|box-shadow)/.test(b)), 'a red edge on a blocked card'); assert.ok(fresh.filter(inScope).some(([s, b]) => /\.card\.you/.test(s) && /(border|box-shadow)/.test(b)), 'an amber edge on a waiting card');
});
test('JBD-T7 s4 one --board-col with a clamp and a floor and a ceiling; the tracks read --board-cols; the column keeps a 1 px border', () => {
  const css = pub('board.css').replace(/\/\*[\s\S]*?\*\//g, ''); const decl = [...css.matchAll(/--board-col\s*:\s*([^;]+);/g)].map((m) => tight(m[1])); assert.equal(decl.length, 1, 'declared once'); assert.equal(decl[0], tight('clamp(calc(var(--sp-8) * 5.5), 11.5vw, calc(var(--sp-8) * 9))'));
  const tracks = fresh.filter(inScope).filter(([s]) => BOARD.test(parts(s)[0].trim())); assert.ok(tracks.some(([, b]) => tight(b).includes(tight('grid-template-columns:var(--board-cols, repeat(7, minmax(var(--board-col), 1fr)))'))), 'the tracks: dragged widths still go on'); assert.ok(tracks.some(([, b]) => /min-width:\s*0/.test(b)), '.board min-width 0');
  const col = bodyOf((p) => SCOPE.test(p) && /\.col$/.test(p)); assert.match(col, /border:1px solid/, 'the column box has a 1 px border always');
});
test('JBD-T7 s5 the head and the stop: sticky and opaque in Comfortable only; the stop stands in the flow', () => {
  const h2 = bodyOf((p) => SCOPE.test(p) && /\bh2$/.test(p)); assert.match(h2, /position:sticky/); assert.match(h2, /top:(0|var\(--board-stick,\s*0(px)?\))/); assert.match(h2, /z-index:1(;|$)/); assert.match(h2, /order:-2/); assert.match(h2, /background:/, 'opaque');
  const stop = bodyOf((p) => SCOPE.test(p) && /\.stop$/.test(p)); assert.match(stop, /order:-1/); assert.match(stop, /position:sticky/); assert.doesNotMatch(stop, /position:absolute/); assert.match(stop, /background:/, 'opaque');
  assert.deepEqual(fresh.filter(([s, b]) => !inScope([s]) && /position:\s*sticky/.test(b)).map(([s]) => s).filter((s) => !BAR.test(s)), [], 'Compact gets no sticky head and no new stop place');
});
test('JBD-T7 s6 the new rules take type, space and colour from the tokens: no hex, no rgb, no raw font size, no raw gap', () => {
  assert.ok(fresh.length >= 20); const bad = [];
  for (const [s, b, m] of fresh) { const icon = /::(before|after)/.test(s); const w = `${m} ${s}`.trim(); if (/#[0-9a-f]{3,8}\b/i.test(b.replace(/url\([^)]*\)/g, ''))) bad.push(`${w}: a hex colour`); if (/\brgba?\(|\bhsla?\(/.test(b)) bad.push(`${w}: a fixed colour`); if (/font(-size)?:[^;]*\b\d+(\.\d+)?(px|rem|em)\b(?![^;]*var\(--fs)/.test(b)) bad.push(`${w}: a raw type size`);
    for (const m2 of b.matchAll(/(?:^|;)\s*((?:row-|column-)?gap|padding(?:-\w+)?|margin(?:-\w+)?)\s*:\s*([^;]+)/g)) if (!icon && /(?<![\w.-])(?!0px|1px|44px)\d*\.?\d+px/.test(m2[2].replace(/var\([^)]*\)/g, '').replace(/calc\([^)]*\)/g, (x) => x))) bad.push(`${w}: raw px in ${m2[1]}: ${m2[2].trim()}`); }
  assert.deepEqual(bad, []);
});
test('JBD-T7 s7 the card is its own box: 1 px border, the radius, a soft shadow, padding and a gap from the tokens', () => {
  const card = bodyOf((p) => SCOPE.test(p) && /\.card$/.test(p)); assert.match(card, /border:1px solid/); assert.match(card, /border-radius:var\(--radius/); assert.match(card, /box-shadow:var\(--elev-1\)/); assert.match(card, /padding:var\(--sp-3\)/); assert.match(card, /background:/);
  const col = bodyOf((p) => SCOPE.test(p) && /\.col$/.test(p)); assert.match(col, /gap:var\(--sp-3\)/, '12 px from card to card'); assert.match(col, /background:var\(--surface-2\)/); assert.match(col, /border-radius:var\(--radius-lg\)/);
  assert.match(bodyOf((p) => BOARD.test(p)), /gap:var\(--sp-3\)/, '12 px from column to column');
});
test('JBD-T7 s8 the title is clamped to 2 lines on .jtitle, a blocker to 3, and on a phone the bar and the menu rows are 44 px', () => {
  const t = bodyOf((p) => /\.jtitle$/.test(p)); assert.match(t, /-webkit-line-clamp:2/); assert.match(t, /overflow:hidden/); assert.ok(fresh.some(([, b]) => /-webkit-line-clamp:3/.test(b)), 'the blocked words end after 3 lines');
  const phone = fresh.filter(([, , m]) => /max-width:\s*640px/.test(m)); const tall = phone.filter(([, b]) => /min-height:\s*44px|height:\s*44px/.test(b)).map(([s]) => s).join(','); assert.match(tall, /fieldsBtn|densSeg|bbar/, 'the bar buttons'); assert.match(tall, /menu|role/i, 'the menu rows'); assert.ok(phone.some(([s, b]) => /\.dbody ?> ?\.filters/.test(s) && /top:/.test(b)), 'the filters sheet starts under a 44 px bar');
});
