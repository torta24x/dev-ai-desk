// Seam: public/flowexport.js, "Export image" of the Flow graph: the file name, the scale, the standalone SVG and the PNG.
// T-0040 (port to main): ids EXP-T2..EXP-T10m are the plan's (scratch/release/plan/T-0040.md section 6.3). Checks on the
// image text parse the xml and look at attributes and style values, never raw substrings (a label may hold any word).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as X from '../public/flowexport.js';
import * as F from '../public/flow.js';
import { makeDocument } from './fake-dom.mjs';

const NS = 'http://www.w3.org/2000/svg';

const AT = new Date(2026, 10, 22, 21, 50, 7); // local time

// ---- a small parser for the xml toXml writes: elements, attributes, text; throws when it is not well formed ----
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unesc = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e] ?? m));
function parseXml(xml) {
  const root = { tag: '#root', attrs: {}, kids: [], text: '' }; const stack = [root];
  const re = /<(\/?)([A-Za-z][\w:.-]*)((?:\s+[\w:.-]+="[^"]*")*)\s*(\/?)>|([^<]+)/gy;
  let m, at = 0;
  while (at < xml.length) {
    re.lastIndex = at; m = re.exec(xml); if (!m) throw new Error(`not well formed at ${at}: ${xml.slice(at, at + 40)}`);
    at = re.lastIndex;
    const [, close, tag, attrText, self, text] = m; const top = stack.at(-1);
    if (text != null) { top.text += unesc(text); continue; }
    if (close) { if (top.tag !== tag) throw new Error(`</${tag}> closes <${top.tag}>`); stack.pop(); continue; }
    const attrs = {}; for (const [, k, v] of attrText.matchAll(/([\w:.-]+)="([^"]*)"/g)) attrs[k] = unesc(v);
    const el = { tag, attrs, kids: [], text: '', parent: top }; top.kids.push(el);
    if (!self) stack.push(el);
  }
  if (stack.length !== 1) throw new Error(`unclosed <${stack.at(-1).tag}>`);
  assert.equal(root.kids.length, 1, 'one root element'); return root.kids[0];
}
const all = (el) => [el, ...el.kids.flatMap(all)];
const textOf = (el) => el.text + el.kids.map(textOf).join('');
const styleOf = (el) => Object.fromEntries(String(el.attrs.style ?? '').split(';').map((d) => d.trim()).filter(Boolean)
  .map((d) => { const i = d.indexOf(':'); return [d.slice(0, i).trim(), d.slice(i + 1).trim()]; }));
const paintOf = (el, p) => styleOf(el)[p] ?? el.attrs[p];
const rgb = (c) => { const m = /^rgba?\((\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?)/.exec(String(c)); return m ? m.slice(1, 4).map(Number) : null; };
// the graph group: the one whose transform puts the layout under the header
const graphGroup = (tree) => all(tree).find((el) => el.tag === 'g' && /^translate\(/.test(el.attrs.transform ?? '') && el.kids.some((k) => k.tag === 'g'));
const translateOf = (el) => (/^translate\(\s*(-?[\d.]+)[\s,]+(-?[\d.]+)\s*\)$/.exec(el.attrs.transform ?? '') ?? []).slice(1, 3).map(Number);
// R1: nothing in an attribute or style points outside the image or keeps a filter; text content is not searched
function assertInert(tree) {
  const MARKS = new Set(['url(#flow-arrow)', 'url(#flow-back)', 'url(#flow-rework)']);
  for (const el of all(tree)) {
    assert.notEqual(el.tag, 'title', 'no title element');
    assert.ok(!('filter' in el.attrs) && !('filter' in styleOf(el)), `no filter on <${el.tag}>`);
    assert.ok(!('class' in el.attrs), `no class on <${el.tag}>`);
    for (const [k, v] of Object.entries(el.attrs)) {
      assert.ok(!/var\(/i.test(v), `no var( in ${k}="${v}"`);
      if (/url\(/i.test(v)) assert.ok(k === 'marker-end' && MARKS.has(v), `no url( in ${k}="${v}"`);
    }
  }
}

test('the file name is the ticket or task, then the local date and time', () => {
  assert.equal(X.fileName('T-0007', AT), 'T-0007-2026-11-22-2150.png');
  assert.equal(X.fileName('aed6c0e88cf95a424', AT), 'aed6c0e88cf95a424-2026-11-22-2150.png');
});

test('the name keeps only safe characters: others become one dash, no leading dot, length capped', () => {
  assert.equal(X.fileName('T 0007/<x>', AT), 'T-0007-x-2026-11-22-2150.png');
  assert.equal(X.fileName('..hidden', AT), 'hidden-2026-11-22-2150.png');
  assert.equal(X.fileName('a\u0000béc', AT), 'a-b-c-2026-11-22-2150.png');
  assert.equal(X.fileName('', AT), 'flow-2026-11-22-2150.png');
  assert.equal(X.fileName('x'.repeat(300), AT).length, 60 + '-2026-11-22-2150.png'.length);
});

// ---- EXP-T7: layout nodes as the collector emits them (src/collector.mjs:492-540, stage from src/flow-chain.mjs:233,
// fold from public/flow.js foldLoops): every node of a ticket chain carries that ticket; a plain session's carry null ----
const chain = (t) => [
  { id: `ask:${t}`, kind: 'ask', ticket: t, band: `ask:${t}` }, { id: `ticket:${t}`, kind: 'ticket', ticket: t, band: `ask:${t}` },
  { id: `L-${t}`, kind: 'lead', ticket: t, band: `ask:${t}` }, { id: `H-${t}`, kind: 'helper', ticket: t, band: `ask:${t}` },
  { id: `stage:${t}:context`, kind: 'stage', ticket: t, loop: { role: 'context' }, band: `ask:${t}` },
  { id: `fold:${t}`, kind: 'fold', ticket: t, loop: { role: 'fold', round: 1 }, band: `ask:${t}` },
  { id: `next:${t}`, kind: 'next', ticket: t, band: `ask:${t}` }];
const session = [{ id: 'ask:s1', kind: 'ask', ticket: null, band: 'ask:s1' }, { id: 'S', kind: 'lead', ticket: null, band: 'ask:s1' },
  { id: 'next:s1', kind: 'next', ticket: null, band: 'ask:s1' }];
test('EXP-T7: the image is named by a ticket only when every drawn node belongs to it, else flow-live; focus never narrows it', () => {
  assert.equal(X.liveName({ nodes: chain('T-0040') }), 'T-0040', 'one ticket chain, every node kind');
  assert.equal(X.liveName({ nodes: [...chain('T-0040'), ...chain('T-0007')] }), 'flow-live', 'two tickets');
  assert.equal(X.liveName({ nodes: [...chain('T-0040'), ...session] }), 'flow-live', 'a chain with no ticket is drawn too');
  assert.equal(X.liveName({ nodes: session }), 'flow-live', 'only a plain session');
  assert.equal(X.liveName({ nodes: [] }), 'flow-live', 'nothing drawn');
  const missing = chain('T-0040'); delete missing[2].ticket;
  assert.equal(X.liveName({ nodes: missing }), 'flow-live', 'one node with no ticket field');
  assert.equal(X.liveName({ nodes: chain('').map((n) => ({ ...n, ticket: '' })) }), 'flow-live', 'an empty ticket is no ticket');
  const two = { nodes: [...chain('T-0040'), ...chain('T-0007')] };
  assert.equal(X.liveName(two, 'L-T-0040'), 'flow-live', 'a focus on one of two chains still gives flow-live');
  assert.equal(X.liveName({ nodes: [...chain('T-0040'), ...session] }, 'L-T-0040'), 'flow-live', 'focus on the ticket chain beside a session');
});

test('the scale is 2 unless the canvas would pass a side or area limit, then the largest that fits', () => {
  const lim = { maxSide: 16000, maxArea: 64e6 };
  assert.equal(X.exportScale(1200, 800, lim), 2, 'normal');
  assert.equal(X.exportScale(12000, 800, lim), 16000 / 12000, 'wide');
  assert.equal(X.exportScale(900, 20000, lim), 0.8, 'tall');
  const huge = X.exportScale(7000, 7000, lim); assert.ok(Math.abs(huge - 8000 / 7000) < 1e-9, 'huge: the area binds');
  assert.ok(7000 * huge * 7000 * huge <= 64e6 + 1);
  assert.equal(X.exportScale(0, 0, lim), 2);
});

const elOf = (doc) => (tag, attrs = {}, text) => { const n = doc.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (text != null) n.textContent = text; return n; };
test('the SVG text keeps only drawing tags and attributes: labels come out as inert text, nothing points outside', () => {
  const doc = makeDocument(); const el = elOf(doc);
  const root = el('svg', { width: 10, height: 10, onload: 'alert(1)' });
  root.append(el('text', { x: 1, y: 2, class: 'ft1' }, '</text><script>alert(1)</script> & "q" \'a\' \u0000\u0007\u001b￾ ok'),
    el('script', {}, 'alert(2)'), el('image', { href: 'http://x/' }), el('foreignObject', {}, 'html'),
    el('rect', { href: 'http://x/', 'xlink:href': 'http://x/', style: 'fill:url(http://x/);stroke:rgb(1, 2, 3)', width: 4 }),
    el('path', { d: 'M0 0', 'marker-end': 'url(#flow-arrow)' }), el('path', { d: 'M0 0', 'marker-end': 'url(http://x/#a)' }),
    el('style', {}, '@import url(http://x/); @font-face{}'));
  const xml = X.toXml(root);
  for (const bad of ['<script', 'script>', 'foreignObject', 'href', '<image', 'url(http', '@import', '@font-face', 'onload', 'class=', '<style', '\u0000', '\u0007', '\u001b', '￾'])
    assert.ok(!xml.includes(bad), `no ${JSON.stringify(bad)} in ${xml}`);
  assert.match(xml, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="10" height="10">/);
  assert.ok(xml.includes('&lt;/text&gt;&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;q&quot; &#39;a&#39;  ok</text>'), xml);
  assert.ok(xml.includes('style="stroke:rgb(1, 2, 3)"'), 'a safe paint stays, a url() paint goes');
  assert.ok(xml.includes('marker-end="url(#flow-arrow)"'), 'the internal arrow head stays');
  assert.equal(xml.match(/marker-end/g).length, 1);
});

// ---- EXP-T2: main draws three arrow heads and title children (hover text); only the heads may be referenced ----
test('EXP-T2: the three arrow-head markers and their references survive; other ids and urls go; title text never reaches the image', () => {
  const doc = makeDocument(); const el = elOf(doc);
  const root = el('svg', { width: 100, height: 100 }); const defs = el('defs');
  for (const id of ['flow-arrow', 'flow-back', 'flow-rework', 'x']) { const m = el('marker', { id, viewBox: '0 0 10 10' }); m.append(el('path', { d: 'M0 0 L10 5 L0 10 z' })); defs.append(m); }
  const titled = el('path', { d: 'M1 1', 'marker-end': 'url(#flow-back)' }); titled.append(el('title', {}, 'verdict: revise, gaps G1 G2'));
  const g = el('g', { id: 'x' }); g.append(el('title', {}, 'hover only'));
  const stray = el('rect', { width: 4, height: 4 }, 'stray words');
  root.append(defs, el('path', { d: 'M0 0', 'marker-end': 'url(#flow-arrow)' }), titled, el('path', { d: 'M2 2', 'marker-end': 'url(#flow-rework)' }),
    el('path', { d: 'M3 3', 'marker-end': 'url(#x)' }), el('path', { d: 'M4 4', 'marker-end': 'url(http://x)', style: 'stroke:url(http://x);fill:rgb(1, 2, 3)' }),
    g, stray, el('text', { x: 1, y: 2 }, 'a label'));
  const tree = parseXml(X.toXml(root));
  const ids = all(tree).map((e) => e.attrs.id).filter(Boolean);
  assert.deepEqual(ids, ['flow-arrow', 'flow-back', 'flow-rework'], 'id x is dropped');
  assert.deepEqual(all(tree).map((e) => e.attrs['marker-end']).filter(Boolean), ['url(#flow-arrow)', 'url(#flow-back)', 'url(#flow-rework)']);
  assertInert(tree);
  const paths = all(tree).filter((e) => e.tag === 'path' && e.attrs.d === 'M1 1');
  assert.equal(paths.length, 1); assert.equal(textOf(paths[0]), '', 'a path whose only child is a title holds no text');
  assert.equal(paths[0].kids.length, 0);
  for (const e of all(tree)) if (e.tag !== 'text') assert.equal(e.text.trim(), '', `no text inside <${e.tag}>: ${JSON.stringify(e.text)}`);
  assert.deepEqual(all(tree).filter((e) => e.tag === 'text').map(textOf), ['a label']);
  assert.equal(paintOf(all(tree).find((e) => e.attrs.d === 'M4 4'), 'fill'), 'rgb(1, 2, 3)', 'a safe paint beside a dropped url stays');
});

// A computed style as the browser gives it: concrete values only. The probe it reads must be inside the card (.act)
// and frozen (.fxprobe stops animations), else it would read half-faded boxes.
function styles({ seen = [], V: extra = {} } = {}) {
  const V = { fill: 'rgb(10, 20, 30)', stroke: 'rgb(40, 50, 60)', 'stroke-width': '1.6px', 'stroke-dasharray': 'none', opacity: '1', 'font-family': '"Inter", sans-serif',
    'font-size': '13.5px', 'font-weight': '600', color: 'rgb(1, 1, 1)', 'background-color': 'rgb(247, 249, 252)', 'border-top-style': 'none', 'border-top-color': 'rgb(9, 9, 9)', filter: 'none', ...extra };
  return (el) => { seen.push({ el, inCard: Boolean(el?.closest?.('.act')) }); return { getPropertyValue: (p) => V[p] ?? '' }; };
}
// the nine legend items main's options bar shows (section 5 table), as W2 hands them over: plain values only
const LEGEND = [
  { label: 'Fable', width: 50, shape: 'dot', fill: 'rgb(194, 65, 12)', stroke: 'none', strokeWidth: 0, dash: '', opacity: 1 },
  { label: 'Opus', width: 46, shape: 'dot', fill: 'rgb(21, 128, 61)', stroke: 'none', strokeWidth: 0, dash: '', opacity: 1 },
  { label: 'Other models', width: 90, shape: 'dot', fill: 'rgb(37, 99, 235)', stroke: 'none', strokeWidth: 0, dash: '', opacity: 1 },
  { label: 'Pending step', width: 88, shape: 'box', fill: 'none', stroke: 'rgb(100, 116, 139)', strokeWidth: 1.5, dash: '3 2', opacity: 1 },
  { label: 'Skipped step', width: 88, shape: 'box', fill: 'none', stroke: 'rgb(100, 116, 139)', strokeWidth: 1.5, dash: '1 2', opacity: 1 },
  { label: 'Rework: back to Opus', width: 140, shape: 'line', fill: 'none', stroke: 'rgb(21, 128, 61)', strokeWidth: 2, dash: '6 4', opacity: 1 },
  { label: 'Final clear', width: 80, shape: 'line', fill: 'none', stroke: 'rgb(21, 128, 61)', strokeWidth: 2, dash: '', opacity: 1 },
  { label: 'Done', width: 40, shape: 'box', fill: 'rgb(220, 252, 231)', stroke: 'rgb(21, 128, 61)', strokeWidth: 1.5, dash: '', opacity: 1 },
  { label: 'Blocked', width: 60, shape: 'dot', fill: 'none', stroke: 'rgb(220, 38, 38)', strokeWidth: 2, dash: '3 2', opacity: 1 }];
function card(doc) {
  const act = doc.createElement('div'); act.className = 'act'; doc.body.append(act);
  return { act, legend: LEGEND.map((l) => ({ ...l })), look: { stage: act, title: act, small: act } };
}
const EMPTY = () => ({ nodes: [], edges: [], bands: [], columns: [], width: 300, height: 100 });

test('the export draws the whole layout, camera aside, under a header with title, time and legend, in concrete paint', () => {
  const graph = { nodes: [{ id: 'ask:T-0007', kind: 'ask', ticket: 'T-0007', label: 'make it exportable' }, { id: 'ticket:T-0007', kind: 'ticket', ticket: 'T-0007', label: 'T-0007 Export' },
    { id: 'L', kind: 'lead', ticket: 'T-0007', label: 'builder', colour: 'green', model: 'claude-opus-5-5', state: 'active' },
    { id: 'H', kind: 'helper', ticket: 'T-0007', label: 'checker', colour: 'blue', model: 'claude-sonnet-5', state: 'ended', blocked: true }],
  edges: [['ask:T-0007', 'ticket:T-0007'], ['ticket:T-0007', 'L'], ['L', 'H']].map(([from, to]) => ({ from, to })) };
  const layout = F.layoutFlow(graph, { width: 1400 });
  const doc = makeDocument(); const { act, legend, look } = card(doc); const seen = [];
  // the screen's graph sits far away and zoomed in: the export does not care
  const screen = doc.createElementNS(NS, 'svg'); F.drawFlow(screen, layout, { document: doc }); F.setCamera(screen, { x: -5000, y: -3000, k: 3 });
  const out = X.exportSvg({ doc, layout, host: act, getStyle: styles({ seen }), title: 'Flow: T-0007', time: '2026-11-22 21:50', legend, look });
  assert.equal(out.width, Math.ceil(layout.width + 2 * X.MARGIN));
  assert.ok(out.height >= layout.height + X.MARGIN + 40, 'room for the header');
  const xml = out.xml; const tree = parseXml(xml);
  assert.match(xml, new RegExp(`^<svg xmlns="http://www.w3.org/2000/svg" width="${out.width}" height="${out.height}" viewBox="0 0 ${out.width} ${out.height}">`));
  // R4: the graph's offset is read from its group: x is the margin, y is out.top
  const [gx, gy] = translateOf(graphGroup(tree));
  assert.equal(gx, X.MARGIN, 'left offset'); assert.equal(gy, out.top, 'the graph sits at out.top');
  for (const e of all(tree)) assert.ok(!/scale\(3\)|-5000/.test(e.attrs.transform ?? ''), 'not the camera');
  assertInert(tree);
  for (const e of all(tree)) { const s = styleOf(e); for (const p of ['animation', 'transition']) assert.ok(!Object.keys(s).some((k) => k.startsWith(p)), `${p} on <${e.tag}>`);
    for (const v of Object.values(s)) assert.ok(!/color-mix|var\(/.test(v), v); }
  const texts = all(tree).filter((e) => e.tag === 'text').map(textOf);
  for (const want of ['Flow: T-0007', '2026-11-22 21:50', ...LEGEND.map((l) => l.label), 'make it exportable', 'BLOCKED', 'assigned'])
    assert.ok(texts.includes(want), want);
  const bg = tree.kids[0]; assert.equal(bg.tag, 'rect'); assert.equal(paintOf(bg, 'fill'), 'rgb(247, 249, 252)', 'a solid background first: the PNG is never transparent');
  const head = all(tree).find((e) => e.tag === 'marker' && e.attrs.id === 'flow-arrow').kids[0];
  assert.equal(head.attrs.d, 'M0 0 L10 5 L0 10 z'); assert.equal(paintOf(head, 'fill'), 'rgb(10, 20, 30)', 'the arrow head has concrete paint');
  assert.ok(seen.length > 20 && seen.every(({ inCard }) => inCard), 'styles read inside the card only');
  assert.equal(act.querySelector('.fxprobe'), null, 'the probe is gone afterwards');
});

test('a note line says when the image was scaled down', () => {
  const doc = makeDocument(); const { act, legend, look } = card(doc);
  const out = X.exportSvg({ doc, layout: EMPTY(), host: act, getStyle: styles(), title: 't', time: 'now', note: 'Scaled down to fit', legend, look });
  assert.ok(all(parseXml(out.xml)).some((e) => e.tag === 'text' && textOf(e) === 'Scaled down to fit'));
});

// ---- EXP-T3: past agents are grey on main through CSS only (.act:not(.pastlive) .fnode.ended{filter:grayscale(1);opacity:.55}).
// fake-dom has no cascade, so getStyle says it: the ended card's group reports the filter, its children (as in a browser,
// filter is not inherited) report none ----
const at = (n, x, y) => ({ w: 256, h: 76, x, y, ...n });
// R2: a hand-made ended card: kind helper, state ended, an opus model, colour green (the class comes from colour)
const ENDED = at({ id: 'E', kind: 'helper', ticket: 'T-1', label: 'checker', doing: 'ended', model: 'claude-opus-5-5', colour: 'green', state: 'ended' }, 332, 150);
const ACTIVE = at({ id: 'A', kind: 'lead', ticket: 'T-1', label: 'builder', doing: 'working', model: 'claude-opus-5-5', colour: 'green', state: 'active' }, 332, 54);
const GREEN = 'rgb(21, 128, 61)', BLUE = 'rgb(37, 99, 235)';
const greyStyle = ({ greyed = true, seen = [] } = {}) => (el) => {
  const cls = String(el?.getAttribute?.('class') ?? ''); seen.push(cls);
  const grey = greyed && /\bfnode\b/.test(cls) && /\bended\b/.test(cls);
  const V = { fill: GREEN, stroke: BLUE, 'stroke-width': '1.6px', opacity: grey ? '0.55' : '1', filter: grey ? 'grayscale(1)' : 'none', 'font-size': '13px', color: GREEN, 'background-color': 'rgb(255, 255, 255)' };
  return { getPropertyValue: (p) => V[p] ?? '' };
};
const nodeGroup = (tree, n) => all(tree).find((e) => e.tag === 'g' && e.attrs.transform === `translate(${n.x} ${n.y})`);
const LAY2 = { nodes: [ACTIVE, ENDED], edges: [], bands: [{ id: 'ask:T-1', y: 38, h: 200 }], columns: [], width: 700, height: 260 };
test('EXP-T3: a card the page greys with filter:grayscale(1) is written in concrete grey paint with its opacity; no filter in the image', () => {
  const doc = makeDocument(); const { act, look } = card(doc);
  const out = X.exportSvg({ doc, layout: LAY2, host: act, getStyle: greyStyle(), title: 't', time: 'now', legend: [], look });
  const tree = parseXml(out.xml); assertInert(tree);
  const g = nodeGroup(tree, ENDED); assert.ok(g, 'the ended card is in the image');
  assert.equal(Number(paintOf(g, 'opacity')), 0.55, 'its computed opacity is kept');
  let painted = 0;
  for (const e of all(g)) for (const p of ['fill', 'stroke']) {
    const v = paintOf(e, p); if (v == null || v === 'none') continue;
    const c = rgb(v); assert.ok(c, `concrete ${p} on <${e.tag}>: ${v}`);
    assert.ok(c[0] === c[1] && c[1] === c[2], `${p} ${v} on <${e.tag}> is grey`);
    assert.ok(c[0] >= 80 && c[0] <= 115, `${p} ${v}: the luminance of the colour (about 100), not any grey`);
    painted++;
  }
  assert.ok(painted >= 4, `the card's shapes and texts are painted (${painted})`);
  const a = nodeGroup(tree, ACTIVE); const kept = all(a).map((e) => paintOf(e, 'fill')).filter((v) => v && v !== 'none');
  assert.ok(kept.length && kept.every((v) => v === GREEN), `a card with no filter keeps its colour: ${kept}`);
});
test('EXP-T3: with no filter (Show past as active) the ended card keeps its colours', () => {
  const doc = makeDocument(); const { act, look } = card(doc);
  const out = X.exportSvg({ doc, layout: LAY2, host: act, getStyle: greyStyle({ greyed: false }), title: 't', time: 'now', legend: [], look });
  const tree = parseXml(out.xml); assertInert(tree);
  const fills = all(nodeGroup(tree, ENDED)).map((e) => paintOf(e, 'fill')).filter((v) => v && v !== 'none');
  assert.ok(fills.length && fills.every((v) => v === GREEN), String(fills));
});
test('EXP-T3: drawFlow gets focus and matches as on screen, so the probe reads the focus ring, the match ring and the dim', () => {
  const doc = makeDocument(); const { act, look } = card(doc); const seen = [];
  X.exportSvg({ doc, layout: LAY2, focus: 'A', matches: new Set(['A']), host: act, getStyle: greyStyle({ seen }), title: 't', time: 'now', legend: [], look });
  assert.ok(seen.some((c) => /\bfocus\b/.test(c) && /\bmatch\b/.test(c)), 'A is focused and matched');
  assert.ok(seen.some((c) => /\bended\b/.test(c) && /\bdim\b/.test(c)), 'E is dimmed');
});

// ---- EXP-T4: every class main's drawFlow draws comes out with its shape, paint and text. Each class gets its own
// paint from getStyle, so the image shows which element came from which class after the classes are gone ----
const KEYS = ['freview', 'fhand', 'fsword', 'fwarnmark', 'fwarn', 'fblocked', 'badgetext', 'badge', 'flive', 'fstrip', 'fbox', 'ft1', 'ft2', 'ft3',
  'fbandlabel', 'fband', 'fcolhead', 'felabel', 'fedge', 'farrow'];
const keyOf = (cls) => { const t = String(cls ?? '').split(/\s+/); const k = KEYS.find((x) => t.includes(x)); return k === 'farrow' ? ['farrow', ...t.filter((x) => x === 'back' || x === 'rework')].join(' ') : k; };
const ALLKEYS = [...KEYS.filter((k) => k !== 'farrow'), 'farrow', 'farrow back', 'farrow rework'];
const colourOf = (k) => (k == null ? 'rgb(1, 1, 1)' : `rgb(${10 + ALLKEYS.indexOf(k) * 7}, 7, 200)`);
const T = 'T-1';
const EVERY = {
  nodes: [at({ id: `ask:${T}`, kind: 'ask', ticket: T, label: 'make it exportable' }, 16, 54),
    ACTIVE,
    at({ id: 'H', kind: 'helper', ticket: T, label: 'checker', doing: 'stuck', model: 'claude-sonnet-5', colour: 'blue', state: 'ended', blocked: true }, 648, 54),
    at({ id: 'FR', kind: 'helper', ticket: T, label: 'final: review', doing: 'reviewing', model: 'claude-opus-5-5', colour: 'green', state: 'ended',
      loop: { role: 'final', round: 1 }, reviews: ['code-review', 'security-review'] }, 648, 150),
    at({ id: `stage:${T}:context`, kind: 'stage', ticket: T, loop: { role: 'context' }, stage: { state: 'skipped', by: 'lead', note: 'not needed' }, label: 'context: skipped by lead' }, 332, 150),
    at({ id: `next:${T}`, kind: 'next', ticket: T, label: 'running', stage: { role: 'handoff', state: 'pending' } }, 964, 54)],
  edges: [{ from: `ticket:${T}`, to: 'A', d: 'M272 92 C300 92 300 92 326 92', label: 'assigned', lx: 300, ly: 86 },
    { from: 'H', to: 'A', d: 'M648 120 C600 140 500 140 460 130', loop: 'back', label: 'revise', lx: 550, ly: 140 },
    { from: 'FR', to: 'A', d: 'M648 200 C600 220 500 220 460 140', loop: 'rework', note: 'rework r1' },
    { from: 'A', to: `next:${T}`, d: 'M588 92 C700 92 800 92 958 92', live: true }],
  bands: [{ id: `ask:${T}`, y: 38, h: 220 }], columns: [{ x: 16, label: 'OWNER ASKED' }, { x: 332, label: 'LEAD AGENT' }], width: 1240, height: 280 };
test('EXP-T4: every drawing kind of main comes out with its shape, paint and text, all three arrow kinds wired', () => {
  const doc = makeDocument();
  // what the screen draws: per class, the tag and text of each element, in document order
  const ref = doc.createElementNS(NS, 'svg'); F.drawFlow(ref, EVERY, { document: doc });
  const want = new Map(); const walk = (n) => { for (const k of n.children) { const key = keyOf(k.getAttribute('class'));
    if (key) { if (!want.has(key)) want.set(key, []); want.get(key).push([k.tagName, k.tagName === 'text' ? k.textContent : '']); } walk(k); } };
  walk(ref);
  assert.deepEqual([...want.keys()].sort(), [...ALLKEYS].sort(), 'the fixture draws every class of the P4 list');
  const { act, look } = card(doc);
  const getStyle = (el) => { const c = colourOf(keyOf(el?.getAttribute?.('class'))); return { getPropertyValue: (p) => ({ fill: c, stroke: 'rgb(2, 2, 2)', 'font-size': '13px', filter: 'none', opacity: '1' })[p] ?? '' }; };
  const out = X.exportSvg({ doc, layout: EVERY, host: act, getStyle, title: 't', time: 'now', legend: [], look });
  const tree = parseXml(out.xml); assertInert(tree);
  for (const key of ALLKEYS) {
    const got = all(tree).filter((e) => paintOf(e, 'fill') === colourOf(key)).map((e) => [e.tag, e.tag === 'text' ? textOf(e) : textOf(e).trim()]);
    assert.deepEqual(got, want.get(key), `${key}: shape, paint and text`);
  }
  // every edge's arrow head points at a marker in the image, and all three kinds are used
  const ids = new Set(all(tree).filter((e) => e.tag === 'marker').map((e) => e.attrs.id));
  const refs = all(tree).map((e) => e.attrs['marker-end']).filter(Boolean);
  assert.equal(refs.length, EVERY.edges.length);
  for (const r of refs) assert.ok(ids.has(/^url\(#(.+)\)$/.exec(r)?.[1]), `${r} resolves`);
  assert.deepEqual([...new Set(refs)].sort(), ['url(#flow-arrow)', 'url(#flow-back)', 'url(#flow-rework)']);
  for (const id of ['flow-arrow', 'flow-back', 'flow-rework']) assert.ok(ids.has(id), id);
});

// ---- EXP-T8m: the scaled-down note is added from the values the export call captured, without reading the page again ----
test('EXP-T8m: noted(note) adds the note line and its height, reading no style and no page element', () => {
  const doc = makeDocument(); const { act, legend, look } = card(doc);
  let done = false; const base = styles();
  const getStyle = (el) => { if (done) throw new Error('getStyle called after the export call'); return base(el); };
  const out = X.exportSvg({ doc, layout: EVERY, host: act, getStyle, title: 'Flow: T-1', time: 'now', legend, look });
  done = true; act.remove();
  const texts = (xml) => all(parseXml(xml)).filter((e) => e.tag === 'text').map(textOf);
  assert.ok(!texts(out.xml).includes('Scaled down to fit this browser\'s image size limit'));
  const n = out.noted('Scaled down to fit this browser\'s image size limit');
  assert.ok(texts(n.xml).includes('Scaled down to fit this browser\'s image size limit'), 'the note line');
  assert.equal(n.width, out.width);
  assert.ok(n.height > out.height, 'taller by the note line'); assert.ok(n.top > out.top, 'the graph moves down');
  assert.equal(n.height - out.height, n.top - out.top, 'only the header grows');
  assert.equal(translateOf(graphGroup(parseXml(n.xml)))[1], n.top, 'R4: the graph sits at the new top');
  for (const t of texts(out.xml)) assert.ok(texts(n.xml).includes(t), `kept: ${t}`);
  assertInert(parseXml(n.xml));
  assert.equal(out.noted('x').xml, out.noted('x').xml, 'the same picture each time');
});

// ---- EXP-T9m: legend keys as plain values, by the shape W2 reads from the key's class ----
const cs = (V) => ({ getPropertyValue: (p) => V[p] ?? '' });
test('EXP-T9m: legendPaint turns one key\'s computed style into plain paint for its shape', () => {
  const none = { 'border-top-style': 'none', 'border-top-width': '0px', 'border-top-color': 'rgb(0, 0, 0)', opacity: '1' };
  assert.deepEqual(X.legendPaint(cs({ ...none, 'background-color': 'rgb(194, 65, 12)' }), 'dot'),
    { shape: 'dot', fill: 'rgb(194, 65, 12)', stroke: 'none', strokeWidth: 0, dash: '', opacity: 1 }, 'model dot: filled, no ring');
  const muted = 'rgb(100, 116, 139)';
  const box = (style, bg = 'rgba(0, 0, 0, 0)') => cs({ 'background-color': bg, 'border-top-style': style, 'border-top-width': '1.5px', 'border-top-color': muted, opacity: '1' });
  assert.deepEqual(X.legendPaint(box('dashed'), 'box'), { shape: 'box', fill: 'none', stroke: muted, strokeWidth: 1.5, dash: '3 2', opacity: 1 }, 'pending step');
  assert.deepEqual(X.legendPaint(box('dotted', 'transparent'), 'box'), { shape: 'box', fill: 'none', stroke: muted, strokeWidth: 1.5, dash: '1 2', opacity: 1 }, 'skipped step');
  assert.deepEqual(X.legendPaint(box('solid', 'rgb(220, 252, 231)'), 'box'), { shape: 'box', fill: 'rgb(220, 252, 231)', stroke: muted, strokeWidth: 1.5, dash: '', opacity: 1 }, 'done');
  const line = (style) => cs({ 'background-color': 'rgba(0, 0, 0, 0)', 'border-top-style': style, 'border-top-width': '2px', 'border-top-color': GREEN, opacity: '1' });
  assert.deepEqual(X.legendPaint(line('dashed'), 'line'), { shape: 'line', fill: 'none', stroke: GREEN, strokeWidth: 2, dash: '6 4', opacity: 1 }, 'rework edge');
  assert.deepEqual(X.legendPaint(line('solid'), 'line'), { shape: 'line', fill: 'none', stroke: GREEN, strokeWidth: 2, dash: '', opacity: 1 }, 'final clear edge');
  assert.deepEqual(X.legendPaint(cs({ 'background-color': 'transparent', 'border-top-style': 'dashed', 'border-top-width': '2px', 'border-top-color': 'rgb(220, 38, 38)', opacity: '0.6' }), 'dot'),
    { shape: 'dot', fill: 'none', stroke: 'rgb(220, 38, 38)', strokeWidth: 2, dash: '3 2', opacity: 0.6 }, 'blocked: dashed ring, no fill');
  assert.equal(X.legendPaint(cs({ ...none, 'background-color': GREEN }), 'whatever').shape, 'whatever', 'shape comes back as passed');
});
const dashOf = (e) => { const v = paintOf(e, 'stroke-dasharray'); return v == null || v === 'none' ? '' : String(v).replace(/,/g, ' ').replace(/\s+/g, ' ').trim(); };
test('EXP-T9m: the legend is drawn from plain values: 4 dots, 3 boxes, 2 lines, nine labels, the dashes stated', () => {
  const doc = makeDocument(); const { act, legend, look } = card(doc); const seen = [];
  const base = styles(); const getStyle = (el) => { seen.push(el); return base(el); };
  const out = X.exportSvg({ doc, layout: EMPTY(), host: act, getStyle, title: 't', time: 'now', legend, look });
  const tree = parseXml(out.xml); assertInert(tree);
  for (const el of seen) assert.ok(el && typeof el === 'object' && !legend.includes(el) && typeof el.getAttribute === 'function', 'getStyle only ever gets page elements, never a legend item');
  const keys = all(tree).filter((e) => e.tag === 'circle' || e.tag === 'line' || (e.tag === 'rect' && e.attrs.rx === '2'));
  assert.equal(keys.filter((e) => e.tag === 'circle').length, 4); assert.equal(keys.filter((e) => e.tag === 'rect').length, 3); assert.equal(keys.filter((e) => e.tag === 'line').length, 2);
  assert.deepEqual(keys.map((e) => e.tag), LEGEND.map((l) => ({ dot: 'circle', box: 'rect', line: 'line' })[l.shape]), 'in legend order');
  keys.forEach((e, i) => {
    const l = LEGEND[i];
    assert.equal(dashOf(e), l.dash, `${l.label}: dash`);
    if (l.stroke !== 'none') assert.equal(paintOf(e, 'stroke'), l.stroke, `${l.label}: stroke`);
    if (l.shape !== 'line') assert.equal(paintOf(e, 'fill') ?? 'none', l.fill, `${l.label}: fill`);
    if (e.tag === 'circle') assert.equal(Number(e.attrs.r), 5);
    if (e.tag === 'rect') { assert.equal(Number(e.attrs.width), 10); assert.equal(Number(e.attrs.height), 10); }
    if (e.tag === 'line') { assert.equal(Number(e.attrs.x2) - Number(e.attrs.x1), 22, 'a 22 px line'); assert.equal(e.attrs.y1, e.attrs.y2, 'horizontal'); }
  });
  const texts = all(tree).filter((e) => e.tag === 'text').map(textOf);
  for (const l of LEGEND) assert.equal(texts.filter((t) => t === l.label).length, 1, l.label);
  const odd = X.exportSvg({ doc, layout: EMPTY(), host: act, getStyle: styles(), title: 't', time: 'now', legend: [{ ...LEGEND[0], shape: 'star' }], look });
  assert.equal(all(parseXml(odd.xml)).filter((e) => e.tag === 'circle').length, 1, 'an unknown shape is drawn as a dot');
});

// A browser's image and canvas as far as the export uses them: a canvas past `cap` pixels draws nothing (as a phone does).
function browser({ cap = Infinity, broken = false } = {}) {
  const made = [];
  const createImage = () => { const img = {}; Object.defineProperty(img, 'src', { set(v) { img._src = v; setTimeout(() => (broken ? img.onerror?.(new Error('bad')) : img.onload?.()), 0); }, get() { return img._src; } }); return img; };
  const createCanvas = () => { const c = { width: 0, height: 0, drawn: false,
    getContext: () => ({ drawImage: (img, x, y, w, h) => { c.drawn = c.width * c.height <= cap && w === c.width && h === c.height; c.img = img; },
      getImageData: () => ({ data: c.drawn ? [255, 255, 255, 255] : [0, 0, 0, 0] }) }),
    toBlob: (cb, type) => setTimeout(() => cb({ type, size: c.width * c.height }), 0) }; made.push(c); return c; };
  return { createImage, createCanvas, made };
}
test('the PNG is drawn at 2x from a data: URL of the SVG text', async () => {
  const b = browser(); const out = await X.renderPng('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 600, 300, b);
  assert.equal(out.scale, 2); assert.equal(out.width, 1200); assert.equal(out.height, 600); assert.equal(out.blob.type, 'image/png');
  assert.match(b.made[0].img._src, /^data:image\/svg\+xml;charset=utf-8,%3Csvg/);
});
test('a canvas that did not draw is tried again smaller; one that never draws is an error, never a blank image', async () => {
  const b = browser({ cap: 1000 * 500 }); const out = await X.renderPng('<svg/>', 1000, 1000, b);
  assert.ok(out.scale < 2 && out.width * out.height <= 1000 * 500, `scale ${out.scale}`);
  assert.ok(b.made.length > 1, 'it stepped down');
  await assert.rejects(X.renderPng('<svg/>', 1000, 1000, browser({ cap: 0 })), /could not be drawn/);
  await assert.rejects(X.renderPng('<svg/>', 1000, 1000, browser({ broken: true })), /could not be drawn/);
});

// ---- EXP-T10m: who revokes the object URL, and when ----
function urls() { const revoked = []; let made = 0; return { revoked, URL: { createObjectURL: () => `blob:x/${++made}`, revokeObjectURL: (u) => revoked.push(u) } }; }
test('EXP-T10m: a download revokes its URL only through later, after the click; the fallback link is revoked only by the caller', () => {
  const doc = makeDocument(); const make = doc.createElement; const clicked = [];
  doc.createElement = (t) => { const n = make(t); if (t === 'a') { n.download = ''; n.click = () => clicked.push({ href: n.href, download: n.download, inPage: doc.body.contains(n) }); } return n; };
  const u = urls(); const stored = [];
  const r = X.saveBlob({ doc, blob: { b: 1 }, name: 'T-0007-2026-11-22-2150.png', URL: u.URL, later: (fn) => stored.push(fn) });
  assert.equal(r.link, null);
  assert.deepEqual(clicked, [{ href: 'blob:x/1', download: 'T-0007-2026-11-22-2150.png', inPage: true }]);
  assert.equal(doc.body.querySelector('a'), null, 'the temporary link is gone');
  assert.equal(stored.length, 1, 'later called once');
  assert.deepEqual(u.revoked, [], 'not revoked in the same tick as the click');
  assert.equal(typeof r.revoke, 'function'); r.revoke(); assert.deepEqual(u.revoked, [], 'revoke is a no-op on the download path');
  stored[0](); assert.deepEqual(u.revoked, ['blob:x/1'], 'revoked once, when later runs');

  doc.createElement = make; const v = urls(); const calls = [];
  const fb = X.saveBlob({ doc, blob: {}, name: 'n.png', URL: v.URL, later: (fn) => calls.push(fn) });
  assert.equal(calls.length, 0, 'the fallback never calls later: no timer');
  assert.equal(fb.link.textContent, 'Open image'); assert.equal(fb.link.href, 'blob:x/1');
  assert.equal(fb.link.getAttribute('target'), '_blank'); assert.equal(fb.link.getAttribute('rel'), 'noopener');
  assert.deepEqual(v.revoked, [], 'the link stays usable until the caller revokes it');
  fb.revoke(); assert.deepEqual(v.revoked, ['blob:x/1'], 'revoked once by the caller');
});

// ---- review findings, test first ----
test('review: a long title is cut to the frame, never past its right edge', () => {
  const doc = makeDocument(); const { act, legend, look } = card(doc);
  const out = X.exportSvg({ doc, layout: EMPTY(), host: act, getStyle: styles(), title: `Flow: ${'word '.repeat(40)}end`, time: 'now', note: 'n '.repeat(80), legend, look });
  const texts = [...out.xml.matchAll(/<text x="(\d+)"[^>]*>([^<]*)<\/text>/g)].slice(0, 3);
  for (const [, x, t] of texts) assert.ok(Number(x) + t.length * 13.5 * 0.6 <= out.width - X.MARGIN + 0.5, `${t.length} chars fit ${out.width}`);
  assert.match(texts[0][2], /^Flow: word .*\.\.\.$/);
});
test('review: a graph past every limit is still tried once at the scale that fits, not refused unseen', async () => {
  const out = await X.renderPng('<svg/>', 100, 80000, browser());
  assert.ok(out.scale < 0.25 && out.height <= 16000, `scale ${out.scale}`);
});
