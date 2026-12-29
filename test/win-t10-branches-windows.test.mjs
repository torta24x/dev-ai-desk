// WIN-T10 [sev:high] Dev Desk T-0218: the two side windows of a branch and its picture change size by a drag; the graph keeps its part.
// Owner words (2026-12-22, verbatim): "each section window which is popping up or being placed on left, right, top, bottom should be adjustable ... when we open a branch, it has multiple windows on side. I can able to switch the width of it, the height of it."
// §1 which edges · §2 a drag makes wider toward the graph · §3 the graph keeps 40% of the window · §4 under 1700 px the chat lies over the graph and counts for nothing
// §5 a folded chat has no edge · §6 the graph measures once a frame, with no echo · §7 a window that opens later has its saved size; reset gives the first look back
// Delta 2026-12-29 (T-0336, "there should be another tab on the right side saying, let's say, branches"): §8 the two side tabs take 144 px at 1366 and 176 at 1920 from the page; §1 to §7 hold as they were.
// §8 a drag to the limit still leaves the graph 40% of the window and each side window 280 px. Mutant: the floor W() - 80 in panes.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDesk, branchPage, branchPageIn, foldChat, graph, rest } from './fixtures/desk-windows.mjs';

// the edges of one window; each stands inside its own element
const edges = (n) => n.querySelectorAll('.pane-handle').filter((h) => n === h.parentNode || !h.closest('.bdframe') === !n.closest('.bdframe')).map((h) => h.dataset.edge).sort().join(' ');
const both = { branches: { 'bdwin-w': 900, 'chat-w': 900 } };

test('WIN-T10 §1 details: right and lower edge and the corner between; chat: left and lower; the picture: lower only; each edge is inside its window', async (t) => {
  const p = await openDesk(t, {}, branchPage); assert.equal(edges(p.details), 'e s se'); assert.equal(edges(p.side), 's sw w'); assert.equal(edges(p.frameEl), 's');
  p.redraw(); p.redraw(); assert.equal(edges(p.side), 's sw w', 'a redraw adds no second set'); assert.equal(p.cssVar('bdwin-w') + p.cssVar('chat-w') + p.cssVar('bdwin-h') + p.cssVar('chat-h') + p.cssVar('bdframe-h'), '', 'nothing saved = no size set');
});
test('WIN-T10 §2 the details grow to the right, the chat grows to the left, both change height; the size is saved and nothing else', async (t) => {
  const p = await openDesk(t, {}, branchPage); await p.drag(p.edge('bdwin-w'), 20, 0); assert.equal(p.size('bdwin-w'), 538);
  await p.drag(p.edge('chat-w'), -80, 0); assert.equal(p.size('chat-w'), 536, 'drag left = wider'); await p.drag(p.edge('chat-w'), 40, 0); assert.equal(p.size('chat-w'), 496, 'drag right = narrower');
  await p.drag(p.edge('bdwin-h'), 0, -300); assert.equal(p.size('bdwin-h'), 660); await p.drag(p.edge('chat-h'), 0, -5000); assert.equal(p.size('chat-h'), 320, 'the least height: the prompt box and some of the talk'); await p.drag(p.edge('chat-h'), 0, 5000); assert.equal(p.side.getBoundingClientRect().height, 960, 'the most is its full height'); assert.equal(p.cssVar('chat-h'), '', 'full height is no size of its own: it follows the screen');
  await p.drag(p.edge('bdframe-h'), 0, 80); assert.equal(p.size('bdframe-h'), 350); const corner = p.handles('chat-w').find((h) => h.dataset.paneY === 'chat-h'); await p.drag(corner, -20, -52); assert.equal(p.size('chat-w'), 516); assert.equal(p.size('chat-h'), 908);
  await rest(450); assert.deepEqual(p.stored(), { 'bdwin-w': 538, 'chat-w': 516, 'bdwin-h': 660, 'chat-h': 908, 'bdframe-h': 350 });
});
test('WIN-T10 §3 the graph keeps 40% of the window, each side window has 280 px at least; what is saved stays as the person set it', async (t) => {
  const p = await openDesk(t, { saved: both }, branchPage); assert.ok(graph(p) >= 768 && graph(p) < 800, `the graph has ${graph(p)} px, want 768`); assert.ok(p.size('bdwin-w') >= 280 && p.size('chat-w') >= 280, `${p.size('bdwin-w')} and ${p.size('chat-w')}`);
  p.resize(3840); assert.equal(p.size('bdwin-w'), 900); assert.equal(p.size('chat-w'), 900); await rest(450); assert.equal(p.posts().length, 0, 'a clamp is never saved');
  const q = await openDesk(t, {}, branchPage); await q.drag(q.edge('bdwin-w'), 3000, 0); assert.ok(graph(q) >= 768 && graph(q) < 800, `the graph has ${graph(q)} px`); assert.equal(q.cssVar('chat-w'), '', 'the window that is dragged stops, the other one keeps its size');
  await q.drag(q.edge('chat-w'), 3000, 0); assert.equal(q.size('chat-w'), 280); await q.drag(q.edge('chat-w'), -3000, 0); assert.ok(graph(q) >= 768 && graph(q) < 800, `the graph has ${graph(q)} px`);
});
test('WIN-T10 §4 at 1366 the chat lies over the graph: it takes nothing from the details, and stays inside the window', async (t) => {
  const p = await openDesk(t, { W: 1366, H: 768, saved: both }, branchPage); assert.ok(p.size('bdwin-w') > 740 && p.size('bdwin-w') <= 820, `details ${p.size('bdwin-w')} px`); assert.ok(graph(p, 1366, false) >= 546, `the graph has ${graph(p, 1366, false)} px, want 546`); assert.ok(p.size('chat-w') >= 280 && p.size('chat-w') <= 1366 - 32, `chat ${p.size('chat-w')} px`); const free = 1366 - 32 - p.size('bdwin-w') - p.size('chat-w'); assert.ok(free >= 12, `${free} px free between the two, want 12`);
  const was = p.size('bdwin-w'); await p.drag(p.edge('bdwin-w'), 3000, 0); assert.ok(p.size('bdwin-w') <= was + 1); await p.drag(p.edge('bdwin-w'), -100, 0); assert.ok(Math.abs(p.size('bdwin-w') - was + 100) <= 1);
});
test('WIN-T10 §5 a folded chat has no edge to take and takes 36 px from the details; unfolded it has its size back', async (t) => {
  const p = await openDesk(t, { saved: { branches: { 'chat-w': 560 } } }, branchPage); assert.equal(p.size('chat-w'), 560); foldChat(p, true); p.redraw(); assert.equal(edges(p.side), ''); await p.drag(p.edge('bdwin-w'), 3000, 0); assert.ok(p.size('bdwin-w') > 1000, `details ${p.size('bdwin-w')} px`); assert.ok(graph(p) >= 768, `the graph has ${graph(p)} px`);
  await p.drag(p.edge('bdwin-w'), -700, 0); foldChat(p, false); p.redraw(); assert.equal(edges(p.side), 's sw w'); assert.equal(p.size('chat-w'), 560);
});
test('WIN-T10 §6 five moves in one frame are one resize event, and the event is not answered with another', async (t) => {
  const p = await openDesk(t, {}, branchPage); p.events.length = 0; await p.press(p.edge('bdwin-w'), 500, 500); for (const dx of [10, 20, 30, 40, 50]) await p.move(dx, 0); assert.equal(p.events.length, 0, 'told before the frame'); p.frame(); assert.deepEqual(p.events, ['resize']);
  for (let i = 0; i < 5; i++) p.frame(); assert.deepEqual(p.events, ['resize'], 'an echo'); await p.move(90, 0); p.frame(); assert.equal(p.events.length, 2); await p.lift(); for (let i = 0; i < 5; i++) p.frame(); assert.ok(p.events.length <= 3); const n = p.events.length; p.redraw(); p.frame(); p.frame(); assert.equal(p.events.length, n, 'a redraw with no change tells nobody');
  await p.drag(p.edge('chat-w'), -50, 0); assert.ok(p.events.length > n, 'the chat tells the graph too');
});
test('WIN-T10 §7 a branch opened later has the saved size and its edges at once; Delete on an edge gives both sizes of that window back', async (t) => {
  const p = await openDesk(t, { saved: { branches: { 'bdwin-w': 610, 'bdwin-h': 700, 'chat-w': 500 } } }); assert.equal(p.doc.querySelectorAll('.bdwin').length, 0); p.put(...branchPage(p)); assert.equal(edges(p.details), 'e s se'); assert.equal(p.details.getBoundingClientRect().width, 610);
  await p.key(p.edge('bdwin-w'), 'Delete'); assert.equal(p.cssVar('bdwin-w'), ''); assert.equal(p.cssVar('bdwin-h'), ''); assert.equal(p.size('chat-w'), 500, 'the other window keeps its size'); await rest(450); assert.deepEqual(p.stored(), { 'chat-w': 500 });
});
test('WIN-T10 §8 with a side tab at each side the graph still keeps 40% of the window after a drag to the limit, and each side window 280 px', async (t) => {
  const p = await openDesk(t, { W: 1366, H: 768 }, branchPageIn(72)); await p.drag(p.edge('bdwin-w'), 3000, 0); assert.ok(graph(p, 1366, false) >= 546, `at 1366 the graph has ${graph(p, 1366, false)} px, want 546 (details ${p.size('bdwin-w')})`); assert.ok(p.size('bdwin-w') >= 600, `the details stop at ${p.size('bdwin-w')} px, there is room for 664`);
  const q = await openDesk(t, {}, branchPageIn(88)); await q.drag(q.edge('bdwin-w'), 3000, 0); assert.ok(graph(q) >= 768 && graph(q) < 800, `at 1920 the graph has ${graph(q)} px, want 768`); assert.ok(q.size('bdwin-w') >= 280); await q.drag(q.edge('bdwin-w'), -3000, 0); await q.drag(q.edge('chat-w'), -3000, 0); assert.ok(graph(q) >= 768 && graph(q) < 800, `at 1920 the graph has ${graph(q)} px`); assert.ok(q.size('chat-w') >= 280 && q.details.getBoundingClientRect().width >= 280);
  const r = await openDesk(t, { saved: both }, branchPageIn(88)); assert.ok(graph(r) >= 768, `kept sizes: ${graph(r)} px`); assert.ok(r.size('bdwin-w') >= 280 && r.size('chat-w') >= 280);
});
