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
  g.page = mountBranches({ document, root, tab: add('button'), count: add('span'), win, watching: () => true, storage: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }, openTicket() {}, api: async (_, path) => { g.asked.push(path); return /events/.test(path) ? { events: [] } : structuredClone(g.view); }, shot: async () => new Response('{}', { status: 404 }) });
  const text = (n) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim(); g.text = text; g.key = (k) => root.querySelectorAll('[data-key]').find((x) => x.dataset.key === k) ?? null; g.press = async (k) => { const b = g.key(k); assert.ok(b, `the button ${k}`); await b.click(); await settle(); };
  g.drawn = () => { const dial = root.dataset.view !== 'stages'; /* the Dial: a label for each branch */ return sorted(root.querySelectorAll(dial ? '[data-row]' : '[data-lane-row]').map((x) => parseInt(dial ? x.dataset.row : x.dataset.laneRow, 16))); }; g.group = (id) => sorted(root.querySelectorAll('[data-lane-row]').filter((x) => x.dataset.group === id).map((x) => parseInt(x.dataset.laneRow, 16)));
  g.finished = () => Number((root.dataset.view === 'dial' ? /^Done \(\d+ h\) (\d+)$/ : /^Finished (\d+)$/).exec(text(g.key(chipOf(root.dataset.view))))?.[1] ?? 0); g.tags = () => Object.fromEntries(root.querySelectorAll('.brtagpick').map((x) => [x.dataset.tag || 'All', Number(text(x.querySelector('.brtagcount')))])); g.cats = () => Object.fromEntries(root.querySelectorAll('.brcat').map((x) => [x.dataset.cat || 'All', Number(text(x.querySelector('.brcatcount')))]));
  g.panel = () => root.querySelectorAll('[role="dialog"]').find((x) => !x.hidden) ?? null; g.bar = () => text(root.querySelector('.brupdated')); g.tick = async () => { for (const x of g.timers.filter((y) => y.live)) { x.live = false; x.fn(); } await settle(); }; await g.page.show(); await settle(); return g;
}
// T-0235 (12-24), owner: "whatever has been done branches, right, for the past 48 hours or 28 hours, I should be able to toggle see and unsee them. Right now there's no option to unsee them, so I'm not able to see exactly which branches are actually pending."
test('BRN-T65 s1 dial: with no press only what is pending is drawn, the waiting ones too; nothing complete, also when "Finished n" is on in Stages', async (t) => { for (const stored of [{}, { done: true }]) { const g = await page(t, { view: 'dial', ...stored }); assert.deepEqual(g.drawn(), LIVE); assert.equal(g.key('x:done48').getAttribute('aria-pressed'), 'false'); g.page.hide(); } });
test('BRN-T65 s2 dial: "Done (48 h) 24": the press adds each one that is complete since less than 48 h, a second one takes them away', async (t) => {
  const g = await page(t, { view: 'dial' }); assert.equal(g.text(g.key('x:done48')), 'Done (48 h) 24'); assert.ok(!g.key('x:done') || g.key('x:done').hidden, 'one switch'); await g.press('x:done48'); assert.deepEqual(g.drawn(), sorted([...LIVE, ...DAYS])); assert.equal(g.key('x:done48').getAttribute('aria-pressed'), 'true'); assert.equal(g.finished(), 24); await g.press('x:done48'); assert.deepEqual(g.drawn(), LIVE);
});
for (const view of ['stages', 'dial']) {
  if (view !== 'dial') test(`BRN-T65 s1 ${view}: with no press the waiting and all recent complete ones are drawn, nothing older`, async (t) => { const g = await page(t, { view }); assert.deepEqual(g.drawn(), sorted([...LIVE, ...RECENT])); if (view === 'stages') { assert.deepEqual(g.group('landed'), [3, 5, 6]); assert.deepEqual(g.group('finished'), RECENT); } });
  if (view !== 'dial') test(`BRN-T65 s2 ${view}: "Finished 21" is eleven recent ones and ten more; the press adds the ten, a second one takes them away`, async (t) => {
    const g = await page(t, { view }); assert.equal(g.finished(), 21); await g.press('x:done'); assert.deepEqual(g.drawn(), sorted([...LIVE, ...RECENT, ...TEN])); assert.equal(g.key('x:done').getAttribute('aria-pressed'), 'true'); assert.equal(g.finished(), 21); if (view === 'stages') assert.deepEqual(g.group('finished'), sorted([...RECENT, ...TEN])); await g.press('x:done'); assert.deepEqual(g.drawn(), sorted([...LIVE, ...RECENT]));
  });
  test(`BRN-T65 s3 ${view}: the tags count what is not finished, before and after the press`, async (t) => {
    const g = await page(t, { view }); for (let i = 0; i < 2; i++) { assert.deepEqual(g.tags(), { All: 6, alpha: 3, beta: 2, gamma: 1 }); assert.equal(g.cats().All, 6); assert.deepEqual([g.cats().feature, g.cats().fix, g.cats().docs], [4, 1, 1]); await g.press(chipOf(view)); }
  });
  test(`BRN-T65 s4 ${view}: one project and one category show and count their share`, async (t) => {
    const all = view === 'dial' ? DAYS : [...RECENT, ...TEN]; const g = await page(t, { view, done: true, done48: true }); await g.press('t:beta'); const own = all.filter((n) => n >= 200); assert.equal(g.finished(), own.length); assert.deepEqual(g.drawn(), sorted([4, 5, ...own])); await g.press('t:alpha'); assert.equal(g.finished(), all.length - own.length); assert.deepEqual(g.drawn(), sorted([1, 2, 3, ...all.filter((n) => n < 200)])); await g.press('t'); await g.press('k:fix'); assert.deepEqual(g.drawn(), [2, 101, 103, 105, 107, 109]); assert.equal(g.finished(), 5);
  });
}
test('BRN-T65 s1 the group of the waiting ones: its name, its count, open on a first visit; nothing of it in "Needs action"', async (t) => {
  const g = await page(t); const head = g.root.querySelectorAll('.blgroup').find((x) => x.dataset.group === 'landed'); assert.ok(head); assert.equal(g.text(head), 'Merged, waiting for the deploy 3'); assert.equal(head.getAttribute('aria-expanded'), 'true'); assert.deepEqual(g.root.querySelectorAll('.blgroup').map((x) => x.dataset.group), ['building', 'landed', 'finished']); assert.equal(g.key('c:action'), null, 'nobody has to do anything');
});
test('BRN-T65 s3 the project that has only a waiting branch is not idle', async (t) => { const g = await page(t); assert.ok(g.key('t:gamma')); assert.equal(g.key('x:idle').hidden, true); });

// ---- one branch over three answers ----
const over = (g, change) => { g.view = structuredClone(g.view); g.view.now += MIN; change(g.view.repos[0]); };
// T-0235 (12-24), owner: "whatever has been done branches, right, for the past 48 hours or 28 hours, I should be able to toggle see and unsee them. Right now there's no option to unsee them, so I'm not able to see exactly which branches are actually pending."
for (const [view, chip] of [['stages'], ['dial', false], ['dial', true]]) test(`BRN-T65 s5 ${view}${chip ? ', the chip on' : ''}: the open window goes with its branch: it waits, it is complete, it is gone`, async (t) => {
  const g = await page(t, { view, done48: chip === true }); const shown = g.root; await g.press(view !== 'stages' ? `b:${hex(3)}` : `w:${hex(3)}`); assert.ok(g.panel(), 'the window'); assert.match(g.text(g.panel()), /Goes live with the next deploy/); const box = g.panel(); g.asked.length = 0;
  over(g, (p) => { const d = done(3, 0); p.rows = p.rows.map((r) => (r.id === d.id ? d : r)); p.done = [structuredClone(d), ...p.done]; }); await g.tick(); assert.ok(g.panel() === box, 'the same window'); assert.match(g.text(box), /in use since 23 Dec 09:30/); assert.doesNotMatch(g.text(box), /Goes live with the next deploy/); assert.equal(g.drawn().includes(3), chip !== false, 'drawn'); assert.equal(g.finished(), view === 'dial' ? 25 : 22); assert.equal(g.tags().alpha, 2); if (view === 'stages') assert.ok(g.group('finished').includes(3));
  over(g, (p) => { p.rows = p.rows.filter((r) => r.id !== hex(3)); p.done = p.done.filter((r) => r.id !== hex(3)); }); await g.tick(); for (let i = 0; i < 40 && g.panel(); i++) await settle(); assert.ok(g.panel() === null, 'the window is closed'); assert.match(g.bar(), /The open branch left the list/); assert.ok(!g.drawn().includes(3)); assert.ok(g.root === shown);
  assert.deepEqual([...new Set(g.asked.filter((x) => !/events/.test(x)))], ['/api/branches'], 'one plain question a round'); assert.ok(g.asked.filter((x) => !/events/.test(x)).length <= 2);
});
test('BRN-T65 s5 after a day it leaves the drawing and stands behind "Finished n"; an open window stays, for its row is still known', async (t) => {
  const g = await page(t); await g.press(`w:${hex(110)}`); assert.ok(g.panel()); over(g, (p) => { p.rows = p.rows.filter((r) => r.id !== hex(110)); p.done.find((r) => r.id === hex(110)).recent = false; }); await g.tick(); assert.ok(!g.drawn().includes(110)); assert.ok(g.panel()); assert.equal(g.finished(), 20); await g.press('x:done'); assert.ok(g.drawn().includes(110));
});
// T-0235 (12-24), owner: "whatever has been done branches, right, for the past 48 hours or 28 hours, I should be able to toggle see and unsee them. Right now there's no option to unsee them, so I'm not able to see exactly which branches are actually pending."
test('BRN-T65 s5 dial: after 48 h it leaves the drawing and the count, with the chip on; an open window stays, for its row is still known', async (t) => {
  const g = await page(t, { view: 'dial', done48: true }); await g.press(`b:${hex(127)}`); assert.ok(g.panel()); const late = (at) => over(g, (p) => { p.done.find((r) => r.id === hex(127)).completeAt = at(g.view.now); }); late((now) => now - 48 * H + MIN); await g.tick(); assert.ok(g.drawn().includes(127), 'one minute before'); assert.equal(g.finished(), 24); late((now) => now - 48 * H); await g.tick(); assert.ok(!g.drawn().includes(127), 'at 48 h'); assert.equal(g.finished(), 23); assert.ok(g.panel());
});
// T-0235 (12-24), owner: "whatever has been done branches, right, for the past 48 hours or 28 hours, I should be able to toggle see and unsee them. Right now there's no option to unsee them, so I'm not able to see exactly which branches are actually pending."
test('BRN-T65 s6 dial: the chip off closes the window of each complete one, that of a pending one stays', async (t) => {
  for (const id of [100, 120]) { const g = await page(t, { view: 'dial', done48: true }); await g.press(`b:${hex(id)}`); assert.ok(g.panel()); await g.press('x:done48'); for (let i = 0; i < 40 && g.panel(); i++) await settle(); assert.ok(g.panel() === null, String(id)); await g.press('x:done48'); await g.press(`b:${hex(3)}`); await g.press('x:done48'); for (let i = 0; i < 5; i++) await settle(); assert.ok(g.panel(), 'it waits: still drawn, still open'); g.page.hide(); }
});
test('BRN-T65 s6 Finished off: the window of an older one goes, that of a recent one stays', async (t) => {
  const g = await page(t, { done: true }); await g.press(`w:${hex(100)}`); await g.press('x:done'); for (let i = 0; i < 5; i++) await settle(); assert.ok(g.panel(), 'still drawn, still open'); await g.press('x:done'); await g.press(`w:${hex(120)}`); await g.press('x:done'); for (let i = 0; i < 40 && g.panel(); i++) await settle(); assert.ok(g.panel() === null);
});
test('BRN-T65 s7 the desk says what is recent; the page compares no clock', async (t) => {
  const v = VIEW(); const p = v.repos[0]; const old = p.done.find((r) => r.id === hex(120)); old.recent = true; old.completeAt = NOW - 90 * H; p.rows.push(structuredClone(old)); for (const list of [p.rows, p.done]) { const x = list.find((r) => r.id === hex(100)); x.recent = false; } p.rows = p.rows.filter((r) => r.id !== hex(100)); for (const view of ['stages']) { const g = await page(t, { view }, v); assert.ok(g.drawn().includes(120)); assert.ok(!g.drawn().includes(100)); g.page.hide(); }
});
// T-0235 (12-24), owner: "whatever has been done branches, right, for the past 48 hours or 28 hours, I should be able to toggle see and unsee them. Right now there's no option to unsee them, so I'm not able to see exactly which branches are actually pending."
test('BRN-T65 s7 dial: the 48 h run from completeAt by the clock of the answer, never by that of the browser; recent says nothing there; the hours are those of the desk', async (t) => {
  const v = VIEW(); const past = (x) => (x == null ? x : x - 900 * 24 * H); v.now = past(v.now); for (const r of v.repos) for (const x of [...r.rows, ...r.done]) for (const k of ['completeAt', 'usedAt', 'doneAt', 'movedAt']) x[k] = past(x[k]); for (const x of v.repos[0].done) x.recent = false; v.repos[0].rows = v.repos[0].rows.filter((x) => !x.completeAt); const g = await page(t, { view: 'dial', done48: true }, v); assert.deepEqual(g.drawn(), sorted([...LIVE, ...DAYS])); g.page.hide();
  const day = { ...VIEW(), doneHours: 24 }; const h = await page(t, { view: 'dial', done48: true }, day); assert.equal(h.text(h.key('x:done48')), 'Done (24 h) 11'); assert.deepEqual(h.drawn(), sorted([...LIVE, ...RECENT]));
});
test('BRN-T65 s8 a group that was kept folded stays folded in Stages, also with "Finished n" still on from an earlier visit', async (t) => {
  for (const view of ['stages']) {
    const g = await page(t, { view, done: true, folds: { finished: true } }); const open = () => g.key('g:finished').getAttribute('aria-expanded'); assert.equal(open(), 'false', `${view}: on arrival`); await g.press('v:dial'); await g.press('v:stages'); assert.equal(open(), 'false', `${view}: after the other view`);
  }
});
for (const view of ['stages', 'dial']) test(`BRN-T65 s3 ${view}: a complete branch that stands only among the rows, not in the list of the finished ones, counts in no tag`, async (t) => {
  const v = VIEW(); v.repos[1].rows.push(done(400, 3, { kind: 'docs' }), done(401, 90, { kind: 'docs' })); const g = await page(t, { view }, v);
  for (let i = 0; i < 2; i++) { assert.deepEqual(g.tags(), { All: 6, alpha: 3, beta: 2, gamma: 1 }); assert.deepEqual([g.cats().All, g.cats().docs], [6, 1]); assert.equal(g.drawn().includes(400), view === 'stages' || i === 1, 'the recent one: on the Dial with the chip'); assert.ok(!g.drawn().includes(401), 'the old one is not'); await g.press(chipOf(view)); }
});
// T-0235 (12-24), owner: "whatever has been done branches, right, for the past 48 hours or 28 hours, I should be able to toggle see and unsee them. Right now there's no option to unsee them, so I'm not able to see exactly which branches are actually pending."
test('BRN-T65 s8 the fold of the finished ones is kept in Stages; the chip of the Dial leaves it and "Finished n" as they were', async (t) => {
  const open = (g) => g.key('g:finished').getAttribute('aria-expanded'); const g = await page(t); await g.press('g:finished'); assert.equal(open(g), 'false'); await g.press('x:done'); assert.equal(open(g), 'true', 'a press shows them'); await g.press('v:dial'); for (const on of ['true', 'false']) { await g.press('x:done48'); assert.equal(g.key('x:done48').getAttribute('aria-pressed'), on); } await g.press('v:stages'); assert.deepEqual([open(g), g.key('x:done').getAttribute('aria-pressed')], ['true', 'true'], 'the chip did not touch it'); await g.press('x:done'); assert.equal(open(g), 'false', 'folded, as it was kept');
  await g.press('x:done'); assert.equal(open(g), 'true'); await g.press('g:finished'); assert.equal(open(g), 'false'); await g.press('v:dial'); await g.press('v:stages'); assert.equal(open(g), 'false', 'no view opens it again by itself');
});
