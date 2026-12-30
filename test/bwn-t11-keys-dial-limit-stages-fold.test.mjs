// BWN-T11 [sev:high] Dev Desk T-0397: keys of the window switch, the limit of the Dial, the fold of Finished in Stages, the Quiet group open at first.
// Owner words (2026-12-30, D19, verbatim): "on dev desk I need to abeable to see the last 7 days branche s"
// BWN-T11 s1 keys: the arrows move the window like they move Stages and Dial (round the ends), modifiers do nothing, the view does not change.
// BWN-T11 s2 the Dial: the newest unfinished up to 150, then the newest finished while the total is 90 or less; the chip counts the rest and opens Stages.
// BWN-T11 s3 Stages: 30 finished rows, then "n more finished"; a press opens the rest in place; also for each project when grouped by project.
// BWN-T11 s4 the Quiet group is open on a first visit; a fold the person kept still holds.
// Delta 2026-12-30 (T-0397): new.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { DAY, NOW, OPEN_NAME, PRIVATE_NAME, whenRow, goneRow, windowAnswer } from './helpers/bwn-answer.mjs';

process.env.TZ = 'UTC'; // the day words below are UTC days; every time of the sample is 10:00 or 08:00 or 04:00 UTC, far from a midnight
const WORDS = ['Today', '7 days', '30 days', 'All']; const IDS = ['today', '7', '30', 'all'];
const from = (id) => (id === 'today' ? Date.UTC(2026, 11, 30) : id === 'all' ? -Infinity : NOW - Number(id) * DAY);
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
  g.radios = () => root.querySelectorAll('[role="radio"]').filter((b) => WORDS.includes(g.text(b))); g.radio = (word) => g.radios().find((b) => g.text(b) === word);
  g.group = () => g.radios()[0]?.parentNode ?? null; g.checked = () => g.radios().filter((b) => b.getAttribute('aria-checked') === 'true').map((b) => g.text(b));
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

const key = (g, to, k, more = {}) => g.document.fire(to, 'keydown', { key: k, ...more });
const live = (repo, i) => whenRow(repo, `feature/wide-live-${String(i).padStart(3, '0')}`, { state: 'open', n: 60 + i, tipAt: NOW - i * 60_000, when: { at: NOW - i * 60_000, kind: 'commit' } });
const done = (repo, i) => goneRow(repo, `feature/wide-done-${String(i).padStart(3, '0')}`, { gone: 'deleted', n: 80 + i, tipAt: NOW - i * 3_600_000, when: { at: NOW - i * 3_600_000, kind: 'deleted' } }); // 0 is the newest; deleted, not archived: archived-only rows are R25's own group
const arch = (repo, i) => goneRow(repo, `feature/wide-tag-${String(i).padStart(3, '0')}`, { gone: 'archived', n: 200 + i, tipAt: NOW - i * 3_600_000, when: { at: NOW - i * 3_600_000, kind: 'archived-commit' } });
const wide = (u, d, repos = [OPEN_NAME], a = 0) => (id) => { const ans = windowAnswer({ id }); ans.repos = ans.repos.filter((r) => repos.includes(r.name)); for (const r of ans.repos) { r.rows = Array.from({ length: u }, (_, i) => live(r.name, i)); r.done = [...Array.from({ length: d }, (_, i) => done(r.name, i)), ...Array.from({ length: a }, (_, i) => arch(r.name, i))]; r.counts = { ...r.counts, red: 0, stuck: 0, open: u, window: { total: u + d, more: 0, archived: a } }; } return ans; };
const num = (n) => Number(/(\d+)\s*$/.exec((n?.textContent ?? '').replace(/\s+/g, ' ').trim())?.[1]);
const idsOf = (a, pick) => a.repos.flatMap((r) => [...r.rows, ...r.done]).filter(pick).map((r) => r.id).sort();
const chips = (g) => g.root.querySelectorAll('button, [role="button"], a').filter((b) => /more finished/.test(g.text(b)) && g.seen(b));

test('BWN-T11 s1 arrows move the window and wrap; Alt and Ctrl do nothing; the view stays', async () => {
  const g = await rig(); const at = () => g.checked()[0]; const stop = () => g.radios().find((b) => b.getAttribute('tabindex') === '0');
  g.radio('7 days').focus(); await key(g, g.radio('7 days'), 'ArrowRight'); await g.wait(); assert.equal(at(), '30 days'); assert.equal(g.store().win, '30'); assert.ok(g.document.activeElement === g.radio('30 days'), 'the focus went with it'); assert.equal(g.text(stop()), '30 days');
  await key(g, g.radio('30 days'), 'ArrowDown'); await g.wait(); assert.equal(at(), 'All'); await key(g, g.radio('All'), 'ArrowRight'); await g.wait(); assert.equal(at(), 'Today', 'round the end'); await key(g, g.radio('Today'), 'ArrowLeft'); await g.wait(); assert.equal(at(), 'All', 'and back'); await key(g, g.radio('All'), 'ArrowUp'); await g.wait(); assert.equal(at(), '30 days');
  for (const more of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }]) { await key(g, g.radio('30 days'), 'ArrowRight', more); await g.wait(); assert.equal(at(), '30 days', JSON.stringify(more)); }
  await key(g, g.radio('30 days'), 'a'); assert.equal(at(), '30 days'); assert.equal(g.store().view, 'stages', 'the view did not change'); assert.deepEqual(g.paths().at(-1).get('window'), '30');
  await key(g, g.root.querySelectorAll('[role="radio"]').find((b) => g.text(b) === 'Dial'), 'ArrowLeft'); await g.wait(); assert.equal(at(), '30 days', 'the arrows of the views do not touch the window'); assert.equal(g.store().view, 'stages');
});
test('BWN-T11 s2 the Dial draws 90 spokes at most when finished ones come: all 40 live ones and the newest 50 finished; the chip says 50 more finished', async () => {
  const a = wide(40, 100)('7'); const g = await rig({ stored: { view: 'dial' }, answer: wide(40, 100) }); const spokes = g.dial(); assert.equal(spokes.length, 90);
  const live40 = idsOf(a, (r) => r.state === 'open'); const newest = idsOf({ repos: [{ rows: [], done: a.repos[0].done.slice(0, 50) }] }, () => true); assert.deepEqual(spokes, [...live40, ...newest].sort(), 'the newest finished, not any');
  const c = chips(g); assert.equal(c.length, 1, 'one chip'); assert.match(g.text(c[0]), /^50 more finished$/); await g.press(c[0]); assert.equal(g.store().view, 'stages', 'it opens Stages'); assert.equal(g.lanes().length > 0, true);
});
test('BWN-T11 s2 100 live ones and 10 finished: 100 spokes, the finished ones are in the chip; 200 live ones: the newest 150, no finished spoke', async () => {
  const a = wide(100, 10)('7'); const g = await rig({ stored: { view: 'dial' }, answer: wide(100, 10) }); assert.deepEqual(g.dial(), idsOf(a, (r) => r.state === 'open'), 'all live ones, no finished'); assert.match(g.text(chips(g)[0]), /^10 more finished$/);
  const b = wide(200, 5)('7'); const h = await rig({ stored: { view: 'dial' }, answer: wide(200, 5) }); assert.equal(h.dial().length, 150); const newest = idsOf({ repos: [{ rows: b.repos[0].rows.slice(0, 150), done: [] }] }, () => true); assert.deepEqual(h.dial(), newest, 'the newest 150 live ones'); assert.equal(h.dial().some((id) => b.repos[0].done.some((r) => r.id === id)), false);
  const few = await rig({ stored: { view: 'dial' }, answer: wide(10, 20) }); assert.equal(few.dial().length, 30); assert.equal(chips(few).length, 0, 'no chip when all are drawn');
});
test('BWN-T11 s3 Stages: 30 finished rows and "n more finished"; a press opens the rest in place; exactly 30 has no line', async () => {
  const a = wide(2, 45)('7'); const g = await rig({ answer: wide(2, 45) }); const finished = () => g.root.querySelectorAll('[data-lane-row]').filter((x) => x.dataset.laneRow && endedOf(x) != null);
  assert.equal(finished().length, 30); assert.deepEqual(finished().map((x) => x.dataset.laneRow), a.repos[0].done.slice(0, 30).map((r) => r.id), 'the newest 30, newest first'); const c = chips(g); assert.equal(c.length, 1); assert.match(g.text(c[0]), /^15 more finished$/);
  await g.press(c[0]); assert.equal(finished().length, 45, 'all, in the same list'); assert.deepEqual(finished().map((x) => x.dataset.laneRow), a.repos[0].done.map((r) => r.id)); assert.equal(chips(g).length, 0); assert.equal(g.store().view, 'stages'); assert.equal(g.lanes().length, 47);
  const exact = await rig({ answer: wide(2, 30) }); assert.equal(chips(exact).length, 0); const one = await rig({ answer: wide(2, 31) }); assert.match(g.text(chips(one)[0]), /^1 more finished$/);
});
test('BWN-T11 s3 grouped by project: each project shows 30 and has its own line', async () => {
  const g = await rig({ stored: { by: 'project' }, answer: wide(1, 40, [OPEN_NAME, PRIVATE_NAME]) }); const finished = () => g.root.querySelectorAll('[data-lane-row]').filter((x) => endedOf(x) != null);
  assert.equal(finished().length, 60); const c = chips(g); assert.equal(c.length, 2); for (const x of c) assert.match(g.text(x), /^10 more finished$/); await g.press(c[0]); assert.equal(finished().length, 70, 'one project opened, the other not'); assert.equal(chips(g).length, 1);
});
test('BWN-T11 s4 the Quiet group is open on a first visit; a fold the person kept holds', async () => {
  const quiet = idOf('feature/quiet-five-days'); const g = await rig(); assert.ok(g.lanes().includes(quiet), 'in sight without a press'); assert.deepEqual(g.store().folds ?? {}, {}, 'nothing was written by looking');
  const kept = await rig({ stored: { folds: { quiet: true } } }); assert.ok(!kept.lanes().includes(quiet), 'a kept fold holds'); const open = await rig({ stored: { folds: { quiet: false } } }); assert.ok(open.lanes().includes(quiet));
});
test('BWN-T11 s5 archived only (R25): one closed group at the end of Stages, 30 rows then "n more", newest first; not on the Dial, not in any number', async () => {
  const a = wide(3, 2, [OPEN_NAME], 45)('7'); const g = await rig({ answer: wide(3, 2, [OPEN_NAME], 45) }); const head = () => g.root.querySelectorAll('button').find((b) => /^Archived only/.test(g.text(b))); assert.ok(head(), 'the group'); assert.match(g.text(head()), /Archived only\s*45$/); assert.equal(head().getAttribute('aria-expanded'), 'false', 'closed at first');
  assert.equal(g.lanes().length, 5, 'only the live and the finished ones are drawn'); assert.equal(num(g.tab), 5, 'the tab leaves them out'); assert.equal(num(g.key('t')), 5); assert.equal(num(g.key('k')), 5);
  await head().click(); await g.wait(); const rows = () => g.root.querySelectorAll('[data-lane-row]').filter((x) => x.dataset.ended === 'archived'); assert.equal(rows().length, 30); assert.deepEqual(rows().map((x) => x.dataset.laneRow), a.repos[0].done.filter((r) => r.gone === 'archived').slice(0, 30).map((r) => r.id), 'newest first'); const more = g.root.querySelectorAll('button').filter((b) => /^15 more$/.test(g.text(b)) && g.seen(b)); assert.equal(more.length, 1); assert.match(g.text(more[0]), /^15 more$/); await more[0].click(); await g.wait(); assert.equal(rows().length, 45);
  const order = g.root.querySelectorAll('.blgroup').map((x) => x.dataset.group); assert.equal(order.at(-1), order.find((x) => /arch/.test(x)), 'the last group'); assert.equal(num(g.tab), 5, 'still not counted');
  await g.setView('dial'); assert.equal(g.dial().length, 5, 'not on the Dial'); assert.equal(chips(g).length, 0, 'and its chip does not count them');
});

// BWN-T11 s6 (R25, grouped by project): the last group "Archived only n" has the same closed fold head as in the rows by action, with the same kept key; no row drawn at first; a click opens 30 rows then "n more"; the choice holds after a redraw.
test('BWN-T11 s6 grouped by project: Archived only n is closed at first, opens by a click with 30 rows then "n more", and stays open after a redraw', async () => {
  const answer = (id) => { const a = windowAnswer({ id }); a.repos = a.repos.filter((r) => r.name === OPEN_NAME); for (const r of a.repos) { r.rows = [live(r.name, 0)]; r.done = [done(r.name, 0), ...Array.from({ length: 45 }, (_, i) => arch(r.name, i))]; r.counts = { ...r.counts, red: 0, stuck: 0, open: 1, window: { total: 2, more: 0, archived: 45 } }; } return a; };
  const g = await rig({ stored: { by: 'project' }, answer }); const head = () => g.root.querySelectorAll('button').find((b) => /^Archived only/.test(g.text(b)));
  assert.ok(head(), 'the head'); assert.match(g.text(head()), /Archived only\s*45$/); assert.equal(head().getAttribute('aria-expanded'), 'false', 'closed at first'); const tags = () => g.root.querySelectorAll('[data-lane-row]').filter((x) => x.dataset.ended === 'archived'); assert.equal(tags().length, 0, 'no row drawn');
  const order = g.root.querySelectorAll('.blgroup'); assert.equal(order.at(-1), head(), 'the last group');
  await head().click(); await g.wait(); assert.equal(head().getAttribute('aria-expanded'), 'true'); assert.equal(tags().length, 30); const more = chips(g); const rest = g.root.querySelectorAll('button').filter((b) => /^15 more$/.test(g.text(b)) && g.seen(b)); assert.equal(rest.length, 1, '15 more');
  assert.equal(g.store().folds.archived, false, 'the kept key is the one of the rows by action'); assert.equal(more.length, 0);
  await g.tick(); await g.wait(); assert.equal(head().getAttribute('aria-expanded'), 'true', 'open after a redraw'); assert.equal(tags().length, 30);
  const again = await rig({ stored: g.store(), answer }); assert.equal(again.root.querySelectorAll('button').find((b) => /^Archived only/.test(again.text(b))).getAttribute('aria-expanded'), 'true', 'and kept for the next visit');
});
