// T-0113 W2 draw (owner 12-08: "collapse and inactive or done should be in different color ... both of them should be collapsed
// into their segments ... the above one should be collapsed into one, the below should be collapsed into one").
// Seam: public/flow.js, through its exports: drawFlow (quiet classes, group card, the fgroups layer, qfade edges),
// layoutFlow (a group card is placed by the kind of its first member), foldLoops (idempotent). Inputs are hand-built in the groupRuns output shape (plan section 3), so these
// tests do not wait for W1.
// GRP-T10 drawFlow classes, group card body, aria words, tags only g rect path circle line text.
// GRP-T11 an open group draws one .fgroup[data-group] after .fnodes, kept across redraws, removed when gone.
// GRP-T12 an edge whose two ends are quiet carries qfade; an edge with a running end does not.
// GRP-T13 a folded group of leads lands in the LEAD column; an old payload lays out and draws exactly as on the base 2a525a8.
// GRP-T14 foldLoops(foldLoops(g)) equals foldLoops(g); 4 rounds come back unchanged.
// T-0094 W1 (owner words of T-0094, T-0132: "collapsible nodes which are already done or are yet to be done but not active"):
// GRP-T50 layout.source hidden; GRP-T51 drawFlow folds on svg.fgraph only; GRP-T52 the layout passed in is the one that is drawn;
// GRP-T53 click opens and folds, camera untouched; GRP-T54 double click toggles once; GRP-T55 Enter and Space and focus;
// GRP-T56 running card splits runs, planned run; GRP-T57 matches and focus reveal; GRP-T58 open state survives a new layout;
// GRP-T60 a drag then click does not toggle; GRP-T61 guard (green before and after): every module flow.js imports is served.
// Seam: public/flow.js layoutFlow + drawFlow on a fake svg (GRP-T59 is in flow-group-page, it needs the real activity.js).
// GRP-T15 (D16 activeOnly) is NOT ported: lead ruling P1 of the T-0094 build prompt, W1 section 1.1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import * as F from '../public/flow.js';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDeskServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';

const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) freeze(v); } return o; };
const E = (list) => list.map(([from, to, loop]) => ({ from, to, ...(loop ? { loop } : {}) }));
const draw = (layout, opts = {}) => { const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg'); F.drawFlow(svg, layout, { document: doc, ...opts }); return { doc, svg }; };
const nodeEl = (svg, id) => svg.querySelectorAll('[data-node]').find((g) => g.dataset.node === id);
const groupEl = (svg, id) => svg.querySelectorAll('[data-group]').find((g) => g.dataset.group === id);
const classes = (el) => new Set(String(el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean));
const EXPORT_TAGS = ['g', 'rect', 'path', 'circle', 'line', 'text'];
const tagsUnder = (el) => [...new Set(el.querySelectorAll('*').filter((x) => x.tagName !== '#TEXT').map((x) => x.tagName.toLowerCase()))];
const opus = { colour: 'green', model: 'claude-opus-5-5' }, sonnet = { colour: 'blue', model: 'claude-sonnet-5-5' };

// T-0042: a running lead; helpers H1 ended (a run of 1), H2 running, H3 blocked, then a folded "3 done" group (H4 to H6)
// and H7 ended that H1 hands off to. T-0051: a running lead and a pending review step.
const groupNode = (first, ids, { as = 'helper', count = ids.length, summary = '2 Opus, 1 Sonnet', ticket = 'T-0042' } = {}) => ({
  id: `group:${first}`, kind: 'group', q: 'done', ticket, label: `${count} done`, group: { kind: 'done', count, ids, as, summary } });
const QUIET = {
  nodes: [
    { id: 'ask:T-0042', kind: 'ask', ticket: 'T-0042', label: 'show me' }, { id: 'ticket:T-0042', kind: 'ticket', ticket: 'T-0042', label: 'T-0042 Flow' },
    { id: 'L', kind: 'lead', ticket: 'T-0042', label: 'manager', ...opus, state: 'active' },
    { id: 'H1', kind: 'helper', ticket: 'T-0042', label: 'checker', ...sonnet, state: 'ended', q: 'done' },
    { id: 'H2', kind: 'helper', ticket: 'T-0042', label: 'builder', ...opus, state: 'active' },
    { id: 'H3', kind: 'helper', ticket: 'T-0042', label: 'runner', ...sonnet, state: 'ended', blocked: true },
    groupNode('H4', ['H4', 'H5', 'H6']),
    { id: 'H7', kind: 'helper', ticket: 'T-0042', label: 'fixer', ...opus, state: 'ended', q: 'done' },
    { id: 'next:T-0042', kind: 'next', ticket: 'T-0042', label: 'running' },
    { id: 'ask:T-0051', kind: 'ask', ticket: 'T-0051', label: 'review it' }, { id: 'ticket:T-0051', kind: 'ticket', ticket: 'T-0051', label: 'T-0051' },
    { id: 'L51', kind: 'lead', ticket: 'T-0051', label: 'lead', ...opus, state: 'active' },
    { id: 'stage:T-0051:review', kind: 'stage', ticket: 'T-0051', label: 'review', loop: { role: 'review', round: null }, stage: { state: 'pending' }, q: 'planned' },
  ],
  edges: E([['ask:T-0042', 'ticket:T-0042'], ['ticket:T-0042', 'L'], ['L', 'H1'], ['L', 'H2'], ['L', 'H3'], ['L', 'group:H4'], ['H1', 'H7'],
    ['H2', 'next:T-0042'], ['group:H4', 'next:T-0042'], ['H7', 'next:T-0042'],
    ['ask:T-0051', 'ticket:T-0051'], ['ticket:T-0051', 'L51'], ['L51', 'stage:T-0051:review', 'forward']]),
};

test('GRP-T10 drawFlow: quiet cards carry q-done / q-planned, running, blocked and live-chain ask cards none; a group card is fnode k-group q-done with its count, summary, open mark and aria words', () => {
  const { svg } = draw(F.layoutFlow(QUIET));
  const has = (id, c) => classes(nodeEl(svg, id)).has(c);
  assert.ok(has('H1', 'q-done') && !has('H1', 'q-planned'), 'ended agent: q-done');
  assert.ok(has('stage:T-0051:review', 'q-planned') && !has('stage:T-0051:review', 'q-done'), 'pending step: q-planned');
  for (const id of ['L', 'H2', 'H3', 'ask:T-0042', 'ticket:T-0042', 'next:T-0042']) assert.ok(!has(id, 'q-done') && !has(id, 'q-planned'), `${id} has no quiet class`);
  const g = nodeEl(svg, 'group:H4');
  assert.equal(g.getAttribute('class'), 'fnode k-group q-done');
  assert.equal(g.getAttribute('role'), 'button'); assert.equal(g.getAttribute('tabindex'), '0');
  assert.equal(g.getAttribute('aria-expanded'), 'false');
  assert.equal(g.getAttribute('aria-label'), 'Group: 3 done, folded. 2 Opus, 1 Sonnet. Show them.');
  for (const id of ['L', 'H1', 'H2', 'stage:T-0051:review']) assert.equal(nodeEl(svg, id).getAttribute('aria-expanded'), null, `${id}: no aria-expanded`);
  const kids = [...g.children]; const cls = (el) => el.getAttribute('class');
  assert.deepEqual(kids.slice(0, 3).map((k) => [k.tagName.toLowerCase(), cls(k)]), [['rect', 'fstack'], ['rect', 'fstack'], ['rect', 'fbox']], 'two stack edges drawn first, then the box');
  const count = g.querySelectorAll('.fgcount')[0]; const sum = g.querySelectorAll('.fgsum')[0];
  assert.ok(count, 'a count text'); assert.ok(sum, 'a summary text');
  assert.equal(count.tagName.toLowerCase(), 'text'); assert.ok(classes(count).has('ft1')); assert.equal(count.textContent, '3 done');
  assert.equal(count.children.length, 0, 'the count is plain text, no tspan');
  assert.equal(sum.tagName.toLowerCase(), 'text'); assert.ok(classes(sum).has('ft2')); assert.equal(sum.textContent, '2 Opus, 1 Sonnet');
  assert.equal(g.querySelectorAll('.fgchev').filter((x) => x.tagName.toLowerCase() === 'path').length, 1, 'one drawn open mark');
  for (const layerCls of ['fnodes', 'fgroups']) {
    const layer = svg.querySelectorAll(`.${layerCls}`)[0];
    if (!layer) continue;
    for (const t of tagsUnder(layer)) assert.ok(EXPORT_TAGS.includes(t), `.${layerCls} holds only export tags, found ${t}`);
  }
});

test('GRP-T10 a group card redrawn with a new count and summary shows the new words (sig carries them)', () => {
  const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
  F.drawFlow(svg, F.layoutFlow(QUIET), { document: doc });
  const grown = { ...QUIET, nodes: QUIET.nodes.map((n) => (n.id === 'group:H4' ? groupNode('H4', ['H4', 'H5', 'H6', 'H8'], { summary: '3 Opus, 1 Sonnet' }) : n)) };
  F.drawFlow(svg, F.layoutFlow(grown), { document: doc });
  const g = nodeEl(svg, 'group:H4');
  assert.equal(g.querySelectorAll('.fgcount')[0]?.textContent, '4 done');
  assert.equal(g.querySelectorAll('.fgsum')[0]?.textContent, '3 Opus, 1 Sonnet');
  assert.equal(g.getAttribute('aria-label'), 'Group: 4 done, folded. 3 Opus, 1 Sonnet. Show them.');
});

test('GRP-T10 a group card whose summary alone changes (same count, same label) is redrawn with the new summary', () => {
  const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
  F.drawFlow(svg, F.layoutFlow(QUIET), { document: doc });
  const swapped = { ...QUIET, nodes: QUIET.nodes.map((n) => (n.id === 'group:H4' ? groupNode('H4', ['H4', 'H5', 'H6'], { summary: '1 Opus, 2 Sonnet' }) : n)) };
  F.drawFlow(svg, F.layoutFlow(swapped), { document: doc });
  const g = nodeEl(svg, 'group:H4');
  assert.equal(g.querySelectorAll('.fgcount')[0]?.textContent, '3 done');
  assert.equal(g.querySelectorAll('.fgsum')[0]?.textContent, '1 Opus, 2 Sonnet', 'the summary is in the sig, so the body is rebuilt');
});

// An open group: H1 and H2 shown in place (tagged, groupId), the frame and tab from layout.groups (hand-built, as frameGroups gives it).
const OPEN = {
  nodes: [
    { id: 'ask:T-0042', kind: 'ask', ticket: 'T-0042', label: 'show me' }, { id: 'ticket:T-0042', kind: 'ticket', ticket: 'T-0042', label: 'T-0042' },
    { id: 'L', kind: 'lead', ticket: 'T-0042', label: 'manager', ...opus, state: 'active' },
    { id: 'H1', kind: 'helper', ticket: 'T-0042', label: 'one', ...sonnet, state: 'ended', q: 'done', groupId: 'group:H1' },
    { id: 'H2', kind: 'helper', ticket: 'T-0042', label: 'two', ...sonnet, state: 'ended', q: 'done', groupId: 'group:H1' },
    { id: 'H3', kind: 'helper', ticket: 'T-0042', label: 'three', ...opus, state: 'active' },
  ],
  edges: E([['ask:T-0042', 'ticket:T-0042'], ['ticket:T-0042', 'L'], ['L', 'H1'], ['L', 'H2'], ['L', 'H3']]),
};
const withFrame = (layout) => {
  const m = layout.nodes.filter((n) => n.id === 'H1' || n.id === 'H2');
  const x = Math.min(...m.map((n) => n.x)) - 6, y = Math.min(...m.map((n) => n.y)) - 6;
  const w = Math.max(...m.map((n) => n.x + n.w)) + 6 - x, h = Math.max(...m.map((n) => n.y + n.h)) + 6 - y;
  return { ...layout, groups: [{ id: 'group:H1', kind: 'done', count: 2, label: '2 done', x, y, w, h, tab: { x: x + 10, y: m[0].y - 17, w: 84, h: 22 } }] };
};

test('GRP-T11 an open group draws one .fgroup[data-group] after .fnodes, a button with aria-expanded true, frame, tab, tab words and an open mark; kept across redraws; removed when gone', () => {
  const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
  const L = withFrame(F.layoutFlow(OPEN));
  F.drawFlow(svg, L, { document: doc });
  assert.equal(svg.querySelectorAll('.fgroup').length, 1, 'one group element');
  const g = groupEl(svg, 'group:H1'); assert.ok(g, 'data-group carries the group id');
  assert.ok(classes(g).has('fgroup') && classes(g).has('q-done'));
  assert.equal(g.tagName.toLowerCase(), 'g');
  assert.equal(g.getAttribute('role'), 'button'); assert.equal(g.getAttribute('tabindex'), '0');
  assert.equal(g.getAttribute('aria-expanded'), 'true');
  assert.equal(g.getAttribute('aria-label'), 'Group: 2 done, shown. Fold them.');
  const one = (c) => { const xs = g.querySelectorAll(`.${c}`); assert.equal(xs.length, 1, c); return xs[0]; };
  const frame = one('fgframe'), tab = one('fgtab'), words = one('fgtabtext'), chev = one('fgchev');
  assert.deepEqual([frame, tab, words, chev].map((x) => x.tagName.toLowerCase()), ['rect', 'rect', 'text', 'path']);
  assert.equal(words.textContent, '2 done');
  assert.equal(Number(frame.getAttribute('width')), L.groups[0].w); assert.equal(Number(frame.getAttribute('height')), L.groups[0].h);
  assert.equal(Number(tab.getAttribute('width')), L.groups[0].tab.w); assert.equal(Number(tab.getAttribute('height')), 22);
  for (const t of tagsUnder(g)) assert.ok(EXPORT_TAGS.includes(t), `export tags only, found ${t}`);
  // the layer sits after the cards, so the tab paints on top
  const cam = svg.querySelectorAll('.fcam')[0]; const order = [...cam.children].map((c) => c.getAttribute('class'));
  assert.ok(order.includes('fgroups') && order.indexOf('fgroups') > order.indexOf('fnodes'), `fgroups after fnodes: ${order.join(', ')}`);
  assert.ok(g.parentNode && classes(g.parentNode).has('fgroups'), 'the group sits in the fgroups layer');
  assert.ok(nodeEl(svg, 'H1') && nodeEl(svg, 'H2'), 'the members are drawn as cards');
  F.drawFlow(svg, L, { document: doc });
  assert.equal(groupEl(svg, 'group:H1'), g, 'the same element after a redraw (kept by data-group, like cards by data-node)');
  assert.equal(svg.querySelectorAll('.fgroup').length, 1);
  F.drawFlow(svg, { ...L, groups: [] }, { document: doc });
  assert.equal(svg.querySelectorAll('.fgroup').length, 0, 'a layout without the group removes it');
});

test('GRP-T11 a layout with no groups key draws no group layer children', () => {
  const { svg } = draw(F.layoutFlow(OPEN));
  assert.equal(svg.querySelectorAll('.fgroup').length, 0);
  assert.equal(svg.querySelectorAll('[data-group]').length, 0);
  const layer = svg.querySelectorAll('.fgroups')[0];
  assert.equal(layer ? layer.children.length : 0, 0);
});

test('GRP-T12 an edge between two quiet cards has qfade on its path and its label; an edge with a running end has not', () => {
  const { svg } = draw(F.layoutFlow(QUIET));
  const path = (k) => svg.querySelectorAll('[data-edge]').find((p) => p.dataset.edge === k);
  const quiet = path('H1>H7'); assert.ok(quiet, 'H1>H7 drawn');
  assert.ok(classes(quiet).has('qfade'), 'both ends quiet: path fades');
  const label = svg.querySelectorAll('.felabel').find((t) => t.textContent === 'hands off');
  assert.ok(label && classes(label).has('qfade'), 'its label fades too');
  for (const k of ['L>H1', 'L>H2', 'L>group:H4', 'H2>next:T-0042', 'group:H4>next:T-0042', 'H7>next:T-0042']) {
    const p = path(k); assert.ok(p, `${k} drawn`); assert.ok(!classes(p).has('qfade'), `${k}: one end is not quiet, no qfade`);
  }
  const started = svg.querySelectorAll('.felabel').filter((t) => t.textContent === 'started');
  assert.ok(started.length >= 1 && started.every((t) => !classes(t).has('qfade')), 'a running lead\'s "started" labels stay');
});

test('GRP-T13 a folded group of leads (as lead) lands at the LEAD column x, not in the helper column', () => {
  const g = {
    nodes: [{ id: 'ask:T-0060', kind: 'ask', ticket: 'T-0060', label: 'a' }, { id: 'ticket:T-0060', kind: 'ticket', ticket: 'T-0060', label: 'T-0060' },
      groupNode('L1', ['L1', 'L2'], { as: 'lead', summary: '2 Opus', ticket: 'T-0060' }),
      { id: 'L3', kind: 'lead', ticket: 'T-0060', label: 'lead 3', ...opus, state: 'active' },
      { id: 'H', kind: 'helper', ticket: 'T-0060', label: 'helper', ...opus, state: 'active' }],
    edges: E([['ask:T-0060', 'ticket:T-0060'], ['ticket:T-0060', 'group:L1'], ['ticket:T-0060', 'L3'], ['L3', 'H']]),
  };
  const L = F.layoutFlow(g); const at = (id) => L.nodes.find((n) => n.id === id);
  assert.equal(at('group:L1').col, 2, 'lead column');
  assert.equal(at('group:L1').x, at('L3').x);
  assert.ok(at('group:L1').x < at('H').x);
});

// Pinned from the base 2a525a8 (public/flow.js before W2's first edit), fake DOM, default dimensions.
const T50 = 'T-0050';
const ag50 = (id, label, colour, model, loop, state = 'ended') => ({ id, kind: 'helper', ticket: T50, label, colour, model, state, loop });
const OLD = {
  nodes: [
    { id: 'ask:T-0042', kind: 'ask', label: 'show me the flow' }, { id: 'ticket:T-0042', kind: 'ticket', label: 'T-0042 Flow' },
    { id: 'L', kind: 'lead', label: 'manager', colour: 'green', model: 'claude-opus-5-5', state: 'active' },
    { id: 'H1', kind: 'helper', label: 'builder', colour: 'orange', model: 'claude-fable-1', state: 'active', blocked: true },
    { id: 'H2', kind: 'helper', label: 'checker', colour: 'blue', model: 'claude-sonnet-5-5', state: 'ended' },
    { id: 'H3', kind: 'helper', label: 'reviewer', colour: 'blue', model: 'claude-haiku-4-5', state: 'ended' },
    { id: 'next:T-0042', kind: 'next', label: 'running' },
    { id: 'ask:T-0050', kind: 'ask', ticket: T50, label: 'loop it' }, { id: 'ticket:T-0050', kind: 'ticket', ticket: T50, label: T50 },
    { id: 'L5', kind: 'lead', ticket: T50, label: 'lead', colour: 'green', model: 'claude-opus-5-5', state: 'active' },
    ag50('P1', 'draft 1', 'orange', 'claude-fable-5', { role: 'plan', round: 1 }), ag50('C1', 'check 1', 'orange', 'claude-fable-5', { role: 'check', round: 1 }),
    ag50('B1', 'build W1', 'green', 'claude-opus-5-5', { role: 'build', round: null, module: 'W1' }, 'active'),
    ag50('B2', 'build W2', 'green', 'claude-opus-5-5', { role: 'build', round: null, module: 'W2' }),
    { id: 'stage:T-0050:test:W1', kind: 'stage', ticket: T50, label: 'test W1', loop: { role: 'test', round: null, module: 'W1' }, stage: { state: 'pending' } },
    { id: 'stage:T-0050:review', kind: 'stage', ticket: T50, label: 'review', loop: { role: 'review', round: null }, stage: { state: 'skipped', by: 'lead' } },
    { id: 'next:T-0050', kind: 'next', ticket: T50, label: 'running' },
  ],
  edges: E([['ask:T-0042', 'ticket:T-0042'], ['ticket:T-0042', 'L'], ['L', 'H1'], ['L', 'H2'], ['H2', 'H3'], ['H1', 'next:T-0042'], ['H3', 'next:T-0042'],
    ['ask:T-0050', 'ticket:T-0050'], ['ticket:T-0050', 'L5'], ['L5', 'P1', 'forward'], ['P1', 'C1', 'forward'], ['C1', 'B1', 'ready'], ['C1', 'B2', 'ready'],
    ['B1', 'stage:T-0050:test:W1', 'forward'], ['B2', 'stage:T-0050:review', 'forward'], ['stage:T-0050:review', 'next:T-0050']]),
};
const BASE = {
  nodes: [['H1', 'fnode k-helper m-fable active blocked', 1596, 54], ['H3', 'fnode k-helper m-other ended', 2544, 148], ['H2', 'fnode k-helper m-other ended', 1596, 148],
    ['L', 'fnode k-lead m-opus active', 648, 101], ['ticket:T-0042', 'fnode k-ticket', 332, 101], ['ask:T-0042', 'fnode k-ask', 16, 101], ['next:T-0042', 'fnode k-next', 2860, 101],
    ['P1', 'fnode k-helper k-loop m-fable ended', 964, 270], ['C1', 'fnode k-helper k-loop m-fable ended', 1280, 270], ['B1', 'fnode k-helper k-loop m-opus active', 1596, 270],
    ['B2', 'fnode k-helper k-loop m-opus ended', 1596, 411], ['stage:T-0050:test:W1', 'fnode k-stage k-loop s-pending', 1912, 270],
    ['stage:T-0050:review', 'fnode k-stage k-loop s-skipped', 2228, 270], ['L5', 'fnode k-lead m-opus active', 648, 340.5], ['ticket:T-0050', 'fnode k-ticket', 332, 340.5],
    ['ask:T-0050', 'fnode k-ask', 16, 340.5], ['next:T-0050', 'fnode k-next', 2860, 270]],
  edges: [['ask:T-0042>ticket:T-0042', 'fedge', 'M272 139 C299 139 299 139 326 139'], ['ticket:T-0042>L', 'fedge live', 'M588 139 C615 139 615 139 642 139'],
    ['L>H1', 'fedge live', 'M904 139 C1247 139 1247 92 1590 92'], ['L>H2', 'fedge live', 'M904 139 C1247 139 1247 186 1590 186'],
    ['H2>H3', 'fedge', 'M1852 186 C2195 186 2195 186 2538 186'], ['H1>next:T-0042', 'fedge live', 'M1852 92 C2353 92 2353 139 2854 139'],
    ['H3>next:T-0042', 'fedge', 'M2800 186 C2827 186 2827 139 2854 139'], ['ask:T-0050>ticket:T-0050', 'fedge', 'M272 378.5 C299 378.5 299 378.5 326 378.5'],
    ['ticket:T-0050>L5', 'fedge live', 'M588 378.5 C615 378.5 615 378.5 642 378.5'], ['L5>P1', 'fedge live', 'M904 378.5 C931 378.5 931 308 958 308'],
    ['P1>C1', 'fedge', 'M1220 308 C1247 308 1247 308 1274 308'], ['C1>B1', 'fedge live ready', 'M1536 308 C1563 308 1563 308 1590 308'],
    ['C1>B2', 'fedge ready', 'M1536 308 C1563 308 1563 449 1590 449'], ['B1>stage:T-0050:test:W1', 'fedge live', 'M1852 308 C1879 308 1879 308 1906 308'],
    ['B2>stage:T-0050:review', 'fedge', 'M1852 449 L1882 449 L1882 378.5 L2198 378.5 L2198 308 L2222 308'],
    ['stage:T-0050:review>next:T-0050', 'fedge', 'M2484 308 C2669 308 2669 308 2854 308']],
};

test('GRP-T13 an old payload (no q, no group) gives the same class strings, positions and edge paths as the base 2a525a8', () => {
  const L = F.layoutFlow(OLD); const { svg } = draw(L);
  // live draws a shape class (sh-input, sh-plan ...) since T-0121; the rest of the string stays pinned token for token (lead default 12-15, follows live, not an owner pin)
  const cls = new Map(svg.querySelectorAll('[data-node]').map((g) => [g.dataset.node, g.getAttribute('class').split(' ').filter((c) => !c.startsWith('sh-')).join(' ')]));
  assert.deepEqual(L.nodes.map((n) => [n.id, cls.get(n.id), n.x, n.y]), BASE.nodes);
  assert.deepEqual(svg.querySelectorAll('[data-edge]').map((p) => [p.dataset.edge, p.getAttribute('class'), p.getAttribute('d')]), BASE.edges);
  assert.equal(svg.querySelectorAll('.fgroup').length, 0);
  assert.ok(svg.querySelectorAll('[data-node]').every((g) => g.getAttribute('aria-expanded') == null));
});

// A prompt loop of n rounds (plan and check per round), then a running build.
function rounds(n) {
  const T = 'T-0070'; const h = (id, loop, state = 'ended') => ({ id, kind: 'helper', ticket: T, label: id, colour: 'orange', model: 'claude-fable-5', state, loop });
  const nodes = [{ id: 'ask:T-0070', kind: 'ask', ticket: T, label: 'x' }, { id: 'ticket:T-0070', kind: 'ticket', ticket: T, label: T },
    { id: 'L', kind: 'lead', ticket: T, label: 'lead', ...opus, state: 'active' }];
  const edges = [['ask:T-0070', 'ticket:T-0070'], ['ticket:T-0070', 'L'], ['L', 'p1', 'forward']];
  for (let k = 1; k <= n; k++) {
    nodes.push(h(`p${k}`, { role: 'plan', round: k }), h(`c${k}`, { role: 'check', round: k }));
    edges.push([`p${k}`, `c${k}`, 'forward']); if (k < n) edges.push([`c${k}`, `p${k + 1}`, 'back']);
  }
  nodes.push(h('B', { role: 'build', round: null }, 'active')); edges.push([`c${n}`, 'B', 'ready']);
  return { nodes, edges: E(edges) };
}

test('GRP-T14 foldLoops is idempotent: folding a folded 6-round ticket changes nothing; 4 rounds come back unchanged', () => {
  const six = freeze(rounds(6));
  const once = F.foldLoops(six);
  assert.equal(once.nodes.filter((n) => n.kind === 'fold').length, 1, 'one earlier-rounds card');
  assert.equal(once.nodes.find((n) => n.kind === 'fold').label, '2 earlier rounds');
  assert.deepEqual(F.foldLoops(once), once);
  const four = freeze(rounds(4));
  assert.equal(F.foldLoops(four), four, 'nothing to fold: the same object');
});

// Two chains. A (T-0080): a running lead, helpers ended x3, running, ended x2. B (T-0081): a lead and helpers, all ended.
function chains({ aRunning = true, bNewest = false } = {}) {
  const st = (s) => (aRunning ? s : 'ended');
  const h = (t, id, state, extra = {}) => ({ id, kind: 'helper', ticket: t, label: id, ...sonnet, state, ...extra });
  const nodes = [{ id: 'ask:A', kind: 'ask', ticket: 'T-0080', label: 'a' }, { id: 'ticket:A', kind: 'ticket', ticket: 'T-0080', label: 'T-0080' },
    { id: 'LA', kind: 'lead', ticket: 'T-0080', label: 'lead a', ...opus, state: st('active') },
    h('T-0080', 'A1', 'ended'), h('T-0080', 'A2', 'ended'), h('T-0080', 'A3', 'ended'), h('T-0080', 'A4', st('active')), h('T-0080', 'A5', 'ended'), h('T-0080', 'A6', 'ended'),
    { id: 'next:A', kind: 'next', ticket: 'T-0080', label: 'running' },
    { id: 'ask:B', kind: 'ask', ticket: 'T-0081', label: 'b' }, { id: 'ticket:B', kind: 'ticket', ticket: 'T-0081', label: 'T-0081' },
    { id: 'LB', kind: 'lead', ticket: 'T-0081', label: 'lead b', ...opus, state: 'ended' },
    h('T-0081', 'B1', 'ended'), h('T-0081', 'B2', 'ended', bNewest ? { newest: true } : {}), { id: 'next:B', kind: 'next', ticket: 'T-0081', label: 'ended' }];
  const edges = [['ask:A', 'ticket:A'], ['ticket:A', 'LA'], ...['A1', 'A2', 'A3', 'A4', 'A5', 'A6'].flatMap((x) => [['LA', x], [x, 'next:A']]),
    ['ask:B', 'ticket:B'], ['ticket:B', 'LB'], ['LB', 'B1'], ['LB', 'B2'], ['B1', 'next:B'], ['B2', 'next:B']];
  return { nodes, edges: E(edges) };
}
const ids = (g) => g.nodes.map((n) => n.id).sort();
const keys = (g) => g.edges.map((e) => `${e.from}>${e.to}`).sort();

// ---- T-0094 W1: folding inside drawFlow (no activity.js change) ----
const OPUS = { colour: 'green', model: 'claude-opus-5-5' };
const TT = 'T-9301';
const hd = () => [{ id: `ask:${TT}`, kind: 'ask', ticket: TT, label: 'ZZ probe ask' }, { id: `ticket:${TT}`, kind: 'ticket', ticket: TT, label: `${TT} ZZ probe` },
  { id: 'L', kind: 'lead', ticket: TT, agentId: 'L', label: 'lead', ...OPUS, state: 'active', blocked: false }];
const hp = (id, state = 'ended') => ({ id, kind: 'helper', ticket: TT, agentId: id, label: id, ...OPUS, state, blocked: false });
const chain = (list) => ({ nodes: [...hd(), ...list.map(([id, st]) => hp(id, st))],
  edges: [{ from: `ask:${TT}`, to: `ticket:${TT}` }, { from: `ticket:${TT}`, to: 'L' }, ...list.map(([id]) => ({ from: 'L', to: id }))], summary: { active: 1 } });
const THREE = chain([['a', 'ended'], ['b', 'ended'], ['c', 'ended'], ['r', 'active']]);
const mount = (cls = 'fgraph') => { const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg'); if (cls) svg.setAttribute('class', cls); doc.body.append(svg); return { doc, svg }; };
const ndIds = (svg) => svg.querySelectorAll('[data-node]').map((g) => g.dataset.node);
const gcards = (svg) => svg.querySelectorAll('[data-node]').filter((g) => g.classList.contains('k-group'));
const gtabs = (svg) => svg.querySelectorAll('[data-group]').filter((g) => g.classList.contains('fgroup'));
const cnt = (g) => g.querySelector('.fgcount')?.textContent;

test('GRP-T50 layoutFlow output deep-equals today\'s for two fixtures; layout.source holds the graph and is not enumerable', () => {
  const FIX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures/t0121-layout-before.json'), 'utf8'));
  const plain = (x) => JSON.parse(JSON.stringify(x));
  const l = F.layoutFlow(plain(FIX.graph));
  assert.deepEqual(plain(l), FIX.layout);
  assert.deepEqual(Object.keys(l).sort(), Object.keys(FIX.layout).sort());
  const l2 = F.layoutFlow(structuredClone(THREE));
  assert.ok(l2.source, 'source exists'); assert.equal(Object.keys(l2).includes('source'), false, 'source is not enumerable');
  assert.deepEqual(l2.source.graph, THREE); assert.equal(JSON.stringify(l2).includes('"source"'), false);
});

test('GRP-T51 drawFlow on a bare svg draws no group; on svg.fgraph a run of 3 ended helpers is one "3 done" card; groups:false draws none', () => {
  const bare = mount(null); F.drawFlow(bare.svg, F.layoutFlow(structuredClone(THREE)), { document: bare.doc });
  assert.equal(gcards(bare.svg).length, 0, 'bare svg: no group'); assert.ok(ndIds(bare.svg).includes('a'));
  const g = mount(); F.drawFlow(g.svg, F.layoutFlow(structuredClone(THREE)), { document: g.doc });
  assert.equal(gcards(g.svg).length, 1); assert.equal(cnt(gcards(g.svg)[0]), '3 done');
  assert.ok(gcards(g.svg)[0].classList.contains('q-done'));
  assert.deepEqual(ndIds(g.svg).filter((i) => ['a', 'b', 'c'].includes(i)), [], 'no member in the DOM');
  const off = mount(); F.drawFlow(off.svg, F.layoutFlow(structuredClone(THREE)), { document: off.doc, groups: false });
  assert.equal(gcards(off.svg).length, 0); assert.ok(ndIds(off.svg).includes('b'));
  const on = mount(null); F.drawFlow(on.svg, F.layoutFlow(structuredClone(THREE)), { document: on.doc, groups: true });
  assert.equal(gcards(on.svg).length, 1, 'groups:true wins on a bare svg');
});

test('GRP-T52 after a grouped draw the SAME layout object holds the group node and no member', () => {
  const { doc, svg } = mount(); const layout = F.layoutFlow(structuredClone(THREE));
  F.drawFlow(svg, layout, { document: doc });
  const ids = layout.nodes.map((n) => n.id);
  assert.ok(ids.includes('group:a')); for (const m of ['a', 'b', 'c']) assert.equal(ids.includes(m), false);
  assert.ok(layout.nodeById?.get?.('group:a') ?? layout.nodes.find((n) => n.id === 'group:a'));
  assert.ok(layout.edges.every((e) => ids.includes(e.from) && ids.includes(e.to)), 'every edge ends on a node of the layout');
});

test('GRP-T53 click on the group card opens it (q-done members, a "3 done" tab); click on the tab folds; the camera is untouched', async () => {
  const { doc, svg } = mount(); F.drawFlow(svg, F.layoutFlow(structuredClone(THREE)), { document: doc });
  F.setCamera(svg, { x: 11, y: 22, k: 0.9 }); const cam = svg.querySelector('.fcam').getAttribute('transform');
  const reached = []; svg.parentNode.addEventListener('click', () => reached.push(1));
  await doc.fire(gcards(svg)[0], 'click', { detail: 1 });
  for (const m of ['a', 'b', 'c']) { const el = svg.querySelectorAll('[data-node]').find((g) => g.dataset.node === m); assert.ok(el, `${m} drawn`); assert.ok(el.classList.contains('q-done')); }
  assert.equal(gtabs(svg).length, 1); assert.equal(gtabs(svg)[0].querySelector('.fgtabtext')?.textContent, '3 done');
  assert.equal(svg.querySelector('.fcam').getAttribute('transform'), cam, 'camera unchanged after open');
  assert.equal(reached.length, 0, 'the click never reaches a bubble listener above the svg');
  await doc.fire(gtabs(svg)[0].querySelector('.fgtabtext'), 'click', { detail: 1 });
  assert.equal(gtabs(svg).length, 0); assert.equal(gcards(svg).length, 1); assert.equal(svg.querySelector('.fcam').getAttribute('transform'), cam);
});

test('GRP-T54 a click with detail 2, and a slow double click (detail 2 after 900 ms), toggle once; dblclick on a group never reaches a bubble listener', async () => {
  const { doc, svg } = mount(); F.drawFlow(svg, F.layoutFlow(structuredClone(THREE)), { document: doc });
  await doc.fire(gcards(svg)[0], 'click', { detail: 1 }); await doc.fire(svg.querySelectorAll('[data-group]')[0], 'click', { detail: 2 });
  assert.equal(gtabs(svg).length, 1, 'detail 2 after the first click: still one toggle in total (open)');
  await doc.fire(gtabs(svg)[0], 'click', { detail: 1 });
  assert.equal(gtabs(svg).length, 0, 'folded');
  // the browser's own double-click time decides (detail 2 even 900 ms later), never a timer in flow.js
  await doc.fire(gcards(svg)[0], 'click', { detail: 1 }); await new Promise((r) => setTimeout(r, 900));
  await doc.fire(svg.querySelectorAll('[data-group]')[0], 'click', { detail: 2 });
  assert.equal(gtabs(svg).length, 1, 'a slow double click (detail 2, 900 ms later) is one toggle');
  const seen = []; svg.addEventListener('dblclick', () => seen.push(1));
  await doc.fire(svg.querySelectorAll('[data-group]')[0], 'dblclick', { detail: 2 });
  assert.equal(seen.length, 0, 'dblclick on a group is stopped');
});

test('GRP-T55 Enter and Space on the group card and the tab toggle; focus on the tab after open, on the card after fold', async () => {
  const { doc, svg } = mount(); F.drawFlow(svg, F.layoutFlow(structuredClone(THREE)), { document: doc });
  for (const k of ['Enter', ' ']) {
    const ev = await doc.fire(gcards(svg)[0], 'keydown', { key: k });
    assert.equal(ev.defaultPrevented, true, `${JSON.stringify(k)} is taken`);
    assert.equal(gtabs(svg).length, 1, 'opened'); assert.equal(doc.activeElement?.dataset?.group, 'group:a');
    await doc.fire(gtabs(svg)[0], 'keydown', { key: k });
    assert.equal(gtabs(svg).length, 0, 'folded'); assert.equal(doc.activeElement?.dataset?.node, 'group:a');
  }
});

test('GRP-T56 a running card between 2 done above and 2 done below gives two groups, never a member; pending placeholders fold as "N planned" with q-planned', () => {
  const g1 = mount(); F.drawFlow(g1.svg, F.layoutFlow(structuredClone(chain([['a', 'ended'], ['b', 'ended'], ['r', 'active'], ['c', 'ended'], ['d', 'ended']]))), { document: g1.doc });
  assert.deepEqual(gcards(g1.svg).map(cnt).sort(), ['2 done', '2 done']); assert.ok(ndIds(g1.svg).includes('r'));
  const ph = (id, m) => ({ id, kind: 'stage', ticket: TT, label: 'test: pending', colour: null, model: null, blocked: false, loop: { role: 'test', round: null, module: m }, stage: { state: 'pending' } });
  const g = chain([['bW1', 'active'], ['bW2', 'active']]); g.nodes.push(ph('t1', 'W1'), ph('t2', 'W2')); g.edges.push({ from: 'bW1', to: 't1', loop: 'forward' }, { from: 'bW2', to: 't2', loop: 'forward' });
  const g2 = mount(); F.drawFlow(g2.svg, F.layoutFlow(g), { document: g2.doc });
  const planned = gcards(g2.svg).filter((x) => cnt(x) === '2 planned'); assert.equal(planned.length, 1); assert.ok(planned[0].classList.contains('q-planned'));
});

test('GRP-T57 opts.matches or opts.focus naming a member keeps that run open; dropping it folds again unless the person opened it', async () => {
  const { doc, svg } = mount(); const layout = () => F.layoutFlow(structuredClone(THREE));
  F.drawFlow(svg, layout(), { document: doc, matches: new Set(['b']) });
  assert.ok(ndIds(svg).includes('b') && ndIds(svg).includes('a'), 'the whole run is open'); assert.equal(gcards(svg).length, 0);
  F.drawFlow(svg, layout(), { document: doc });
  assert.equal(gcards(svg).length, 1, 'folded again'); assert.equal(ndIds(svg).includes('b'), false);
  F.drawFlow(svg, layout(), { document: doc, focus: 'c' }); assert.ok(ndIds(svg).includes('c'), 'focus reveals');
  F.drawFlow(svg, layout(), { document: doc });
  await doc.fire(gcards(svg)[0], 'click', { detail: 1 });
  F.drawFlow(svg, layout(), { document: doc, matches: new Set(['b']) }); F.drawFlow(svg, layout(), { document: doc });
  assert.equal(gtabs(svg).length, 1, 'opened by the person stays open');
});

test('GRP-T58 the open state survives a fresh layoutFlow + drawFlow on the same svg (the 30 s poll)', async () => {
  const { doc, svg } = mount(); F.drawFlow(svg, F.layoutFlow(structuredClone(THREE)), { document: doc });
  await doc.fire(gcards(svg)[0], 'click', { detail: 1 });
  F.drawFlow(svg, F.layoutFlow(structuredClone(THREE)), { document: doc });
  assert.equal(gtabs(svg).length, 1); assert.equal(gcards(svg).length, 0); assert.ok(ndIds(svg).includes('a'));
});

test('GRP-T60 pointerdown, pointermove 10 px, then click on a group card does not toggle', async () => {
  const { doc, svg } = mount(); F.drawFlow(svg, F.layoutFlow(structuredClone(THREE)), { document: doc });
  const card = gcards(svg)[0];
  await doc.fire(card, 'pointerdown', { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
  await doc.fire(svg, 'pointermove', { clientX: 110, clientY: 100, pointerId: 1 });
  await doc.fire(card, 'click', { detail: 1, clientX: 110, clientY: 100 });
  assert.equal(gtabs(svg).length, 0, 'a drag ends in a click that does nothing'); assert.equal(gcards(svg).length, 1);
});

test('GRP-T61 GUARD (green before and after, no red to see: lead ruling L1, no new public file): every module public/flow.js imports is served 200 text/javascript', async () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const src = readFileSync(join(root, 'public/flow.js'), 'utf8');
  const mods = [...src.matchAll(/from\s+'(\.\/[^']+\.js)'/g)].map((m) => m[1].slice(2));
  assert.ok(mods.length >= 1, 'flow.js imports at least one module');
  const srv = createDeskServer(openStore(':memory:', { people: [], port: 0 }));
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const port = srv.address().port;
    for (const m of mods) { const r = await fetch(`http://127.0.0.1:${port}/${m}`); assert.equal(r.status, 200, m); assert.match(r.headers.get('content-type') ?? '', /javascript/, m); }
  } finally { srv.closeAllConnections(); srv.close(); }
});
