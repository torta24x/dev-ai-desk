// BRN-T25 [sev:high] Dev Desk T-0208: every branch name is whole, everywhere (public/branch-dial.js, branch-detail.js, branches.js).
// Owner words (2026-12-22 12:40, verbatim): "brnach name need full"
// BRN-T25 s1 the whole name is on the dial, the pale part and the strong part; no ellipsis, no cut width.
// BRN-T25 s2 one line when there is room, else two or three (five with the word beside it), broken only after "/", "-" or "_"; never under 11 px.
// BRN-T25 s3 names never overlap and stay on the drawing at 5, 28, 43 and 90 branches and three widths; the circle gives way, down to R 240.
// BRN-T25 s4 the alarm word, the date and the camera sign are never dropped.
// BRN-T25 s5 the card and the left window have the whole name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crowd, drawn, edges, nameBoxes, VIEW, H, NOW } from './brn-round.mjs';
import { makeDocument } from './fake-dom.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'); const css = (f) => readFileSync(join(ROOT, `public/${f}.css`), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''); const D = await import('../public/branch-dial.js'); const SIZES = [5, 28, 43, 90]; const WIDE = [1888, 1355, 887];
const rulesOf = (sheet, re) => [...css(sheet).matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => re.test(m[1])).map((m) => m[2]).join(';');

test('BRN-T25 s1 each name on the dial is the whole branch name', () => { for (const n of SIZES) for (const width of WIDE) { const rows = crowd(n); const box = drawn(rows, { width }); for (const r of rows) { const b = box.querySelectorAll('[data-row]').find((x) => x.dataset.row === r.id); const shown = b.querySelector('.brname').textContent.replace(/[\s\u200b]+/g, ''); assert.equal(shown, r.branch, `${n} at ${width}`); assert.doesNotMatch(b.textContent, /\u2026|\.\.\./); } } });
test('BRN-T25 s1 no style cuts a name: no ellipsis, no hidden pale part', () => { const s = rulesOf('branch-dial', /\.brname|\.brpre|\.brbranch/); assert.ok(s); assert.doesNotMatch(s, /text-overflow|display:\s*none|line-clamp/); assert.doesNotMatch(rulesOf('branch-dial', /\.brname/), /overflow:\s*hidden/); assert.doesNotMatch(rulesOf('branch-detail', /\.bdtitle/), /text-overflow|line-clamp/); });
test('BRN-T25 s1 type and date are the pale part, the rest is strong; a plain name is all strong', () => {
  const pale = (branch) => { const box = drawn([crowd(1)[0]].map((r) => ({ ...r, branch }))); return box.querySelector('[data-row]').querySelectorAll('.brpre').map((x) => x.textContent).join('').replace(/[\s\u200b]+/g, ''); }; assert.equal(pale('feature/2026-12-22-t0901-shelf'), 'feature/2026-12-22-'); assert.equal(pale('fix/label'), 'fix/'); assert.equal(pale('main'), '');
});
test('BRN-T25 s2 a name breaks only after a slash, a dash or an underscore, into three lines at most, five with the alarm word and the date, and never under 11 px', () => {
  for (const n of SIZES) for (const width of WIDE) { const box = drawn(crowd(n), { width }); assert.ok(Number(box.dataset.fs) >= 11, `${box.dataset.fs}`); for (const k of nameBoxes(box)) { assert.ok(k.lines.length >= 1 && k.lines.length <= 3 && k.all <= 5, `${k.lines.length} of ${k.all} lines`); for (const l of k.lines.slice(0, -1)) assert.match(l, /[/_-]$/, `broken in the middle of a word: ${k.lines.join(' | ')}`); assert.ok(k.h >= 13 * k.all, `${k.h} px for ${k.lines.length} lines`); } }
  const s = rulesOf('branch-dial', /\.brname|\.brpre|\.brbranch|\.brsay/); for (const m of s.matchAll(/font(?:-size)?:[^;]*?([\d.]+)px/g)) assert.ok(Number(m[1]) >= 11, m[0]); const one = nameBoxes(drawn(crowd(5)))[0]; assert.equal(one.lines.length, 1, 'with room it is one line');
});
for (const n of SIZES) for (const width of WIDE) test(`BRN-T25 s3 ${n} at ${width} px: no two names overlap, none stands in the circle, all are on the drawing`, () => {
  const box = drawn(crowd(n), { width }); const e = edges(box); const list = nameBoxes(box); assert.equal(list.length, n); for (let i = 0; i < n; i++) { const a = list[i]; assert.ok(a.x0 >= -1 && a.x1 <= e.w + 1 && a.y0 >= -1 && a.y1 <= e.h + 1, `${a.text} is off the drawing: ${[a.x0, a.x1, a.y0, a.y1].map(Math.round)} of ${e.w}x${e.h}`); const dx = Math.max(a.x0 - e.cx, 0, e.cx - a.x1); const dy = Math.max(a.y0 - e.cy, 0, e.cy - a.y1); assert.ok(Math.hypot(dx, dy) >= e.r, `${a.text} is in the circle`); for (let j = i + 1; j < n; j++) { const b = list[j]; const over = Math.min(Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)); assert.ok(over <= 0.5, `${a.text} / ${b.text}: ${over.toFixed(1)} px`); } }
});
test('BRN-T25 s3 the circle gives way before the drawing grows, and never under 240', () => { const l = (n, width) => D.dialLayout(crowd(n), { stages: VIEW.stages, width, height: 960 }); for (const n of SIZES) for (const width of [...WIDE, 500]) assert.ok(l(n, width).R >= 240, `${n} at ${width}: ${l(n, width).R}`); const a = l(5, 1888); const b = l(5, 887); assert.ok(b.R < a.R, 'smaller in less room'); assert.ok(edges(drawn(crowd(5), { width: 1888 })).w <= 1889, 'five fit'); assert.ok(edges(drawn(crowd(90), { width: 500 })).w > 500, 'then it grows'); });
test('BRN-T25 s4 the alarm word, the date of a completed one and the camera are there however little room there is', () => {
  for (const width of [...WIDE, 500]) { const rows = crowd(43); const box = drawn(rows, { width }); for (const r of rows) { const b = box.querySelectorAll('[data-row]').find((x) => x.dataset.row === r.id); if (r.stuck) assert.ok(b.textContent.includes(r.stuck.word), `${r.stuck.word} of ${r.branch} at ${width}`); if (r.doneAt) assert.match(b.textContent, /merged \d+ \w{3} \d\d:\d\d/, `${r.branch} at ${width}`); assert.equal(b.querySelectorAll('.brcam').length, r.shots?.state === 'missing' && !r.doneAt ? 1 : 0, `the camera of ${r.branch}`); } }
});
test('BRN-T25 s5 the left window shows the whole name, however long', async () => { const { drawDetail } = await import('../public/branch-detail.js'); const document = makeDocument(); const before = globalThis.document; globalThis.document = document; try { const r = { ...crowd(1)[0], branch: `feature/2026-12-22-${'long-part-'.repeat(12)}end` }; const d = drawDetail(r, { document, win: { URL, setTimeout, clearTimeout }, repo: { name: 'alpha', hue: 0 }, stages: VIEW.stages, now: NOW, shots: false, shot: async () => new Response('', { status: 404 }), openTicket() {}, onClose() {} }); document.body.append(d.el); assert.ok(d.el.querySelector('.bdtitle').textContent.replace(/[\s\u200b]+/g, '') === r.branch); d.destroy(); assert.ok(H); } finally { globalThis.document = before; } });
test('BRN-T25 s2 a date in a name never breaks across two lines', () => { for (const width of [...WIDE, 500, 1000]) for (const n of [28, 43]) for (const k of nameBoxes(drawn(crowd(n), { width }))) { const date = /\d{4}-\d{2}-\d{2}/.exec(k.text)?.[0]; if (date) assert.ok(k.lines.some((l) => l.includes(date)), `${date} in ${k.lines.join(' | ')}`); } });
