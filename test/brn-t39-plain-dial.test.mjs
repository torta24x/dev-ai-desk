// BRN-T39 [sev:high] Dev Desk T-0208 clarity round 1: the round graph explains itself and the branch window speaks plainly (public/branch-dial.js, branch-detail.js, branch-graph.js).
// Owner words (2026-12-22 16:20, verbatim): "the curretn dev desk barch UI is more confusion , use playwrite to agive acces sto a agent haiku withjout any context and tehn ask him to share its understanding and easy of use , then you improvide on it 2 tmes"
// BRN-T39 s1 the five rings carry their number, their whole name and a title. s2 a word without room leaves its number, never nothing; nothing lies over another word or a point.
// BRN-T39 s3 the window opens with the sentence of the branch, "Next" stronger, what the desk cannot know as the title; the old state chip is gone.
// BRN-T39 s4 the steps have plain words; a step line has no model, its title has. s5 one time form: "22 Dec 14:05", no "4 h ago". s6 the short state beside a name. s7 "failed at step A3", "5 not pushed".
// Changed 12-29 (T-0389): s4 the letters of the steps are the letters of the agents (PCXWDTTRRD), their words stay.
// Changed 12-23 (T-0223, owner 09:25: "no need for main , as most will be merged to dev"): s4 a project with dev ends at "In use".
// Changed 12-22 (T-0208 clarity round 2): s4 "work step" is "agent step", "next: Pull request, ..." is "Not yet: ...".
// Changed 12-24 (T-0235), owner: "the representation seems the other way around ... we start off with the feature branch on top, and as we move towards center, we're progressing towards deploying to AWS": s1, s2 the five rings from the rim inward.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { pointsOf } from './brn-round.mjs';
import { crowdOf, dialOf, NOW, SHAPES, STAGES, shapes } from './brn-shapes.mjs';
const P = await import('../public/branch-progress.js'); const G = await import('../public/branch-graph.js'); const H = 3600_000; const S = (h) => Math.floor((NOW - h * H) / 1000);

// T-0235 (12-24), owner: "the representation seems the other way around. So the representation should have been that we start off with the feature branch on top, and as we move towards center, we're progressing towards deploying to AWS. So the center part would be, let's say, deployed. Before that would be dev"
const { DIAL_RINGS } = await import('../public/branch-rings.js'); const ORDER = ['branch', 'proof', 'ci', 'merged', 'live']; const NAMES = ['1 Feature branch', '2 Local proof', '3 GitHub CI', '4 Merged', '5 Deployed'];
const rings = (box) => new Map(box.querySelectorAll('.brringname').filter((t) => t.dataset.ring).map((t) => [t.dataset.ring, t]));
const place = (t) => { const w = t.textContent.length * 6 / 2; const x = Number(t.getAttribute('x')); const y = Number(t.getAttribute('y')) - 4; return { l: x - w, r: x + w, t: y - 5.5, b: y + 5.5 }; };
const meet = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0;

// T-0235 (12-24), owner: "the representation seems the other way around. So the representation should have been that we start off with the feature branch on top, and as we move towards center, we're progressing towards deploying to AWS. So the center part would be, let's say, deployed. Before that would be dev"
// The lines now come together toward the centre: with up to 30 branches all five names stand whole; with more a name with no room between two lines leaves its number, as in s2.
for (const n of [5, 30, 39, 49]) test(`BRN-T39 s1 ${n} branches at 1920: five numbered ${n > 30 ? 'rings, the two outer and the centre by name' : 'names'}, each with its title`, async () => {
  const box = await dialOf(crowdOf(n), { width: 1888, height: 965 }); const r = rings(box); const got = ORDER.map((id) => r.get(id)?.textContent); if (n <= 30) assert.deepEqual(got, NAMES); else got.forEach((t, i) => assert.ok(t === NAMES[i] || ([2, 3].includes(i) && t === String(i + 1)), `${ORDER[i]}: ${t}`));
  const tips = ORDER.map((id) => r.get(id).parentNode.querySelector('title')?.textContent); assert.deepEqual(tips, DIAL_RINGS.map((q) => q.tip)); assert.equal(new Set(tips).size, 5); for (const t of tips) assert.ok(t.length > 15, t);
  const cy = Number(box.dataset.cy); const far = ORDER.map((id) => cy - (Number(r.get(id).getAttribute('y')) - 4)); assert.deepEqual(far, far.toSorted((a, b) => b - a), 'from the rim inward'); const R = Number(box.dataset.r) - 22; const edge = [1, 0.86, 0.62, 0.36, 0.2, -0.05]; far.forEach((d, i) => assert.ok(d < edge[i] * R && d > edge[i + 1] * R, `${NAMES[i]} at ${d.toFixed(0)} of ${R}: in its band`));
});
for (const [w, h] of [[1888, 965], [1334, 640], [860, 965], [768, 965], [550, 654], [500, 654], [420, 420]]) for (const n of [5, 49, 90]) test(`BRN-T39 s2 ${n} in ${w} x ${h}: each ring has its number, no word over a word or a point`, async () => {
  const box = await dialOf(crowdOf(n), { width: w, height: h }); const r = rings(box); assert.equal(r.size, 5);
  ORDER.forEach((id, i) => assert.ok([NAMES[i], String(i + 1)].includes(r.get(id).textContent), `${id}: ${r.get(id).textContent}`));
  const all = box.querySelectorAll('.brringname').map((t) => [t.textContent, place(t)]); for (const [i, [a, p]] of all.entries()) for (const [b, q] of all.slice(i + 1)) assert.ok(!meet(p, q), `${a} over ${b}`);
  const dots = pointsOf(box); for (const [a, p] of all) if (a.length > 3) for (const d of dots) assert.ok(!meet(p, { l: d.x - d.r, r: d.x + d.r, t: d.y - d.r, b: d.y + d.r }), `${a} over a point of ${d.id}`);
});

test('BRN-T39 s6 beside each name stands the short state of its sentence; the label of the button says where and when it was merged', async () => {
  const all = shapes().map(([, r]) => r); const box = await dialOf(all); for (const r of all) { const b = box.querySelectorAll('[data-row]').find((x) => x.dataset.row === r.id); assert.equal(b.querySelectorAll('.brsay').map((x) => x.textContent).join('').trim(), P.shortOf(r, NOW).text, r.branch); assert.doesNotMatch(b.textContent, /\d\/\d|\bred\b|green/); assert.ok(b.getAttribute('aria-label').includes(r.doneAt != null ? `into ${r.doneIn}` : P.sentenceOf(r, NOW).text), b.getAttribute('aria-label')); }
  const alarm = box.querySelectorAll('.bralarm').map((x) => x.textContent); assert.ok(alarm.includes(P.shortOf(SHAPES().red, NOW).text)); assert.ok(!alarm.includes('In use, not merged')); assert.equal(box.querySelectorAll('[data-row]').find((x) => x.dataset.row === SHAPES().red.id).querySelector('.bralarm').dataset.tone, 'bad');
});
test('BRN-T39 s7 a check that failed and commits that wait read as words in the window', async () => {
  const s = SHAPES(); const say = async (cells, trail) => { const d = await windowOf({ ...s.local, cells: { ...s.local.cells, ...cells }, trail }); const t = d.el.querySelector('.bglist').textContent; d.destroy(); return t; }; const failed = { s: 'failed', word: 'failed A3', tone: 'bad', at: NOW - 9 * H, note: 'n' }; const behind = { s: 'behind', word: '5 unpushed', tone: 'run', at: NOW - 9 * H, note: 'n' };
  for (const trail of [null, { git: [['cut', S(30)], ['commit', S(20)]], steps: [], more: { git: 0, steps: 0 } }]) { const t = await say({ proof: failed, pushed: behind }, trail); assert.match(t, /failed at step A3/i); assert.match(t, /5 not pushed/); assert.doesNotMatch(t, /failed A3|unpushed/); }
});

async function windowOf(row, opts = {}) {
  const { drawDetail } = await import('../public/branch-detail.js'); const document = makeDocument(); globalThis.document = document; const d = drawDetail(row, { document, win: { URL, setTimeout, clearTimeout }, repo: { name: 'library', hue: 0 }, stages: STAGES, now: NOW, shots: false, openTicket() {}, onClose() {}, ...opts }); document.body.append(d.el); await new Promise((r) => setTimeout(r, 5)); return d;
}
test('BRN-T39 s3 the first line under the name is the sentence of the branch', async () => {
  for (const [name, r] of shapes()) {
    const d = await windowOf(r); const say = d.el.querySelector('.bdsay'); const want = P.sentenceOf(r, NOW); assert.ok(say, name); assert.equal(say.textContent, want.text, name); assert.equal(say.dataset.tone, want.tone, name); assert.equal(say.dataset.case, want.id, name);
    assert.equal(say.title || null, want.cannot, name); assert.equal(say.querySelector('.bdsaynext')?.textContent ?? null, want.next, name); assert.equal(say.querySelector('.brg')?.dataset.g, { good: want.group === 'finished' ? 'merge' : 'good', bad: 'bad', stuck: 'stuck', run: 'run', unknown: 'unknown' }[want.tone] ?? 'none', `${name}: a sign, not only a colour`);
    assert.equal(d.el.querySelectorAll('.bdstate').length, 0, `${name}: no second word for the state`); assert.ok(d.el.querySelector('.bdproj') && d.el.querySelector('.bdkind') && d.el.querySelector('.bdwhere'), name); d.destroy();
  }
});
test('BRN-T39 s3 the sentence follows the row', async () => { const s = SHAPES(); const d = await windowOf(s.red); d.update({ ...s.mergedLive, id: s.red.id }, { now: NOW }); assert.equal(d.el.querySelector('.bdsay').textContent, P.sentenceOf(s.mergedLive, NOW).text); d.destroy(); });

test('BRN-T39 s4 plain words for the steps, their letters stay', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(G.STEP_ROLES).map(([k, r]) => [k, r.word])), { plan: 'Plan', check: 'Plan check', context: 'Code read', rewrite: 'Task brief', build: 'Build', test: 'Tests written', run: 'Tests run', review: 'Review', final: 'Final check', rework: 'Fixes' });
  // Re-pin 12-29 (T-0389, owner: "R is for review, D for development, T is for testing ... agent"): the letters are the desk's one table of agent letters; the 12-22 ask ("more confusion": plain words) holds, the plain-words assert above is unchanged.
  assert.equal(Object.values(G.STEP_ROLES).map((r) => r.letter).join(''), 'PCXWDTTRRD');
});
const LIFE = () => ({ ...SHAPES().pushedOnly, trail: { git: [['cut', S(30)], ['commit', S(20)], ['push', S(10)]], steps: [['test', S(18), 120_000, 'done', 'haiku 5.5'], ['rework', S(17), null, 'running', 'opus 5.5']], more: { git: 0, steps: 0 } } });
test('BRN-T39 s4 a step line says no model; the title of the line does, and so does its detail', async () => {
  const rows = G.graphRows({ row: LIFE(), stages: STAGES }).filter((r) => r.step); assert.deepEqual(rows.map((r) => [r.word, r.note]), [['Tests written', '2 m'], ['Fixes', 'running']]);
  const d = await windowOf(LIFE()); const list = d.el.querySelector('.bglist'); assert.doesNotMatch(list.textContent, /haiku|opus/); const line = list.querySelectorAll('[data-step]').find((x) => x.dataset.step === 'test'); assert.match(line.querySelector('button').title, /haiku 5\.5/);
  assert.match(d.el.querySelector('.bglegend').textContent, /agent step/); assert.doesNotMatch(d.el.textContent, /work step/i); await line.querySelector('button').click(); assert.match(d.el.querySelector('.bgmore').textContent, /Model\s*haiku 5\.5/); d.destroy();
});
test('BRN-T39 s4 what comes next has the names of the stages', () => { const next = G.graphRows({ row: LIFE(), stages: STAGES }).at(-1); assert.equal(next.kind, 'next'); assert.match(next.note, /^Not yet: Pull request, CI tests, In dev, In use$/); });
test('BRN-T39 s4 the end of a CI run reads "CI tests passed" and "CI tests failed" on its line, the wait stands only in the sentence; an older check is said in words', async () => {
  const s = SHAPES(); const line = async (row) => { const d = await windowOf(row); const t = d.el.querySelector('.bgalarm')?.textContent ?? null; const note = d.el.querySelector('.bgunread').textContent; d.destroy(); return [t, note]; };
  const ran = (result) => ({ git: [['cut', S(30)], ['commit', S(20)], ['push', S(12)], ['pr', S(11), 320], ['ci', S(9), result]], steps: [], more: { git: 0, steps: 0 } }); const older = { s: 'older', word: 'older sha', tone: 'info', at: NOW - 9 * H, note: 'n' };
  assert.equal((await line({ ...s.red, trail: ran('failure') }))[0], 'CI tests failed'); const [t, note] = await line({ ...s.green, cells: { ...s.green.cells, proof: older }, trail: ran('success') }); assert.equal(t, 'CI tests passed'); assert.match(note, /Local check older commit/); assert.doesNotMatch(note, /sha/);
});
test('BRN-T39 s5 one time form in the window, with events and without', async () => {
  const one = async (row, opts) => { const d = await windowOf(row, opts); const list = d.el.querySelector('.bglist'); assert.match(list.textContent, /\d+ \w{3} \d\d:\d\d/); assert.doesNotMatch(list.textContent, /\bago\b/); d.destroy(); }; await one(LIFE()); await one({ ...SHAPES().red, trail: null });
  const res = () => new Response(new Uint8Array([1]), { status: 200, headers: { 'content-type': 'image/png', 'x-shot-at': new Date(NOW - 4 * H).toISOString(), 'x-shot-name': 'page.png' } }); const make = URL.createObjectURL; URL.createObjectURL = () => 'blob:1'; try { const d = await windowOf(LIFE(), { shots: true, shot: async () => res() }); await new Promise((r) => setTimeout(r, 10)); const said = d.el.querySelector('.bdsaid').textContent; assert.match(said, /\d+ \w{3} \d\d:\d\d/); assert.doesNotMatch(said, /\bago\b/); d.destroy(); } finally { URL.createObjectURL = make; }
});
