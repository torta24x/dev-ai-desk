import { withDone as wD } from './helpers/show-done.mjs'; const DN = (o) => ({ ...o, storage: wD(o.storage) });
// BWN-T13 [sev:high] Dev Desk T-0397: the faults of the page review of D19 (M1 to M4, C1 to C9, R31), one section each.
// Owner words (2026-12-30, D19, verbatim): "on dev desk I need to abeable to see the last 7 days branche s"
// BWN-T13 s1 M1 the dial keeps data-pale and data-open after a second drawing. s2 M2 a folded group has no "n more" line. s3 M3 a press while a read fails is read again.
// BWN-T13 s4 M4 an opening with an unknown id goes with hide(); an id in no window says so and reads the kept window. s5 C1 an archived or deleted branch in the address: a note, false.
// BWN-T13 s6 C2 no hand cursor on a row that cannot be opened. s7 C3 "Reading" until the pressed window is in. s8 C4 finished rows go by their newest event.
// BWN-T13 s9 C5 the number of Archived only is the desk's. s10 C6 the open branch is on the Dial. s11 C8 a capital on the Dial. s12 C9 dead code is out.
// BWN-T13 s13 R31 the mark in the tab stands only while the page is not in sight. s16 F2, s17 F3 of the final review. s14 C7 rows opened by "more" stand where the next drawing puts them.
// Delta 2026-12-30 (T-0397): new.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDocument } from './fake-dom.mjs';
import { DAY, NOW, OPEN_NAME, whenRow, goneRow, windowAnswer } from './helpers/bwn-answer.mjs';
import { lastAt } from '../public/branch-dial.js';

process.env.TZ = 'UTC';
const src = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
const WORDS = ['1 day', '2 days', '3 days', '7 days', '14 days', '30 days', 'All']; const IDS = ['1', '2', '3', '7', '14', '30', 'all'];
const plain = (win = '7', mod = (a) => a) => { const a = windowAnswer({ id: win }); a.repos = a.repos.filter((r) => r.name === OPEN_NAME); return mod(a); };
async function rig({ stored = {}, answer = (id) => plain(id), shown = true } = {}) {
  const { mountBranches } = await import('../public/branches.js'); const document = makeDocument(); globalThis.document = document;
  const root = document.createElement('main'); const tab = document.createElement('button'); const count = document.createElement('span'); tab.append('Branches ', count); document.body.append(tab, root);
  const kept = { 'desk-branches': JSON.stringify({ v: 1, fav: [], view: 'stages', viewPicked: true, ...stored }) }; const calls = []; const wait = (ms = 8) => new Promise((r) => setTimeout(r, ms)); const timers = [];
  const win = { setTimeout: (f, ms) => { if (ms >= 5000) { timers.push(f); return {}; } return setTimeout(f, ms); }, clearTimeout() {}, addEventListener() {}, removeEventListener() {}, URL };
  const api = async (m, path) => { calls.push(path); const u = new URL(path, 'http://desk.test'); if (u.pathname !== '/api/branches') return u.pathname.endsWith('/events') ? { events: [] } : {}; return structuredClone(await answer(u.searchParams.get('window') ?? 'plain')); };
  const page = mountBranches(DN({ document, root, tab, count, win, watching: () => true, storage: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }, openTicket() {}, api, shot: async () => new Response('{}', { status: 404 }) }));
  const g = { document, root, tab, count, kept, calls, wait, page };
  g.seen = (n) => { for (let q = n; q && q !== document; q = q.parentNode) if (q.hidden) return false; return true; };
  g.text = (n) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim(); g.key = (k) => root.querySelectorAll('[data-key]').find((x) => x.dataset.key === k && g.seen(x)) ?? null;
  g.press = async (k) => { const b = typeof k === 'string' ? g.key(k) : k; if (!b) throw new Error(`no button ${k}`); await b.click(); await wait(); };
  g.sel = () => root.querySelectorAll('select').find((x) => x.dataset.key === 'x:win'); g.pick = async (word) => { const x = g.sel(); x.value = IDS[WORDS.indexOf(word)]; await document.fire(x, 'change'); await wait(); }; g.radio = (w) => root.querySelectorAll('[role="radio"]').find((b) => g.text(b) === w); /* the views only */ g.checked = () => [WORDS[IDS.indexOf(g.sel().value)]];
  g.paths = () => calls.filter((p) => p.startsWith('/api/branches?')).map((p) => new URL(p, 'http://desk.test').searchParams); g.store = () => JSON.parse(kept['desk-branches']);
  g.tick = async () => { for (const f of timers.splice(0)) f(); await wait(); }; g.until = async (f, ms = 1500) => { for (let t = 0; t < ms; t += 10) { const v = f(); if (v) return v; await wait(10); } return f(); };
  g.panel = () => root.querySelectorAll('[role="dialog"]').find((x) => g.seen(x)) ?? null; g.lanes = () => root.querySelectorAll('[data-lane-row]').map((x) => x.dataset.laneRow);
  await page.prime(); if (shown) await page.show(); await wait(); return g;
}
const idOf = (branch) => plain('all').repos.flatMap((r) => [...r.rows, ...r.done]).find((x) => x.branch === branch).id;
const merged = (i, over = {}) => whenRow(OPEN_NAME, `feature/m-${String(i).padStart(3, '0')}`, { state: 'merged', n: 300 + i, tipAt: NOW - i * 3600_000, doneAt: NOW - i * 3600_000, doneIn: 'dev', complete: true, completeAt: NOW - i * 3600_000, when: { at: NOW - i * 3600_000, kind: 'merged' }, ...over });
const withDone = (rows, extra = {}) => (id) => plain(id, (a) => { for (const r of a.repos) { r.done = [...r.done, ...rows]; r.counts = { ...r.counts, window: { ...r.counts.window, ...extra } }; } return a; });

test('BWN-T13 s1 M1 the dial keeps data-pale (a quiet row) and data-open (the open row) after a second drawing', async () => {
  const g = await rig({ stored: { view: 'dial' } }); const quiet = idOf('feature/quiet-five-days'); const mark = (id, k) => g.root.querySelectorAll('[data-spoke]').find((x) => x.dataset.spoke === id)?.dataset[k];
  assert.equal(mark(quiet, 'pale'), '1', 'first drawing'); const open = idOf('feature/live-pushed'); await g.root.querySelectorAll('[data-row]').find((x) => x.dataset.row === open).click(); await g.wait();
  await g.press('t:alpha'); await g.press('t'); await g.wait();
  assert.equal(mark(quiet, 'pale'), '1', 'pale after a second drawing'); assert.equal(mark(open, 'open'), '1', 'open after a second drawing');
});
test('BWN-T13 s2 M2 a folded Finished group has no "n more finished" line; opening it brings it back', async () => {
  const rows = Array.from({ length: 40 }, (_, i) => goneRow(OPEN_NAME, `feature/gone-${String(i).padStart(3, '0')}`, { gone: 'deleted', n: 500 + i, tipAt: NOW - i * 3600_000, when: { at: NOW - i * 3600_000, kind: 'deleted' } }));
  const g = await rig({ stored: { by: 'action' }, answer: withDone(rows) }); const line = () => g.root.querySelectorAll('button').filter((b) => /more finished/.test(g.text(b)) && g.root.contains(b));
  assert.equal(line().length, 1, 'there is one'); const head = g.root.querySelectorAll('button').find((b) => b.dataset.group === 'finished'); await head.click(); await g.wait(); assert.equal(line().length, 0, 'folded: none');
  await head.click(); await g.wait(); assert.equal(line().length, 1, 'open: back');
});
test('BWN-T13 s3 M3 a press while a read runs and then fails is read again; a press on the chosen window after a failure reads again', async () => {
  let fail = false; let release; const held = new Promise((r) => { release = r; }); let hold = false;
  const g = await rig({ answer: async (id) => { if (hold && id === '7') { await held; throw new Error('down'); } if (fail) throw new Error('down'); return plain(id); } });
  hold = true; await g.tick(); await g.pick('30 days'); release(); await g.until(() => g.paths().some((p) => p.get('window') === '30')); assert.ok(g.paths().some((p) => p.get('window') === '30'), 'the pressed window was read');
  hold = false; fail = true; await g.pick('All'); await g.wait(30); const n = g.paths().length; fail = false; await g.pick('All'); assert.ok(g.paths().length > n, 'pressing the chosen window again reads again');
});
test('BWN-T13 s4 M4 hide() drops the window of an opening; an id in no window reads the kept window again and keeps its note', async () => {
  const g = await rig(); const old = plain('all').repos[0].rows[0].id; const forty = whenRow(OPEN_NAME, 'feature/forty', { state: 'open', n: 900, tipAt: NOW - 40 * DAY, when: { at: NOW - 40 * DAY, kind: 'commit' } });
  const h = await rig({ answer: (id) => plain(id, (a) => { if (id === 'all') a.repos[0].rows.push(forty); return a; }) }); assert.equal(await h.page.open([forty.id]), true); assert.ok(h.paths().some((p) => p.get('window') === 'all')); h.page.hide(); assert.deepEqual(h.checked(), ['7 days'], 'the kept window after hide'); await h.page.show(); await h.wait(); assert.equal(h.paths().at(-1).get('window'), '7');
  const res = await g.page.open(['0'.repeat(16)]); assert.equal(res, false); assert.deepEqual(g.checked(), ['7 days']); assert.equal(g.paths().at(-1).get('window'), '7', 'read again with the kept window'); assert.match(g.text(g.root), /no longer in the list/, 'the note stays'); assert.ok(old);
});
test('BWN-T13 s5 C1 a deleted or archived branch in the address: a note with its date, false, no window', async () => {
  const g = await rig(); assert.equal(await g.page.open([idOf('feature/deleted-by-ledger')]), false); assert.match(g.text(g.root), /That branch is deleted\. Deleted by 29 Dec/); assert.equal(g.panel(), null);
  assert.equal(await g.page.open([idOf('feature/tag-annotated')]), false); assert.match(g.text(g.root), /That branch is archived\. Archived 27 Dec/);
});
test('BWN-T13 s6 C2 no hand cursor and no hover tint on a row that cannot be opened', () => {
  const css = src('branch-lanes.css').replace(/\s+/g, ' '); assert.match(css, /\.blrow\[data-gone\] ?\{[^}]*cursor: ?default/); assert.match(css, /\.blrow\[data-gone\]:hover ?\{[^}]*background: ?none/);
});
test('BWN-T13 s7 C3 the bar says Reading until the pressed window is in', async () => {
  let release; const held = new Promise((r) => { release = r; }); let hold = false; const g = await rig({ answer: async (id) => { if (hold) await held; return plain(id); } });
  hold = true; await g.pick('30 days'); assert.match(g.text(g.root.querySelector('.brupdated')), /^Reading/); release(); await g.until(() => /^Updated/.test(g.text(g.root.querySelector('.brupdated')))); assert.match(g.text(g.root.querySelector('.brupdated')), /^Updated/);
});
test('BWN-T13 s8 C4 a finished row goes by its newest event, a live row as before', () => {
  assert.equal(lastAt({ state: 'closed', movedAt: 9, when: { at: 5 } }), 5); assert.equal(lastAt({ state: 'merged', complete: true, completeAt: 9, doneAt: 9, movedAt: 9, when: { at: 5, kind: 'deleted' } }), 5);
  assert.equal(lastAt({ state: 'gone', movedAt: 9, when: { at: 5 } }), 5); assert.equal(lastAt({ state: 'open', movedAt: 9, when: { at: 5 } }), 9); assert.equal(lastAt({ state: 'merged', complete: true, doneAt: 7, movedAt: 9 }), 7, 'no when: as before');
});
test('BWN-T13 s9 C5 the number of Archived only is the desk\'s when no pick is on', async () => {
  const rows = Array.from({ length: 3 }, (_, i) => goneRow(OPEN_NAME, `feature/tag-${i}`, { gone: 'archived', n: 600 + i, tipAt: NOW - i * 3600_000, when: { at: NOW - i * 3600_000, kind: 'archived-commit' } }));
  const g = await rig({ answer: withDone(rows, { archived: 45 }) }); const head = g.root.querySelectorAll('button').find((b) => b.dataset.group === 'archived'); assert.match(g.text(head), /Archived only\s*45$/);
});
test('BWN-T13 s10 C6 the open branch is on the Dial although the limit leaves it out', async () => {
  const rows = Array.from({ length: 100 }, (_, i) => merged(i)); const last = rows.at(-1).id; const g = await rig({ stored: { view: 'dial' }, answer: withDone(rows) });
  assert.ok(!g.root.querySelectorAll('[data-spoke]').some((x) => x.dataset.spoke === last), 'out at first'); assert.equal(await g.page.open([last]), true); await g.wait(); assert.ok(g.root.querySelectorAll('[data-spoke]').some((x) => x.dataset.spoke === last), 'in while open');
});
test('BWN-T13 s11 C8 the words beside a name on the Dial begin with a capital', async () => {
  const g = await rig({ stored: { view: 'dial' } }); const name = g.root.querySelectorAll('[data-row]').find((x) => x.dataset.row === idOf('feature/deleted-by-ledger')); assert.match(g.text(name), /Deleted by 29 Dec/);
});
test('BWN-T13 s12 C9 dead code is out', () => {
  const js = src('branches.js'); assert.doesNotMatch(js, /STAGES_FINISHED/); assert.match(js, /const lifted = \(\) =>/); assert.doesNotMatch(js, /refresh\(view\?\.reading/);
});
test('BWN-T13 s13 R31 the mark in the tab stands only while the page is not in sight', async () => {
  const g = await rig({ shown: false }); const mark = () => g.tab.querySelector('[data-n]'); assert.ok(mark() && g.seen(mark()), 'page closed: shown'); await g.page.show(); await g.wait(); assert.ok(!g.seen(mark()), 'page open: hidden'); assert.equal(mark().dataset.n, '4', 'the value stays'); g.page.hide(); assert.ok(g.seen(mark()), 'closed again: back');
});
test('BWN-T13 s14 C7 grouped by project the rows opened by "more" stand where the next drawing puts them', async () => {
  const rows = Array.from({ length: 40 }, (_, i) => goneRow(OPEN_NAME, `feature/g-${String(i).padStart(3, '0')}`, { gone: 'deleted', n: 700 + i, kind: i % 2 ? 'fix' : 'feature', tipAt: NOW - i * 3600_000, when: { at: NOW - i * 3600_000, kind: 'deleted' } }));
  const g = await rig({ stored: { by: 'project' }, answer: withDone(rows) }); const more = g.root.querySelectorAll('button').find((b) => /^\d+ more finished$/.test(g.text(b))); await more.click(); await g.wait();
  const before = g.lanes(); await g.press(g.root.querySelectorAll('[data-key]').find((x) => x.dataset.key === 'x:by')); await g.press(g.root.querySelectorAll('[data-key]').find((x) => x.dataset.key === 'x:by')); assert.deepEqual(g.lanes(), before, 'the same order after a redraw');
});
test('BWN-T13 s15 the line above the Dial names the rings when a ring shows only its number', async () => {
  const say = (g) => { const n = g.root.querySelector('.brhowrings'); return n && g.seen(n) ? g.text(n) : null; }; const bare = (g) => g.root.querySelectorAll('.brringname').some((n) => /^\d$/.test(g.text(n)));
  const full = await rig({ stored: { view: 'dial' }, answer: withDone(Array.from({ length: 88 }, (_, i) => merged(i))) }); assert.ok(bare(full), 'a full Dial: at least one ring is only a number');
  assert.equal(say(full), 'Rings: 1 Feature branch, 2 Local proof, 3 GitHub CI, 4 Merged'); await full.press(full.radio('Stages')); assert.equal(say(full), null, 'not in Stages');
});
test('BWN-T13 s16 F2 with a category picked the number of Archived only is the number of its rows', async () => {
  const rows = Array.from({ length: 6 }, (_, i) => goneRow(OPEN_NAME, `${i % 2 ? 'fix' : 'feature'}/tag-${i}`, { gone: 'archived', n: 800 + i, kind: i % 2 ? 'fix' : 'feature', tipAt: NOW - i * 3600_000, when: { at: NOW - i * 3600_000, kind: 'archived-commit' } }));
  for (const by of ['action', 'project']) {
    const g = await rig({ stored: { by, cat: 'fix' }, answer: withDone(rows, { archived: 45 }) }); const head = () => g.root.querySelectorAll('button').find((b) => b.dataset.group === 'archived');
    assert.ok(head(), `${by}: the group`); const said = Number(/(\d+)$/.exec(g.text(head()))[1]); const before = g.lanes().length; await head().click(); await g.wait(); assert.equal(g.lanes().length - before, said, `${by}: the head says ${said}`); assert.ok(said >= 3 && said < 45);
  }
});
test('BWN-T13 s17 F3 (R33) a press on the window switch closes every "more" again; another redraw does not', async () => {
  const rows = Array.from({ length: 40 }, (_, i) => goneRow(OPEN_NAME, `feature/h-${String(i).padStart(3, '0')}`, { gone: 'deleted', n: 900 + i, tipAt: NOW - i * 3600_000, when: { at: NOW - i * 3600_000, kind: 'deleted' } }));
  const g = await rig({ stored: { by: 'action' }, answer: withDone(rows) }); const more = () => g.root.querySelectorAll('button').find((b) => /^\d+ more finished$/.test(g.text(b))); assert.ok(more()); await more().click(); await g.wait(); assert.ok(!more(), 'open');
  await g.tick(); assert.ok(!more(), 'open after a new read of the same window'); await g.pick('30 days'); await g.until(() => more()); assert.ok(more(), '30 days: closed again'); await g.pick('7 days'); await g.wait(); assert.ok(more(), 'and closed when the person comes back');
});
