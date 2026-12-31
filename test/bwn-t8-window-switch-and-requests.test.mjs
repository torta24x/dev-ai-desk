// BWN-T8 [sev:high] Dev Desk T-0397: the Branches page keeps and asks for one window: 1, 2, 3, 7 (first), 14, 30 days, All (a drop-down since T-0402); the old switches are gone.
// Owner words (2026-12-30, D19, verbatim): "on dev desk I need to abeable to see the last 7 days branche s"
// BWN-T8 s1 the store: win is today, 7, 30 or all; missing or bad = 7; done and done48 are not read or written any more.
// BWN-T8 s2 requests: the first look asks ?peek=1&window=<kept>, every read ?window=<kept>; never all=1 or repo=.
// BWN-T8 s3 the switch: a radiogroup of Today, 7 days, 30 days, All in the first row; 7 days is checked at first.
// BWN-T8 s4 a press asks again with the new window, keeps it, and a new visit finds it.
// BWN-T8 s5 no Show older, Show quiet, Finished n or Done (48 h) in either view; Group by project and Idle projects stay.
// BWN-T8 s6 a late answer of another window is never drawn; a press while a read runs ends with the pressed window.
// BWN-T8 s7 an id in the address that is not in the answer reads All once, and the choice is not saved.
// Delta 2026-12-30 (T-0397): new. It replaces BRN-T73 (the chip Done (48 h)), whose whole subject is gone.
import { readFileSync } from 'node:fs';
import { readStore, writeStore } from '../public/branches.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { DAY, NOW, OPEN_NAME, PRIVATE_NAME, whenRow, goneRow, windowAnswer } from './helpers/bwn-answer.mjs';

process.env.TZ = 'UTC'; // the day words below are UTC days; every time of the sample is 10:00 or 08:00 or 04:00 UTC, far from a midnight
const WORDS = ['1 day', '2 days', '3 days', '7 days', '14 days', '30 days', 'All']; const IDS = ['1', '2', '3', '7', '14', '30', 'all']; // Delta 2026-12-31 (T-0402, D20): the window is a drop-down of 7 ids
const from = (id) => (id === 'all' ? -Infinity : NOW - Number(id) * DAY);
// The sample answer cut to a window the way the server does: a row stands when its date is in the window; no date only under All; counts.window.total counts what was cut too.
export function answerFor(id, { more = null, plus = [] } = {}) {
  const a = structuredClone(windowAnswer({ id })); const f = from(id);
  for (const r of a.repos) {
    const own = plus.filter((p) => p.repo === r.name).map((p) => p.row); const keep = (x) => (id === 'all' ? true : x.when?.at != null && x.when.at >= f);
    r.rows = [...r.rows, ...own.filter((x) => x.state !== 'gone' && x.state !== 'closed' && !x.done)].filter(keep); r.done = [...r.done, ...own.filter((x) => x.state === 'gone' || x.state === 'closed' || x.done)].filter(keep);
    const m = more == null ? r.counts.window.more : more; const arch = (x) => x.state === 'gone' && x.gone === 'archived'; const only = r.done.filter(arch).length; r.counts.window = { total: r.rows.length + r.done.length - only + m, more: m, archived: only }; // R25: archived-only rows are sent, and counted apart
  }
  return a;
}
// Rows only the 30 days and All hold.
export const OLD = [
  { repo: OPEN_NAME, row: whenRow(OPEN_NAME, 'feature/old-twenty-days', { state: 'open', n: 40, tipAt: NOW - 20 * DAY, when: { at: NOW - 20 * DAY, kind: 'commit' } }) },
  { repo: OPEN_NAME, row: whenRow(OPEN_NAME, 'feature/old-forty-days', { state: 'open', n: 41, tipAt: NOW - 40 * DAY, when: { at: NOW - 40 * DAY, kind: 'commit' } }) },
  { repo: OPEN_NAME, row: goneRow(OPEN_NAME, 'feature/gone-twenty-five-days', { gone: 'deleted', n: 42, tipAt: NOW - 25 * DAY, when: { at: NOW - 25 * DAY, kind: 'deleted' } }) },
];
export const idOf = (name) => { const r = answerFor('all', { plus: OLD }).repos.flatMap((x) => [...x.rows, ...x.done]).find((x) => x.branch === name); assert.ok(r, `a row ${name}`); return r.id; };
export async function rig({ stored = {}, answer = (id) => answerFor(id, { plus: OLD }), shown = true, width = 1888 } = {}) {
  const { mountBranches } = await import('../public/branches.js'); const document = makeDocument(); globalThis.document = document;
  const root = document.createElement('main'); const tab = document.createElement('button'); const count = document.createElement('span'); tab.append('Branches ', count); document.body.append(tab, root);
  const kept = { 'desk-branches': JSON.stringify({ v: 1, fav: [], view: 'stages', viewPicked: true, ...stored }) }; const calls = []; const wait = (ms = 8) => new Promise((r) => setTimeout(r, ms)); const timers = [];
  const win = { setTimeout: (f, ms) => { if (ms >= 5000) { timers.push(f); return {}; } return setTimeout(f, ms); }, clearTimeout: (x) => { if (x && typeof x !== 'object') clearTimeout(x); }, addEventListener() {}, removeEventListener() {}, URL };
  const api = async (m, path) => { calls.push(path); const u = new URL(path, 'http://desk.test'); if (u.pathname === '/api/branches/events') return { events: [] }; if (u.pathname !== '/api/branches') return { run: null }; return structuredClone(await answer(u.searchParams.get('window') ?? 'plain', u)); };
  const page = mountBranches({ document, root, tab, count, win, watching: () => true, storage: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }, openTicket() {}, api, shot: async () => new Response('{}', { status: 404 }) });
  const g = { document, root, tab, count, kept, calls, wait, page, answer };
  const seen = (n) => { for (let q = n; q && q !== document; q = q.parentNode) if (q.hidden) return false; return true; }; g.seen = seen;
  g.text = (n) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim(); g.key = (k) => root.querySelectorAll('[data-key]').find((x) => x.dataset.key === k && seen(x)) ?? null;
  g.press = async (k) => { const b = typeof k === 'string' ? g.key(k) : k; if (!b) throw new Error(`no button ${k}`); await b.click(); await wait(); };
  g.sel = () => root.querySelectorAll('select').find((x) => x.dataset.key === 'x:win'); g.pick = async (word) => { const x = g.sel(); x.value = IDS[WORDS.indexOf(word)]; await document.fire(x, 'change'); await wait(); }; g.radio = (word) => root.querySelectorAll('[role="radio"]').find((b) => g.text(b) === word); /* the views only */ g.checked = () => [WORDS[IDS.indexOf(g.sel().value)]];
  g.store = () => JSON.parse(kept['desk-branches']); g.paths = () => calls.filter((p) => p.startsWith('/api/branches?') || p === '/api/branches').map((p) => new URL(p, 'http://desk.test').searchParams); 
  g.lanes = () => root.querySelectorAll('[data-lane-row]').map((x) => x.dataset.laneRow).sort(); g.dial = () => root.querySelectorAll('[data-spoke]').map((x) => x.dataset.spoke).sort();
  g.tick = async () => { for (const f of timers.splice(0)) f(); await wait(); }; g.until = async (f, ms = 1500) => { for (let t = 0; t < ms; t += 10) { const v = f(); if (v) return v; await wait(10); } return f(); };
  g.names = (id) => root.querySelectorAll('[data-row], [data-key]').filter((x) => x.dataset.row === id || x.dataset.key === `b:${id}`);
  g.open = async (id) => { const x = root.querySelectorAll('[data-key]').find((n) => n.dataset.key === `w:${id}`) ?? g.names(id)[0]; if (!x) return false; if (x.tagName === 'BUTTON') await x.click(); else await document.fire(x, 'keydown', { key: 'Enter' }); await wait(); return true; };
  g.panel = () => root.querySelectorAll('[role="dialog"]').find((x) => seen(x)) ?? null; g.setView = async (v) => { await g.press(`v:${v}`); };
  await page.prime(); if (shown) await page.show(); await wait(); return g;
}
const rowOf = (g, id) => g.root.querySelectorAll('[data-lane-row]').find((x) => x.dataset.laneRow === id) ?? g.root.querySelectorAll('[data-spoke]').find((x) => x.dataset.spoke === id) ?? null;
export const isArch = (x) => x.state === 'gone' && x.gone === 'archived';
const endedOf = (n) => { if (!n) return null; if (n.dataset.ended) return n.dataset.ended; const inner = n.querySelector?.('[data-ended]'); if (inner) return inner.dataset.ended; for (let q = n.parentNode; q?.getAttribute; q = q.parentNode) if (q.dataset?.ended) return q.dataset.ended; return null; };

const store = (s) => readStore({ getItem: () => JSON.stringify({ v: 1, ...s }) });

test('BWN-T8 s1 the window in the store: 7 at first, six good values kept, anything else is 7, the old keys are gone', () => {
  assert.equal(readStore({ getItem: () => null }).win, '7'); assert.equal(store({}).win, '7');
  for (const id of IDS) assert.equal(store({ win: id }).win, id, id);
  for (const bad of ['week', '', null, 7, 30, ['7'], {}, 'ALL', 'Today', '4', '01']) assert.equal(store({ win: bad }).win, '7', JSON.stringify(bad)); assert.equal(store({ win: 'today' }).win, '1', 'a kept today opens as 1 day (T-0402, D20)');
  const old = store({ done: true, done48: true }); assert.equal('done' in old, false, 'done is gone'); assert.equal('done48' in old, false, 'done48 is gone'); assert.equal(old.win, '7', 'an old store has the first window');
  const put = {}; writeStore({ setItem: (k, v) => { put[k] = v; } }, { ...store({ win: 'all', done: true }), viewPicked: true }); const saved = JSON.parse(Object.values(put)[0]); assert.equal(saved.win, 'all'); assert.equal('done' in saved || 'done48' in saved, false);
});
test('BWN-T8 s2 the first look and every read name the window; nothing asks for all=1 or a project', async () => {
  const g = await rig(); const first = g.paths()[0]; assert.equal(first.get('peek'), '1', 'prime peeks'); assert.equal(first.get('window'), '7'); assert.deepEqual([...first.keys()].sort(), ['peek', 'window']);
  const read = g.paths()[1]; assert.equal(read.get('window'), '7'); assert.equal(read.has('peek'), false); assert.deepEqual([...read.keys()], ['window']);
  await g.tick(); for (const p of g.paths()) { assert.equal(p.has('all'), false); assert.equal(p.has('repo'), false); assert.ok(IDS.includes(p.get('window')), p.toString()); }
  const kept30 = await rig({ stored: { win: '30' } }); assert.deepEqual(kept30.paths().map((p) => p.get('window')), ['30', '30'], 'the kept window, both asks');
});
test('BWN-T8 s3 the switch stands in the first row with the views: one drop-down, 7 days chosen', async () => { // Delta 2026-12-31 (T-0402, D20): was four buttons
  const g = await rig(); const sel = g.sel(); assert.ok(sel, 'a drop-down'); assert.equal(sel.tagName, 'SELECT'); assert.deepEqual(sel.querySelectorAll('option').map((o) => g.text(o)), WORDS); assert.deepEqual(g.checked(), ['7 days']); assert.ok(sel.getAttribute('aria-label'), 'a name');
  assert.ok(g.root.querySelector('.brtop').contains(sel), 'in the first row'); const views = g.root.querySelectorAll('[role="radio"]').filter((b) => ['Stages', 'Dial'].includes(g.text(b)))[0].parentNode; assert.ok(views !== sel.parentNode && views.parentNode === sel.parentNode.parentNode, 'beside the view switch');
  assert.equal(g.root.querySelectorAll('[role="radio"]').filter((b) => WORDS.includes(g.text(b))).length, 0, 'no buttons of windows');
  for (const id of IDS) { const h = await rig({ stored: { win: id } }); assert.deepEqual(h.checked(), [WORDS[IDS.indexOf(id)]], id); }
});
test('BWN-T8 s4 a press asks for the window, keeps it, and a new visit starts on it', async () => {
  const g = await rig(); g.calls.length = 0; await g.pick('30 days'); assert.equal(g.paths().at(-1).get('window'), '30'); assert.deepEqual(g.checked(), ['30 days']); assert.equal(g.store().win, '30');
  assert.ok(g.lanes().includes(idOf('feature/old-twenty-days')), '30 days holds the branch of 20 days'); await g.pick('7 days'); assert.ok(!g.lanes().includes(idOf('feature/old-twenty-days')), '7 days does not');
  await g.pick('1 day'); assert.equal(g.store().win, '1'); assert.equal(g.lanes().length, 4, '1 day: the pushed one and the one that waits for the deploy, in both projects (the done ones are hidden at first)');
  const again = await rig({ stored: g.store() }); assert.deepEqual(again.checked(), ['1 day']); assert.equal(again.paths().at(-1).get('window'), '1');
});
test('BWN-T8 s5 no Show older, Show quiet, Finished n or Done (48 h) switch, in Stages or the Dial; Group by project and Idle projects stay', async () => {
  const g = await rig(); for (const view of ['stages', 'dial']) {
    await g.setView(view); for (const k of ['x:done', 'x:done48', 'x:older', 'x:quiet']) assert.equal(g.root.querySelector(`[data-key="${k}"]`), null, `${view} ${k}`);
    const switches = g.root.querySelectorAll('button').map((b) => g.text(b)).join(' | '); assert.doesNotMatch(switches, /Show older|Hide older|Show quiet|Hide quiet|Done \(\d+ h\)/, view); assert.doesNotMatch(g.text(g.root), /Show older|Hide older|Show quiet|Hide quiet|Done \(\d+ h\)/, view);
  }
  await g.setView('stages'); assert.ok(g.root.querySelector('[data-key="x:by"]'), 'Group by project'); assert.match(g.text(g.root), /Group by project/); assert.match(g.text(g.root), /More/); assert.ok(g.root.querySelector('[data-key="x:idle"]'), 'Idle projects');
  const old = await rig({ stored: { done: true, done48: true } }); for (const view of ['stages', 'dial']) { await old.setView(view); assert.equal(old.root.querySelector('[data-key="x:done"], [data-key="x:done48"]'), null, `an old store, ${view}`); assert.doesNotMatch(old.text(old.root), /Done \(\d+ h\)/, `an old store, ${view}`); }
  assert.doesNotMatch(readFileSync(new URL('../public/branches.js', import.meta.url), 'utf8'), /kept\.done48|kept\.done\b|x:older|x:quiet|olderBtn|quietBtn|doneBtn/, 'no code of the old switches');
});
test('BWN-T8 s6 a late answer of another window is not drawn; a press while a read runs ends with the pressed window', async () => {
  let held = null; let release = null; const g = await rig({ answer: (id) => { if (id === '7' && held) { const a = answerFor('7', { plus: OLD }); a.repos[0].rows.push(whenRow(OPEN_NAME, 'feature/late-answer-of-seven', { state: 'open', n: 50, tipAt: NOW - DAY, when: { at: NOW - DAY, kind: 'commit' } })); return held.then(() => a); } return answerFor(id, { plus: OLD }); } });
  held = new Promise((r) => { release = r; }); await g.tick(); /* a read of 7 is out and waits */ const pressed = g.pick('30 days'); /* the page may hold the press until the read ends */ release(); await pressed; await g.wait(); const done = await g.until(() => g.paths().some((p) => p.get('window') === '30') && g.lanes().includes(idOf('feature/old-twenty-days')));
  assert.ok(done, 'the read of 30 days came and was drawn'); await g.wait(30); assert.ok(g.lanes().includes(idOf('feature/old-twenty-days')), 'still 30 days'); assert.deepEqual(g.checked(), ['30 days']); assert.equal(g.store().win, '30');
  assert.ok(!g.root.querySelectorAll('[data-lane-row]').some((x) => /late-answer-of-seven/.test(g.text(x))), 'the late answer of 7 days is not on the page');
});
test('BWN-T8 s6 an answer that says another window than the one asked for is dropped, whatever its rows', async () => {
  const g = await rig({ answer: (id) => { const a = answerFor(id, { plus: OLD }); if (id === '30') a.window.id = '7'; return a; } }); await g.pick('30 days'); await g.wait(30);
  assert.ok(!g.lanes().includes(idOf('feature/old-twenty-days')), 'a mislabelled answer is not drawn'); assert.equal(g.store().win, '30', 'the choice itself stays');
});
test('BWN-T8 s7 an id that is not in the answer reads All once and is not saved; one that is in no answer says so', async () => {
  const g = await rig(); const id = idOf('feature/old-forty-days'); g.calls.length = 0; const ok = await g.page.open([id]); assert.equal(ok, true, 'found under All'); assert.ok(g.paths().some((p) => p.get('window') === 'all'), 'All was read'); assert.equal(g.store().win ?? '7', '7', 'not saved');
  const h = await rig(); h.calls.length = 0; assert.equal(await h.page.open(['0'.repeat(16)]), false, 'in no window'); assert.equal(h.paths().filter((p) => p.get('window') === 'all').length, 1, 'All once'); assert.equal(h.store().win ?? '7', '7'); assert.match(h.text(h.root), /no longer in the list/);
});
