// LVL-T3 [sev:high] Dev Desk T-0330: Docs opens on Agent levels: the segments, the addresses, the side panel, the refresh, the full diagram, and who sees nothing (public/docs.js).
// Owner words (2026-12-29, verbatim): "I think documentation needs an update. So we have the advanced L1, L2, L3 versions of things that is not reflected anywhere. I need it to be like a graph format. Like how we have created a deployment graph, the similar way it has to be there with slight level of animation. Think it from a customer user perspective, it is very difficult."
// LVL-T3 s1 the bare address opens the levels. s2 the tails, and the address each view writes. s3 a level press sends nothing. s4 a press on a step: the panel, and how it closes. s5 a refresh moves nothing.
// LVL-T3 s6 Full diagram and back. s7 the Map is one press away. s8 nothing for who saw nothing. s9 a map tail while the scan fails. s10 the seam onAddress(tail, { replace }) of the desk (CONTRACT-v2 C10).
// LVL-T3 s11 the wheel scrolls the page first, then zooms (R8). s12 Compare starts open from a window height of 880 px (ruling of the lead).
// Rework of 2026-12-29: LVL-T3 s13 a kept address of a retired level opens the full diagram of that level; Full diagram opens the level that is on show. s14 in the diagrams a person's press is replace false, the pick of the page replace true.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { data, docsWorld, HUB, PKG } from './fixtures/docs/page.mjs';
import { folds, later, model, OWNER, SET, wanted, wantedNames, whoDoes, words } from './lvl-lib.mjs';

const M = await import('../public/docs.js'); const world = (t, o = {}, load = M) => docsWorld(t, load, { flows: model(o.model), ...o }); void OWNER;
const step = (w, role, again = false) => w.seen('docs-step').find((n) => data(n, 'role') === role && (role !== 'plan' || later({ role, variant: data(n, 'variant') }) === again)); const level = (w, f) => w.seen('docs-level').find((n) => data(n, 'flow') === f);
const on = (w) => w.seen('docs-level').filter((n) => n.getAttribute('aria-pressed') === 'true').map((n) => data(n, 'flow')); const root = (w) => { const r = w.seen('docs-levels')[0]; assert.ok(r, 'Agent levels is on show'); return r; }; const plays = (w) => Number(data(root(w), 'plays'));
const pressed = (w) => ['docs-seg-flows', 'docs-seg-map', 'docs-seg-graphs'].filter((x) => w.one(x)?.getAttribute('aria-pressed') === 'true'); const panel = (w) => w.panel()?.textContent.replace(/\s+/g, ' ') ?? null;
const zoomed = (w) => { root(w); const c = w.seen('docs-levels-canvas')[0]; assert.ok(c, 'the canvas'); const b = c.classList.contains('brzbox') ? c : c.closest('.brzbox'); assert.ok(b, 'the canvas stands in the zoom'); return b.style.getPropertyValue('transform'); };

test('LVL-T3 s1 the bare address opens Agent levels: first in the row, the level in use, its steps', async (t) => {
  const w = await world(t); await w.open(null); assert.equal(w.view(), 'flows'); assert.equal(data(w.root, 'state'), 'ready'); assert.equal(w.seen('docs-levels').length, 1); assert.equal(w.seen('docs-step').length, 11); assert.deepEqual(on(w), ['advanced2']);
  const seg = w.one('docs-seg-flows').parentNode; assert.deepEqual([...seg.children].map((n) => data(n, 'testid')), ['docs-seg-flows', 'docs-seg-map', 'docs-seg-graphs', 'docs-seg-atlas'], 'D23 (T-0404): Atlas is the last one, hidden without its home'); assert.equal(w.one('docs-seg-flows').textContent.trim(), 'Agent levels'); assert.equal(w.one('docs-seg-map').textContent.trim(), 'Map'); assert.deepEqual(pressed(w), ['docs-seg-flows']); assert.equal(plays(w), 1, 'the path plays once');
  assert.equal(w.seen('uml-box').length, 0, 'no box of the map'); assert.match(w.one('docs-live').textContent, /Agent levels|Advanced L2/);
});
test('LVL-T3 s1 the levels do not wait for the map, and a map that fails does not hide them', async (t) => {
  await t.test('reading', async (s) => { const w = await world(s, { map: { on: true, reading: true } }); await w.open(null); assert.equal(w.seen('docs-step').length, 11); }); await t.test('failed', async (s) => { const w = await world(s, { map: Object.assign(new Error('x'), { code: 'docs_slow' }) }); await w.open(null); assert.equal(w.seen('docs-step').length, 11); });
  await t.test('the levels themselves fail', async (s) => { const w = await world(s, { flows: Object.assign(new Error('secret words'), { code: 'docs_slow' }) }); await w.open(null); assert.match(w.root.textContent, /The levels could not be read \(docs_slow\)\./); assert.ok(!w.root.textContent.includes('secret words')); });
});

const TAILS = [['', 'flows', 'advanced2', /^#docs=flows(\/advanced2)?$/], ['flows', 'flows', 'advanced2', /^#docs=flows$/], ['flows/advanced', 'flows', 'advanced', /^#docs=flows\/advanced$/], ['flows/none', 'flows', 'advanced2', /^#docs=flows$/], ['map', 'homes', null, /^#docs=map$/], ['uml', 'uml', 'advanced2', /^#docs=uml$/], ['uml/medium', 'uml', 'medium', /^#docs=uml\/medium$/], [`map/${PKG.skills}`, 'package', null, new RegExp(`^#docs=map/${PKG.skills}$`)], [`file/${HUB}`, 'package', null, new RegExp(`^#docs=file/${HUB}$`)]];
test('LVL-T3 s2 each tail opens its view, and the view writes its address', async (t) => {
  for (const [tail, view, flow, hash] of TAILS) await t.test(tail || 'bare', async (s) => { const w = await world(s); await w.open(tail || null); if (!tail) { w.page.open(''); await w.settle(); } assert.equal(w.view(), view); assert.match(w.location.hash, hash); if (flow) assert.deepEqual(on(w), [flow]); assert.equal(w.seen('docs-levels').length, view === 'flows' ? 1 : 0); });
});

test('LVL-T3 s3 a press on each level changes the page and asks the desk for nothing', async (t) => {
  const w = await world(t); await w.open(null); root(w); const n = w.calls.length, names = () => w.seen('docs-key-model').map((k) => [data(k, 'model'), data(k, 'n')]);
  for (const f of SET) { await w.press(level(w, f)); assert.deepEqual(on(w), [f]); assert.deepEqual(whoDoes(words(w.seen('docs-level-says')[0])), wanted(f), f); assert.deepEqual(names(), wantedNames(f), f); assert.equal(w.location.hash, `#docs=flows/${f}`); } assert.equal(w.calls.length, n, 'no request'); assert.ok(w.calls.every((c) => c.startsWith('GET ')) && !w.calls.some((c) => c.includes('chainflow'))); assert.equal(data(level(w, 'advanced2'), 'inuse'), '1'); assert.equal(plays(w), 5, 'each press plays the path');
});

test('LVL-T3 s4 a press on a step opens the panel with its rows; Esc, the empty stage and Close shut it', async (t) => {
  const w = await world(t); await w.open(null); root(w); const p0 = plays(w); await w.press(step(w, 'check')); assert.match(panel(w) ?? '', /^Check/); for (const re of [/What it does.*A second agent checks the plan/, /Medium.*Opus/, /Advanced L2, in use.*Fable/, /Next.*Build and Test writing, when the plan is ready/, /Sent back.*Plan again/, /After 4 rounds/, /85 of 100/, /SKILL\.md line \d+/]) assert.match(panel(w), re); assert.ok(data(step(w, 'check'), 'picked'), 'the box is marked');
  await w.press(step(w, 'build')); assert.match(panel(w), /^Build/); assert.deepEqual(w.seen('docs-step').filter((n) => data(n, 'picked')).map((n) => data(n, 'role')), ['build']); await w.key('Escape'); assert.equal(w.panel(), null); assert.ok(!w.seen('docs-step').some((n) => data(n, 'picked')), 'the mark goes'); assert.equal(w.view(), 'flows');
  await w.press(step(w, 'run')); assert.ok(w.panel()); await w.press(w.seen('docs-levels-stage')[0]); assert.equal(w.panel(), null); assert.ok(!w.seen('docs-step').some((n) => data(n, 'picked'))); await w.press(w.seen('docs-cap').find((n) => data(n, 'at') === 'start')); assert.match(panel(w), /^Your ask.*What it is.*What you ask for, in your own words\./); assert.equal(plays(w), p0, 'a panel moves nothing');
});
test('LVL-T3 s4 the source of a step opens the file beside the levels, when the file is in the map', async (t) => { const w = await world(t); await w.open(null); root(w); await w.press(step(w, 'check')); const b = [...w.panel().querySelectorAll('button')].find((n) => /SKILL\.md/.test(n.textContent)); assert.ok(b, 'the source is a button'); await w.press(b); assert.equal(data(w.panel(), 'id'), HUB); assert.equal(w.view(), 'flows', 'the levels stay'); });

test('LVL-T3 s5 a refresh with the same answer changes nothing; a changed cell changes its words and does not play', async (t) => {
  const w = await world(t); await w.open(null); root(w); const nodes = w.seen('docs-step'); await w.press(step(w, 'check')); step(w, 'check').focus(); const was = [zoomed(w), plays(w), panel(w)], n = w.asked(/docs\/flows/), focus = w.document.activeElement;
  w.state.flows = { ...model(), at: 1_798_100_099_000 }; await w.tick(60_000); await w.settle(); assert.ok(w.asked(/docs\/flows/) > n, 'it was read again'); assert.ok(w.seen('docs-step').every((x, i) => x === nodes[i]), 'the same boxes'); assert.deepEqual([zoomed(w), plays(w), panel(w)], was); assert.ok(w.document.activeElement === focus, 'the focus stays');
  assert.match(step(w, 'run').textContent, /Haiku/, 'before'); w.state.flows = model({ cells: { 'run/advanced2': 'opus' } }); await w.tick(60_000); await w.settle(); assert.match(step(w, 'run').textContent, /Opus/); assert.deepEqual([w.seen('docs-key-model').find((k) => data(k, 'model') === 'opus')?.dataset.n, plays(w), zoomed(w)], ['4', was[1], was[0]]); assert.ok(w.panel(), 'the panel stays open'); assert.ok(w.seen('docs-step').every((x, i) => x === nodes[i])); assert.ok(w.document.activeElement === focus);
});

test('LVL-T3 s6 one press to the full diagram of all levels, one press back; the level stays', async (t) => {
  const w = await world(t); await w.open(null); root(w); const b = () => w.seen('docs-diagram-toggle')[0]; assert.equal(b()?.textContent.trim(), 'Full diagram'); await w.press(level(w, 'medium')); await w.press(b()); assert.equal(w.view(), 'uml'); assert.ok(w.seen('docs-lane').length >= 3); assert.deepEqual(w.seen('docs-level').map((n) => data(n, 'flow')), [...SET, 'fable']); assert.deepEqual(on(w), ['medium']); assert.deepEqual(pressed(w), ['docs-seg-flows']); assert.equal(w.location.hash, '#docs=uml/medium');
  assert.equal(b().textContent.trim(), 'Simple graph'); await w.press(w.seen('docs-unsaid')[0]); assert.match(panel(w), /Arrows without a sentence.*Test run to Review, when the tests pass/); await w.press(b()); assert.equal(w.view(), 'flows'); assert.deepEqual(on(w), ['medium']); assert.equal(w.seen('docs-lane').length, 0); assert.equal(plays(w), 3, 'the view plays again when it comes back');
});

test('LVL-T3 s7 the Map is one press away with its folders; the way back plays the path once', async (t) => {
  const w = await world(t); await w.open(null); root(w); await w.press(w.one('docs-seg-map')); assert.equal(w.view(), 'homes'); assert.equal(w.boxes('folder').length, 6); assert.deepEqual(pressed(w), ['docs-seg-map']); assert.equal(w.seen('docs-levels').length, 0); assert.equal(w.seen('docs-diagram-toggle').length, 0, 'no toggle on the map'); assert.equal(w.location.hash, '#docs=map');
  await w.press(w.one('docs-seg-flows')); assert.equal(w.view(), 'flows'); assert.equal(plays(w), 2); await w.press(w.one('docs-seg-flows')); assert.equal(plays(w), 2, 'the segment that is open does nothing');
});

test('LVL-T3 s8 who saw nothing sees nothing: no levels, no call for them', async (t) => {
  for (const [name, peek, line] of [['the public address', { on: false, why: 'address' }, 'Docs is at the local address of this desk.'], ['not an owner', { on: false, why: 'owner' }, null], ['docs off', { on: false }, null]]) await t.test(name, async (s) => {
    const w = await world(s, { peek }); await w.open(null); for (const tail of ['', 'flows', 'uml', 'flows/advanced']) { w.page.open(tail); await w.settle(); } assert.equal(w.tab.hidden, true); assert.equal(w.all('docs-levels').length + w.all('docs-step').length, 0); assert.equal(w.asked(/docs\/(flows|map|file)/), 0); if (line) assert.equal(w.root.textContent, line); for (const word of ['Fable', 'Opus', 'Agent levels']) assert.ok(!w.root.textContent.includes(word)); });
});

test('LVL-T3 s9 a map address says what is wrong with the map, not the levels', async (t) => {
  await t.test('failed', async (s) => { const w = await world(s, { map: Object.assign(new Error('x'), { code: 'docs_slow' }) }); await w.open('map'); assert.equal(data(w.root, 'state'), 'failed'); assert.match(w.root.textContent, /The files could not be read \(docs_slow\)/); assert.equal(w.seen('docs-levels').length, 0); assert.deepEqual(pressed(w), ['docs-seg-map']); });
  await t.test('reading', async (s) => { const w = await world(s, { map: { on: true, reading: true } }); await w.open(`file/${HUB}`); assert.equal(data(w.root, 'state'), 'reading'); assert.match(w.root.textContent, /Reading the files/); assert.equal(w.seen('docs-levels').length, 0); });
});

test('LVL-T3 s10 with onAddress the page hands its tail over, says who chose it, and writes no hash and no history', async (t) => {
  const got = [], onAddress = (tail, how) => got.push([tail, how?.replace]); const w = await world(t, {}, { mountDocs: (o) => M.mountDocs({ ...o, onAddress }) }); const wrote = []; for (const k of ['pushState', 'replaceState']) w.win.history[k] = (...a) => wrote.push([k, a[2]]);
  await w.open(null); assert.ok(got.length > 0, 'the first draw says its place'); assert.ok(got.every(([p, r]) => /^flows(\/advanced2)?$/.test(p) && r === true), `the page chose it: ${JSON.stringify(got)}`);
  const last = async (act) => { got.length = 0; await act(); await w.settle(); assert.ok(got.length, 'a move says its place'); return got.at(-1); }; const seg = (id) => w.press(w.one(id));
  assert.deepEqual(await last(() => w.press(level(w, 'advanced'))), ['flows/advanced', false]); assert.deepEqual(await last(() => w.press(w.seen('docs-diagram-toggle')[0])), ['uml/advanced', false]); assert.deepEqual(await last(() => seg('docs-seg-map')), ['map', false]); assert.deepEqual(await last(() => w.pack('skills')), [`map/${PKG.skills}`, false]); assert.deepEqual(await last(() => w.press(w.file(HUB))), [`file/${HUB}`, false]);
  got.length = 0; assert.equal(w.page.open('file/f_00000000dead'), false, 'open says false for what is not there'); await w.settle(); assert.ok(got.length && got.every(([, r]) => r === true), `a fallback is the choice of the page: ${JSON.stringify(got)}`); assert.equal(w.page.open('flows/medium'), true); await w.settle(); assert.deepEqual(on(w), ['medium']);
  got.length = 0; w.page.shown('desk'); w.page.shown('docs'); await w.tick(60_000); await w.settle(); w.page.hide(); assert.deepEqual([got, wrote, w.location.hash], [[], [], ''], 'shown, a poll and hide write nothing');
});

test('LVL-T3 s11 the wheel over the graph scrolls the page while it can; then, and with Ctrl, it zooms', async (t) => {
  const w = await world(t); await w.open(null); root(w); const host = w.root.querySelector('.docslevels'); assert.ok(host, 'the one scroller of the view'); host.scrollHeight = host.clientHeight + 400; host.scrollTop = 0; const spin = async (deltaY, more = {}) => { const was = zoomed(w), ev = await w.fire(step(w, 'build'), 'wheel', { deltaY, deltaX: 0, deltaMode: 0, clientX: 600, clientY: 300, ...more }); await w.settle(); return [zoomed(w) !== was, ev.defaultPrevented]; };
  assert.deepEqual(await spin(100), [false, false], 'down: the page scrolls'); assert.equal((await spin(-100))[0], true, 'up at the top: the zoom'); assert.equal((await spin(100, { ctrlKey: true }))[0], true, 'Ctrl: the zoom'); host.scrollTop = 200; assert.deepEqual(await spin(-100), [false, false], 'up in the middle: the page'); host.scrollTop = 400; assert.equal((await spin(100))[0], true, 'down at the end: the zoom');
  host.scrollHeight = host.clientHeight; host.scrollTop = 0; assert.equal((await spin(100))[0], true, 'nothing to scroll: the zoom');
});

test('LVL-T3 s12 Compare starts open from a window height of 880 px, and the choice of the reader stays', async (t) => {
  for (const [h, open] of [[950, true], [880, true], [879, false], [800, false]]) await t.test(`${h} px`, async (s) => { const w = await world(s); w.win.innerHeight = h; await w.open(null); root(w); const d = w.seen('docs-compare')[0]; assert.ok(d); assert.equal(!folds(d), open); d.open = !open; if (open) d.removeAttribute('open'); await w.press(level(w, 'medium')); assert.equal(!folds(w.seen('docs-compare')[0]), !open, 'a level press leaves the fold'); });
});

test('LVL-T3 s13 a kept address of a retired level opens the full diagram of that level, never another level in silence', async (t) => {
  await t.test('hash', async (s) => { const w = await world(s); await w.open('flows/fable'); assert.equal(w.view(), 'uml'); assert.deepEqual(on(w), ['fable']); assert.ok(w.seen('docs-lane').length > 0); assert.equal(w.location.hash, '#docs=uml/fable'); });
  await t.test('seam', async (s) => { const got = []; const w = await world(s, {}, { mountDocs: (o) => M.mountDocs({ ...o, onAddress: (tail, how) => got.push([tail, how?.replace]) }) }); await w.open(null); got.length = 0; assert.equal(w.page.open('flows/fable'), true); await w.settle(); assert.equal(w.view(), 'uml'); assert.deepEqual(got.at(-1), ['uml/fable', true]); });
  await t.test('before the levels are read', async (s) => { const w = await world(s); await w.page.prime(); await w.settle(); w.page.open('flows/fable'); w.root.hidden = false; const p = w.page.show(); await w.settle(); await p; await w.settle(); assert.equal(w.view(), 'uml'); assert.deepEqual(on(w), ['fable']); });
});
test('LVL-T3 s13 Full diagram opens the level that is on show, also after a retired level was chosen there', async (t) => {
  const w = await world(t); await w.open(null); root(w); const swap = () => w.press(w.seen('docs-diagram-toggle')[0]); await swap(); await w.press(level(w, 'fable')); assert.deepEqual(on(w), ['fable']); await swap(); assert.equal(w.view(), 'flows'); const [shown, more] = on(w); assert.ok(SET.includes(shown) && !more, 'the simple graph shows one level that can be set');
  await swap(); assert.equal(w.view(), 'uml'); assert.deepEqual(on(w), [shown], 'the level that was on show'); await w.press(level(w, 'medium')); await swap(); assert.deepEqual(on(w), ['medium']); await swap(); assert.deepEqual(on(w), ['medium']); await swap(); await w.press(level(w, 'advanced3')); await swap(); assert.deepEqual(on(w), ['advanced3']); assert.match(w.location.hash, /^#docs=uml\/advanced3$/);
});

const graph = (id) => ({ on: true, id, title: id, kind: 'process', at: 1000, notes: [], heads: [], place: [['one']], boxes: [{ id: 'one', title: `One of ${id}`, kind: 'step', mark: null, rows: [], file: null }], edges: [] }); const IDS = ['process', 'loops', 'harness'];
test('LVL-T3 s14 a press on a diagram is a step of the person; the diagram that the page picks is not', async (t) => {
  const got = [], S = await import('./fixtures/docsgraphs/box-stand-in.mjs'); const mountDocs = (o) => M.mountDocs({ ...o, box: S, onAddress: (tail, how) => got.push([tail, how?.replace]), api: async (m, p) => { const u = new URL(p, 'http://desk'); return u.pathname === '/api/docs/graphs' ? { on: true, at: 1000, list: IDS.map((id) => ({ id, title: id, kind: 'process', boxes: 1, marks: 0 })) } : u.pathname === '/api/docs/graph' ? graph(u.searchParams.get('id')) : o.api(m, p); } });
  const w = await world(t, {}, { mountDocs }); await w.open(null); got.length = 0; const item = (id) => w.seen('graphs-item').find((x) => data(x, 'id') === id); await w.press(w.one('docs-seg-graphs')); assert.equal(w.view(), 'graphs'); assert.deepEqual(got[0], ['graphs', false], 'the press on the segment'); assert.deepEqual(got.at(-1), ['graphs/process', true], 'the first diagram is the pick of the page');
  for (const id of ['harness', 'loops']) { got.length = 0; await w.press(item(id)); assert.deepEqual(got, [[`graphs/${id}`, false]], `a press on ${id}`); } got.length = 0; assert.equal(w.page.open('graphs/harness'), true); await w.settle(); assert.ok(got.length && got.every(([tail, r]) => /^graphs/.test(tail) && r === true), `an address: ${JSON.stringify(got)}`);
});
