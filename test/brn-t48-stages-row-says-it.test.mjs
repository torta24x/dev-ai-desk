// BRN-T48 [sev:med] Dev Desk T-0208 clarity round 2: a row of Stages, the window and the chat strip say it in words (public/branch-lanes.js, branch-detail.js, chat.js).
// Owner words (2026-12-22, verbatim): 16:20 "the curretn dev desk barch UI is more confusion , use playwrite to agive acces sto a agent haiku withjout any context ... then you improvide on it 2 tmes"; 17:27 "use more meuted color for backround"
// BRN-T48 s1 CI passed and a review waited for: "passed" at CI tests, the marker between the columns with "review"; a click on it opens the row.
// BRN-T48 s2 a triangle carries what a person has to do: "run again", "push 5 commits".
// BRN-T48 s3 the opened row: no letters, a round in words, "not yet" under a stage without a line, room before a text is cut.
// BRN-T48 s4 the window: none needed and no picture = one line, no box. s5 the folded chat strip says what it is.
// BRN-T48 s6 the fill is one neutral tone and ends where the marker stands; the category stands only at its sign.
// Changed 12-23 (T-0223, owner 09:25): "no need for main , as most will be merged to dev , barnches that are merged to dev adn deokoyed on aws should show all green and should disapper in next 24 hrs": no main stage; the merge sign is for what is complete, not for what waits for the deploy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { H, lanesOf, make, NOW, sec, SHAPES, shapes, STAGES } from './brn-shapes.mjs';
import { makeDocument } from './fake-dom.mjs';
import { markerOf, sentenceOf } from '../public/branch-progress.js';
import { drawDetail } from '../public/branch-detail.js';
import { mountChat } from '../public/chat.js';

const nap = (ms = 8) => new Promise((r) => setTimeout(r, ms)); const plain = (n) => n.textContent.replace(/[\s​]+/g, ' ').trim(); const sheet = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rowIn = (box, id) => box.querySelectorAll('[data-lane-row]').find((x) => x.dataset.laneRow === id); const more = (box, id) => box.querySelectorAll('[data-more-of]').find((x) => x.dataset.moreOf === id);
const steps = (box, id) => Object.fromEntries(rowIn(box, id).querySelectorAll('.blcell').map((c) => [c.dataset.step, c])); const word = (c) => c.querySelector('.blword')?.textContent ?? null; const count = (n, q) => n.querySelectorAll(q).length;
const S = SHAPES(); const cell = (s, tone, w) => ({ s, tone, word: w, at: NOW - 3 * H, note: '' }); const all = shapes().map(([, r]) => r);

test('BRN-T48 s1 CI passed, a review waited for: a passed point and "passed", then the marker with "review" on the border', async () => {
  const c = steps(await lanesOf([S.green]), S.green.id); assert.equal(count(c.ci, '[data-point="passed"]'), 1); assert.equal(word(c.ci), 'passed'); assert.equal(count(c.ci, '[data-here]'), 0, 'no triangle over "passed"'); assert.equal(c.ci.dataset.out, 'done');
  assert.equal(c.merged.dataset.gate, '1'); assert.equal(c.merged.querySelector('.blhere').dataset.here, 'stuck'); assert.equal(word(c.merged), 'review'); assert.equal(count(c.merged, '.blhollow'), 1, 'Merged is still ahead'); assert.deepEqual([c.merged.dataset.state, c.merged.dataset.in, c.merged.dataset.out], ['ahead', 'ahead', 'ahead'], 'nothing is filled past the marker'); assert.equal(c.merged.title, sentenceOf(S.green, NOW).text);
});
test('BRN-T48 s1 a click on the gate opens the row, and the mouse goes through it to the cell with the tooltip', async () => {
  const box = await lanesOf([S.green]); await box.document.fire(steps(box, S.green.id).merged.querySelector('.blhere'), 'click'); assert.ok(more(box, S.green.id) != null); assert.match(sheet('branch-lanes.css'), /\.blcell\[data-gate\] > :is\(\.blhere,\.blword\)\{[^}]*pointer-events:none/);
});
test('BRN-T48 s1 newer commits not pushed after a passed run: the marker stays at CI tests, for the next push runs them again', async () => {
  const r = { ...SHAPES().green }; r.cells.pushed = cell('behind', 'run', '3 unpushed'); const c = steps(await lanesOf([r]), r.id); assert.equal(count(c.ci, '[data-here="stuck"]'), 1); assert.equal(word(c.ci), 'push 3 commits'); assert.equal(count(rowIn(await lanesOf([r]), r.id), '[data-gate]'), 0);
});
test('BRN-T48 s1 on the border stands the word of the marker alone, also when the desk could not read the next step or it was done once', async () => {
  for (const [s, tone, w] of [['unread', 'unknown', 'unread'], ['moved', 'run', 'merged +2']]) { const r = SHAPES().green; r.cells.dev = cell(s, tone, w); const k = markerOf(r, NOW); if (!k.between) continue; const c = steps(await lanesOf([r]), r.id)[k.next]; assert.deepEqual(c.querySelectorAll('.blword').map((x) => x.textContent), [k.word], w); }
  const r = SHAPES().green; r.cells.dev = cell('unread', 'unknown', 'unread'); assert.equal(markerOf(r, NOW).between, true, 'the case is there');
});
test('BRN-T48 s2 every triangle has the next step under it, never a result', async () => {
  const cancelled = SHAPES().green; cancelled.cells.ci = cell('cancelled', 'info', 'cancelled'); assert.equal(word(steps(await lanesOf([cancelled]), cancelled.id).ci), 'run again');
  const behind = SHAPES().pushedOnly; behind.cells.pushed = cell('behind', 'run', '5 unpushed'); assert.equal(word(steps(await lanesOf([behind]), behind.id).pr), 'push 5 commits');
  const box = await lanesOf(all); for (const r of all) for (const m of rowIn(box, r.id).querySelectorAll('[data-here="stuck"]')) { const c = m.closest('.blcell'); assert.equal(word(c), markerOf(r, NOW).word, r.branch); assert.doesNotMatch(word(c), /passed/); assert.equal((c.dataset.gate ? c : m).title, sentenceOf(r, NOW).text); }
});

const busy = () => ({ ...SHAPES().red, trail: { git: [['cut', sec(30)], ['commit', sec(25)], ['push', sec(10)], ['pr', sec(9), 320], ['ci', sec(3), 'failure']], steps: [['plan', 'done'], ['check', 'done'], ['plan', 'done'], ['check', 'done'], ['build', 'done'], ['test', 'done'], ['rework', 'done']].map(([x, s], i) => [x, sec(20 - i), H, s, 'opus']), more: { git: 0, steps: 0 } } });
test('BRN-T48 s3 the opened row: a round is words and a count, no letters', async () => {
  const r = busy(); const box = await lanesOf([r], { open: new Set([r.id]) }); const m = more(box, r.id); assert.equal(count(m, '.bgletter'), 0); const club = m.querySelectorAll('.blstep').find((b) => b.getAttribute('aria-expanded') != null && b.dataset.step !== 'group'); assert.equal(plain(club.querySelector('.bltext')), 'Plan and build 7 agent steps'); assert.doesNotMatch(plain(m), /\b7 steps\b/);
});
test('BRN-T48 s3 a stage without a line says why under its name, and no line runs over that', async () => {
  const r = busy(); r.cells.review = cell('unread', 'unknown', 'unread'); const box = await lanesOf([r], { open: new Set([r.id]) }); const cols = more(box, r.id).querySelector('.blnine').querySelectorAll('[data-stage]').map((x) => x.dataset.stage); const said = Object.fromEntries(more(box, r.id).querySelectorAll('.blnotyet').map((n) => [cols[Number(/grid-column:(\d+)/.exec(n.getAttribute('style'))[1]) - 1], plain(n)])); assert.deepEqual(said, { review: 'not read', dev: 'not yet', deployed: 'not yet' });
  for (const n of more(box, r.id).querySelectorAll('[data-list]')) { const i = cols.indexOf(n.dataset.list); const w = Number(n.querySelector('li').style.getPropertyValue('--w')); for (let k = 1; k < w; k++) assert.ok(!(cols[i + k] in said), `${n.dataset.list} runs over ${cols[i + k]}`); }
  const gone = SHAPES().mergedNoPr; const two = await lanesOf([gone], { open: new Set([gone.id]) }); assert.ok(more(two, gone.id).querySelectorAll('.blnotyet').some((n) => plain(n) === 'no pull request'), 'jumped over: in words, for its steps are green');
});
test('BRN-T48 s3 a text goes to a second line before it is cut', () => {
  const css = sheet('branch-lanes.css'); for (const q of ['.bllines li[data-tall] .bltext', '.blword']) { const own = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => m[1].trim() === q)?.[2] ?? ''; assert.match(own, /-webkit-line-clamp:2/, q); assert.match(own, /white-space:normal/, q); }
});

async function windowOf(t, state, shot) {
  const document = makeDocument(); const before = globalThis.document; const { createObjectURL, revokeObjectURL } = URL; globalThis.document = document; URL.createObjectURL = () => 'blob:1'; URL.revokeObjectURL = () => {}; t.after(() => { globalThis.document = before; Object.assign(URL, { createObjectURL, revokeObjectURL }); });
  const row = { ...SHAPES().green, shots: { state, need: state === 'missing' ? 1 : 0, have: 0 } }; const d = drawDetail(row, { document, win: { URL, setTimeout, clearTimeout }, repo: 'library', stages: STAGES, now: NOW, shots: true, shot: async () => shot() }); document.body.append(d.el); const n = d.el.querySelector('.bdshot'); const early = n.dataset.none; await nap(); await nap(); return { d, n, early, row, frame: n.querySelector('.bdframe') };
}
const status = (s) => () => new Response('{}', { status: s }); const picture = () => new Response(new Uint8Array([1]), { status: 200, headers: { 'content-type': 'image/png' } });
test('BRN-T48 s4 none needed and none there: the line alone, from the first moment', async (t) => {
  for (const s of [404, 403]) { const g = await windowOf(t, 'none_needed', status(s)); assert.equal(g.early, '1', 'no box that goes away'); assert.equal(g.n.dataset.none, '1'); assert.equal(g.frame.hidden, true); assert.equal(plain(g.n.querySelector('.bdtally')), 'Screenshots: none needed'); }
  assert.match(sheet('branch-detail.css'), /\.bdshot\[data-none\]\{[^}]*display:block/);
});
test('BRN-T48 s4 the box stays: one is missing, one is there, or it could not be read', async (t) => {
  for (const [state, shot] of [['missing', status(404)], ['none_needed', picture], ['none_needed', status(500)]]) { const g = await windowOf(t, state, shot); assert.equal(g.n.dataset.none, undefined, state); assert.equal(!!g.frame.hidden, false, state); }
  const g = await windowOf(t, 'none_needed', status(404)); g.d.update({ ...g.row, shots: { state: 'missing', need: 1, have: 0 } }); assert.equal(g.n.dataset.none, undefined, 'one is needed now');
});
test('BRN-T48 s4 the merge sign stands before the sentence of a finished branch only; in use and not merged is a green dot, as in the row', async (t) => {
  const document = makeDocument(); const before = globalThis.document; globalThis.document = document; t.after(() => { globalThis.document = before; });
  for (const [r, sign] of [[S.liveNotMerged, 'good'], [S.livePrOpen, null], [S.mergedLive, 'merge'], [S.mergedNotLive, null]]) { const d = drawDetail(r, { document, win: { setTimeout, clearTimeout }, repo: r.repo, stages: STAGES, now: NOW, shots: false }); const g = d.el.querySelector('.bdsay').querySelector('.brg').dataset.g; if (sign) assert.equal(g, sign, r.branch); else assert.notEqual(g, 'merge', r.branch); d.destroy(); }
});
test('BRN-T48 s5 the folded chat strip says "Chat with the session" and is no higher than its words', async () => {
  const document = makeDocument(); const before = globalThis.document; globalThis.document = document; try {
    const chat = mountChat({ document, api: async () => ({}), board: async () => ({ chat: { on: true, send: true } }), win: { localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, setTimeout: () => ({}), clearTimeout() {}, navigator: {} }, visible: () => true, startFolded: true }); await chat.prime(); const slot = document.createElement('div'); slot.isConnected = true; document.body.append(slot); chat.side({ id: '1'.repeat(16), branch: 'work/a', ticket: 'T-0001' }, slot); await nap();
    assert.equal(plain(slot.querySelector('.chtstrip')), 'Chat with the session');
  } finally { globalThis.document = before; }
  assert.match(sheet('chat.css'), /\.cht\[data-folded\]\{[^}]*height:auto/); assert.doesNotMatch(/\.cht \.chtstrip\{([^}]*)\}/.exec(sheet('chat.css'))[1], /height:100%/);
});
test('BRN-T48 s6 one neutral fill for the done part, none for what is ahead, no category in the row but its sign', async () => {
  const css = sheet('branch-lanes.css'); assert.match(css, /--bl-done:light-dark\(oklch\(\.42 \.01 260 \/ \.07\),oklch\(\.86 \.01 260 \/ \.09\)\)/); assert.doesNotMatch(css, /--(part|fill|trace)\b|--bc-(?!line)/); assert.match(css, /\.blcell\[data-out="done"\]\{background:var\(--bl-done\)\}/); assert.doesNotMatch(css, /\.blcell\[data-in="ahead"\]\{/);
  const box = await lanesOf(all); for (const r of all) assert.equal(rowIn(box, r.id).getAttribute('style'), null, r.branch); assert.equal(count(box, '.blkind'), all.length);
});
