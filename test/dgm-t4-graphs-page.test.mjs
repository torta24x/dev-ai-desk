// DGM-T4 [sev:high] Dev Desk T-0252: the Diagrams page of the Docs tab: the list, the stage, the states, the panel and fresh data.
// Owner words (2026-12-25, verbatim): "Alsot the Graph that we made to follow the process og developmet tot test and deployim is not visblae here , it hsould be"
// DGM-T4 s1 the list: counts, "n to check" only over 0, plain buttons. s2 a press opens a diagram and says its address. s3 an unknown id: the first one and a note.
// DGM-T4 s4 each state has its sentence; one bad diagram leaves the list usable. s5 one click = one panel, with mark, times, file and lines. s6 text is text.
// DGM-T4 s7 a poll with only a new `at` draws nothing; a change goes through update() and the focus stays. s8 a late answer never takes the stage.
// DGM-T4 s9 in the Docs page a file opens in place; Esc and Close stay in Diagrams. s10 which lines move; no Pause button; still under reduced motion.
// DGM-T4 s11 a box that needs a look is marked, also for a row that is cut; a second click opens its file. s12 the panel is closed: the pick goes, the focus comes back. s13 a hidden page asks for the list only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeDocument } from './fake-dom.mjs';
import { data, docsWorld, F, walk } from './fixtures/docs/page.mjs';

const ROOT = join(import.meta.dirname, '..');
const load = (p) => import(p).catch((e) => ({ missing: e.message }));
const [M, S, D] = await Promise.all([load('../public/docs-graphs.js'), load('./fixtures/docsgraphs/box-stand-in.mjs'), load('../public/docs.js')]);
const NOTHING = 'What the address names is no longer there';

const row = (id, text, more = {}) => ({ id, text, mark: null, t: null, file: null, ...more });
const box = (id, title, more = {}) => ({ id, title, kind: 'step', mark: null, rows: [], file: null, ...more });
const edge = (from, to, more = {}) => ({ from, fromRow: null, to, toRow: null, label: null, back: false, mark: null, ...more });
const mark = (code, text) => ({ code, text });
const graph = (id, title, kind, boxes, edges) => ({ on: true, id, title, kind, at: 1000, notes: [], heads: [], place: [boxes.map((b) => [b.id])], boxes, edges });
const world0 = () => ({
  list: { on: true, at: 1000, list: [{ id: 'process', title: 'Prompt to handoff', kind: 'process', boxes: 3, marks: 0 }, { id: 'loops', title: 'Loops', kind: 'loops', boxes: 6, marks: 2 }, { id: 'harness', title: 'Harness', kind: 'harness', boxes: 2, marks: 0 }] },
  process: { ...graph('process', 'Prompt to handoff', 'process', [box('ask', 'Owner prompt'), box('build', 'Build'), box('ship', 'Ship')], [edge('ask', 'build'), edge('build', 'ship', { label: 'clear' }), edge('ship', 'build', { label: 'red', back: true })]), notes: ['Fable steps run on Opus now'] },
  loops: { ...graph('loops', 'Loops', 'loops', [
    box('sweep', 'Night sweep', { file: { name: 'jobs/sweep.sh', id: null, line: null }, rows: [row('when', 'daily 02:00'), row('last', 'last 24 Dec 02:00', { t: 1_798_000_000_000, mark: mark('trouble', 'ran with errors') }), row('rule', 'says how', { file: { name: 'rules/night.md', id: F(5), line: 41 } })] }),
    box('fix', 'Fixer', { mark: mark('session', 'by a session') }), box('old', 'Old lock', { mark: mark('off', 'off') }), box('far', 'Far job', { mark: mark('elsewhere', 'not visible from here') }), box('plan', 'New job', { mark: mark('planned', 'planned') }), box('box6', 'Watch', { mark: mark('gone', 'file is gone'), rows: [row('when', 'each minute')] })],
  [edge('sweep', 'sweep', { fromRow: 'rule', toRow: 'when' }), edge('sweep', 'box6', { label: 'log' }), edge('box6', 'sweep', { label: 'red', back: true }), edge('sweep', 'fix'), edge('old', 'sweep'), edge('sweep', 'far'), edge('plan', 'sweep')]), heads: ['Night', 'By hand'] },
  harness: graph('harness', 'Harness', 'harness', [box('mac', 'Mac'), box('desk', 'Desk')], [edge('mac', 'desk')]),
});
// A plain row of boxes: where they stand is DGM-T2, not this file.
const layout = (g, { w, heightOf }) => ({ w, h: 400, boxes: g.boxes.map((b, i) => ({ ...b, x: 20 + i * 200, y: 40, w: 160, h: heightOf(b, 5) })), edges: g.edges.map((e) => ({ ...e, points: [[0, 0], [10, 0]], labelAt: e.label ? [5, 0] : null })), heads: (g.heads ?? []).map((text, i) => ({ x: 20 + i * 200, y: 10, w: 160, text })) });
const isHead = (n) => n.classList.contains('uml-head'); // the one button of a box
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };

async function world(t, change = () => {}) {
  assert.equal(M.missing, undefined, 'public/docs-graphs.js exists and loads'); assert.equal(S.missing, undefined, 'the stand-in of the drawer loads');
  const document = makeDocument(); const host = document.createElement('div'); document.body.append(host); const state = world0(); change(state);
  const calls = [], lists = [], addresses = [], notes = [], drawn = { draws: 0, updates: [] }; const hold = new Map();
  const win = { document, innerWidth: 1920, innerHeight: 1080, setTimeout, clearTimeout, addEventListener() {}, removeEventListener() {}, getComputedStyle: () => ({ getPropertyValue: () => '' }), matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) };
  const api = async (method, path) => {
    calls.push(`${method} ${path}`); const url = new URL(path, 'http://desk'); const key = url.pathname === '/api/docs/graphs' ? 'list' : url.pathname === '/api/docs/graph' ? url.searchParams.get('id') : null;
    if (hold.has(key)) await hold.get(key); const x = state[key]; if (!x) throw Object.assign(new Error('not_found'), { code: 'not_found', status: 404 }); if (x instanceof Error) throw x; return JSON.parse(JSON.stringify(x));
  };
  const opened = [], changes = []; const kit = { ...S, drawBoxes: (h, placed, o) => { drawn.draws++; const d = S.drawBoxes(h, placed, o); return { ...d, update: (p, q) => { drawn.updates.push(q); return d.update(p, q); } }; } };
  const page = M.mountGraphs({ document, win, host, api, box: kit, layout, onList: (title, rows) => lists.push({ title, rows }), onAddress: (id) => addresses.push(id), onNote: (text) => notes.push(text), onFile: (id) => opened.push(id), onChange: (c) => changes.push(c) });
  t.after(() => page.destroy());
  const shown = (n) => { for (let y = n; y && y !== document; y = y.parentNode) if (y.hidden) return false; return true; };
  const x = { document, host, state, calls, lists, addresses, notes, drawn, hold, page, opened, changes,
    all: (id) => walk(host).filter((n) => data(n, 'testid') === id && shown(n)), one: (id) => x.all(id)[0] ?? null, item: (id) => x.all('graphs-item').find((n) => data(n, 'id') === id), box: (id) => x.all('uml-box').find((n) => data(n, 'id') === id),
    ids: () => x.all('uml-box').map((n) => data(n, 'id')), says: () => x.one('graphs-says')?.textContent ?? '', head: (id) => walk(x.box(id)).find(isHead),
    press: async (n) => { await document.fire(n, 'click', { button: 0, detail: 1 }); await flush(); }, show: async (id = null) => { const p = page.show(id); await flush(); await p; await flush(); }, poll: async () => { await page.poll(); await flush(); } };
  return x;
}

test('DGM-T4 s1 the list: title and count of each, and a second count only where something needs a look', async (t) => {
  const w = await world(t); await w.show(); const items = w.all('graphs-item'); assert.deepEqual(items.map((n) => data(n, 'id')), ['process', 'loops', 'harness']); assert.ok(w.one('graphs-list'));
  assert.match(items[0].textContent, /^Prompt to handoff\s*3$/); assert.match(items[1].textContent, /^Loops\s*6\s*2 to check$/); assert.match(items[2].textContent, /^Harness\s*2$/); assert.equal(w.all('graphs-check').length, 1, 'no "0 to check"');
  assert.ok(items.every((n) => n.tagName === 'BUTTON' && n.getAttribute('type') === 'button')); assert.deepEqual(items.map((n) => n.getAttribute('aria-pressed')), ['true', 'false', 'false']);
});

test('DGM-T4 s2 a press opens a diagram, marks it and says its address', async (t) => {
  const w = await world(t); await w.show(); assert.deepEqual(w.ids(), ['ask', 'build', 'ship']); assert.deepEqual(w.addresses, ['process'], 'no id = the first'); assert.match(w.one('graphs-notes').textContent, /Fable steps run on Opus now/);
  await w.press(w.item('loops')); assert.deepEqual(w.ids(), ['sweep', 'fix', 'old', 'far', 'plan', 'box6']); assert.equal(w.addresses.at(-1), 'loops'); assert.deepEqual(w.all('graphs-item').map((n) => n.getAttribute('aria-pressed')), ['false', 'true', 'false']);
  assert.deepEqual(w.all('graphs-head').map((n) => n.textContent), ['Night', 'By hand']); assert.match(w.one('graphs-notes').textContent, /^checked [^F(]*$/, 'the note of the other diagram is gone');
  const stage = walk(w.one('graphs-stage')).find((n) => data(n, 'wheel')); assert.equal(data(stage, 'wheel'), 'pan'); assert.equal(data(stage, 'top'), '1'); assert.ok(stage.contains(w.box('sweep')), 'the boxes stand in what the zoom moves');
});

test('DGM-T4 s3 an address opens its diagram; an unknown one opens the first and says so', async (t) => {
  const w = await world(t); await w.show('harness'); assert.deepEqual(w.ids(), ['mac', 'desk']); assert.deepEqual(w.notes, []); assert.ok(!w.calls.some((c) => c.includes('id=process')), 'only what is shown is asked for');
  const v = await world(t); await v.show('nowhere'); assert.deepEqual(v.ids(), ['ask', 'build', 'ship']); assert.deepEqual(v.notes, [NOTHING]); assert.equal(v.addresses.at(-1), 'process'); assert.ok(!v.calls.some((c) => c.includes('nowhere')));
});

test('DGM-T4 s4 each state has its sentence', async (t) => {
  const refuse = (code) => Object.assign(new Error('zz private text'), { code }); const said = async (change, id) => { const w = await world(t, change); await w.show(id); assert.equal(w.ids().length, 0); return [w.says(), w]; };
  assert.equal((await said((s) => { s.list = { on: true, reading: true }; }))[0], 'Reading the diagrams');
  assert.equal((await said((s) => { s.list = { on: true, at: 1, list: [] }; }))[0], 'No diagrams in the folder of docs.graphs');
  assert.equal((await said((s) => { s.list = refuse('worker_gone'); }))[0], 'The diagrams could not be read (worker_gone)');
  const [text, w] = await said((s) => { s.list.list[0] = { id: 'process', title: 'Prompt to handoff', failed: 'bad_json' }; s.process = { id: 'process', title: 'Prompt to handoff', failed: 'bad_json' }; }, 'process');
  assert.equal(text, 'This diagram could not be read (bad_json)'); assert.equal(w.all('graphs-item').length, 3); await w.press(w.item('loops')); assert.equal(w.ids().length, 6, 'the others still open'); assert.equal(w.says(), '');
  const first = await world(t); let go; first.hold.set('list', new Promise((r) => { go = r; })); const p = first.page.show(null); await flush(); assert.equal(first.says(), 'Reading the diagrams'); go(); await p; await flush(); assert.equal(first.says(), '');
});

test('DGM-T4 s5 one click on a box gives one panel with all that is known of it', async (t) => {
  const w = await world(t); await w.show('loops'); const node = w.box('sweep'); await w.press(w.head('sweep')); assert.equal(w.lists.length, 1, 'one panel'); const { title, rows } = w.lists[0]; assert.match(title, /Night sweep/); const all = rows.map((r) => (typeof r === 'string' ? r : `${r.text} ${r.note ?? ''}`)).join('\n');
  for (const part of ['daily 02:00', 'last 24 Dec 02:00', 'ran with errors', 'time of its log, not a proof of success', 'jobs/sweep.sh', 'rules/night.md', '41', 'Watch', 'log', 'Fixer']) assert.ok(all.includes(part), part);
  assert.deepEqual([...new Set(rows.filter((r) => r.id).map((r) => r.id))], [F(5)], 'only a file of the map can be opened'); assert.equal(w.drawn.draws, 1, 'a pick draws no box again'); assert.equal(w.box('sweep'), node); assert.equal(w.drawn.updates.at(-1).picked, 'sweep');
  await w.press(w.head('box6')); assert.equal(w.lists.length, 2); const second = w.lists[1].rows.map((r) => (typeof r === 'string' ? r : `${r.text} ${r.note ?? ''}`)).join('\n'); assert.match(second, /file is gone/); assert.ok(!second.includes('not a proof of success'), 'said only where there is a last run');
});

test('DGM-T4 s6 text goes in as text', async (t) => {
  const evil = '<img src=x onerror=1>'; const w = await world(t, (s) => { s.list.list[0].title = evil; s.process.notes = [evil]; }); await w.show(); assert.ok(w.item('process').textContent.startsWith(evil)); assert.ok(w.one('graphs-notes').textContent.includes(evil)); assert.equal(walk(w.host).filter((n) => n.tagName === 'IMG').length, 0);
  assert.doesNotMatch(readFileSync(join(ROOT, 'public/docs-graphs.js'), 'utf8'), /innerHTML|outerHTML|insertAdjacentHTML/);
});

test('DGM-T4 s7 a poll: a new time alone draws nothing, a change goes through update, and the focus stays', async (t) => {
  const w = await world(t); await w.show('loops'); w.head('fix').focus(); const held = w.document.activeElement; const nodes = w.ids().map(w.box); const asked = w.calls.length;
  for (const k of ['list', 'process', 'loops', 'harness']) w.state[k].at = 9000; await w.poll(); assert.ok(w.calls.length > asked, 'it asked'); assert.equal(w.drawn.draws, 1); assert.equal(w.drawn.updates.length, 0, 'only the time is new');
  w.state.loops.boxes[1].mark = mark('unproven', 'proof line not found'); w.state.list.list[1].marks = 3; await w.poll();
  assert.equal(w.drawn.draws, 1, 'no new drawing'); assert.equal(w.drawn.updates.length, 1); assert.equal(data(w.box('fix'), 'mark'), 'unproven'); assert.match(w.item('loops').textContent, /3 to check/); assert.equal(w.box('sweep'), nodes[0], 'the other boxes stay');
  assert.ok(isHead(w.document.activeElement)); assert.ok(w.document.contains?.(w.document.activeElement) ?? w.host.contains(w.document.activeElement), 'the focus is on the page'); assert.ok(held);
  w.state.list = Object.assign(new Error('x'), { code: 'worker_gone' }); await w.poll(); assert.equal(w.ids().length, 6, 'a poll that fails takes nothing away'); assert.match(w.one('graphs-notes').textContent, /not read again \(worker_gone\)/);
  w.state.list = world0().list; await w.poll(); assert.match(w.one('graphs-notes').textContent, /^checked [^F(]*$/, 'read again, so the note goes');
});

test('DGM-T4 s8 a late answer never takes the stage', async (t) => {
  const w = await world(t); await w.show('process'); let go; w.hold.set('loops', new Promise((r) => { go = r; })); await w.press(w.item('loops')); await w.press(w.item('harness')); assert.deepEqual(w.ids(), ['mac', 'desk']); go(); await flush(); assert.deepEqual(w.ids(), ['mac', 'desk']); assert.equal(w.addresses.at(-1), 'harness');
  w.hold.set('process', new Promise((r) => { go = r; })); const n = w.drawn.draws; const p = w.page.show('process'); await flush(); w.page.hide(); go(); await p; await flush(); assert.equal(w.drawn.draws, n, 'hidden = nothing is drawn');
});

test('DGM-T4 s9 in the Docs page a file opens in place, and Esc and Close stay in Diagrams', async (t) => {
  assert.equal(D.missing, undefined); assert.equal(S.missing, undefined, 'the stand-in of the drawer loads'); const s = world0();
  const more = { mountDocs: (o) => D.mountDocs({ ...o, box: S, api: async (m, p) => { const u = new URL(p, 'http://desk'); if (u.pathname === '/api/docs/graphs') return structuredClone(s.list); if (u.pathname === '/api/docs/graph') return structuredClone(s[u.searchParams.get('id')]); return o.api(m, p); } }) };
  const w = await docsWorld(t, more); await w.open('graphs/loops'); assert.equal(w.view(), 'graphs'); assert.equal(w.location.hash, '#docs=graphs/loops');
  const pick = async () => { const b = w.all('uml-box').find((n) => data(n, 'id') === 'sweep'); assert.ok(b, 'the box'); await w.press(walk(b).find(isHead)); }; const stays = (why) => { assert.equal(w.view(), 'graphs', why); assert.equal(w.location.hash, '#docs=graphs/loops', why); };
  await pick(); assert.match(w.panel().textContent, /Night sweep/); stays('a pick'); const link = walk(w.panel()).find((n) => n.tagName === 'BUTTON' && n.textContent.includes('rules/night.md')); assert.ok(link, 'the row of the file'); await w.press(link); assert.equal(data(w.panel(), 'id'), F(5)); stays('the file');
  await w.key('Escape'); assert.equal(w.panel(), null); stays('Esc'); await w.key('Escape'); stays('one more Esc'); await w.key('Backspace'); stays('Backspace'); await pick(); await w.press(w.one('docs-panel-close')); assert.equal(w.panel(), null); stays('Close');
});

test('DGM-T4 s10 lines that run by themselves move, and nothing moves under reduced motion', async (t) => {
  const w = await world(t, (x) => { const [sweep] = x.loops.boxes; sweep.rows[1].mark = null; x.loops.boxes.at(-1).mark = null; }); const moves = () => walk(w.host).filter((n) => data(n, 'from') && data(n, 'run')).map((n) => `${data(n, 'from')}>${data(n, 'to')}`); await w.show('process'); assert.deepEqual(moves(), ['ask>build', 'build>ship'], 'not the way back');
  await w.press(w.item('loops')); assert.deepEqual(moves(), ['sweep>sweep', 'sweep>box6'], 'no line of a box that is off, planned, elsewhere or by a session'); await w.press(w.head('sweep')); assert.deepEqual(moves(), ['sweep>sweep', 'sweep>box6'], 'also after an update'); await w.press(w.item('harness')); assert.deepEqual(moves(), []);
  assert.ok(!walk(w.host).some((n) => n.tagName === 'BUTTON' && /pause/i.test(n.textContent)), 'no Pause button');
  const css = readFileSync(join(ROOT, 'public/docs-graphs.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''); const cut = /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/.exec(css); assert.ok(cut, 'a rule for reduced motion'); assert.match(cut[1], /\[data-run[^{]*\{[^}]*animation:\s*none/); assert.match(css.replace(cut[0], ''), /\[data-run[^{]*\{[^}]*animation/);
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i, 'colours come from tokens');
});

test('DGM-T4 s11 a box that needs a look is marked, and a second click opens its file', async (t) => {
  const many = Array.from({ length: 9 }, (_, i) => row(`r${i}`, `row ${i}`, i === 8 ? { mark: mark('unread', 'could not be read') } : {})); const w = await world(t, (s) => { s.loops.boxes[1].rows = many; s.loops.boxes[1].file = { name: 'rules/fix.md', id: F(6), line: 3 }; });
  await w.show('loops'); const marked = () => w.ids().filter((id) => data(w.box(id), 'check')); assert.deepEqual(marked(), ['sweep', 'fix', 'box6'], 'a row, a row behind "n more", the box itself; not off, planned, elsewhere');
  await w.document.fire(w.head('fix'), 'dblclick'); assert.deepEqual(w.opened, [F(6)]); await w.document.fire(w.head('sweep'), 'dblclick'); assert.deepEqual(w.opened, [F(6)], 'a script has no text to open');
  w.state.loops.boxes[1].rows = []; await w.poll(); assert.deepEqual(marked(), ['sweep', 'box6'], 'mended = no mark');
});

test('DGM-T4 s12 the panel is closed: nothing is picked and the focus is on the box again', async (t) => {
  const w = await world(t); await w.show('loops'); await w.press(w.head('fix')); w.document.activeElement = w.document.body; w.page.closed(); assert.equal(w.drawn.updates.at(-1).picked, null); assert.ok(isHead(w.document.activeElement) && w.box('fix').contains(w.document.activeElement)); assert.equal(w.lists.length, 1, 'closing opens nothing');
  const n = w.drawn.updates.length; w.page.closed(); assert.equal(w.drawn.updates.length, n, 'nothing picked = nothing to do'); await w.poll(); assert.equal(w.lists.length, 1, 'a poll opens no panel');
});

test('DGM-T4 s13 a hidden page asks for the list only, for the count of the segment', async (t) => {
  const w = await world(t); await w.poll(); assert.deepEqual(w.calls, ['GET /api/docs/graphs']); assert.deepEqual(w.changes.map((c) => [c.on, c.count]), [[true, 3]]); assert.equal(w.drawn.draws, 0); await w.poll(); assert.equal(w.changes.length, 1, 'said once');
  w.state.list = { on: false }; await w.poll(); assert.equal(w.changes.at(-1).on, false);
});
