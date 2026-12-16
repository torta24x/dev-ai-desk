// HOV-T1 HOV-T2 HOV-T3 HOV-T4 HOV-T5 HOV-T6 HOV-T7 HOV-T8 HOV-T9 HOV-T10 HOV-T11 HOV-T12 [sev:high] Dev Desk T-0139: the hover card on a graph card.
// Owner words (2026-12-15, verbatim): "I believe the dev des icons for nodes can be still more creative. They still seem
// pretty much the same. In fact, I would say that is to be done for sure. I'm thinking we have 2 lines. So rather than
// having 2 different contexts, you can have the same context in 2 lines wrapped up, so that it is much more clearer to
// understand what is exactly happening with that node. Right now, I'm not able to understand what is happening with
// the node without clicking it, which is kind of a work. Second is when we hover on the node, it should highlight more
// details in simple language."
// HOV-T1 after a draw there is no .fhover; an svg with no parent throws nothing on pointerover and focusin.
// HOV-T2 pointerover opens one div.fhover (role tooltip, visible) whose rows equal CF.hoverRows; it waits openMs (300).
// HOV-T3 pointerout closes after closeMs; pointerover on the div, or out into the same card or the div, keeps it open.
// HOV-T4 focusin opens at once and sets aria-describedby; focusout closes and removes it.
// HOV-T5 Escape while open closes it and stops the key (a doc.body keydown listener does not run); closed, it runs.
// HOV-T6 one div across cards and redraws; a redraw with a changed doing refills the rows; a redraw without the node closes it.
// HOV-T7 placeHover: right of the card, flip left, below, top clamp, whole numbers; pointermove and a second pointerover keep left and top.
// HOV-T8 while open the card's svg title text is moved to dataset.keep and emptied; after close it is back.
// HOV-T9 a group card and a card with no rows never open; pointerdown and wheel on the svg close at once.
// HOV-T10 the same open and close with look off and with look r14.
// HOV-T12 (T-0137 r2 N1) placeHover with a view that has an origin (the Activity card, left 217 top 59): a card left of or above it still gets a hover card whose whole box is inside the view, gap kept on all four sides.
// HOV-T11 a click is not keyboard focus: focusin right after a pointerdown does not open; a focusin with no pointerdown does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import * as K from '../src/collector.mjs';
import * as F from '../public/flow.js';
import * as CF from '../public/chainflow.js';
import { makeDocument } from './fake-dom.mjs';

const NOW = Date.parse('2026-12-15T08:00:00Z');
const MIN = 60_000;
const T = 'T-9301';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function seedGraph() {
  const db = new DatabaseSync(':memory:'); K.listAgents(db);
  const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine, doing, result, blocked)
    VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?,?,?,?)`);
  const rows = [
    ['rw', `rewrite ${T}: ZZ probe brief`, 'opus', T], ['p1', `plan ${T} r1: ZZ probe plan`, 'fable', T], ['c1', `check ${T} r1: ZZ probe check`, 'opus', T],
    ['b1', `build ${T}: W1 ZZ probe build`, 'sonnet', T], ['t1', `test ${T}: W1 ZZ probe tests`, 'sonnet', T], ['r1', `run ${T} r1: W1 ZZ probe run`, 'haiku', T],
    ...[1, 2, 3, 4, 5, 6].map((k) => [`q${k}`, `plan T-9304 r${k}: ZZ probe rounds`, 'opus', 'T-9304']),
  ];
  rows.forEach(([id, name, m, ticket], i) => ins.run(id, 'S0', 'S0', 'lead', name, name, ticket, `claude-${m}-5`, id === 'b1' ? 'active' : 'ended',
    id === 'b1' ? 'x'.repeat(40) : null, NOW - 60 * MIN + i * MIN, NOW - 50 * MIN + i * MIN, NOW, null, id === 'b1' ? 'Edit public/flow.js' : null, id === 'r1' ? '41 passed, 2 failed' : null, null));
  return K.buildFlow(db, { now: NOW, tickets: [{ key: T, name: 'ZZ probe hover', status: 'in_progress' }, { key: 'T-9304', name: 'ZZ probe rounds', status: 'in_progress' }], config: {} });
}
const DETAIL = { b1: { started: NOW - 20 * MIN, last: NOW - 1 * MIN }, r1: { started: NOW - 30 * MIN, last: NOW - 25 * MIN, runCounts: { pass: 41, fail: 2 } } };
const mkGraph = (look = 'r14', mut = (g) => g) => mut({ ...seedGraph(), ...(look ? { look } : {}), detail: DETAIL });

// a page: svg inside a host div inside body, the clock stopped at NOW, the timers short
function page({ look = 'r14', cls = null, graph = null, attach = true, open = 0, close = 0 } = {}) {
  const doc = makeDocument({ strictLists: true }); const host = doc.createElement('div'); doc.body.append(host);
  const svg = doc.createElementNS(F.SVG, 'svg'); if (cls) svg.setAttribute('class', cls); if (attach) host.append(svg);
  const g = graph ?? mkGraph(look);
  const redraw = (gr = g) => { const lay = F.layoutFlow(gr); F.drawFlow(svg, lay, { document: doc }); return lay; };
  F.HOVER.openMs = open; F.HOVER.closeMs = close;
  return { doc, host, svg, g, lay: redraw(), redraw };
}
const cardOf = (svg, id) => Array.from(svg.querySelectorAll('[data-node]')).find((x) => x.dataset.node === id);
const tips = (host) => Array.from(host.querySelectorAll('.fhover'));
const shown = (host) => tips(host).filter((x) => !x.hidden);
const rowsOf = (tip) => Array.from(tip.querySelectorAll('.fhrow')).map((r) => ({ k: r.querySelector('.fhk').textContent, v: r.querySelector('.fhv').textContent }));
const kid = (card, i = 0) => card.kids[i];
const over = (doc, card, related = null) => doc.fire(kid(card), 'pointerover', { relatedTarget: related });
const out = (doc, card, related = null) => doc.fire(kid(card), 'pointerout', { relatedTarget: related });
const expectRows = (g, lay, id) => CF.hoverRows(lay.nodes.find((n) => n.id === id), lay.source.graph, { now: NOW, modelLabel: F.modelLabel });
function need(name, lib) { assert.equal(typeof lib[name], 'function', `${name} is exported and a function`); }
// the clock stands at NOW and the timers are put back, whatever a test does
async function withClock(fn) {
  assert.ok(F.HOVER && typeof F.HOVER === 'object', 'flow.js exports HOVER = { openMs, closeMs }');
  const realNow = Date.now, o = F.HOVER.openMs, c = F.HOVER.closeMs; Date.now = () => NOW;
  try { await fn(); } finally { Date.now = realNow; F.HOVER.openMs = o; F.HOVER.closeMs = c; }
}

test('HOV-T1 after a draw there is no .fhover; an svg with no parent throws nothing on pointerover and focusin', () => withClock(async () => {
  need('placeHover', F);
  const p = page(); assert.equal(tips(p.host).length, 0, 'no .fhover after a draw');
  const lone = page({ attach: false }); const card = cardOf(lone.svg, 'b1');
  await assert.doesNotReject(async () => { await over(lone.doc, card); await lone.doc.fire(card, 'focusin'); await lone.doc.fire(card, 'pointerout'); });
  assert.equal(F.HOVER.openMs, 0, 'the helper set the timers');
}));

test('HOV-T2 pointerover opens one div.fhover (role tooltip) with the rows of hoverRows; default delay 300 ms', () => withClock(async () => {
  need('hoverRows', CF);
  F.HOVER.openMs = 300; F.HOVER.closeMs = 150; assert.deepEqual([F.HOVER.openMs, F.HOVER.closeMs], [300, 150], 'HOVER is {openMs, closeMs} and mutable');
  const p = page({ open: 300, close: 150 }); const card = cardOf(p.svg, 'b1');
  await over(p.doc, card); await sleep(100);
  assert.equal(shown(p.host).length, 0, 'still closed at 100 ms');
  await sleep(100); assert.equal(shown(p.host).length, 0, 'still closed at 200 ms');
  await sleep(250);
  const t = shown(p.host); assert.equal(t.length, 1, 'one visible .fhover after 300 ms'); assert.equal(tips(p.host).length, 1, 'only one div');
  assert.equal(t[0].getAttribute('role'), 'tooltip'); assert.ok(t[0].id, 'it has an id');
  const want = expectRows(p.g, p.lay, 'b1'); assert.ok(want.length >= 3, `the build card has 3 or more rows (got ${want.length})`);
  assert.deepEqual(rowsOf(t[0]), want, 'rows equal CF.hoverRows in order');
  assert.ok(F.HOVER.openMs === 300);
}));

test('HOV-T3 pointerout closes after closeMs; pointerover on the div, or out into the same card or the div, keeps it open', () => withClock(async () => {
  const p = page({ close: 120 }); const card = cardOf(p.svg, 'b1');
  await over(p.doc, card); assert.equal(shown(p.host).length, 1, 'open');
  await out(p.doc, card, p.svg); await sleep(40); assert.equal(shown(p.host).length, 1, 'still open inside the grace time');
  await sleep(200); assert.equal(shown(p.host).length, 0, 'closed after closeMs');
  await over(p.doc, card); const tip = tips(p.host)[0];
  await out(p.doc, card, p.svg); await sleep(30); await p.doc.fire(tip, 'pointerover'); await sleep(250);
  assert.equal(shown(p.host).length, 1, 'pointerover on the div inside the grace keeps it open');
  await p.doc.fire(tip, 'pointerout', { relatedTarget: card }); await sleep(30); await over(p.doc, card); await sleep(250);
  assert.equal(shown(p.host).length, 1, 'back on the card keeps it open');
  await out(p.doc, card, kid(card, 1)); await sleep(250); assert.equal(shown(p.host).length, 1, 'out into the same card stays');
  await out(p.doc, card, tip); await sleep(250); assert.equal(shown(p.host).length, 1, 'out into the hover div stays');
  await out(p.doc, card, null); await sleep(250); assert.equal(shown(p.host).length, 0, 'out to nothing (null) starts the close timer (K7)');
}));

test('HOV-T4 focusin opens at once and sets aria-describedby; focusout hides it and removes the attribute', () => withClock(async () => {
  F.HOVER.openMs = 5000; const p = page({ open: 5000 }); const card = cardOf(p.svg, 'r1');
  await p.doc.fire(card, 'focusin');
  const t = shown(p.host); assert.equal(t.length, 1, 'visible at once (not after openMs)');
  assert.equal(card.getAttribute('aria-describedby'), t[0].id, 'aria-describedby is the div id');
  await p.doc.fire(card, 'focusout', { relatedTarget: null }); await sleep(60);
  assert.equal(shown(p.host).length, 0, 'focusout hides it'); assert.equal(card.getAttribute('aria-describedby'), null, 'and removes aria-describedby');
}));

test('HOV-T5 Escape while open closes it and stops the key; closed, the key reaches a listener on the body', () => withClock(async () => {
  const p = page(); const card = cardOf(p.svg, 'b1'); let ran = 0;
  p.doc.body.addEventListener('keydown', () => { ran += 1; });
  await p.doc.fire(card, 'focusin'); assert.equal(shown(p.host).length, 1, 'open');
  await p.doc.fire(card, 'keydown', { key: 'a' }); assert.equal(ran, 1, 'another key passes while open'); assert.equal(shown(p.host).length, 1);
  ran = 0; await p.doc.fire(card, 'keydown', { key: 'Escape' });
  assert.equal(shown(p.host).length, 0, 'Escape closes it'); assert.equal(ran, 0, 'the body listener (bubble) did not run');
  await p.doc.fire(card, 'keydown', { key: 'Escape' }); assert.equal(ran, 1, 'closed: Escape reaches the body listener');
  assert.equal(p.doc.listeners.filter((l) => l.type === 'keydown').length, 0, 'the document keydown listener is removed on close');
}));

test('HOV-T6 one div across cards and redraws; a changed doing refills the rows; a redraw without the node closes it', () => withClock(async () => {
  need('hoverRows', CF);
  const p = page(); const a = cardOf(p.svg, 'b1'), b = cardOf(p.svg, 'r1');
  await over(p.doc, a); await out(p.doc, a, p.svg); await sleep(30); await over(p.doc, b);
  assert.equal(tips(p.host).length, 1, 'one div across two cards'); assert.deepEqual(rowsOf(shown(p.host)[0]), expectRows(p.g, p.lay, 'r1'), 'rows of the second card');
  await over(p.doc, a); await out(p.doc, b, p.svg); await sleep(30);
  const g2 = mkGraph('r14', (g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === 'b1' ? { ...n, doing: 'Run the unit tests of public/flow.js' } : n)) }));
  const lay2 = p.redraw(g2); const want = expectRows(g2, lay2, 'b1');
  assert.notDeepEqual(want, expectRows(p.g, p.lay, 'b1'), 'the rows follow the doing text');
  assert.equal(tips(p.host).length, 1, 'still one div after a redraw');
  assert.equal(shown(p.host).length, 1, 'same node still drawn: stays open'); assert.deepEqual(rowsOf(shown(p.host)[0]), want, 'rows refilled in place');
  p.redraw({ ...g2, nodes: g2.nodes.filter((n) => n.id !== 'b1'), edges: g2.edges.filter((e) => e.from !== 'b1' && e.to !== 'b1') });
  assert.equal(shown(p.host).length, 0, 'node gone: closed');
}));

test('HOV-T7 placeHover table (right, flip left, below, clamps, whole numbers) and no jitter on pointermove', () => withClock(async () => {
  need('placeHover', F);
  const tip = { width: 300, height: 200 }, view = { width: 1920, height: 1080 };
  const card = { left: 100, top: 50, right: 356, bottom: 126 };
  assert.deepEqual(F.placeHover(card, tip, view), { left: 364, top: 50 }, 'right of the card, gap 8, same top');
  assert.deepEqual(F.placeHover({ left: 1500, top: 50, right: 1756, bottom: 126 }, tip, view), { left: 1192, top: 50 }, 'no room on the right: left of the card');
  const off = F.placeHover({ left: 2192, top: 300, right: 2400, bottom: 376 }, { width: 116, height: 200 }, view); // T-0137 r1 M1: a card right of the view
  assert.ok(off.left >= 8 && off.left + 116 <= 1920 - 8 && off.top >= 8 && off.top + 200 <= 1080 - 8, `a card off the right edge still gets a card inside the view (${JSON.stringify(off)})`);
  const offL = F.placeHover({ left: -400, top: 300, right: -140, bottom: 376 }, { width: 116, height: 200 }, view);
  assert.ok(offL.left >= 8 && offL.left + 116 <= 1912, `and one off the left edge (${JSON.stringify(offL)})`);
  assert.deepEqual(F.placeHover({ left: 300, top: 50, right: 560, bottom: 126 }, { width: 600, height: 200 }, { width: 700, height: 1080 }), { left: 92, top: 134 }, 'neither side: below, left clamped');
  assert.equal(F.placeHover({ left: 100, top: 1000, right: 356, bottom: 1076 }, tip, view).top, 872, 'top clamped to view.height - tip.height - gap');
  assert.equal(F.placeHover({ left: 100, top: -50, right: 356, bottom: 26 }, tip, view).top, 8, 'top clamped to the gap');
  assert.equal(F.placeHover(card, tip, view, 20).left, 376, 'the gap is a parameter');
  const r = F.placeHover({ left: 100.4, top: 50.6, right: 356.7, bottom: 126.2 }, tip, view);
  assert.ok(Number.isInteger(r.left) && Number.isInteger(r.top), 'whole numbers'); assert.ok(Math.abs(r.left - 364.7) <= 1 && Math.abs(r.top - 50.6) <= 1);
  const p = page(); const c = cardOf(p.svg, 'b1');
  await over(p.doc, c); const t = shown(p.host)[0];
  const pos = [t.style.getPropertyValue('left'), t.style.getPropertyValue('top')];
  assert.match(pos[0], /^-?\d+px$/); assert.match(pos[1], /^-?\d+px$/);
  await p.doc.fire(kid(c), 'pointermove', { clientX: 5, clientY: 5 }); await over(p.doc, c, kid(c, 1)); await p.doc.fire(kid(c, 1), 'pointermove', { clientX: 9, clientY: 9 });
  assert.deepEqual([t.style.getPropertyValue('left'), t.style.getPropertyValue('top')], pos, 'pointermove and a second pointerover leave left and top unchanged');
}));

test('HOV-T12 placeHover inside a view with an origin: all four sides clamp to the view, not to the window', () => {
  const view = { left: 217, top: 59, width: 1400, height: 800 }, tip = { width: 300, height: 200 };
  const inside = (a) => a.left >= 217 + 8 && a.left + 300 <= 217 + 1400 - 8 && a.top >= 59 + 8 && a.top + 200 <= 59 + 800 - 8;
  const l = F.placeHover({ left: -100, top: 300, right: 150, bottom: 376 }, tip, view); assert.ok(inside(l), `a card off the left edge (${JSON.stringify(l)})`);
  const t = F.placeHover({ left: 500, top: -60, right: 760, bottom: 20 }, tip, view); assert.ok(inside(t), `a card above the top (${JSON.stringify(t)})`);
  const ok = F.placeHover({ left: 400, top: 200, right: 656, bottom: 276 }, tip, view); assert.deepEqual(ok, { left: 664, top: 200 }, 'a card inside the view: right of it, as before');
});

test('HOV-T8 while open the svg title text is moved to dataset.keep; after close it is back', () => withClock(async () => {
  const p = page(); const card = cardOf(p.svg, 'b1'); const titles = () => Array.from(card.querySelectorAll('title'));
  const before = titles().map((x) => x.textContent); assert.ok(before.length >= 1 && before.every((x) => x.length > 0), 'the build card has a title with text (PROMPT)');
  await over(p.doc, card);
  assert.deepEqual(titles().map((x) => x.textContent), before.map(() => ''), 'title text is empty while open'); assert.deepEqual(titles().map((x) => x.dataset.keep), before, 'dataset.keep holds it');
  await out(p.doc, card, p.svg); await sleep(60);
  assert.deepEqual(titles().map((x) => x.textContent), before, 'the text is back after close');
}));

test('HOV-T9 a group card and a card with no rows never open; pointerdown and wheel close at once', () => withClock(async () => {
  need('hoverRows', CF);
  const p = page({ cls: 'fgraph' }); const group = Array.from(p.svg.querySelectorAll('[data-group]')).find((x) => x.dataset.node?.startsWith('group:'));
  assert.ok(group, 'the fixture draws a group card');
  await over(p.doc, group); await p.doc.fire(group, 'focusin'); assert.equal(shown(p.host).length, 0, 'a group card never opens');
  const fold = cardOf(p.svg, 'fold:T-9304'); assert.ok(fold, 'the fixture draws a fold card');
  const n = p.lay.nodes.find((x) => x.id === 'fold:T-9304'); assert.deepEqual(CF.hoverRows(n, p.lay.source.graph, { now: NOW, modelLabel: String }), [], 'a fold card has no rows');
  await over(p.doc, fold); await p.doc.fire(fold, 'focusin'); assert.equal(shown(p.host).length, 0, 'a card with no rows never opens');
  F.HOVER.closeMs = 5000; const card = cardOf(p.svg, 'b1');
  await over(p.doc, card); assert.equal(shown(p.host).length, 1); await p.doc.fire(kid(card), 'pointerdown', { clientX: 1, clientY: 1 });
  assert.equal(shown(p.host).length, 0, 'pointerdown closes at once');
  await over(p.doc, card); assert.equal(shown(p.host).length, 1); await p.doc.fire(p.svg, 'wheel', { deltaY: 10 });
  assert.equal(shown(p.host).length, 0, 'wheel closes at once');
}));

test('HOV-T10 the same open and close with look off and with look r14', () => withClock(async () => {
  need('hoverRows', CF);
  for (const look of [null, 'r14']) {
    const p = page({ look, close: 30 }); const card = cardOf(p.svg, 'r1');
    await over(p.doc, card); const t = shown(p.host); assert.equal(t.length, 1, `look ${look}: opens`);
    assert.deepEqual(rowsOf(t[0]), expectRows(p.g, p.lay, 'r1'), `look ${look}: rows`); assert.ok(rowsOf(t[0]).length >= 1);
    await out(p.doc, card, p.svg); await sleep(150); assert.equal(shown(p.host).length, 0, `look ${look}: closes`);
  }
}));

test('HOV-T11 K1: focusin right after a pointerdown does not open; a focusin with no pointerdown does; relatedTarget decides pointerout', () => withClock(async () => {
  const p = page(); const card = cardOf(p.svg, 'b1');
  await p.doc.fire(kid(card), 'pointerdown', { clientX: 2, clientY: 2 }); await p.doc.fire(card, 'focusin');
  assert.equal(shown(p.host).length, 0, 'a click that focuses the card does not pop the hover card');
  const q = page(); const c2 = cardOf(q.svg, 'b1');
  await q.doc.fire(c2, 'focusin'); assert.equal(shown(q.host).length, 1, 'keyboard focus opens at once');
}));
