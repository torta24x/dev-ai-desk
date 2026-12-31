import { withDone } from './helpers/show-done.mjs'; const DONE = (o) => ({ ...o, storage: withDone(o.storage) });
// BWN-T9 [sev:high] Dev Desk T-0397: one set of branches for the window, and every number on the page counts that set.
// Owner words (2026-12-30, D19, verbatim): "on dev desk I need to abeable to see the last 7 days branche s"
// BWN-T9 s1 the tab reads "Branches n", n = the sum of counts.window.total, finished and gone ones included, also before the page is opened.
// BWN-T9 s2 with nothing cut, in every window: tab = All tag = sum of the project tags = sum of the categories = the rows of Stages = the spokes of the Dial.
// BWN-T9 s3 a cut (more > 0): tab and project tags count the cut rows too; the categories count the rows sent.
// BWN-T9 s4 the mark in the tab (check R14): today's sum of red, stuck and open of the answer; the same in every window; no text of its own; hidden at 0.
// BWN-T9 s5 a project with 0 in the window stands under "Idle projects n" and keeps a tag with 0 when shown; with a pick the tab keeps the total.
// BWN-T9 s6 a guest answer (open project only): the tab and the mark match its rows and no private name is on the page.
// Delta 2026-12-30 (T-0397): new. It replaces the counts of BRN-T73 and BRN-T6 s5 (the tab = red + stuck + open) that D19 changes.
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
  const page = mountBranches(DONE({ document, root, tab, count, win, watching: () => true, storage: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }, openTicket() {}, api, shot: async () => new Response('{}', { status: 404 }) }));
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

const num = (n) => Number(/(\d+)\D*$/.exec(g_text(n))?.[1] ?? NaN); const g_text = (n) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();
const WHOLE = { 1: 6, 2: 10, 3: 14, 7: 18, 14: 18, 30: 20, all: 23 }; // Delta 2026-12-31 (T-0402, D20): 1 day = the last 24 hours, so the deleted-by-ledger row (1 day old) is in: 4 became 6
//  // alpha + vault, rows and finished ones, nothing cut, the archived-only rows (2 in each project) left out (R25)
const flat = (id) => answerFor(id, { more: 0, plus: OLD });
const tags = (g) => ({ all: num(g.key('t')), alpha: num(g.key('t:alpha')), vault: num(g.key('t:vault')) }); const cats = (g) => num(g.key('k'));

test('BWN-T9 s1 the tab reads Branches n with n = the sum of counts.window.total; before the page opens too', async () => {
  const g = await rig({ shown: false }); assert.equal(g.tab.hidden, false); assert.equal(g.count.textContent.trim(), '21', 'primed: 9 + 9 + 3 cut; the archived-only rows are not counted (R25)'); assert.equal(g.text(g.tab).replace(/\s+/g, ' ').trim(), 'Branches 21');
  await g.page.show(); await g.wait(); assert.equal(g.count.textContent.trim(), '21'); assert.equal(g.text(g.tab), 'Branches 21', 'the mark adds no word');
  const day = await rig({ stored: { win: '1' }, answer: (id) => answerFor(id, { more: 0 }) }); assert.equal(day.count.textContent.trim(), '6');
});
test('BWN-T9 s2 nothing cut: the tab, All, the project tags, the categories, Stages and the Dial say the same number, in every window', async () => {
  for (const id of IDS) {
    const g = await rig({ stored: { win: id }, answer: (w) => flat(w) }); const n = WHOLE[id]; const t = tags(g);
    assert.equal(num(g.tab), n, `${id}: tab`); assert.equal(t.all, n, `${id}: All tag`); assert.equal(t.alpha + t.vault, n, `${id}: project tags`); assert.equal(cats(g), n, `${id}: categories`); assert.equal(g.lanes().length, n, `${id}: rows of Stages`);
    await g.setView('dial'); assert.equal(g.dial().length, n, `${id}: spokes`); assert.equal(num(g.tab), n, `${id}: tab, Dial`);
  }
});
test('BWN-T9 s2 pressing the window changes every number together', async () => {
  const g = await rig({ answer: (w) => flat(w) }); for (const [word, id] of [['30 days', '30'], ['All', 'all'], ['1 day', '1'], ['7 days', '7']]) { await g.pick(word); assert.equal(num(g.tab), WHOLE[id], `${word} tab`); assert.equal(tags(g).all, WHOLE[id], `${word} All`); assert.equal(g.lanes().length, WHOLE[id], `${word} rows`); }
});
test('BWN-T9 s3 a cut: tab, All and the project tags count the rows cut off; the categories and the rows count the rows sent', async () => {
  const g = await rig(); const t = tags(g); assert.equal(num(g.tab), 21); assert.equal(t.all, 21); assert.equal(t.alpha, 9); assert.equal(t.vault, 12, 'its 9 rows and 3 more'); assert.equal(cats(g), 18, 'the rows sent, archived-only left out'); assert.equal(g.lanes().length, 18);
});
test('BWN-T9 s4 the mark (R14, R31): 8 = red + stuck + open of the answer, drawn only while the page is not in sight, the same in every window, no text of its own, hidden at 0', async () => {
  const g = await rig(); const mark = () => g.tab.querySelector('[data-n]'); const drawn = () => { const m = mark(); return Boolean(m) && g.seen(m) && Boolean(m.dataset.n); }; const away = async () => { g.page.hide(); await g.wait(); }; const back = async () => { await g.page.show(); await g.wait(); };
  assert.equal(drawn(), false, 'on the page itself Needs action says it: no second number (R31)');
  for (const [word, n] of [['7 days', '21'], ['1 day', '9'], ['30 days', '23'], ['All', '26']]) { await g.pick(word); assert.equal(drawn(), false, `${word}: still not drawn on the page`); assert.equal(g.count.textContent.trim(), n, `${word}: the tab moved`); await away(); const m = mark(); assert.ok(drawn(), `${word}: drawn from another tab`); assert.equal(m.dataset.n, '8', `${word}: the number did not move`); assert.equal(m.textContent, '', 'no text of its own'); assert.equal(g.text(g.tab), `Branches ${n}`); await back(); }
  await away(); const m = mark(); assert.equal(m.title || m.getAttribute('title'), '8 open, waiting or failed, moved in the last 3 days'); assert.ok((m.getAttribute('aria-label') ?? '').includes('8'), 'a name for a reader'); assert.ok(g.tab.contains(m), 'inside the tab');
  const none = await rig({ answer: (id) => { const a = answerFor(id); for (const r of a.repos) Object.assign(r.counts, { red: 0, stuck: 0, open: 0 }); return a; } }); none.page.hide(); const z = none.tab.querySelector('[data-n]'); assert.ok(!z || !none.seen(z) || (z.dataset.n === '0' && z.hidden), 'hidden at 0');
  const sole = await rig({ shown: false }); assert.equal(sole.tab.querySelector('[data-n]')?.dataset.n, '8', 'from the first look, the page not open');
});
test('BWN-T9 s5 a project with nothing in the window is under Idle projects n; with a pick the tab keeps the total', async () => {
  const ghost = (id) => { const a = flat(id); const r = structuredClone(a.repos[0]); Object.assign(r, { name: 'ghost', hue: 3, rows: [], done: [] }); Object.assign(r.counts, { red: 0, stuck: 0, open: 0 }); const o = id === '30' || id === 'all' ? [OLD[0].row] : []; r.rows = o.map((x) => ({ ...structuredClone(x), id: 'ee'.repeat(8), branch: 'feature/ghost-live' })); r.counts.window = { total: r.rows.length, more: 0 }; a.repos.push(r); return a; };
  const g = await rig({ answer: ghost }); assert.equal(g.key('t:ghost'), null, 'no tag while idle'); assert.equal(g.text(g.key('x:idle')), 'Idle projects 1'); assert.equal(num(g.tab), 18, 'the idle one adds 0');
  await g.press('x:idle'); assert.equal(num(g.key('t:ghost')), 0, 'its tag reads 0'); assert.equal(tags(g).all, 18);
  const wide = await rig({ stored: { win: '30' }, answer: ghost }); assert.equal(wide.key('x:idle'), null, 'nothing idle at 30 days'); assert.equal(num(wide.key('t:ghost')), 1); assert.equal(num(wide.tab), 21);
  await wide.press('t:alpha'); assert.equal(num(wide.tab), 21, 'a pick does not change the tab'); assert.equal(cats(wide), 11, 'the categories count the pick');
});
test('BWN-T9 s6 a guest answer (the desk sends the open project only): tab and mark match it and the private project is nowhere', async () => {
  const g = await rig({ answer: (id) => { const a = answerFor(id, { more: 0 }); a.repos = a.repos.filter((r) => !r.private); return a; } });
  assert.equal(num(g.tab), 9); g.page.hide(); assert.equal(g.tab.querySelector('[data-n]').dataset.n, '4'); assert.equal(tags(g).all, 9); assert.equal(g.lanes().length, 9); assert.equal(g.key(`t:${PRIVATE_NAME}`), null); assert.doesNotMatch(g.text(g.root), new RegExp(PRIVATE_NAME)); assert.doesNotMatch(g.text(g.tab), new RegExp(PRIVATE_NAME));
});
