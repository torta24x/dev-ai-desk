// LOK-T1 LOK-T2 LOK-T3 LOK-T4 LOK-T5 LOK-T6 LOK-T7 LOK-T8 LOK-T9 [sev:high] Dev Desk T-0137 + T-0138: the new card look (config flow.look "r14").
// Owner words (2026-12-15, verbatim): "I believe the dev des icons for nodes can be still more creative. They still seem
// pretty much the same. In fact, I would say that is to be done for sure. I'm thinking we have 2 lines. So rather than
// having 2 different contexts, you can have the same context in 2 lines wrapped up, so that it is much more clearer to
// understand what is exactly happening with that node. Right now, I'm not able to understand what is happening with
// the node without clicking it, which is kind of a work. Second is when we hover on the node, it should highlight more
// details in simple language."
// LOK-T1 look off: no .ficon, no .fstory, .fbox equals outline(), today's title and doing rows, svg has no class look-r14.
// LOK-T2 look r14: every step card is drawn with shapeOf(kind, w, h, 'r14'); the rewrite step is a circle; svg has class look-r14.
// LOK-T3 look r14: one g.ficon per shaped card and on the Done card, none on ticket, next or a plain lead; 16 px, ICONS tags, inside the card.
// LOK-T4 look r14, agent cards: 1 or 2 .fstory lines, no .ft1 .ft2 .freview, one sentence of storyOf, x = icon x + 22, baselines 24 and 40, fits.
// LOK-T5 wrap2: short text, whole words on two lines, "..." only on line 2, a long first word, empty text, different widths per line.
// LOK-T6 look r14 keeps the bottom role word, badge, live dot, BLOCKED sign, mismatch word, PROMPT pill and svg titles of look off.
// LOK-T7 look r14, stage cards: icon, story lines, the low word (PENDING, SKIPPED BY LEAD) kept; the top and mid word gone.
// LOK-T8 redraw: same graph keeps the same card elements; look off then on rebuilds; a changed sentence rebuilds only that card.
// LOK-T9 look and detail survive activeOnly and the grouped path (svg class fgraph, drawFlow): icons are drawn.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import * as K from '../src/collector.mjs';
import * as F from '../public/flow.js';
import * as CF from '../public/chainflow.js';
import * as S from '../public/flowshapes.js';
import { makeDocument } from './fake-dom.mjs';

const NOW = Date.parse('2026-12-15T08:00:00Z');
const MIN = 60_000;
const T = 'T-9301';

// ---- fixture: one ticket with every step, a skipped and pending ticket, a plain lead and a plain helper ----
function seedGraph() {
  const db = new DatabaseSync(':memory:'); K.listAgents(db);
  const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine, doing, result, blocked)
    VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?,?,?,?)`);
  const rows = [
    ['rw', `rewrite ${T}: ZZ probe brief`, 'opus', T], ['p1', `plan ${T} r1: ZZ probe plan`, 'fable', T], ['p2', `plan ${T} r2: ZZ probe plan again`, 'opus', T],
    ['c1', `check ${T} r1: ZZ probe check`, 'opus', T], ['cx', `context ${T} r1: ZZ probe context`, 'sonnet', T],
    ['b1', `build ${T}: W1 ZZ probe build`, 'sonnet', T], ['t1', `test ${T}: W1 ZZ probe tests`, 'sonnet', T], ['r1', `run ${T} r1: W1 ZZ probe run`, 'haiku', T],
    ['rv', `review ${T}: ZZ probe review`, 'opus', T], ['fn', `final ${T} r1: ZZ probe consolidate`, 'opus', T], ['rk', `rework ${T} r1: W1 ZZ probe rework`, 'sonnet', T],
    ['sk', `context T-9303 r1: ZZ probe lone context`, 'sonnet', 'T-9303'],
    ['pl', 'ZZ probe plain helper', 'opus', 'T-9302'],
  ];
  rows.forEach(([id, name, m, ticket], i) => ins.run(id, 'S0', 'S0', id === 'pl' ? 'helper' : 'lead', name, name, ticket, `claude-${m}-5`, id === 'b1' ? 'active' : 'ended',
    id === 'b1' ? 'x'.repeat(40) : null, NOW - 60 * MIN + i * MIN, NOW - 50 * MIN + i * MIN, NOW, null, id === 'b1' ? 'Edit public/flow.js' : null, id === 'r1' ? '41 passed, 2 failed' : null, null));
  return K.buildFlow(db, { now: NOW, tickets: [{ key: T, name: 'ZZ probe look', status: 'in_progress' }, { key: 'T-9302', name: 'ZZ probe plain', status: 'in_progress' }, { key: 'T-9303', name: 'ZZ probe lone', status: 'in_progress' }], config: {} });
}
const DETAIL = { b1: { started: NOW - 20 * MIN, last: NOW - 1 * MIN }, r1: { started: NOW - 30 * MIN, last: NOW - 25 * MIN, runCounts: { pass: 41, fail: 2 } }, t1: { blockedText: 'ZZ probe blocker' } };
// the payload as flowapi sends it with the switch on: top-level look and a detail map beside the nodes
function lookGraph(g = seedGraph(), look = 'r14', detail = DETAIL) {
  const nodes = g.nodes.map((n) => (n.id === 't1' ? { ...n, blocked: true } : n.id === 'cx' ? { ...n, mismatch: { expected: 'opus', got: 'sonnet' } } : n));
  return { ...g, nodes, ...(look ? { look } : {}), ...(detail ? { detail } : {}) };
}
function draw(graph, { cls = null, svg: given = null, doc: givenDoc = null } = {}) {
  const doc = givenDoc ?? makeDocument(); const svg = given ?? doc.createElementNS(F.SVG, 'svg');
  if (cls) svg.setAttribute('class', cls);
  const lay = F.layoutFlow(graph);
  F.drawFlow(svg, lay, { document: doc });
  return { doc, svg, lay };
}
const cardOf = (svg, id) => svg.querySelectorAll('[data-node]').find((x) => x.dataset.node === id);
const textsOf = (el, cls) => el.querySelectorAll(cls).map((x) => x.textContent);
const has = (el, c) => el.classList.contains(c);
function need(name, lib) { assert.equal(typeof lib[name], 'function', `${name} is exported and a function`); }
function boxIs(el, o, what) {
  assert.equal(el.tagName.toLowerCase(), o.tag, `${what}: tag`);
  for (const [k, v] of Object.entries(o.attrs)) assert.equal(el.getAttribute(k), String(v), `${what}: attr ${k}`);
}
function parseIcon(g) {
  const m = /^translate\(\s*(-?[\d.]+)[ ,]\s*(-?[\d.]+)\s*\)\s*scale\(\s*([\d.]+)(?:[ ,]\s*([\d.]+))?\s*\)$/.exec(g.getAttribute('transform') ?? '');
  assert.ok(m, `icon transform "translate(x y) scale(s)" (got ${g.getAttribute('transform')})`);
  return { x: Number(m[1]), y: Number(m[2]), s: Number(m[3]) };
}
const roomOf = (n) => { const tb = S.textBox(S.kindOf(n), n.w, n.h); return { L: Math.max(14, tb.x), R: Math.min(n.w - 8, tb.x + tb.w), tb }; };
const agentNodes = (lay) => lay.nodes.filter((n) => (n.kind === 'lead' || n.kind === 'helper') && S.kindOf(n) && S.kindOf(n) !== 'rewrite');

test('LOK-T1 look off: no icon, no story, outline boxes, today\'s title and doing rows, no class look-r14', () => {
  const { svg, lay } = draw(lookGraph(seedGraph(), null, DETAIL), { cls: 'fgraph' });
  assert.equal(svg.querySelectorAll('.ficon').length, 0, 'no .ficon');
  assert.equal(svg.querySelectorAll('.fstory').length, 0, 'no .fstory');
  assert.ok(!has(svg, 'look-r14'), 'no class look-r14');
  const build = cardOf(svg, 'b1');
  assert.ok(textsOf(build, '.ft1').length === 1 && textsOf(build, '.ft2').includes('Edit public/flow.js'), 'build card: title row and the doing row of today');
  for (const n of lay.nodes) {
    const kind = S.kindOf(n); if (!kind || n.kind === 'group') continue;
    const box = cardOf(svg, n.id).querySelector('.fbox');
    boxIs(box, S.outline(kind, n.w, n.h), `${n.id} (${kind}) outline`);
  }
  // an explicit other value is the same as no look
  const other = draw(lookGraph(seedGraph(), 'r99', DETAIL), { cls: 'fgraph' });
  assert.equal(other.svg.querySelectorAll('.ficon').length, 0, 'look r99 draws nothing new');
});

test('LOK-T2 look r14: step cards use shapeOf(kind, w, h, r14), the rewrite step is a circle, the svg has class look-r14', () => {
  need('lookOf', CF);
  const { svg, lay } = draw(lookGraph(), { cls: 'fgraph' });
  assert.ok(has(svg, 'look-r14'), 'svg has class look-r14');
  assert.ok(has(svg, 'fgraph'), 'and keeps fgraph');
  const seen = new Map();
  for (const n of lay.nodes) {
    const kind = S.kindOf(n); if (!kind || n.kind === 'group') continue;
    const box = cardOf(svg, n.id).querySelector('.fbox');
    boxIs(box, S.shapeOf(kind, n.w, n.h, 'r14'), `${n.id} (${kind}) r14 shape`);
    if (kind === 'rewrite') assert.equal(box.tagName.toLowerCase(), 'circle', 'rewrite is a circle');
    else if (kind !== 'input') assert.equal(box.tagName.toLowerCase(), 'polygon', `${kind} is a polygon`);
    if (kind !== 'input' && kind !== 'rewrite') seen.set(kind, box.getAttribute('points'));
  }
  assert.ok(seen.size >= 8, `at least 8 distinct step kinds are drawn (got ${[...seen.keys()].join(', ')})`);
  assert.equal(new Set(seen.values()).size, seen.size, 'every kind has its own points string');
});

test('LOK-T3 look r14: one icon per shaped card and the Done card, none on ticket, next or a plain lead; 16 px; ICONS tags; inside the card', () => {
  need('iconOf', S);
  const { svg, lay } = draw(lookGraph(), { cls: 'fgraph' });
  let shaped = 0;
  for (const n of lay.nodes) {
    if (n.kind === 'group') continue;
    const el = cardOf(svg, n.id); const icons = el.querySelectorAll('.ficon');
    const want = S.iconOf(n);
    const expectIcon = Boolean(S.kindOf(n)) || (n.kind === 'stage' && n.loop?.role === 'done');
    if (!expectIcon) { assert.equal(icons.length, 0, `${n.id} (${n.kind}) has no icon`); assert.equal(want, null, `iconOf(${n.id}) is null`); continue; }
    shaped += 1;
    assert.ok(want, `iconOf(${n.id}) is not null`);
    assert.equal(icons.length, 1, `${n.id}: one .ficon`);
    const g = icons[0]; const p = parseIcon(g);
    assert.ok(Math.abs(p.s - 16 / S.ICON_VIEW) < 0.01, `${n.id}: scale ${p.s} is 16 / ${S.ICON_VIEW}`);
    assert.equal(g.kids.length, want.nodes.length, `${n.id}: child count equals ICONS[${want.key}]`);
    g.kids.forEach((c, i) => assert.equal(c.tagName.toLowerCase(), want.nodes[i].tag, `${n.id}: child ${i} tag`));
    assert.ok(p.x >= 0 && p.y >= 0 && p.x + 16 <= n.w && p.y + 16 <= n.h, `${n.id}: icon box inside the card`);
    if (S.kindOf(n) !== 'rewrite') { const { tb } = roomOf(n); assert.ok(p.x >= tb.x - 0.5 && p.x + 16 <= tb.x + tb.w + 0.5, `${n.id}: icon inside the text box width`); assert.equal(p.y, 9, `${n.id}: icon y 9 (K4)`); }
  }
  assert.ok(shaped >= 12, `at least 12 cards carry an icon (got ${shaped})`);
});

test('LOK-T4 look r14, agent cards: story lines replace title and doing; one sentence of storyOf; x and baselines; they fit', () => {
  need('storyOf', CF);
  const graph = lookGraph(); const { svg, lay } = draw(graph, { cls: 'fgraph' });
  const src = lay.source.graph; let checked = 0;
  for (const n of agentNodes(lay)) {
    const el = cardOf(svg, n.id);
    const sentence = CF.storyOf(n, src);
    assert.ok(typeof sentence === 'string' && sentence.length > 0, `storyOf(${n.id}) is a sentence (storyOf is still a stub when it is null)`);
    const lines = el.querySelectorAll('.fstory');
    assert.ok(lines.length === 1 || lines.length === 2, `${n.id}: 1 or 2 .fstory lines (got ${lines.length})`);
    for (const c of ['.ft1', '.ft2', '.freview']) assert.equal(el.querySelectorAll(c).length, 0, `${n.id}: no ${c}`);
    const [l1, l2 = null] = lines.map((x) => x.textContent);
    const joined = l2 === null ? l1 : `${l1} ${l2.replace(/\.\.\.$/, '')}`;
    assert.ok(sentence.startsWith(joined.trimEnd()), `${n.id}: lines "${joined}" are a prefix of "${sentence}"`);
    if (l2 === null || !l2.endsWith('...')) assert.equal(joined, sentence, `${n.id}: nothing is cut without "..."`);
    assert.ok(!l1.endsWith('...'), `${n.id}: no "..." on line 1`);
    const icon = parseIcon(el.querySelector('.ficon'));
    const { R } = roomOf(n); const x = icon.x + 22;
    lines.forEach((t, i) => {
      assert.equal(Number(t.getAttribute('x')), x, `${n.id}: story x = icon x + 22`);
      assert.equal(Number(t.getAttribute('y')), [24, 40][i], `${n.id}: story baseline ${[24, 40][i]} (K4)`);
      const room = R - x - (i === 0 && n.promptChars > 0 ? 62 : 0);
      assert.ok(t.textContent.length * F.STORY_PX <= room + 0.01, `${n.id}: line ${i + 1} "${t.textContent}" fits ${room} px`);
    });
    checked += 1;
  }
  assert.ok(checked >= 9, `at least 9 agent cards checked (got ${checked})`);
});

test('LOK-T5 wrap2: short text, whole words on two lines, "..." only on line 2, a long first word, empty text, different widths', () => {
  need('wrap2', F);
  assert.equal(F.STORY_PX, 6.6, 'STORY_PX is 6.6');
  const w = (t, a, b, px = 10) => F.wrap2(t, a, b, px);
  assert.deepEqual(w('hello', 100, 100), ['hello', ''], 'short text stays on line 1');
  assert.deepEqual(w('abcdefghij', 100, 100), ['abcdefghij', ''], 'exactly n1 chars fits line 1');
  assert.deepEqual(w('one two three four', 100, 100), ['one two', 'three four'], 'whole words, rest on line 2');
  assert.deepEqual(w('aaa bbb ccc ddd eee fff ggg', 100, 100), ['aaa bbb', 'ccc ddd...'], 'rest too long: cut at n2 - 3 and "..."');
  assert.deepEqual(w('aa bbbbbb cccccc dddddd eeeeee', 100, 100), ['aa bbbbbb', 'cccccc...'], 'the cut is trimmed before "..."');
  assert.deepEqual(w('abcdefghijklmno pq', 100, 100), ['abcdefghij', 'klmno pq'], 'a first word longer than n1 is split at n1');
  assert.deepEqual(w('', 100, 100), ['', ''], 'empty text');
  assert.deepEqual(w('one two three four', 60, 200), ['one', 'two three four'], 'line 1 is narrower than line 2');
  assert.deepEqual(w('one two three four five six', 200, 60), ['one two three four', 'five...'], 'line 2 is narrower than line 1');
  assert.deepEqual(F.wrap2('abc def', 66, 66), ['abc def', ''], 'the default px is STORY_PX');
  for (const [t, a, b] of [['aaa bbb ccc ddd eee fff ggg hhh', 100, 100], ['x yy zzz wwww vvvvv uuuuuu', 70, 50], ['a'.repeat(40), 100, 100]]) {
    const [l1, l2] = w(t, a, b);
    assert.ok(!l1.endsWith('...'), `"..." never on line 1 (${l1})`);
    assert.ok(l1.length <= Math.floor(a / 10) && l2.length <= Math.floor(b / 10), `lines fit (${l1} | ${l2})`);
  }
});

test('LOK-T6 look r14 keeps the bottom role word, badge, live dot, BLOCKED sign, mismatch word, PROMPT pill and svg titles of look off', () => {
  need('lookOf', CF);
  const off = draw(lookGraph(seedGraph(), null, DETAIL), { cls: 'fgraph' }); const on = draw(lookGraph(), { cls: 'fgraph' });
  assert.ok(on.svg.querySelectorAll('.ficon').length > 0 && on.svg.querySelectorAll('.fstory').length > 0, 'the look is on: icons and story lines are drawn');
  let compared = 0;
  for (const n of agentNodes(off.lay)) {
    const a = cardOf(off.svg, n.id), b = cardOf(on.svg, n.id);
    assert.ok(b, `${n.id} is drawn with the look`);
    assert.deepEqual(textsOf(b, '.ft3'), textsOf(a, '.ft3'), `${n.id}: bottom role word`);
    assert.deepEqual(textsOf(b, '.badgetext'), textsOf(a, '.badgetext'), `${n.id}: model badge`);
    assert.equal(b.querySelectorAll('.flive').length, a.querySelectorAll('.flive').length, `${n.id}: live dot`);
    assert.deepEqual(textsOf(b, '.fblocked'), textsOf(a, '.fblocked'), `${n.id}: BLOCKED word`);
    assert.equal(b.querySelectorAll('.fwarn').length, a.querySelectorAll('.fwarn').length, `${n.id}: warning sign`);
    assert.deepEqual(textsOf(b, '.fptext'), textsOf(a, '.fptext'), `${n.id}: PROMPT pill`);
    assert.deepEqual(textsOf(b, 'title'), textsOf(a, 'title'), `${n.id}: svg title text`);
    assert.equal(b.getAttribute('aria-label'), a.getAttribute('aria-label'), `${n.id}: aria-label`);
    compared += 1;
  }
  assert.ok(compared >= 9, `compared ${compared} agent cards`);
  const cx = textsOf(cardOf(on.svg, 'cx'), '.ft3').join(' '); assert.match(cx, /WANTS OPUS/, 'the mismatch word is on the look card');
  assert.ok(cardOf(on.svg, 't1').querySelectorAll('.fblocked').length === 1, 'the blocked card says BLOCKED');
  assert.ok(cardOf(on.svg, 'b1').querySelectorAll('.flive').length === 1 && textsOf(cardOf(on.svg, 'b1'), '.fptext')[0] === 'PROMPT', 'live dot and PROMPT pill on the build card');
});

test('LOK-T7 look r14, stage cards: icon and story lines drawn, the low word kept, the top and mid word gone', () => {
  need('storyOf', CF);
  const { svg, lay } = draw(lookGraph(), { cls: 'fgraph' });
  const stages = lay.nodes.filter((n) => n.kind === 'stage'); let words = 0;
  assert.ok(stages.length >= 6, `at least 6 stage cards (got ${stages.length})`);
  for (const n of stages) {
    const el = cardOf(svg, n.id);
    assert.equal(el.querySelectorAll('.ficon').length, 1, `${n.id}: icon`);
    const lines = el.querySelectorAll('.fstory');
    assert.ok(lines.length >= 1 && lines.length <= 2, `${n.id}: story lines (storyOf is still a stub when none)`);
    assert.equal(el.querySelectorAll('.ft1').length, 0, `${n.id}: mid word gone`);
    assert.deepEqual(el.querySelectorAll('.ft3').filter((x) => !has(x, 'fsword')).map((x) => x.textContent), [], `${n.id}: top word gone`);
    const low = textsOf(el, '.fsword');
    if (n.stage?.state === 'skipped') { assert.ok(low.some((t) => /^SKIPPED BY /.test(t)), `${n.id}: SKIPPED BY word kept (${low})`); words += 1; }
    else if (n.stage?.state === 'pending') { assert.ok(low.includes('PENDING'), `${n.id}: PENDING kept (${low})`); words += 1; }
  }
  assert.ok(stages.some((n) => n.stage?.state === 'skipped') && stages.some((n) => n.stage?.state === 'pending'), 'the fixture has skipped and pending cards');
  assert.ok(words >= 4, `${words} stage low words checked`);
});

test('LOK-T8 redraw: same elements on the same graph; look off then on rebuilds; a changed sentence rebuilds only that card', () => {
  need('storyOf', CF);
  const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
  const g1 = lookGraph(); const a = draw(g1, { svg, doc });
  const els = new Map(a.lay.nodes.map((n) => [n.id, cardOf(svg, n.id)])); const first = new Map([...els].map(([id, e]) => [id, e.kids[0]]));
  F.drawFlow(svg, F.layoutFlow(g1), { document: doc });
  for (const [id, e] of els) { assert.equal(cardOf(svg, id), e, `${id}: same card element`); assert.equal(e.kids[0], first.get(id), `${id}: not rebuilt`); }
  // look off: every look card is rebuilt
  F.drawFlow(svg, F.layoutFlow(lookGraph(seedGraph(), null, DETAIL)), { document: doc });
  assert.equal(svg.querySelectorAll('.ficon').length, 0, 'look off removes the icons');
  assert.ok(!has(svg, 'look-r14'), 'and the class');
  const off = new Map(a.lay.nodes.map((n) => [n.id, cardOf(svg, n.id)?.kids[0]]));
  F.drawFlow(svg, F.layoutFlow(lookGraph()), { document: doc });
  for (const n of agentNodes(a.lay)) assert.notEqual(cardOf(svg, n.id).kids[0], off.get(n.id), `${n.id}: rebuilt when the look turned on`);
  assert.ok(svg.querySelectorAll('.ficon').length > 0 && has(svg, 'look-r14'), 'look on again');
  // one sentence changes: only that card is rebuilt
  const before = new Map(a.lay.nodes.map((n) => [n.id, cardOf(svg, n.id).kids[0]]));
  const g2 = lookGraph(); g2.nodes = g2.nodes.map((n) => (n.id === 'b1' ? { ...n, doing: 'Run the unit tests of public/flow.js' } : n));
  const was = CF.storyOf(g1.nodes.find((n) => n.id === 'b1'), g1), now = CF.storyOf(g2.nodes.find((n) => n.id === 'b1'), g2);
  assert.notEqual(was, now, 'the build sentence follows its doing text');
  F.drawFlow(svg, F.layoutFlow(g2), { document: doc });
  for (const n of a.lay.nodes) {
    const now1 = cardOf(svg, n.id).kids[0];
    if (n.id === 'b1') assert.notEqual(now1, before.get(n.id), 'the build card was rebuilt'); else assert.equal(now1, before.get(n.id), `${n.id}: untouched`);
  }
  assert.equal(textsOf(cardOf(svg, 'b1'), '.fstory').join(' ').replace(/\.\.\.$/, '').slice(0, 20), now.slice(0, 20), 'the card shows the new sentence');
});

test('LOK-T9 look and detail survive activeOnly and the grouped path (svg class fgraph, drawFlow): icons are drawn', () => {
  need('lookOf', CF);
  const g = lookGraph();
  const act = F.activeOnly(g);
  assert.equal(act.look, 'r14', 'activeOnly keeps look'); assert.deepEqual(act.detail, DETAIL, 'activeOnly keeps detail');
  const { svg, lay } = draw(g, { cls: 'fgraph' });
  assert.ok(svg.querySelectorAll('.ficon').length >= 12, 'icons on the grouped path');
  assert.equal(lay.source.graph.look, 'r14', 'the layout source graph carries look');
  assert.ok(svg.querySelectorAll('.fstory').length >= 9, 'story lines on the grouped path');
  const only = draw(act, { cls: 'fgraph' });
  assert.ok(has(only.svg, 'look-r14') && only.svg.querySelectorAll('.ficon').length >= 1, 'the active-only graph draws the look');
  const bare = draw(g); // an svg without class fgraph
  assert.ok(bare.svg.querySelectorAll('.ficon').length >= 12, 'and a bare svg too');
});
