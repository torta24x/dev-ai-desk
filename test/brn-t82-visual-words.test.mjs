// BRN-T82 [sev:high] Dev Desk T-0236: the page says which picture is missing, in the same words at each place (public/branch-dial.js shotWords, branches.js).
// Owner words (2026-12-24, verbatim): "in all feature branches, make it very mandate to have screenshots. Until it is non-UI change or new feature doesn't require UI, it's more about database logic change. In that case, share the old and new logic in good flowchart, but it has to have some kind of visual understanding in screenshots"
// BRN-T82 s1 shotWords: the gap has a name; an answer of an older server reads as before.
// BRN-T82 s2 the Dial: camera, tooltip and the text for a reader. s3 the card and the left window.
// BRN-T82 s4 the filter counts both sorts and its tooltip does not speak of features.
// BRN-T82 s5 Stages names the gap of a branch that owes a flowchart, in the same words.
// Changed 12-25 (T-0277, owner: 'Simply delete the 3D version of branches. That doesn't make a lot of sense. What we have in Radial is much more sensible.'): s5 keeps its Stages half; these words of 25 December replace the earlier ones on the third view.
// Changed 12-25 (T-0246 point 4, lead ruling 12-24 named this later change): s5 held a count ("1 of 2 screenshots") until Stages could name the gap; now it does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { shotWords } from '../public/branch-dial.js';
import { mountBranches } from '../public/branches.js';
import { drawDetail } from '../public/branch-detail.js';
import { lanesOf, SHAPES } from './brn-shapes.mjs';

const logic = (...lack) => ({ need: 2, have: 2 - lack.length, state: lack.length ? 'missing' : 'ok', want: 'logic', lack }); const screens = (need, have) => ({ need, have, state: have >= need ? 'ok' : 'missing', want: 'screens', lack: have >= need ? [] : ['screenshot'] });
const BOTH = 'Screenshots missing: the flowchart and the result picture'; const RESULT = 'Screenshots missing: the result picture'; const FLOW = 'Screenshots missing: the flowchart'; const SAVED = 'Flowchart and result picture saved';
test('BRN-T82 s1 the words of a branch that owes a flowchart and a result', () => { assert.deepEqual([logic('flowchart', 'result'), logic('result'), logic('flowchart'), logic()].map(shotWords), [BOTH, RESULT, FLOW, SAVED]); assert.equal(shotWords(logic('result', 'flowchart')), BOTH, 'in one order, however they come'); });
test('BRN-T82 s1 screenshots read as before, also with the size of the other set and from an older server', () => {
  for (const s of [screens(2, 1), { ...screens(2, 1), alt: 2 }, { need: 2, have: 1, state: 'missing' }]) assert.equal(shotWords(s), 'Screenshots missing: 1 of 2'); for (const s of [screens(2, 3), { need: 2, have: 3, state: 'ok' }]) assert.equal(shotWords(s), 'Screenshots 3, 2 needed'); for (const s of [{ need: 0, have: 0, state: 'none_needed', want: null, lack: [] }, { need: 0, have: 0, state: 'none_needed' }]) assert.equal(shotWords(s), 'None needed');
  for (const s of [null, undefined, { need: 0, have: 0, state: 'unknown', want: null, lack: [] }, { need: 2, have: 0, state: 'unknown', want: 'logic', lack: [] }, { need: 1, have: 0, state: 'unknown', want: 'screens', lack: [] }]) assert.equal(shotWords(s), '', JSON.stringify(s));
});

const H = 3600_000; const NOW = 1_900_000_000_000; const settle = () => new Promise((r) => setTimeout(r, 10)); const IDS = ['local', 'proof', 'pushed', 'pr', 'ci', 'review', 'dev', 'deployed', 'main']; const STAGES = IDS.map((id) => ({ id, label: id })); const ok = { ok: true, at: NOW, why: null }; const hex = (n) => n.toString(16).padStart(16, '0');
const row = (n, shots, more = {}) => ({ id: hex(n), branch: `work/made-up-${n}`, kind: 'ci', machines: ['qserver'], tip: 'a'.repeat(40), tipAt: NOW - H, by: 'Test Person', subject: 's', title: `title ${n}`, ticket: null, features: [], shots, ahead: 1, worktree: 'present', pr: null, state: 'open', at: 'local', movedAt: NOW - n, stuck: null, cells: Object.fromEntries(IDS.map((s, i) => [s, { s: i ? 'none' : 'x', word: i ? 'none' : 'at it', tone: i ? 'none' : 'good', at: i ? null : NOW - H, note: 'n' }])), ...more });
const VIEW = (rows) => ({ enabled: true, now: NOW, refreshMs: 60000, stuckMs: 2 * H, windowDays: 7, reading: false, shots: true, stages: STAGES, machines: [], repos: [{ name: 'alpha', hue: 0, collapsed: false, private: true, na: [], read: { git: ok, remote: ok, gh: ok, base: { ref: 'gh/dev', sha: '1f', fetchedAt: null, behindRemote: false }, deploy: { ...ok, sha: null, source: null } }, counts: { total: rows.length, local: rows.length, githubOnly: 0, skipped: 0, shown: rows.length, red: 0, stuck: 0, open: rows.length, quiet: 0, closed: 0, merged: 0, hidden: { merged: 0, old: 0, nocommits: 0 } }, rows }] });
const UNKNOWN = { need: 2, have: 0, state: 'unknown', want: 'logic', lack: [] }; const ROWS = () => [row(1, logic('flowchart', 'result')), row(2, logic('result')), row(3, logic()), row(4, screens(2, 1)), row(5, UNKNOWN), row(6, { need: 0, have: 0, state: 'unknown', want: null, lack: [] })];
async function mounted(t) {
  const document = makeDocument(); const before = globalThis.document; globalThis.document = document; t.after(() => { globalThis.document = before; }); const add = (tag) => { const n = document.createElement(tag); document.body.append(n); return n; }; const root = add('main'); const win = { setTimeout: () => ({}), clearTimeout() {}, addEventListener() {}, removeEventListener() {} };
  const page = mountBranches({ document, root, tab: add('button'), count: add('span'), win, watching: () => true, storage: { getItem: () => null, setItem() {} }, openTicket() {}, api: async () => structuredClone(VIEW(ROWS())), shot: async () => new Response('{}', { status: 404 }) }); await page.show(); await settle();
  return { document, root, name: (n) => root.querySelectorAll('[data-row]').find((x) => x.dataset.row === hex(n)), ids: () => root.querySelectorAll('[data-row]').map((x) => parseInt(x.dataset.row, 16)).sort((a, b) => a - b), filter: () => root.querySelectorAll('button').find((b) => /^Screenshots missing \d+$/.test(b.textContent.trim())) };
}
test('BRN-T82 s2 the camera stands at each branch with a gap and at no other; its tooltip and the reader text name the gap', async (t) => {
  const g = await mounted(t); const cam = (n) => g.name(n).querySelector('.brcam'); assert.deepEqual([1, 2, 3, 4, 5, 6].filter((n) => cam(n)), [1, 2, 4]); for (const [n, w] of [[1, BOTH], [2, RESULT], [4, 'Screenshots missing: 1 of 2']]) { assert.equal(cam(n).getAttribute('title') ?? cam(n).title, w); assert.ok(g.name(n).getAttribute('aria-label').toLowerCase().includes(w.toLowerCase()), g.name(n).getAttribute('aria-label')); }
  for (const n of [3, 5, 6]) assert.doesNotMatch(g.name(n).getAttribute('aria-label'), /missing/i);
});
test('BRN-T82 s3 the card says it too, and says nothing of what is not known', async (t) => {
  const g = await mounted(t); const card = async (n) => { await g.document.fire(g.name(n), 'pointerover'); const x = g.root.querySelectorAll('[role="tooltip"]')[0].textContent; await g.document.fire(g.name(n), 'pointerout'); return x; };
  for (const [n, w] of [[1, BOTH], [2, RESULT], [3, SAVED], [4, 'Screenshots missing: 1 of 2']]) assert.ok((await card(n)).includes(w), `${n}: ${w}`); for (const n of [5, 6]) assert.doesNotMatch(await card(n), /missing|saved|undefined|null/i);
});
test('BRN-T82 s3 the left window says it, and the line "none needed" stays for a merged one', async (t) => {
  const before = globalThis.document; t.after(() => { globalThis.document = before; }); for (const [s, w] of [[logic('flowchart', 'result'), BOTH], [logic('flowchart'), FLOW], [logic(), SAVED], [screens(1, 0), 'Screenshots missing: 0 of 1'], [{ need: 0, have: 0, state: 'none_needed', want: null, lack: [] }, 'Screenshots: none needed'], [UNKNOWN, '']]) {
    const document = makeDocument(); globalThis.document = document; const d = drawDetail(row(1, s), { document, win: { URL, setTimeout, clearTimeout }, repo: { name: 'alpha', hue: 0 }, stages: STAGES, now: NOW, shots: true, openTicket() {}, onClose() {}, shot: async () => new Response('{}', { status: 404 }) }); document.body.append(d.el); await settle(); const tally = d.el.querySelector('.bdtally'); assert.equal(tally.textContent.trim(), w); assert.equal(Boolean(tally.hidden), w === ''); assert.equal(tally.querySelectorAll('svg').length, s.state === 'missing' ? 1 : 0, 'the camera with a gap alone'); d.destroy?.();
  }
});
test('BRN-T82 s4 the filter counts and shows both sorts of gap; its tooltip says "the pictures they owe"', async (t) => { const g = await mounted(t); const f = g.filter(); assert.equal(f.textContent.trim(), 'Screenshots missing 3'); assert.equal(f.getAttribute('title') ?? f.title, 'Branches without the pictures they owe'); await f.click(); await settle(); assert.deepEqual(g.ids(), [1, 2, 4]); });
test('BRN-T82 s5 Stages: the gap by its name for a branch that owes a flowchart, nothing when it has all or it is not known', async () => {
  const plain = (n) => n?.textContent.replace(/[\s​]+/g, ' ').trim(); const at = (shots) => ({ ...SHAPES().local, shots }); const lane = async (s) => { const r = at(s); const box = await lanesOf([r], { groupBy: 'action', folded: new Set() }); return plain(box.querySelector('.blshots')) ?? null; };
  assert.deepEqual([await lane(logic('result')), await lane(logic('flowchart', 'result')), await lane(logic()), await lane(UNKNOWN)], [RESULT, BOTH, null, null]);
});
