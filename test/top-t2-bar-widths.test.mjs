// TOP-T2 [sev:high] Dev Desk T-0449 slice 1: the widths of the top bar, in public/ui.css and public/deploy.css (text of the rules; the real measure is e2e/top-bar.mjs).
// Owner words (2027-01-02, verbatim): "we can take the top bar and probably squeeze it a little bit".
// Contract C2: "bar = body > header, one line, 48 px or less from 641 px up; 2 rows, 96 px or less at 640 and under."
// Contract C2: "Remove `@media (max-width:1279px){body > header{flex-wrap:wrap}}`. Wrap only at 640 and under: row 1 = the Views strip with Trial usage, scrolling; row 2 = `.hright`. There every control is 44 px high and wide at least."
// Contract C2: "Never: a control cut by the window ... red words hidden." "`#count` refusal words and late words take the free room, ellipsis, full text in `title`".
// Contract C1: "ui.css "Header: one row": drop the `order` numbers that the DOM order now says; keep `[hidden]{display:none!important}`."
// Contract C3 Height: "deploy.css `#deployMain{height:calc(100vh - 58px)}` becomes a measured top as docs.js does".
// TOP-T2 s1 no wrap rule for the header between 641 and 1279. s2 wrap at 640 and under, 44 px targets there. s3 nothing hides .upd.late or #count; #count takes the free room.
// TOP-T2 s4 no order number left outside a media block on a header child; [hidden] kept. s5 the Deploy page has no fixed 58 px.
// Mutant: the 1279 wrap rule left in (s1 red).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { css, rules, read } from './helpers/top-html.mjs';

const UI = css('ui.css');
// every @media block of the text with its query: [query with no spaces, inner text]
function blocks(text) {
  const out = []; const re = /@media\s*([^{]*)\{/g; let m;
  while ((m = re.exec(text))) { let depth = 1, i = re.lastIndex; while (i < text.length && depth) { if (text[i] === '{') depth++; else if (text[i] === '}') depth--; i++; } out.push([m[1].replace(/\s/g, ''), text.slice(re.lastIndex, i - 1)]); re.lastIndex = i; }
  return out;
}
// does a media query reach a window of this width? Only max-width and min-width, px.
const reaches = (q, w) => { const mx = /max-width:(\d+)px/.exec(q), mn = /min-width:(\d+)px/.exec(q); if (!mx && !mn) return false; return (!mx || w <= Number(mx[1])) && (!mn || w >= Number(mn[1])); };
const headerWrap = (text) => rules(text).filter(([sel, body]) => /(^|,\s*)body > header\s*$/.test(sel.replace(/\s+/g, ' ').trim()) && /flex-wrap\s*:\s*wrap\b(?!-)/.test(body));

test('TOP-T2 s1 no media rule makes the header wrap at any width from 641 to 1279; the base rule stays nowrap', () => {
  for (const [q, inner] of blocks(UI)) for (const w of [641, 800, 1000, 1279]) if (reaches(q, w)) assert.equal(headerWrap(inner).length, 0, `@media ${q} wraps the header at ${w}`);
  const base = rules(UI.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')).find(([s]) => s === 'body > header');
  assert.ok(base, 'base rule of the header'); assert.match(base[1], /flex-wrap\s*:\s*nowrap/); assert.ok(!/@media\s*\(max-width:\s*1279px\)\s*\{\s*body > header\s*\{\s*flex-wrap/.test(read('ui.css')), 'the old one-line rule is gone');
});

test('TOP-T2 s2 at 640 px and under the header wraps in two rows and every control of the bar is 44 px high and wide at least', () => {
  // The builder writes the target as var(--touch) (theme.css); it is read to its px value, so the 44 px check keeps its strength.
  const touch = Number(/--touch\s*:\s*(\d+)px/.exec(read('theme.css'))?.[1]); assert.ok(touch >= 44, `--touch is ${touch} px`);
  const inner = blocks(UI).filter(([q]) => /^\(max-width:640px\)$/.test(q)).map(([, t]) => t.replace(/var\(--touch\)/g, `${touch}px`)).join('\n');
  assert.ok(headerWrap(inner).length >= 1, 'a max-width:640px rule wraps body > header');
  const r = rules(inner).filter(([s, b]) => /header/.test(s) && /(min-)?height\s*:\s*(44|var\(--ctl-touch\)|var\(--ctl\))/.test(b)); assert.ok(r.length >= 1, 'a header rule with a 44 px height at 640');
  const h = rules(inner).filter(([s]) => /header/.test(s)).map(([, b]) => b).join(';');
  assert.match(h, /(min-)?height\s*:\s*44px|--ctl\s*:\s*44px/, 'height 44');
  assert.match(h, /min-width\s*:\s*44px/, 'width 44 at least');
  assert.ok(/\.hright/.test(inner), 'row 2 is .hright');
  assert.ok(/nav\.tabs\[aria-label="Views"\]|\.tabs/.test(inner) && /overflow-x\s*:\s*(auto|scroll)/.test(UI), 'the Views strip scrolls sideways inside itself');
});

test('TOP-T2 s3 no rule hides .upd.late, #upd or #count; #count takes the free room with an ellipsis', () => {
  for (const [sel, body] of rules(UI)) if (/(\.upd\.late|#upd\b|#count\b|\.count\b)/.test(sel)) assert.ok(!/display\s*:\s*none|visibility\s*:\s*hidden/.test(body), `${sel} is hidden by {${body}}`);
  const c = rules(UI).filter(([s]) => /header[^,{]*#count/.test(s)).map(([, b]) => b).join(';');
  assert.match(c, /text-overflow\s*:\s*ellipsis/); assert.match(c, /min-width\s*:\s*0/); assert.match(c, /overflow\s*:\s*hidden/);
  assert.match(c, /flex\s*:\s*(1|0 1)/, '#count can grow into the free room (flex-grow 1) and shrink');
});

test('TOP-T2 s4 no order number on a header child outside a media block; [hidden] stays hidden', () => {
  const flat = UI.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  const left = rules(flat).filter(([s, b]) => /body > header/.test(s) && /(^|;)\s*order\s*:/.test(b)); assert.deepEqual(left.map((x) => x[0]), [], 'order numbers are replaced by the DOM order');
  assert.ok(/\[hidden\]\s*\{\s*display\s*:\s*none\s*!important/.test(UI.replace(/\s+/g, ' ')), '[hidden]{display:none!important} is kept');
  assert.ok(!/#layoutReset/.test(UI), 'no rule is left for the round arrow'); assert.ok(!/--flow-chip/.test(UI + read('flowswitch.css')), 'no --flow-chip sizing');
});

test('TOP-T2 s5 the Deploy page has no fixed 58 px under the header; it measures its top', () => {
  const d = read('deploy.css'); assert.ok(!/100vh\s*-\s*58px/.test(d), 'no calc(100vh - 58px)');
  const m = /#deployMain\s*\{([^}]*)\}/.exec(d)?.[1] ?? ''; assert.match(m, /height\s*:\s*calc\(100vh\s*-\s*var\(--[\w-]+/, 'height reads a measured top (a custom property)');
});
