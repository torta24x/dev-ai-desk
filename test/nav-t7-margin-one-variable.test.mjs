// NAV-T7 [sev:mid] Dev Desk T-0327, T-0336: one side margin for every view, from one variable; the split of the two cards is gone, also where a browser kept one.
// Owner words (2026-12-29, verbatim): "when we look at the whole view, there is almost zero margins on either side." and "they need to be half the current size."
// NAV-T7 s1 the margin is written once. s2 one rule names the eight views and the header, and no second margin stands inside one of them.
// NAV-T7 s3 the card at the side is not shown, and nothing reads the old split. s4 a kept split of 0.8 does nothing; the height edge of the cards stays.
// NAV-T7 s5 the width of a side tab at each window. The pixels on the screen: NAV-T9 08 and 11.
// Mutants: a second --page-x (s1); the old split line kept (s3); an off row that still counts as changed (s4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { deskPage, rest } from './fixtures/desk-windows.mjs';

const DIR = new URL('../public/', import.meta.url); const read = (f) => readFileSync(new URL(f, DIR), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''); const ui = () => read('ui.css');
// top level rules and the @media around them: [{ media, sel, body }]
function rules(css) { const out = []; const walk = (text, media) => { let i = 0; while (i < text.length) { const o = text.indexOf('{', i); if (o < 0) break; const head = text.slice(i, o).split(';').at(-1).trim(); let d = 1, j = o + 1; for (; d && j < text.length; j++) d += text[j] === '{' ? 1 : text[j] === '}' ? -1 : 0; const body = text.slice(o + 1, j - 1); if (/^@(media|container|supports)/.test(head)) walk(body, head); else out.push({ media, sel: head, body }); i = j; } }; walk(css, null); return out; }
const VIEWS = ['cards', 'usageMain', 'ciMain', 'systemMain', 'branchesMain', 'deployMain', 'promptMain', 'reportsMain'];

test('NAV-T7 s1 --page-x is written in one place, 24 px, and 12 px on a phone', () => {
  const at = []; for (const f of readdirSync(DIR).filter((x) => /\.(css|html|js)$/.test(x))) for (const m of read(f).matchAll(/--page-x\s*:\s*([^;}]+)/g)) at.push([f, m[1].trim()]); assert.deepEqual(at, [['ui.css', 'var(--sp-6)'], ['ui.css', 'var(--sp-3)']]);
  const [wide, phone] = rules(ui()).filter((r) => /--page-x\s*:/.test(r.body)); assert.deepEqual([wide.sel, wide.media], [':root', null]); assert.equal(phone.sel, ':root'); assert.match(phone.media, /^@media \(max-width:\s*640px\)$/); assert.match(read('theme.css'), /--sp-6:\s*24px/); assert.match(read('theme.css'), /--sp-3:\s*12px/);
});
test('NAV-T7 s2 one rule gives the eight views their sides, the header has the same; no view has a second margin inside', () => {
  const all = rules(ui()); const sides = all.filter((r) => /padding-inline\s*:\s*var\(--page-l\)\s+var\(--page-r\)/.test(r.body)); assert.equal(sides.length, 1, 'one rule'); assert.deepEqual([...sides[0].sel.matchAll(/#(\w+)/g)].map((m) => m[1]).sort(), [...VIEWS].sort()); assert.match(sides[0].sel, /^body\s*>/, 'an id and an element: heavier than a class of the view');
  const head = all.filter((r) => r.sel === 'body > header' && /padding-inline/.test(r.body)); assert.equal(head.length, 1); assert.match(head[0].body, /padding-inline:\s*var\(--page-x\)/); assert.ok(all.some((r) => /#usageMain\s*>?\s*\.usage$/.test(r.sel) && /padding-inline:\s*0/.test(r.body)), 'Trial usage has a box of its own inside');
  const marks = Object.fromEntries(['l', 'r'].map((k) => [k, all.find((r) => r.sel === `body[data-strip-${k}]`)?.body ?? ''])); for (const k of ['l', 'r']) assert.match(marks[k], new RegExp(`--page-${k}:\\s*calc\\(var\\(--page-x\\) \\+ var\\(--strip-w\\) \\+ var\\(--strip-gap\\)\\)`), `a side tab moves the ${k} side`);
  assert.ok(!/0 var\(--sp-6\)/.test(read('handover.css').split('\n').filter((l) => /^\.(hobar|hoalert|hobody|honow)/.test(l)).join('')), 'Handover reads the same variable');
});
test('NAV-T7 s3 the card at the side is not shown and the front one has the whole width', () => {
  const css = ui(); const all = rules(css); const of = (sel) => all.filter((r) => r.sel.split(',').some((s) => s.trim() === sel)).map((r) => r.body).join(';'); assert.match(of('.dual > .dcard.narrow'), /display:\s*none/); assert.match(of('.dual > .dcard:not(.narrow)'), /flex-basis:\s*100%/); for (const f of readdirSync(DIR).filter((x) => x.endsWith('.css'))) assert.ok(!/--pane-dual(?!-)|--pane-dual-narrow/.test(read(f)), `${f} still reads the split`);
});
test('NAV-T7 s4 a split kept in the browser or on the desk: no edge between the cards, no size, no mark; the height edge stays', async (t) => {
  for (const from of ['the desk', 'the browser']) { const p = deskPage({ saved: from === 'the desk' ? { desk: { dual: 0.8 } } : {} }); if (from === 'the browser') p.storage.setItem('desk-panes:desk', JSON.stringify({ dual: 0.8 })); const { el } = p; p.doc.body.append(el('div#cards.dual', { t: 44, w: 1920, h: 1036, H: 'dual-h' }, el('section.dcard[data-card=board]', { t: 52, w: 1500, h: 900 }), el('section.dcard.narrow[data-card=activity]', { l: 1520, t: 52, w: 380, h: 900 }))); await p.open(); t.after(p.close);
    assert.equal(p.doc.querySelectorAll('.pane-handle').filter((h) => h.dataset.pane === 'dual').length, 0, `${from}: an edge between the cards`); assert.equal(p.cssVar('dual') + p.cssVar('dual-narrow'), '', `${from}: the split is set`); assert.equal(p.panes.changed('page'), false, `${from}: Reset is lit`); assert.equal(p.handles('dual-h').length > 0, true, `${from}: the height edge`);
    await p.drag(p.edge('dual-h'), 0, -200); assert.equal(p.panes.changed('page'), true, 'a height the person set does light it'); await rest(450); assert.equal(p.posts().some((b) => 'dual' in (b.set ?? {}) && b.set.dual === null), false, 'the kept split is not deleted'); }
});
test('NAV-T7 s5 a side tab is 56 px at 1920 (113 before), 40 at 1366 (80 before), 32 on a phone', () => {
  const css = ui(); const m = /--strip-w:\s*clamp\(var\(--sp-8\),\s*([\d.]+)vw,\s*calc\(var\(--sp-8\) \* ([\d.]+)\)\)/.exec(css); assert.ok(m, '--strip-w is a share of the window between two bounds'); const w = (win) => Math.min(Math.max(32, (Number(m[1]) / 100) * win), 32 * Number(m[2])); assert.deepEqual([390, 1366, 1920, 2560].map((x) => Math.round(w(x))), [32, 40, 56, 56]);
  const tab = rules(css).filter((r) => r.sel === '.sidetab').map((r) => r.body).join(';'); assert.match(tab, /position:\s*fixed/); assert.match(tab, /width:\s*var\(--strip-w\)/); assert.match(tab, /var\(--head-h,\s*44px\)/); assert.match(rules(css).find((r) => r.sel === '#stripL')?.body ?? '', /left:\s*var\(--page-x\)/); assert.match(rules(css).find((r) => r.sel === '#stripR')?.body ?? '', /right:\s*var\(--page-x\)/);
});
