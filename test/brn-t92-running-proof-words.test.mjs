// BRN-T92 [sev:med] Dev Desk T-0246 part A: the tick of a running local proof says the same as its window after every poll (public/branches.js).
// Owner words: none. Point 2 of the ticket comes from the reviews of T-0235.
// BRN-T92 s1 a proof with no news for 20 min: after the next poll the title and the aria-label of its tick are the words of the window, and they go back when there is news.
// BRN-T92 s2 the circle is not drawn again for it: the same nodes stand.
// BRN-T92 s3 PIN (green before T-0246): a proof that is not silent, a finished one and a GitHub run keep their words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ci, MIN, NOW, pageWith, proof, when, withRuns } from './brn-turned.mjs';

const words = (n) => n.textContent.replace(/[\s​]+/g, ' ').trim(); const running = (min) => proof(2, 'running', { at: NOW - min * MIN, startedAt: NOW - 60 * MIN });
// The window counts on by the clock of the browser: time that passes moves both the clock and the answer of the desk.
function clock(t) { const real = Date.now; let ahead = 0; Date.now = () => real() + ahead; t.after(() => { Date.now = real; }); return (min) => { ahead += min * MIN; }; }
async function open(t, silentMin, more = {}) {
  const pass = clock(t); const row = withRuns('red', { proof: [proof(1, 'failed'), running(silentMin)], ci: [ci(1, 'running', { startedAt: NOW - 50 * MIN, at: NOW - 50 * MIN })], ...more }); const g = await pageWith([row]);
  const tick = (key) => { const n = g.root.querySelectorAll('[data-spoke]').find((x) => x.dataset.spoke === row.id)?.querySelectorAll('[data-run]').find((x) => x.dataset.run === key); assert.ok(n, `the tick ${key}`); return n; };
  const says = (key) => { const n = tick(key); assert.equal(n.querySelectorAll('title').length, 1, 'one title'); return { title: n.querySelector('title').textContent, label: n.getAttribute('aria-label') }; };
  // later(min): that many minutes on, the desk answers again; at: the last change of the files of the proof, when it moved.
  const later = async (min, at = null) => { pass(min); g.view = structuredClone(g.view); g.view.now += min * MIN; if (at != null) for (const r of g.view.repos.flatMap((p) => p.rows)) if (r.id === row.id) r.runs.proof.at(-1).at = at; const n = g.calls.length; await g.tick(); await g.wait(40); assert.ok(g.calls.length > n, 'the desk was asked'); };
  return { g, row, key: row.runs.proof[1].key, tick, says, later };
}
const inWindow = (p) => { const n = p.g.panel()?.querySelectorAll('[data-run]').find((x) => x.dataset.run === p.key); assert.ok(n, 'the run in the window'); return words(n.querySelector('b')); };
const nodesOf = (box) => { const out = []; const walk = (n) => { out.push(n.nodeNo); for (const c of n.children) walk(c); }; walk(box); return out; };

test('BRN-T92 s1 silent for 20 min at the next poll: the title and the aria-label of the tick are the words of the window', async (t) => {
  const p = await open(t, 10); const first = `Local proof: running, ${when(NOW - 10 * MIN)}`; assert.deepEqual(p.says(p.key), { title: first, label: first }, 'at 10 min nothing is said'); await p.g.document.fire(p.tick(p.key), 'click', { detail: 1 }); await p.g.wait(40); assert.equal(inWindow(p), 'running');
  await p.later(10); assert.equal(inWindow(p), 'running, no news for 20 min', 'the window'); const now = `Local proof: running, no news for 20 min, ${when(NOW - 10 * MIN)}`; assert.deepEqual(p.says(p.key), { title: now, label: now }, 'the tick');
  await p.later(15); assert.equal(inWindow(p), 'running, no news for 35 min'); assert.ok(Object.values(p.says(p.key)).every((x) => x.includes('no news for 35 min')), `and at each poll: ${JSON.stringify(p.says(p.key))}`);
});
test('BRN-T92 s1 the same with no window open; news of the proof takes the words back', async (t) => {
  const p = await open(t, 10); await p.later(10); for (const x of Object.values(p.says(p.key))) assert.match(x, /running, no news for 20 min/);
  const at = NOW + 9 * MIN; await p.later(1, at); const back = `Local proof: running, ${when(at)}`; assert.deepEqual(p.says(p.key), { title: back, label: back });
});
test('BRN-T92 s2 the same circle stands: not one node of it is new, and the tick keeps the focus', async (t) => {
  const p = await open(t, 10); const box = p.g.box(); const nodes = nodesOf(box); const n = p.tick(p.key); n.focus(); await p.later(10); assert.ok(p.says(p.key).title.includes('no news for 20 min'), 'the words did change'); // without this line the test would hold a page that does nothing
  assert.ok(p.g.box() === box, 'the same svg'); assert.ok(p.tick(p.key) === n, 'the same tick'); assert.deepEqual(nodesOf(box), nodes, 'the same nodes in the same places'); assert.ok(p.g.document.activeElement === n, 'the focus'); assert.equal(p.g.root.querySelectorAll('.brdial').length, 1);
});
test('BRN-T92 s3 PIN not silent, finished and GitHub: the words of before, and the same circle', async (t) => {
  const p = await open(t, 2); const keys = [p.key, p.row.runs.proof[0].key, p.row.runs.ci[0].key]; const box = p.g.box(); const was = keys.map(p.says); assert.equal(was[0].title, `Local proof: running, ${when(NOW - 2 * MIN)}`); await p.later(5); assert.deepEqual(keys.map(p.says), was); assert.ok(p.g.box() === box); for (const x of was) assert.doesNotMatch(x.title, /no news/);
});
