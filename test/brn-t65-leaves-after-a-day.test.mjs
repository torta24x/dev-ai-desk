import { withDone } from './helpers/show-done.mjs'; const DONE = (o) => ({ ...o, storage: withDone(o.storage) });
// BRN-T65 [sev:high] Dev Desk T-0223: the page: what waits is in sight, what is complete stays for a day and then leaves, and the counts say so.
// Owner words (2026-12-23 09:0x, verbatim): "update branches tab when merege to dev and main is compketed"
// Owner words (2026-12-23 09:25, verbatim): "no need for main , as most will be merged to dev , barnches that are merged to dev adn deokoyed on aws should show all green and should disapper in next 24 hrs"
// BRN-T65 s1 with no press: the waiting ones and every complete one of the last day, in Stages and on the Dial. s2 "Finished n": all recent ones and the ten newest others; a press adds the ten, also when eleven are recent.
// BRN-T65 s3 the tags count what is not finished: the waiting ones, not the complete and the closed ones; a project with only waiting ones has its tag. s4 the same inside a project and a category.
// BRN-T65 s5 one open window over three answers: it waits, it is complete, it is gone; no reload and the page asks nothing more. s6 Finished off closes a window only when its branch is not drawn any more.
// BRN-T65 s7 the page takes the word of the desk (recent) and compares no clock.
// Changed 12-24 (T-0235), owner: "whatever has been done branches, right, for the past 48 hours or 28 hours, I should be able to toggle see and unsee them. Right now there's no option to unsee them, so I'm not able to see exactly which
//   branches are actually pending": the Dial draws only what is pending; the chip "Done (48 h) n" adds each branch that is complete since less than 48 h, by the clock of the desk (s1 to s7). Stages keeps every rule of T-0223.
// Changed 12-25 (T-0277, owner: 'Simply delete the 3D version of branches. That doesn't make a lot of sense. What we have in Radial is much more sensible.'): s1, s2, s5, s7 and s8 run in Stages and on the Dial only; s8 goes to the Dial and back in place of the third view; these words of 25 December replace the earlier ones on the third view.
// Delta 2026-12-30 (T-0397, owner D19, verbatim: "on dev desk I need to abeable to see the last 7 days branche s"): "what is complete stays for a day and then leaves" is gone as a rule of the page. The desk's window decides; the page compares no clock and draws, counts and keeps every branch it is sent, the finished ones too; there is no chip Done (48 h), no Finished n (BWN-T8 s5). Where each old section went (none is dropped without a name):
//   s1 what is drawn with no press, s2 Finished n / Done (48 h) n   -> 'every branch of the answer is drawn at once' below, BWN-T11 s2 and s3 (the 90 on the Dial, the 30 of Stages)
//   s3 / s4 the tags count what is not finished, a project, a category -> below (counted over all the rows), BWN-T9 s2
//   s5 the open window goes with its branch (waits, complete, gone)   -> below, in both views; 'after a day', 'after 48 h' -> 'the page compares no clock' below
//   s6 the chip off closes the window of a complete one               -> BRN-T27 s6 ('a completed branch that leaves the answer closes its window')
//   s7 the desk says what is recent; the 48 h from completeAt         -> 'the page compares no clock' below
//   s8 the fold of the finished ones                                  -> below (a fold kept stays), BRN-T47 s2
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mountBranches } from '../public/branches.js';
import { make, STAGES } from './brn-shapes.mjs';
import { makeDocument } from './fake-dom.mjs';

const H = 3600_000; const MIN = 60_000; const NOW = new Date(2026, 11, 23, 9, 30).getTime(); const settle = (n = 15) => new Promise((r) => setTimeout(r, n));
const c = (s, tone, word = s, at = NOW - 40 * H) => ({ s, tone, word, at: tone === 'none' ? null : at, note: '' }); const na = { s: 'na', tone: 'na', word: '-', at: null, note: '' }; const hex = (n) => n.toString(16).padStart(16, '0');
const row = (n, state, cells, more = {}) => ({ ...make('library', `work/made-up-${n}`, state, { ...cells, main: na }, null, { shots: null, trail: null }), id: hex(n), movedAt: NOW - n * MIN, ...more });
const open = (n, more) => row(n, 'open', { local: c('commits', 'good', '1 commit') }, more); const base = { local: c('done', 'good'), pushed: c('pushed', 'good'), pr: c('merged', 'good', '#330') };
const waits = (n, ago, more) => row(n, 'merged', { ...base, dev: c('merged', 'good', 'merged', NOW - ago * H) }, { complete: false, completeAt: null, usedAt: null, doneAt: NOW - ago * H, doneIn: 'dev', recent: false, movedAt: NOW - ago * H, ...more });
const done = (n, ago, more) => row(n, 'merged', { ...base, dev: c('merged', 'good', 'merged', NOW - ago * H - H), deployed: c('live', 'good', 'live', NOW) }, { complete: true, completeAt: NOW - ago * H, usedAt: NOW - ago * H, doneAt: NOW - ago * H - H, doneIn: 'dev', recent: ago < 24, movedAt: NOW - ago * H, ...more });
const shut = (n, ago) => row(n, 'closed', { local: c('commits', 'good'), pushed: c('pushed', 'good'), pr: c('closed', 'info', '#99 closed') }, { movedAt: NOW - ago * H });
const project = (name, hue, rows, list) => ({ name, hue, private: true, na: ['main'], read: { base: { ref: 'gh/dev' } }, counts: { red: 0, stuck: 0, open: rows.filter((r) => r.state === 'open').length, waiting: rows.filter((r) => r.complete === false).length, done: list.length, hidden: { merged: 0, old: 0, nocommits: 0 } }, rows: [...rows, ...list.filter((r) => r.recent).map((r) => structuredClone(r))], done: list });
const range = (from, n) => Array.from({ length: n }, (_, i) => from + i);
// alpha: two in work, one waits (40 days old), eleven complete ones of the last day, eight older ones. beta: one in work, one waits, one closed, five old ones. gamma: only a waiting one.
const RECENT = range(100, 11); const OLDER = range(120, 8); const BETA_OLD = range(200, 5); // 120 to 127: 25, 27 ... 39 h; 200 to 204: 26, 28 ... 34 h; closed 300: 30 h
const alpha = () => project('alpha', 0, [open(1), open(2, { kind: 'fix' }), waits(3, 40 * 24)], [...RECENT.map((n, i) => done(n, 1 + 2 * i, { kind: i % 2 ? 'fix' : 'feature' })), ...OLDER.map((n, i) => done(n, 25 + 2 * i))]);
const beta = () => project('beta', 1, [open(4), waits(5, 3, { kind: 'docs' }), shut(300, 30)], BETA_OLD.map((n, i) => done(n, 26 + 2 * i, { kind: 'docs' }))); const gamma = () => project('gamma', 2, [waits(6, 2)], []);
const VIEW = () => ({ enabled: true, now: NOW, refreshMs: 60000, stuckMs: 2 * H, windowDays: 7, reading: false, shots: true, stages: STAGES, machines: [], repos: [alpha(), beta(), gamma()] });
const LIVE = [1, 2, 3, 4, 5, 6]; const sorted = (list) => [...list].sort((a, b) => a - b);
const TEN = [120, 200, 121, 201, 122, 202, 300, 123, 203, 124].slice(0, 10); // 25 26 27 28 29 30 30 31 32 33 h
const DAYS = [...RECENT, ...OLDER, ...BETA_OLD]; // on the Dial with the chip on: complete since less than 48 h, 1 to 39 h; the closed 300 is not complete
const chipOf = (view) => (view === 'dial' ? 'x:done48' : 'x:done');

async function page(t, stored = {}, view = VIEW()) {
  const document = makeDocument(); const before = globalThis.document; globalThis.document = document; t.after(() => { globalThis.document = before; }); const make2 = document.createElement; document.createElement = (tag) => Object.assign(make2(tag), { setPointerCapture() {}, releasePointerCapture() {} }); const add = (tag) => { const n = document.createElement(tag); document.body.append(n); return n; };
  const kept = { 'desk-branches': JSON.stringify({ v: 1, fav: [], viewPicked: true, view: 'stages', ...stored }) }; const g = { document, view, timers: [], asked: [], kept }; const root = g.root = add('main');
  const win = { setTimeout: (fn, ms) => { if (ms >= 5000) { const x = { fn, live: true }; g.timers.push(x); return x; } return setTimeout(fn, ms); }, clearTimeout: (x) => { if (x && typeof x === 'object' && 'live' in x) x.live = false; else clearTimeout(x); }, addEventListener() {}, removeEventListener() {}, URL };
  g.page = mountBranches(DONE({ document, root, tab: add('button'), count: add('span'), win, watching: () => true, storage: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }, openTicket() {}, api: async (_, path) => { g.asked.push(path); return /events/.test(path) ? { events: [] } : structuredClone(g.view); }, shot: async () => new Response('{}', { status: 404 }) }));
  const text = (n) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim(); g.text = text; g.key = (k) => root.querySelectorAll('[data-key]').find((x) => x.dataset.key === k) ?? null; g.press = async (k) => { const b = g.key(k); assert.ok(b, `the button ${k}`); await b.click(); await settle(); };
  g.drawn = () => { const dial = root.dataset.view !== 'stages'; /* the Dial: a label for each branch */ return sorted(root.querySelectorAll(dial ? '[data-row]' : '[data-lane-row]').map((x) => parseInt(dial ? x.dataset.row : x.dataset.laneRow, 16))); }; g.group = (id) => sorted(root.querySelectorAll('[data-lane-row]').filter((x) => x.dataset.group === id).map((x) => parseInt(x.dataset.laneRow, 16)));
  g.finished = () => Number((root.dataset.view === 'dial' ? /^Done \(\d+ h\) (\d+)$/ : /^Finished (\d+)$/).exec(text(g.key(chipOf(root.dataset.view))))?.[1] ?? 0); g.tags = () => Object.fromEntries(root.querySelectorAll('.brtagpick').map((x) => [x.dataset.tag || 'All', Number(text(x.querySelector('.brtagcount')))])); g.cats = () => Object.fromEntries(root.querySelectorAll('.brcat').map((x) => [x.dataset.cat || 'All', Number(text(x.querySelector('.brcatcount')))]));
  g.panel = () => root.querySelectorAll('[role="dialog"]').find((x) => !x.hidden) ?? null; g.bar = () => text(root.querySelector('.brupdated')); g.tick = async () => { for (const x of g.timers.filter((y) => y.live)) { x.live = false; x.fn(); } await settle(); }; await g.page.show(); await settle(); return g;
}
const ALL_IDS = sorted([...LIVE, ...RECENT, ...OLDER, ...BETA_OLD, 300]); const KINDS_OF = (v) => { const out = {}; const once = new Set(); for (const p of v.repos) for (const r of [...p.done, ...p.rows]) if (!once.has(r.id)) { once.add(r.id); out[r.kind] = (out[r.kind] ?? 0) + 1; } return out; };
const COUNTS = { All: 31, alpha: 22, beta: 8, gamma: 1 };
for (const view of ['stages', 'dial']) test(`BRN-T65 s1 ${view}: every branch of the answer is drawn at once, the waiting ones, the complete ones of any age and the closed one`, async (t) => {
  const g = await page(t, { view }); assert.deepEqual(g.drawn(), ALL_IDS); if (view === 'stages') { assert.deepEqual(g.group('landed'), [3, 5, 6]); assert.deepEqual(g.group('finished'), sorted([...RECENT, ...OLDER, ...BETA_OLD, 300])); } for (const k of ['x:done', 'x:done48']) assert.equal(g.key(k), null, k);
});
for (const view of ['stages', 'dial']) test(`BRN-T65 s3 ${view}: the tags count every branch of the window`, async (t) => {
  const g = await page(t, { view }); assert.deepEqual(g.tags(), COUNTS); const kinds = KINDS_OF(g.view); assert.equal(g.cats().All, 31); for (const [k, n] of Object.entries(kinds)) assert.equal(g.cats()[k], n, k);
});
for (const view of ['stages', 'dial']) test(`BRN-T65 s4 ${view}: one project and one category show and count their share`, async (t) => {
  const g = await page(t, { view }); await g.press('t:beta'); assert.deepEqual(g.drawn(), sorted([4, 5, 300, ...BETA_OLD])); assert.equal(g.tags().All, 31, 'a choice changes no count'); await g.press('t:alpha'); assert.deepEqual(g.drawn(), sorted([1, 2, 3, ...RECENT, ...OLDER])); await g.press('t'); await g.press('k:fix'); const fix = ALL_IDS.filter((n) => (n >= 300 ? false : [2, ...RECENT.filter((_, i) => i % 2)].includes(n))); assert.deepEqual(g.drawn(), sorted(fix)); assert.equal(g.cats().fix, fix.length);
});
test('BRN-T65 s1 the group of the waiting ones: its name, its count, open on a first visit; nothing of it in "Needs action"', async (t) => {
  const g = await page(t); const head = g.root.querySelectorAll('.blgroup').find((x) => x.dataset.group === 'landed'); assert.ok(head); assert.equal(g.text(head), 'Merged, waiting for the deploy 3'); assert.equal(head.getAttribute('aria-expanded'), 'true'); assert.deepEqual(g.root.querySelectorAll('.blgroup').map((x) => x.dataset.group), ['building', 'landed', 'finished']); assert.equal(g.key('c:action'), null, 'nobody has to do anything');
});
test('BRN-T65 s3 the project that has only a waiting branch is not idle', async (t) => { const g = await page(t); assert.ok(g.key('t:gamma')); assert.equal(g.key('x:idle').hidden, true); });

// ---- one branch over three answers ----
const over = (g, change) => { g.view = structuredClone(g.view); g.view.now += MIN; change(g.view.repos[0]); };
for (const view of ['stages', 'dial']) test(`BRN-T65 s5 ${view}: the open window goes with its branch: it waits, it is complete, it is gone`, async (t) => {
  const g = await page(t, { view }); const shown = g.root; await g.press(view !== 'stages' ? `b:${hex(3)}` : `w:${hex(3)}`); assert.ok(g.panel(), 'the window'); assert.match(g.text(g.panel()), /Goes live with the next deploy/); const box = g.panel(); g.asked.length = 0;
  over(g, (p) => { const d = done(3, 0); p.rows = p.rows.map((r) => (r.id === d.id ? d : r)); p.done = [structuredClone(d), ...p.done]; }); await g.tick(); assert.ok(g.panel() === box, 'the same window'); assert.match(g.text(box), /in use since 23 Dec 09:30/); assert.doesNotMatch(g.text(box), /Goes live with the next deploy/); assert.ok(g.drawn().includes(3), 'drawn'); assert.equal(g.tags().alpha, 22, 'counted as before'); if (view === 'stages') assert.ok(g.group('finished').includes(3));
  over(g, (p) => { p.rows = p.rows.filter((r) => r.id !== hex(3)); p.done = p.done.filter((r) => r.id !== hex(3)); }); await g.tick(); for (let i = 0; i < 40 && g.panel(); i++) await settle(); assert.ok(g.panel() === null, 'the window is closed'); assert.match(g.bar(), /The open branch left the list/); assert.ok(!g.drawn().includes(3)); assert.equal(g.tags().alpha, 21); assert.ok(g.root === shown);
  assert.ok(g.asked.every((x) => /events/.test(x) || /^\/api\/branches\?window=7$/.test(x)), `one question a round: ${g.asked}`); assert.ok(g.asked.filter((x) => !/events/.test(x)).length <= 2);
});
for (const view of ['stages', 'dial']) test(`BRN-T65 s7 ${view}: the page compares no clock; recent and the age of a branch change nothing, a window stays open`, async (t) => {
  const v = VIEW(); const p = v.repos[0]; const old = p.done.find((r) => r.id === hex(120)); old.recent = true; old.completeAt = NOW - 90 * H; for (const list of [p.rows, p.done]) { const x = list.find((r) => r.id === hex(100)); if (x) x.recent = false; } p.rows = p.rows.filter((r) => r.id !== hex(100)); const g = await page(t, { view }, v); assert.ok(g.drawn().includes(120)); assert.ok(g.drawn().includes(100), 'not recent, still sent, still drawn'); assert.deepEqual(g.drawn(), ALL_IDS);
  await g.press(view === 'dial' ? `b:${hex(127)}` : `w:${hex(127)}`); assert.ok(g.panel()); over(g, (q) => { q.done.find((r) => r.id === hex(127)).completeAt = g.view.now - 900 * 24 * H; q.done.find((r) => r.id === hex(127)).recent = false; }); await g.tick(); assert.ok(g.drawn().includes(127), 'a branch done 900 days ago is drawn when the desk sends it'); assert.ok(g.panel());
});
test('BRN-T65 s8 a fold of the finished ones that was kept stays kept, over the other view and back; a press on its head opens it', async (t) => {
  const g = await page(t, { view: 'stages', folds: { finished: true } }); const open = () => g.key('g:finished').getAttribute('aria-expanded'); assert.equal(open(), 'false', 'on arrival'); await g.press('v:dial'); await g.press('v:stages'); assert.equal(open(), 'false', 'after the other view'); await g.press('g:finished'); assert.equal(open(), 'true'); await g.press('g:finished'); assert.equal(open(), 'false'); await g.press('v:dial'); await g.press('v:stages'); assert.equal(open(), 'false', 'no view opens it again by itself');
});
for (const view of ['stages', 'dial']) test(`BRN-T65 s3 ${view}: a complete branch that stands only among the rows, not in the list of the finished ones, is drawn and counted`, async (t) => {
  const v = VIEW(); v.repos[1].rows.push(done(400, 3, { kind: 'docs' }), done(401, 90, { kind: 'docs' })); const g = await page(t, { view }, v);
  assert.deepEqual(g.tags(), { All: 33, alpha: 22, beta: 10, gamma: 1 }); assert.equal(g.cats().All, 33); assert.ok(g.drawn().includes(400) && g.drawn().includes(401), 'both are sent, both are drawn');
});
