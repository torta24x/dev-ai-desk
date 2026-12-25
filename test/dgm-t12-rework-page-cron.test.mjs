// DGM-T12 [sev:high] Dev Desk T-0252, rework 1: what does not run, is off or was not read is seen at once: the age of a log and the Diagrams page.
// Owner words (2026-12-25, verbatim): "and more such loop , harness , groag need to bvisble there , deploy more agent saperately for this aslw ell"
// Old pins that changed with it: DGM-T4 s2 and s7 (the line above the stage was empty, now it says "checked ..."), DGM-T4 s10 (a line of a box whose last run had errors moved).
// DGM-T12 s1 (finding 1) a log older than `within` hours is late; no log is due with it. s2 (2) "checked ..." always, "not read again" in amber, counted.
// DGM-T12 s3 (3) no line moves at a box that needs a look or has no log, table line or wiring. s4 (6) another diagram says so once. s5 (7) focus and pick bring a box into view, a redraw and a press do not.
// DGM-T12 s6 (6) in the Docs page another diagram closes the panel. s7 (rework 2, F2) a line with a mark stands still, one that lost its proof is amber, and so is the note of a lost step.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeDocument } from './fake-dom.mjs';
import { data, docsWorld } from './fixtures/docs/page.mjs';
import { lastOf } from '../src/docs-graph-cron.mjs';
import * as box from '../public/docs-box.js';
import { mountGraphs } from '../public/docs-graphs.js';
import { layoutGraph } from '../public/docs-graphs-layout.js';
import { mountDocs } from '../public/docs.js';

const mark = (code) => ({ code, text: code }), row = (id, code = null, more = {}) => ({ id, text: id, mark: code ? { ...mark(code), ...more } : null, t: null, file: null });
const node = (id, rows = [], code = null) => ({ id, title: `Box ${id}`, kind: 's', mark: code ? mark(code) : null, file: null, rows });
const edge = (from, to) => ({ from, fromRow: null, to, toRow: null, label: null, back: false, mark: null });
const graph = (id, boxes, edges = []) => ({ on: true, id, title: id, kind: 'loops', at: 5, notes: ['a note'], heads: [], place: [boxes.map((b) => [b.id])], boxes, edges });
const entry = (id, marks = 0) => ({ id, title: id, kind: 'loops', boxes: 2, marks });
const at = (h, m, day = 0) => { const d = new Date(); d.setHours(h, m, 0, 0); d.setDate(d.getDate() + day); return d.getTime(); };
const byId = (n, id) => n.querySelectorAll(`[data-testid="${id}"]`);

function world(t, state, layout = layoutGraph) {
  const document = makeDocument(), make = document.createElement; // here focus() is heard, as in a browser
  document.createElement = (tag) => { const n = make(tag); n.focus = () => { if (document.activeElement === n) return; document.activeElement = n; void document.fire(n, 'focusin'); }; return n; };
  const host = document.createElement('div'), away = [], asked = { covered: 0 }; document.body.append(host);
  const win = { setTimeout, clearTimeout, addEventListener() {}, removeEventListener() {} };
  const page = mountGraphs({ document, win, host, box, layout, covered: () => asked.covered, onList: () => {}, onAway: () => away.push('away'), onAddress: (id) => away.push(id),
    api: async (m, p) => { const got = p.endsWith('/graphs') ? state.list : state[new URL(p, 'http://x').searchParams.get('id')]; if (got instanceof Error) throw got; return structuredClone(got); } });
  t.after(() => page.destroy());
  return { document, host, page, away, asked, one: (id) => byId(host, id)[0] ?? null, all: (id) => byId(host, id), boxOf: (id) => byId(host, 'uml-box').find((n) => n.dataset.id === id), text: () => byId(host, 'graphs-notes')[0].textContent };
}

test('DGM-T12 s1 a log that is too old is late, and no log is due where one is expected', (t) => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'dgm-t12-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); const now = at(12, 0), H = 3_600_000;
  const log = (name, hours, text = '') => { const p = join(dir, name); fs.writeFileSync(p, text); fs.utimesSync(p, new Date(now - hours * H), new Date(now - hours * H)); return p; };
  const old = log('a.log', 27), code = (p, read) => lastOf(p, { last: 'log', ...read }, fs, now).code;
  assert.equal(code(old, { within: 26 }), 'late'); assert.equal(code(old, { within: 27 }), null, 'just in time'); assert.equal(code(old, {}), null, 'nothing is expected'); assert.equal(code(log('b.log', -1), { within: 1 }), null, 'a clock that went back');
  const late = lastOf(old, { within: 26 }, fs, now); assert.match(late.text, /^last \d+ \w{3} \d\d:\d\d$/); assert.equal(late.t, now - 27 * H, 'its time stays');
  const bad = log('c.log', 30, 'x: command not found\n'), trouble = ['command not found']; assert.equal(code(bad, { trouble }), 'trouble'); assert.equal(code(bad, { trouble, within: 40 }), 'trouble');
  const both = lastOf(bad, { trouble, within: 26 }, fs, now); assert.deepEqual([both.code, both.note], ['trouble', 'late'], 'errors first, and late is still said');
  assert.deepEqual(lastOf(join(dir, 'gone'), { within: 26 }, fs, now), { text: null, t: null, code: 'nolog', due: true }); assert.deepEqual(lastOf(join(dir, 'gone'), {}, fs, now), { text: null, t: null, code: 'nolog' });
  const real = join(dir, 'd.log'); fs.writeFileSync(real, ''); assert.equal(lastOf(real, { within: 1 }, fs).code, null, 'without a time: now'); fs.utimesSync(real, 1, 1); assert.equal(lastOf(real, { within: 1 }, fs).code, 'late');
});

test('DGM-T12 s2 the time of the last look is always there, and a look that failed is amber and counted', async (t) => {
  const s = { list: { on: true, at: at(10, 2), list: [entry('l'), entry('h', 2)] }, l: graph('l', [node('a')]), h: graph('h', [node('b')]) }; const w = world(t, s); await w.page.show('l');
  const checks = () => w.all('graphs-item').map((n) => byId(n, 'graphs-check')[0]?.textContent ?? '');
  assert.match(w.text(), /^checked 10:02/); assert.match(w.text(), /a note/); assert.equal(w.one('graphs-notes').hidden, false); assert.equal(w.one('graphs-stale'), null); assert.deepEqual(checks(), ['', '2 to check']);
  s.list = { ...s.list, at: at(10, 4) }; const node0 = w.boxOf('a'); await w.page.poll(); assert.match(w.text(), /^checked 10:04/); assert.equal(w.boxOf('a'), node0, 'nothing is drawn for it');
  s.list = { ...s.list, stale: 'EIO' }; await w.page.poll(); assert.match(w.text(), /^checked 10:04/); assert.equal(w.one('graphs-stale').textContent, 'not read again (EIO)'); assert.deepEqual(checks(), ['1 to check', '3 to check']); assert.ok(w.boxOf('a'), 'the picture stays');
  await w.page.show('h'); assert.equal(w.one('graphs-stale').textContent, 'not read again (EIO)', 'also at another diagram');
  delete s.list.stale; await w.page.poll(); assert.equal(w.one('graphs-stale'), null); assert.deepEqual(checks(), ['', '2 to check']);
  s.list = Object.assign(new Error('x'), { code: 'worker_gone' }); await w.page.poll(); assert.equal(w.one('graphs-stale').textContent, 'not read again (worker_gone)'); assert.match(w.text(), /^checked 10:04/); assert.deepEqual(checks(), ['1 to check', '3 to check']);
  s.list = { on: true, at: at(23, 0, -1), list: [entry('l')] }; await w.page.show('l'); assert.match(w.text(), /^checked \d+ \w{3} 23:00/, 'another day says its day');
  const css = fs.readFileSync(join(import.meta.dirname, '../public/docs-graphs.css'), 'utf8'); assert.match(css, /\.graphs-stale\{[^}]*color:var\(--status-warn\)/);
  for (const c of ['late', 'nocron', 'notwired']) assert.match(css.slice(css.indexOf('/* needs a look'), css.indexOf('/* not so good')), new RegExp(`data-mark="${c}"`), `${c} is strong`);
});

test('DGM-T12 s3 a line moves only between boxes that run and show no trouble', async (t) => {
  const bad = ['gone', 'unproven', 'unread', 'trouble', 'late', 'nolog', 'nocron', 'notwired'], names = [...bad, 'off', 'planned', 'elsewhere', 'session'];
  const boxes = [node('ok', [row('r'), row('p', 'partly')]), node('two'), ...bad.map((c) => node(`r-${c}`, [row('x'), row('y', c)])), ...names.map((c) => node(`b-${c}`, [], c))];
  const s = { list: { on: true, at: 5, list: [entry('l')] }, l: graph('l', boxes, [edge('ok', 'two'), ...boxes.slice(2).flatMap((b) => [edge(b.id, b.id), edge('ok', b.id)])]) };
  const w = world(t, s); await w.page.show('l'); const moving = () => w.host.querySelectorAll('.uml-edge').filter((g) => g.dataset.run === '1').map((g) => `${g.dataset.from ?? g.getAttribute('data-from')}>${g.dataset.to ?? g.getAttribute('data-to')}`);
  assert.deepEqual(moving(), ['ok>two']); const seen = w.all('uml-box').filter((n) => n.dataset.check).map((n) => n.dataset.id);
  assert.deepEqual(seen.sort(), bad.filter((c) => c !== 'nolog').flatMap((c) => [`b-${c}`, `r-${c}`]).sort(), 'no log alone is not counted');
  s.l.boxes[1].rows = [row('z', 'nolog', { due: true })]; await w.page.poll(); assert.equal(w.boxOf('two').dataset.check, '1', 'no log where one is due'); assert.deepEqual(moving(), []);
});

test('DGM-T12 s4 another diagram says so once, before its address', async (t) => {
  const s = { list: { on: true, at: 5, list: [entry('l'), entry('h')] }, l: graph('l', [node('a')]), h: graph('h', [node('b')]) }; const w = world(t, s); await w.page.show(null); assert.deepEqual(w.away, ['l'], 'the first one closes nothing');
  const press = (i) => w.document.fire(w.all('graphs-item')[i], 'click'); await press(0); assert.deepEqual(w.away, ['l', 'l'], 'the same one closes nothing'); await press(1); assert.deepEqual(w.away.slice(2), ['away', 'h']); await w.page.poll(); assert.equal(w.away.length, 4);
});

test('DGM-T12 s5 focus and pick bring the box into view, a redraw and a press do not', async (t) => {
  // A stage of 1000 px, a drawing of 2000, boxes of 200 at 20, 700 and 1500; the panel hides 410 on the right.
  const X = { a: 20, mid: 700, far: 1500 }, s = { list: { on: true, at: 5, list: [entry('l')] }, l: graph('l', [node('a'), node('mid'), node('far')]) };
  const w = world(t, s, (g, o) => { const p = layoutGraph(g, o); return { ...p, w: 2000, boxes: p.boxes.map((b) => ({ ...b, x: X[b.id] })) }; }); await w.page.show('l');
  const canvas = w.one('graphs-canvas'), x = () => Number(/translate\((-?[\d.]+)px/.exec(canvas.style.getPropertyValue('transform'))[1]), left = (id) => X[id] + x();
  const zero = { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 }; for (const n of w.one('graphs-stage').children) if (n.classList.contains('brzoom')) n.getBoundingClientRect = () => zero;
  const measure = () => { for (const n of w.all('uml-box')) n.getBoundingClientRect = () => ({ ...zero, left: left(n.dataset.id), top: 40, width: 200, height: 80 }); }; measure();
  const head = (id) => w.boxOf(id).querySelector('.uml-head'), focus = async (id) => { w.document.activeElement = null; head(id).focus(); await new Promise((r) => setTimeout(r, 0)); }, inView = (id, room) => left(id) >= 0 && left(id) + 200 <= room;
  await w.document.fire(head('far'), 'pointerdown', { button: 0, pointerId: 1, clientX: 5, clientY: 5 }); await focus('far'); assert.equal(x(), 0, 'nothing moves under the pointer'); await w.document.fire(head('far'), 'pointerup', { pointerId: 1 });
  await focus('far'); assert.ok(inView('far', 1000), 'by the keys'); await focus('a'); assert.ok(inView('a', 1000) && x() <= 0, 'and back');
  w.asked.covered = 410; await w.document.fire(head('mid'), 'click'); assert.ok(inView('mid', 590), `beside the panel, not under it: ${left('mid')}`);
  await w.document.fire(head('far'), 'click'); assert.ok(inView('far', 590), 'the last one too'); assert.ok(x() < -1000, `past the edge while the panel is open: ${x()}`);
  w.asked.covered = 0; w.page.closed(); assert.equal(x(), -1000, 'the panel goes: the drawing ends at the edge again'); await focus('a'); await focus('far'); const was = x(); s.l = { ...s.l, boxes: [node('a', [row('new')]), node('mid'), node('far', [row('new')])] }; X.far = 100; await w.page.poll(); assert.equal(x(), was, 'fresh data moves nothing');
});

test('DGM-T12 s6 in the Docs page another diagram closes the panel', async (t) => {
  const s = { list: { on: true, at: 5, list: [entry('l'), entry('h')] }, l: graph('l', [node('a')]), h: graph('h', [node('b')]) };
  const w = await docsWorld(t, { mountDocs: (o) => mountDocs({ ...o, api: async (m, p) => { const u = new URL(p, 'http://desk'); if (u.pathname === '/api/docs/graphs') return structuredClone(s.list); if (u.pathname === '/api/docs/graph') return structuredClone(s[u.searchParams.get('id')]); return o.api(m, p); } }) });
  await w.open('graphs/l'); await w.press(w.all('uml-box').find((n) => data(n, 'id') === 'a').querySelector('.uml-head')); assert.ok(w.panel(), 'the panel of a box');
  await w.press(w.all('graphs-item').find((n) => data(n, 'id') === 'h')); assert.equal(w.panel(), null); assert.equal(w.location.hash, '#docs=graphs/h');
});

test('DGM-T12 s7 a line that lost its proof stands still and is amber, and so is the note of a lost step', async (t) => {
  const codes = ['gone', 'unproven', 'unread', 'trouble'], boxes = ['ok', 'two', ...codes, 'planned'].map((id) => node(id));
  const s = { list: { on: true, at: 5, list: [entry('l', 5)] }, l: { ...graph('l', boxes, [edge('ok', 'two'), ...[...codes, 'planned'].map((c) => ({ ...edge('ok', c), mark: mark(c) }))]), notes: ['a note', 'not found: Old step'] } };
  const w = world(t, s); await w.page.show('l'); const at_ = (g, k) => g.dataset[k] ?? g.getAttribute(`data-${k}`), lines = (k) => w.host.querySelectorAll('.uml-edge').filter((g) => at_(g, k) === '1').map((g) => at_(g, 'to'));
  assert.deepEqual(lines('run'), ['two']); assert.deepEqual(lines('check'), codes, 'a planned line is not amber'); await w.document.fire(w.boxOf('two').querySelector('.uml-head'), 'click'); assert.deepEqual([lines('run'), lines('check')], [['two'], codes], 'also after a pick');
  const notes = () => w.all('graphs-note').map((n) => [n.textContent, n.dataset.check ?? null]); assert.deepEqual(notes(), [['not found: Old step', '1'], ['a note', null]], 'first, so a narrow page does not cut it'); assert.equal(w.all('graphs-note')[0].title, 'not found: Old step');
  s.l = { ...s.l, notes: ['a note'], edges: s.l.edges.map((e) => ({ ...e, mark: null })) }; await w.page.poll(); assert.deepEqual(notes(), [['a note', null]]); assert.deepEqual([lines('run').length, lines('check')], [6, []], 'found again');
  const css = fs.readFileSync(join(import.meta.dirname, '../public/docs-graphs.css'), 'utf8'); assert.match(css, /\.graphs \.uml-edge\[data-check="1"\]\{--ul:var\(--status-warn\)\}/); assert.match(css, /\.graphs-note\[data-check="1"\]\{[^}]*color:var\(--status-warn\)/);
});
