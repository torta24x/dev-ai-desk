import { withDone } from './helpers/show-done.mjs'; const DONE = (o) => ({ ...o, storage: withDone(o.storage) });
// BWN-T10 [sev:high] Dev Desk T-0397: the words of a date, the grey of a finished row, the same set in Stages and the Dial.
// Owner words (2026-12-30, D19, verbatim): "on dev desk I need to abeable to see the last 7 days branche s"
// BWN-T10 s1 whenWords(row): one line per kind of the plan (merged, closed, deleted, deleted by, archived, archived-commit, pushed, commit, created, null); a merge date stays after a deletion; movedAt is never the date.
// BWN-T10 s2 Stages and the Dial: every finished row says its words, with the date; Stages says them for live rows too.
// BWN-T10 s3 data-ended on every finished row, in both views, and on no live row; the grey rule is in both style sheets (name in --text-muted).
// BWN-T10 s4 a gone row is never under Needs action or Being built; gone rows cannot be opened, all others can.
// BWN-T10 s5 the same set in Stages and the Dial for every window; a row with no date only under All, saying "date not known".
// Delta 2026-12-30 (T-0397): new.
import { readFileSync } from 'node:fs';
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

const css = (f) => readFileSync(new URL(`../public/${f}.css`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
const D = (n) => NOW - n * DAY; // 30 Dec 10:00 UTC minus n days
const WORDS_OF = { // branch of the open project -> what the page says; days from the sample answer (30 Dec = today)
  'feature/live-pushed': 'pushed 30 Dec', 'feature/quiet-five-days': 'last commit 25 Dec', 'feature/red-ci': 'created 28 Dec', 'feature/stuck-review': 'last commit 27 Dec', 'feature/merged-waits-for-deploy': 'merged 30 Dec',
  'feature/merged-still-live': 'merged 28 Dec', 'feature/merged-then-deleted': 'merged 25 Dec, deleted by 26 Dec', 'feature/pr-closed': 'closed 27 Dec', 'feature/deleted-by-ledger': 'deleted by 29 Dec', 'feature/tag-only-lightweight': 'archived, last commit 24 Dec', 'feature/tag-annotated': 'archived 27 Dec',
};
const ENDED = { 'feature/merged-still-live': ['merged'], 'feature/merged-then-deleted': ['merged', 'deleted'], 'feature/pr-closed': ['closed'], 'feature/deleted-by-ledger': ['deleted'], 'feature/tag-only-lightweight': ['archived'], 'feature/tag-annotated': ['archived'] };
const LIVE = ['feature/live-pushed', 'feature/quiet-five-days', 'feature/red-ci', 'feature/stuck-review', 'feature/merged-waits-for-deploy'];
const GONE_ROWS = ['feature/deleted-by-ledger']; const ARCH = ['feature/tag-only-lightweight', 'feature/tag-annotated']; // R25: archived-only rows stand in one closed group of Stages and nowhere else
const openArch = async (g, need = true) => { const h = g.root.querySelectorAll('button').find((b) => /^Archived only/.test(g.text(b))); if (!h && !need) return; assert.ok(h, 'the group Archived only'); if (h.getAttribute('aria-expanded') !== 'true') { await h.click(); await g.wait(); } };
const idOfAlpha = (branch) => idOf(branch.replace('feature/', 'feature/')); const rowText = (g, branch) => g.text(rowOf(g, idOf(branch)));
const P = await import('../public/branch-progress.js');

test('BWN-T10 s1 whenWords: the words of each kind, the merge date after a deletion, never movedAt', () => {
  assert.equal(typeof P.whenWords, 'function', 'whenWords is exported by branch-progress.js'); const w = (when, more = {}) => P.whenWords({ state: 'open', movedAt: D(0), when, ...more });
  const at = D(2); // 28 Dec
  for (const [kind, words] of [['merged', 'merged 28 Dec'], ['closed', 'closed 28 Dec'], ['deleted', 'deleted 28 Dec'], ['archived', 'archived 28 Dec'], ['archived-commit', 'archived, last commit 28 Dec'], ['pushed', 'pushed 28 Dec'], ['commit', 'last commit 28 Dec'], ['created', 'created 28 Dec']]) assert.equal(w({ at, kind }), words, kind);
  assert.equal(w({ at, kind: 'deleted', since: D(2) + 3600_000 }), 'deleted 28 Dec', 'the same day'); assert.equal(w({ at, kind: 'deleted', since: D(4) }), 'deleted by 28 Dec', 'since another day');
  assert.equal(w({ at: null, kind: null }), 'date not known'); assert.equal(w({ at: null, kind: 'commit' }), 'date not known', 'a kind with no time'); assert.equal(P.whenWords({ state: 'open', movedAt: D(0) }), '', 'an old desk sends no when: nothing is said');
  assert.equal(P.whenWords({ state: 'merged', complete: true, doneAt: D(5), movedAt: D(0), when: { at: D(3), kind: 'deleted', since: D(5) } }), 'merged 25 Dec, deleted by 27 Dec', 'the merge date stays');
  assert.notEqual(w({ at, kind: 'commit' }), 'last commit 30 Dec', 'movedAt (today) is not the date');
});
for (const view of ['stages', 'dial']) test(`BWN-T10 s2 ${view}: every finished row says its words and date; Stages says them for the live rows too`, async () => {
  const g = await rig({ stored: { view } }); if (view === 'stages') await openArch(g); for (const [branch, words] of Object.entries(WORDS_OF)) { const live = LIVE.includes(branch); if (view === 'dial' && (live || ARCH.includes(branch))) continue; const t = view === 'dial' ? g.names(idOf(branch)).map((n) => g.text(n)).join(' ') : rowText(g, branch); assert.ok(view === 'stages' ? t.includes(words) : t.toLowerCase().includes(words.toLowerCase()), `${view} ${branch}: "${words}" in "${t}"`); /* the Dial may begin the word with a capital, as its merged label always did */ }
  assert.ok(!g.text(g.root).includes('date not known'), 'no row without a date at 7 days');
});
for (const view of ['stages', 'dial']) test(`BWN-T10 s3 ${view}: data-ended on the finished rows and on no live row`, async () => {
  const g = await rig({ stored: { view } }); if (view === 'stages') await openArch(g); for (const [branch, kinds] of Object.entries(ENDED)) { if (view === 'dial' && ARCH.includes(branch)) { assert.equal(rowOf(g, idOf(branch)), null, `${branch}: not on the Dial`); continue; } assert.ok(kinds.includes(endedOf(rowOf(g, idOf(branch)))), `${branch}: ${endedOf(rowOf(g, idOf(branch)))}`); } for (const branch of LIVE) assert.equal(endedOf(rowOf(g, idOf(branch))), null, branch);
  assert.deepEqual(endedOf(rowOf(g, idOf('feature/deleted-by-ledger'))), 'deleted'); if (view === 'stages') assert.equal(endedOf(rowOf(g, idOf('feature/tag-annotated'))), 'archived'); assert.equal(endedOf(rowOf(g, idOf('feature/pr-closed'))), 'closed');
});
test('BWN-T10 s3 the grey is drawn by the style sheets of both views, from the theme: the name in --text-muted, no colour of its own', () => {
  for (const f of ['branch-lanes', 'branch-dial']) { const c = css(f); const rules = [...c.matchAll(/([^{}]*\[data-ended[^{}]*)\{([^}]*)\}/g)]; assert.ok(rules.length, `${f}: a rule for [data-ended]`); assert.ok(rules.some(([, , body]) => /--text-muted/.test(body)), `${f}: the name in --text-muted`); assert.ok(rules.every(([, , body]) => !/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(body)), `${f}: theme colours only`); }
});
for (const view of ['stages', 'dial']) test(`BWN-T10 s4 ${view}: a gone row is never under Needs action or Being built`, async () => {
  const g = await rig({ stored: { view } }); for (const k of ['c:action', 'c:open']) { const b = g.key(k); assert.ok(b, k); await g.press(b); const shown = view === 'stages' ? g.lanes() : g.dial(); assert.ok(shown.length > 0, `${k}: something shows`);
    for (const branch of [...GONE_ROWS, ...ARCH, 'feature/pr-closed', 'feature/merged-still-live', 'feature/merged-then-deleted']) assert.ok(!shown.includes(idOf(branch)), `${view} ${k}: ${branch}`); await g.press(g.key(k)); }
});
for (const view of ['stages', 'dial']) test(`BWN-T10 s4 ${view}: a gone row cannot be opened; a closed, a merged and a live row can`, async () => {
  const g = await rig({ stored: { view } }); if (view === 'stages') await openArch(g); for (const branch of [...GONE_ROWS, ...ARCH]) { await g.open(idOf(branch)); assert.equal(g.panel(), null, `${branch} stays shut`); } for (const branch of [...GONE_ROWS, ...ARCH]) assert.equal(g.names(idOf(branch)).length > 0 ? g.names(idOf(branch))[0].getAttribute('aria-expanded') !== 'true' : true, true);
  for (const branch of ['feature/pr-closed', 'feature/merged-still-live', 'feature/red-ci']) { assert.equal(await g.open(idOf(branch)), true, `${branch} has a name to press`); const p = g.panel(); assert.ok(p, `${branch} opens`); assert.ok(g.text(p).includes(branch), 'its own window'); await g.open(idOf(branch)); }
});
test('BWN-T10 s5 Stages and the Dial hold the same branches in every window; the row with no date only under All', async () => {
  for (const id of IDS) { const g = await rig({ stored: { win: id, view: 'stages' } }); await openArch(g, false); const arch = new Set(answerFor('all', { plus: OLD }).repos.flatMap((q) => q.done).filter(isArch).map((x) => x.id)); /* both projects */ const inStages = g.lanes(); const rows = inStages.filter((r) => !arch.has(r)); if (!['1', '2', '3'].includes(id)) for (const a of arch) assert.ok(inStages.includes(a), `${id}: archived-only row in Stages`); await g.setView('dial'); assert.deepEqual(g.dial(), rows, `${id}: the same set, without the archived-only rows (R25)`); for (const a of arch) assert.ok(!g.dial().includes(a), `${id}: not on the Dial`); const nodate = g.root.querySelectorAll('[data-spoke]').filter((x) => /no-date-known/.test(g.text(x)));
    assert.equal(rows.includes(idOf('feature/no-date-known')), id === 'all', `${id}: the row with no date`); if (id === 'all') { await g.setView('stages'); assert.ok(g.text(rowOf(g, idOf('feature/no-date-known'))).includes('date not known')); } void nodate; }
});
