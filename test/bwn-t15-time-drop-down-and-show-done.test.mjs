// BWN-T15 [sev:high] Dev Desk T-0402: the Branches page: a time drop-down (1, 2, 3, 7, 14, 30 days, All) and a "Show done" toggle (off at first).
// Owner words (2026-12-31, D20, verbatim): "rather having today 7 day, 30 days, let's have a drop down to select from past 1 day, 2 days, 7 days"
// Owner words (2026-12-31, D21, verbatim): "toggle to show and hide done branches ... the done branches and non-done branches all are looking together. It is very hard to distinguish"
// BWN-T15 s1 the select holds the 7 windows, 7 days first; a change to 1 day asks ?window=1 and is kept; a kept today opens as 1 day (D20).
// BWN-T15 s2 first visit: toggle off, no done row, no Finished, no "more finished", no Archived only, in both Stages groupings and on the Dial; a press sends no request, is kept, shows them (D21).
// BWN-T15 s3 on: Finished stands below Quiet and Base branches; by project one Finished group after the last project; on the Dial the done lines of a sector stand last.
// BWN-T15 s4 numbers off and on: tab, tags, kinds, toggle; a cut of done rows only; "Needs action" is the same off and on.
// BWN-T15 s5 a link to a done branch with the toggle off: its window opens, the row is drawn, the store keeps the toggle off, the row leaves when the window shuts.
// BWN-T15 s6 only done branches: the text and its button; the pick "Closed" shows its rows with the toggle off.
// Delta 2026-12-31 (T-0402, D20, D21): new.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { archivedOnly, endedOf } from '../public/branch-progress.js';
import { windowAnswer } from './helpers/bwn-answer.mjs';

process.env.TZ = 'UTC';
const IDS = ['1', '2', '3', '7', '14', '30', 'all']; const WORDS = ['1 day', '2 days', '3 days', '7 days', '14 days', '30 days', 'All'];
// The sample answer with counts.window.done added the way the server counts it: finished rows that are not archive-only.
const answerOf = (id, edit = () => {}) => {
  const a = structuredClone(windowAnswer({ id }));
  for (const r of a.repos) { const d = [...r.rows, ...r.done].filter((x) => endedOf(x) != null && !archivedOnly(x)).length; r.counts.window.done = d; }
  edit(a); return a;
};
const all = (a) => a.repos.flatMap((r) => [...r.rows, ...r.done].map((x) => ({ ...x, repo: r.name })));
const doneIds = (a) => all(a).filter((x) => endedOf(x) != null).map((x) => x.id);
const openIds = (a) => all(a).filter((x) => endedOf(x) == null).map((x) => x.id);
async function rig({ stored = {}, answer = answerOf, view = 'stages', by = null } = {}) {
  const { mountBranches } = await import('../public/branches.js'); const document = makeDocument(); globalThis.document = document;
  const root = document.createElement('main'); const tab = document.createElement('button'); const count = document.createElement('span'); tab.append('Branches ', count); document.body.append(tab, root);
  const kept = { 'desk-branches': JSON.stringify({ v: 1, fav: [], view, viewPicked: true, ...(by ? { by } : {}), ...stored }) }; const calls = []; const wait = (ms = 8) => new Promise((r) => setTimeout(r, ms));
  const win = { setTimeout: (f, ms) => (ms >= 5000 ? {} : setTimeout(f, ms)), clearTimeout: (x) => { if (x && typeof x !== 'object') clearTimeout(x); }, addEventListener() {}, removeEventListener() {}, URL };
  const api = async (m, path) => { calls.push(path); const u = new URL(path, 'http://desk.test'); if (u.pathname === '/api/branches/events') return { events: [] }; if (u.pathname !== '/api/branches') return { run: null }; return structuredClone(await answer(u.searchParams.get('window') ?? 'plain')); };
  const page = mountBranches({ document, root, tab, count, win, watching: () => true, storage: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }, openTicket() {}, api, shot: async () => new Response('{}', { status: 404 }) });
  const g = { document, root, count, kept, calls, wait, page };
  g.text = (n) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim(); g.key = (k) => root.querySelectorAll('[data-key]').find((x) => x.dataset.key === k) ?? null;
  g.press = async (k) => { const b = typeof k === 'string' ? g.key(k) : k; if (!b) throw new Error(`no button ${k}`); await b.click(); await wait(); };
  g.store = () => JSON.parse(kept['desk-branches']); g.lanes = () => root.querySelectorAll('[data-lane-row]').map((x) => x.dataset.laneRow); g.dial = () => root.querySelectorAll('[data-spoke]').map((x) => x.dataset.spoke);
  g.heads = () => root.querySelectorAll('.blgroup').map((x) => g.text(x.querySelector('.bllabel'))); g.asked = () => calls.filter((p) => p.startsWith('/api/branches?')).map((p) => new URL(p, 'http://desk.test').searchParams);
  await page.prime(); await page.show(); await wait(); return g;
}

test('BWN-T15 s1 the select holds the 7 windows, 7 days first; a change to 1 day asks ?window=1 and is kept; a kept today opens as 1 day', async () => {
  const g = await rig(); const sel = g.key('x:win'); assert.ok(sel, 'the select'); assert.equal(sel.tagName, 'SELECT'); assert.equal(sel.getAttribute('aria-label'), 'Time window');
  const opts = sel.querySelectorAll('option'); assert.deepEqual(opts.map((o) => o.value), IDS); assert.deepEqual(opts.map((o) => g.text(o)), WORDS); assert.equal(sel.value, '7'); assert.equal(g.root.querySelectorAll('[role="radio"]').filter((b) => /day|All|Today/.test(g.text(b))).length, 0, 'no buttons of windows');
  sel.value = '1'; await g.document.fire(sel, 'change'); await g.wait(); assert.equal(g.asked().at(-1).get('window'), '1'); assert.equal(g.store().win, '1'); assert.equal(g.key('x:win').value, '1');
  const back = await rig({ stored: g.store() }); assert.equal(back.key('x:win').value, '1'); assert.equal(back.asked()[0].get('window'), '1');
  const old = await rig({ stored: { win: 'today' } }); assert.equal(old.key('x:win').value, '1'); assert.equal(old.asked().at(-1).get('window'), '1'); assert.equal(old.store().win, '1', 'written back clean');
  const bad = await rig({ stored: { win: '5' } }); assert.equal(bad.key('x:win').value, '7');
});

test('BWN-T15 s2 first visit: no done row anywhere; a press sends no request, is kept and shows them', async () => {
  const a = answerOf('7'); const done = doneIds(a); const open = openIds(a); const waiting = all(a).find((x) => x.branch.endsWith('merged-waits-for-deploy')).id;
  for (const by of ['action', 'project']) {
    const g = await rig({ by }); const lanes = g.lanes(); assert.ok(lanes.includes(waiting), `${by}: merged and waiting is there`); assert.deepEqual(lanes.filter((id) => done.includes(id)), [], `${by}: no done row`);
    assert.deepEqual(lanes.sort(), [...open].sort()); assert.ok(!g.heads().some((h) => /Finished|Archived only/.test(h)), `${by}: no Finished, no Archived only`); assert.equal(g.root.querySelectorAll('.blmorefin').length, 0);
    const btn = g.key('x:showdone'); assert.equal(btn.getAttribute('aria-pressed'), 'false'); assert.equal(g.text(btn.querySelector('.brshown')), String(done.length - 4)); assert.equal(g.store().showDone, undefined); // 4 archive-only rows are done but not counted
    const n = g.calls.length; await g.press('x:showdone'); assert.equal(g.calls.length, n, 'no request'); assert.equal(g.store().showDone, true); assert.equal(g.key('x:showdone').getAttribute('aria-pressed'), 'true');
    assert.ok(g.lanes().includes(done[0]), `${by}: done rows are there`); assert.ok(g.heads().some((h) => /Finished/.test(h)));
    await g.press('x:showdone'); assert.equal(g.store().showDone, undefined, 'off is not written'); assert.deepEqual(g.lanes().filter((id) => done.includes(id)), []);
  }
  const d = await rig({ view: 'dial' }); assert.deepEqual(d.dial().filter((id) => done.includes(id)), []); assert.ok(d.dial().includes(waiting)); assert.equal(d.root.querySelectorAll('[data-ended]').length, 0);
  await d.press('x:showdone'); assert.ok(d.dial().includes(done[0])); assert.ok(d.root.querySelectorAll('[data-ended]').length > 0);
  const on = await rig({ view: 'dial', stored: { showDone: true } }); assert.ok(on.dial().includes(done[0]), 'kept');
});

test('BWN-T15 s3 on: Finished below Quiet and Base; one Finished group by project; on the Dial the done lines stand last in a sector', async () => {
  const a = answerOf('7'); const done = new Set(doneIds(a));
  const g = await rig({ stored: { showDone: true } }); const h = g.heads(); const at = (re) => h.findIndex((x) => re.test(x)); assert.ok(at(/Finished/) > at(/Quiet/), 'after Quiet'); assert.ok(at(/Finished/) > at(/Base branches/), 'after Base'); assert.ok(at(/Archived only/) > at(/Finished/));
  const p = await rig({ stored: { showDone: true }, by: 'project' }); const ph = p.heads(); assert.equal(ph.filter((x) => /Finished/.test(x)).length, 1); assert.equal(ph.findIndex((x) => /Finished/.test(x)), ph.length - 2, 'after the last project, before Archived only'); assert.deepEqual(ph.slice(0, 2), ['alpha', 'vault']);
  const d = await rig({ stored: { showDone: true }, view: 'dial' }); const repo = new Map(all(a).map((x) => [x.id, x.repo]));
  for (const name of ['alpha', 'vault']) { const ids = d.dial().filter((id) => repo.get(id) === name); const first = ids.findIndex((id) => done.has(id)); assert.ok(first > 0, `${name}: has done lines`); assert.ok(ids.slice(first).every((id) => done.has(id)), `${name}: the done lines stand together at the end`); }
});

test('BWN-T15 s4 numbers off and on: tab, tags, kinds, toggle; a cut of done rows only; Needs action is the same', async () => {
  const sum = (g, sel, id) => g.root.querySelectorAll(sel).filter((b) => b.dataset[id]).reduce((n, b) => n + Number(g.text(b.querySelector('.brcatcount') ?? b.querySelector('.brtagcount'))), 0);
  const off = await rig(); const on = await rig({ stored: { showDone: true } });
  assert.equal(off.count.textContent, '15'); assert.equal(on.count.textContent, '23'); // alpha 6 and vault 13 - 4 = 9, off; 10 and 13 on
  assert.equal(sum(off, '.brtagpick', 'tag'), 15); assert.equal(sum(on, '.brtagpick', 'tag'), 23); assert.equal(sum(off, '.brcat', 'cat'), 12); assert.equal(sum(on, '.brcat', 'cat'), 20);
  const need = (g) => g.text(g.root.querySelectorAll('.brpick').find((b) => b.dataset.count === 'action')?.querySelector('.brpickn')); assert.equal(need(off), need(on));
  assert.equal(off.text(off.key('x:showdone').querySelector('.brshown')), '8'); assert.equal(on.text(on.key('x:showdone').querySelector('.brshown')), '8');
  // 3 rows of vault are cut and the desk says 7 done in all, 4 sent: all 3 cut rows were done.
  const cutDone = (a) => { a.repos[1].counts.window.done = 7; };
  const o2 = await rig({ answer: (id) => answerOf(id, cutDone) }); const n2 = await rig({ answer: (id) => answerOf(id, cutDone), stored: { showDone: true } });
  assert.equal(o2.count.textContent, '12'); assert.equal(o2.root.querySelectorAll('.brcut').filter((x) => !x.hidden).length, 0, 'no open row was cut');
  assert.equal(n2.count.textContent, '23'); assert.match(n2.text(n2.root.querySelector('.brcut')), /3 more are older/);
  const more = await rig(); assert.match(more.text(more.root.querySelector('.brcut')), /3 more are older/, 'open rows were cut: the line stays');
  const none = await rig({ answer: (id) => answerOf(id, (a) => { for (const r of a.repos) delete r.counts.window.done; }) }); assert.equal(none.text(none.key('x:showdone').querySelector('.brshown')), '8', 'an answer without done: the sent rows');
});

test('BWN-T15 s5 a link to a done branch with the toggle off: the row is drawn, the toggle is not kept, the row leaves with the window', async () => {
  const a = answerOf('7'); const target = all(a).find((x) => x.branch.endsWith('merged-still-live') && x.repo === 'alpha').id; const g = await rig();
  assert.ok(!g.lanes().includes(target)); assert.equal(await g.page.open([target]), true); await g.wait(); assert.ok(g.lanes().includes(target), 'drawn while its window is open'); assert.equal(g.store().showDone, undefined); assert.equal(g.key('x:showdone').getAttribute('aria-pressed'), 'false');
  await g.page.open([]); await g.wait(); assert.ok(!g.lanes().includes(target), 'gone with the window'); assert.equal(g.store().showDone, undefined);
});

test('BWN-T15 s6 only done branches: the text and its button; the pick Closed shows its rows with the toggle off', async () => {
  const only = (a) => { for (const r of a.repos) { r.rows = []; r.counts.window.total = r.done.filter((x) => !archivedOnly(x)).length; r.counts.window.done = r.counts.window.total; r.counts.window.more = 0; } };
  const g = await rig({ answer: (id) => answerOf(id, only) }); assert.match(g.text(g.root.querySelector('.brempty')), /^No open branch in this time window\./); const b = g.key('x:showdone2'); assert.ok(b); assert.equal(g.text(b), 'Show done');
  await g.press(b); assert.equal(g.store().showDone, true); assert.ok(g.lanes().length > 0);
  const c = await rig(); const closed = all(answerOf('7')).filter((x) => x.state === 'closed').map((x) => x.id); assert.ok(closed.length); await c.press('c:closed'); assert.deepEqual(c.lanes().sort(), closed.sort()); assert.equal(c.store().showDone, undefined);
  const empty = await rig({ answer: (id) => answerOf(id, (a) => { for (const r of a.repos) { r.rows = []; r.done = []; r.counts.window = { total: 0, more: 0, archived: 0, done: 0 }; } }) }); assert.equal(empty.text(empty.root.querySelector('.brempty')), 'No active branch here');
});
