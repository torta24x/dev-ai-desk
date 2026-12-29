// FLW-T11 FLW-T12 FLW-T13 FLW-T14 FLW-T15 [sev:high] Dev Desk T-0119: chain flows medium / advanced, the page side (graph label, wrong-model flag, colours, legend).
// Owner words (verbatim): "two versions, the existing version, new version ... the advanced and medium flow graph. And we'll follow the medium right now. If required, we'll switch back to advanced."
// FLW-T11 colourClass purple -> m-haiku, a drawn purple node, chainflow.css rules and font sizes.
// FLW-T12 ticket node top text TICKET . MEDIUM / ADVANCED, aria-label, redraw on flow change, no rebuild when unchanged, kindWord.
// FLW-T13 wrong-model flag: class mismatch, WANTS <MODEL> bottom word (fits before badge and live dot), title and aria-label, blocked keeps BLOCKED.
// FLW-T14 placeholders say the expected model, column labels per flow (medium, advanced, both), loopHeads.
// FLW-T15 legend: four models, server legend followed, Wrong model for flow item, mini dots m-haiku.
// Seams: public/chainflow.js exports, layoutFlow / drawFlow / colourClass in public/flow.js, the legend and mini dots drawn by public/activity.js through wireCards, public/chainflow.css text.
// Re-pin 12-29 (T-0389): a placeholder of a part says "BUILD PART W2 (SONNET)" (W2 alone could read as the Rewrite agent). Same test; the 12-12 ask (the chain flow names the model each step wants) holds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import * as F from '../public/flow.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
// chainflow.js does not exist until B2 lands: load it softly so each test goes red on its own, not the whole file at import.
let CF = null;
try { CF = await import('../public/chainflow.js'); } catch { /* red until B2 */ }
const cf = () => { assert.ok(CF, 'public/chainflow.js exists'); return CF; };

const T = 'T-9101';
const E = (from, to, loop) => ({ from, to, ...(loop ? { loop } : {}) });
const helper = (extra = {}, loop = { role: 'build', round: null, module: 'W1' }) => ({ id: 'H', kind: 'helper', ticket: T, agentId: 'H', loop, colour: 'green', model: 'claude-opus-5-5',
  state: 'ended', blocked: false, label: `build ${T}: W1 api`, doing: 'ended', ...extra });
const ticket = (flow) => ({ id: 'ticket', kind: 'ticket', ticket: T, label: `${T} a ticket`, ...(flow ? { flow } : {}) });
const lead = { id: 'L', kind: 'lead', ticket: T, label: 'lead', colour: 'green', model: 'claude-opus-5-5', state: 'ended', blocked: false, doing: 'ended' };
const graph = (h, flow) => ({ nodes: [{ id: 'ask', kind: 'ask', ticket: T, label: 'an ask' }, ticket(flow), lead, h],
  edges: [E('ask', 'ticket'), E('ticket', 'L'), E('L', 'H', 'forward')] });

function draw(g, doc = makeDocument(), svg = doc.createElementNS(F.SVG, 'svg')) {
  const layout = F.layoutFlow(g);
  F.drawFlow(svg, layout, { document: doc });
  const group = (id) => svg.querySelectorAll('[data-node]').find((x) => x.dataset.node === id);
  const texts = (id) => group(id).querySelectorAll('text').map((x) => x.textContent);
  return { doc, svg, layout, group, texts, node: (id) => layout.nodes.find((n) => n.id === id) };
}
const num = (x) => Number(x);

// ---- FLW-T11 ----
test('FLW-T11 colourClass: purple is m-haiku, the rest keep their classes; a drawn purple helper carries m-haiku', () => {
  assert.equal(F.colourClass('purple'), 'm-haiku');
  assert.equal(F.colourClass('orange'), 'm-fable'); assert.equal(F.colourClass('green'), 'm-opus');
  assert.equal(F.colourClass('blue'), 'm-other'); assert.equal(F.colourClass(undefined), 'm-other');
  const d = draw(graph(helper({ colour: 'purple', model: 'claude-haiku-4-5' }, { role: 'run', round: 1, module: 'W1' })));
  assert.ok(d.group('H').getAttribute('class').split(/\s+/).includes('m-haiku'), `class ${d.group('H').getAttribute('class')}`);
});

test('FLW-T11 chainflow.css: Haiku colour in light and dark, node, mini dot, mismatch and key rules, every font size on --fs-bump', () => {
  const css = read('public/chainflow.css');
  assert.equal((css.match(/--m-haiku\s*:/g) ?? []).length, 2, '--m-haiku defined twice (light, inside prefers-color-scheme:dark)');
  assert.match(css, /prefers-color-scheme:\s*dark[^{]*\{[^]*--m-haiku\s*:/);
  for (const sel of ['.fnode.m-haiku', '.dmdot.m-haiku', '.fnode.mismatch', '.miskey']) assert.ok(css.includes(sel), `css has ${sel}`);
  const raw = [...css.matchAll(/font(?:-size)?\s*:\s*([^;}'"]+)/g)].map((m) => m[1].trim()).filter((v) => /^[\d.]+(px|em|rem)\b/.test(v));
  assert.deepEqual(raw, [], 'chainflow.css has a text size not driven by --fs-bump');
  const calc = [...css.matchAll(/font-size\s*:\s*([^;}]+)/g)].map((m) => m[1].trim());
  for (const v of calc) assert.match(v, /^calc\(.*var\(--fs-bump\)\s*\)$/, `font size ${v}`);
});

// ---- FLW-T12 ----
test('FLW-T12 the ticket card names its flow: TICKET . MEDIUM, TICKET . ADVANCED, plain TICKET; aria-label ends ", <flow> flow"', () => {
  const top = (flow) => { const d = draw(graph(helper(), flow)); return [d.texts('ticket')[0], d.group('ticket').getAttribute('aria-label')]; };
  const [m, ma] = top('medium'); const [a] = top('advanced'); const [none, na] = top(undefined);
  assert.equal(m, 'TICKET · MEDIUM'); assert.equal(a, 'TICKET · ADVANCED'); assert.equal(none, 'TICKET');
  assert.ok(ma.endsWith(', medium flow'), `aria ${ma}`); assert.ok(!/ flow$/.test(na), `no flow word in ${na}`);
});

test('FLW-T12 a flow change redraws the ticket card; an unchanged redraw keeps the same elements', () => {
  const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
  const d = draw(graph(helper(), 'medium'), doc, svg);
  assert.equal(d.texts('ticket')[0], 'TICKET · MEDIUM');
  const first = d.group('ticket').children[0];
  const same = draw(graph(helper(), 'medium'), doc, svg);
  assert.equal(same.group('ticket').children[0], first, 'unchanged: first child is the same object');
  const d2 = draw(graph(helper(), 'advanced'), doc, svg);
  assert.equal(d2.texts('ticket')[0], 'TICKET · ADVANCED', 'sig covers the flow');
});

test('FLW-T12 kindWord adds the flow to tickets only', () => {
  assert.equal(cf().kindWord({ kind: 'ask', flow: 'medium' }, 'owner asked'), 'OWNER ASKED');
  assert.equal(cf().kindWord({ kind: 'ticket', flow: 'medium' }, 'ticket'), 'TICKET · MEDIUM');
  assert.equal(cf().kindWord({ kind: 'ticket' }, 'ticket'), 'TICKET');
});

// ---- FLW-T13 ----
const MIS = { expected: 'sonnet', got: 'opus' };
const bottomText = (d, id) => d.group(id).querySelectorAll('text').find((t) => num(t.getAttribute('y')) === d.node(id).h - 10 && /ft3/.test(t.getAttribute('class')) && !/badge/.test(t.getAttribute('class')));
const classes = (d, id) => d.group(id).getAttribute('class').split(/\s+/);

test('FLW-T13 a wrong-model card: mismatch class, WANTS SONNET before the badge, hover title and aria-label name both models', () => {
  const d = draw(graph(helper({ mismatch: MIS })));
  assert.ok(classes(d, 'H').includes('mismatch'), `class ${classes(d, 'H')}`);
  assert.ok(d.texts('H').some((t) => /WANTS SONNET/.test(t)), `texts ${d.texts('H')}`);
  const word = bottomText(d, 'H'); assert.ok(word, 'bottom row text'); assert.match(word.textContent, /WANTS SONNET/);
  const badge = d.group('H').querySelectorAll('rect').find((r) => /badge/.test(r.getAttribute('class')));
  assert.ok(num(word.getAttribute('x')) + word.textContent.length * 7 < num(badge.getAttribute('x')), `word ends ${num(word.getAttribute('x')) + word.textContent.length * 7}, badge at ${badge.getAttribute('x')}`);
  assert.ok(d.group('H').querySelectorAll('title').some((t) => /expected sonnet, got opus/.test(t.textContent)), 'title');
  assert.match(d.group('H').getAttribute('aria-label'), /wrong model: expected sonnet, got opus/);
});

test('FLW-T13 a running wrong-model card keeps its text left of the live dot', () => {
  const d = draw(graph(helper({ mismatch: MIS, state: 'active', doing: 'working' })));
  const word = bottomText(d, 'H'); assert.ok(word && /WANTS SONNET/.test(word.textContent), 'WANTS word');
  const dot = d.group('H').querySelectorAll('circle').find((c) => /flive/.test(c.getAttribute('class'))); assert.ok(dot, 'live dot');
  assert.ok(num(word.getAttribute('x')) + word.textContent.length * 7 <= num(dot.getAttribute('cx')) - 5, 'ends left of the live dot');
});

test('FLW-T13 a long role (REWORK R1 W2) shows only WANTS SONNET when the long form does not fit', () => {
  const d = draw(graph(helper({ mismatch: MIS, label: `rework ${T} r1: W2 fix` }, { role: 'rework', round: 1, module: 'W2' })));
  const word = bottomText(d, 'H'); assert.ok(word, 'bottom row text');
  assert.equal(word.textContent, 'WANTS SONNET');
});

test('FLW-T13 no mismatch: no class, no WANTS text, the old BUILD W1 row; blocked + mismatch keeps BLOCKED and flags by class', () => {
  const ok = draw(graph(helper()));
  assert.ok(!classes(ok, 'H').includes('mismatch')); assert.ok(!ok.texts('H').some((t) => /WANTS/.test(t)), 'no WANTS');
  assert.ok(ok.texts('H').includes('BUILD W1'), `texts ${ok.texts('H')}`);
  const b = draw(graph(helper({ mismatch: MIS, blocked: true })));
  assert.ok(b.texts('H').includes('BLOCKED'), 'BLOCKED stays');
  assert.ok(classes(b, 'H').includes('mismatch'), 'class mismatch');
  assert.ok(!b.texts('H').some((t) => /WANTS/.test(t)), 'no WANTS on a blocked card');
});

// ---- FLW-T14 ----
function stageGraph(stages) {
  const nodes = [{ id: 'ask', kind: 'ask', ticket: T, label: 'an ask' }, ticket('medium'), lead];
  const edges = [E('ask', 'ticket'), E('ticket', 'L')];
  for (const s of stages) { nodes.push({ id: s.id, kind: 'stage', ticket: T, loop: s.loop, stage: { state: 'pending' }, label: 'pending', colour: null, model: null, blocked: false, ...(s.expect ? { expect: s.expect } : {}) }); edges.push({ from: 'L', to: s.id, loop: 'forward', stage: 'pending' }); }
  return { nodes, edges };
}
test('FLW-T14 placeholders name the expected model: RUN (HAIKU), BUILD PART W2 (SONNET); without expect today\'s words', () => {
  const d = draw(stageGraph([{ id: 's1', loop: { role: 'run', round: null }, expect: 'haiku' }, { id: 's2', loop: { role: 'build', round: null, module: 'W2' }, expect: 'sonnet' }]));
  assert.equal(d.texts('s1')[0], 'RUN (HAIKU)'); assert.equal(d.texts('s2')[0], 'BUILD PART W2 (SONNET)');
  const o = draw(stageGraph([{ id: 's1', loop: { role: 'run', round: null } }, { id: 's3', loop: { role: 'plan', round: null } }]));
  assert.equal(o.texts('s1')[0], 'RUN (HAIKU)'); assert.equal(o.texts('s3')[0], 'PLAN (FABLE)');
});

const OLD = (suffix = '', tk = 'T-9102', flow = undefined) => {
  const id = (s) => s + suffix;
  const oa = (s, role, round, colour, model) => ({ id: id(s), kind: 'helper', ticket: tk, agentId: id(s), loop: { role, round }, colour, model, state: 'ended', label: `${role} ${tk}: x`, doing: 'ended' });
  return { nodes: [{ id: id('ask'), kind: 'ask', ticket: tk, label: 'old ask' }, { id: id('ticket'), kind: 'ticket', ticket: tk, label: `${tk} old`, ...(flow ? { flow } : {}) },
    { id: id('L'), kind: 'lead', ticket: tk, label: 'lead', colour: 'green', model: 'claude-opus-5-5', state: 'ended' },
    oa('plan', 'plan', 1, 'orange', 'claude-fable-5-2'), oa('check', 'check', 1, 'orange', 'claude-fable-5-2'), oa('build', 'build', null, 'green', 'claude-opus-5-5'),
    oa('test', 'test', null, 'green', 'claude-opus-5-5'), oa('run', 'run', 1, 'blue', 'claude-sonnet-5-5'), oa('review', 'review', null, 'green', 'claude-opus-5-5'),
    { id: id('next'), kind: 'next', ticket: tk, label: 'ended: owner review' }],
  edges: [['ask', 'ticket'], ['ticket', 'L'], ['L', 'plan', 'forward'], ['plan', 'check', 'forward'], ['check', 'build', 'ready'], ['check', 'test', 'ready'],
    ['build', 'run', 'forward'], ['test', 'run', 'forward'], ['run', 'review', 'forward'], ['review', 'next']].map(([a, b, l]) => E(id(a), id(b), l)) };
};
const labels = (g) => F.layoutFlow(g).columns.map((c) => c.label);

test('FLW-T14 loopHeads: null for a graph without flow tickets', () => {
  assert.equal(cf().loopHeads({ nodes: [] }), null);
  assert.equal(cf().loopHeads(OLD()), null);
});

test('FLW-T14 column labels follow the flow of the tickets on the graph', () => {
  const med = labels(OLD('', 'T-9102', 'medium'));
  for (const l of ['PROMPT LOOP: PLAN (FABLE R1, THEN OPUS)', 'CHECK (OPUS)', 'BUILD (SONNET)', 'TEST (SONNET, TDD)', 'TEST RUN (HAIKU)']) assert.ok(med.includes(l), `medium has ${l} in ${med}`);
  assert.deepEqual(labels(OLD('', 'T-9102', 'advanced')), ['OWNER ASKED', 'TICKET', 'LEAD AGENT', 'PROMPT LOOP: PLAN (FABLE)', 'CHECK (FABLE)', 'BUILD (OPUS)', 'TEST (SONNET, TDD)', 'TEST RUN (HAIKU)', 'REVIEW', 'NEXT']); // Δ 2026-12-29 (T-0390, owner: "use more of Sonnet and Haiku, especially for testing")
  const a = OLD('', 'T-9102', 'medium'), b = OLD('2', 'T-9103', 'advanced');
  const both = labels({ nodes: [...a.nodes, ...b.nodes], edges: [...a.edges, ...b.edges] });
  for (const l of ['CHECK', 'BUILD', 'TEST (TDD)', 'TEST RUN']) assert.ok(both.includes(l), `both has ${l} in ${both}`);
  assert.ok(!both.some((l) => /\(OPUS\)|\(SONNET\)|\(FABLE|\(HAIKU\)/.test(l)), `no model words in ${both}`);
});

// ---- FLW-T15 ----
const doc15 = makeDocument(); globalThis.document = doc15;
const { wireCards } = await import('../public/cards.js');
const settle = () => new Promise((r) => setTimeout(r, 20));
const NOW = Date.parse('2026-12-12T12:00:00Z');
async function mount(flowExtra = {}, agents = []) {
  const FLOW = { nodes: [{ id: 'ask:T', kind: 'ask', label: 'x', ticket: 'T-1' }, { id: 'ticket:T', kind: 'ticket', label: 'T-1 x', ticket: 'T-1' }], edges: [E('ask:T', 'ticket:T')],
    summary: { active: agents.length, chains: 1, blocked: 0, tokens: 0, models: [], needYou: 0 }, ...flowExtra };
  const root = doc15.createElement('div'); doc15.body.append(root);
  const filters = doc15.createElement('section'); filters.className = 'filters'; const main = doc15.createElement('main'); doc15.body.append(filters, main);
  const api = async (path) => {
    if (path === '/api/flow' || path.startsWith('/api/flow?')) return FLOW; if (path.startsWith('/api/flow/agents')) return agents; if (path.startsWith('/api/flow/tasks')) return [];
    if (path === '/api/flow/usage') return { byModel: {}, bySource: {}, total: 0 }; throw new Error('no ' + path);
  };
  const board = { config: () => ({ dual: { focused: 0.8 } }), tickets: () => [], cols: [['inbox', 'Inbox']], viewer: () => 'owner', busy: () => false, parts: [filters, main], render: () => {} };
  const cards = wireCards({ document: doc15, root, board, api, storage: null, now: () => NOW, schedule: () => () => {} });
  return { root, cards, done: () => { cards.destroy(); root.remove(); } };
}

test('FLW-T15 legend without a server legend: Fable, Opus, Sonnet, Haiku with their dot classes', async () => {
  const p = await mount();
  try {
    await p.cards.dual.focus('activity'); await settle();
    const items = [...p.root.querySelectorAll('.flegend')[0].children];
    assert.deepEqual(items.slice(0, 4).map((x) => x.textContent), ['Fable', 'Opus', 'Sonnet', 'Haiku']);
    const dots = items.slice(0, 4).map((x) => x.querySelectorAll('span')[0].getAttribute('class').split(/\s+/));
    for (const [i, c] of ['m-fable', 'm-opus', 'm-other', 'm-haiku'].entries()) assert.ok(dots[i].includes(c), `dot ${i} has ${c} (${dots[i]})`);
  } finally { p.done(); }
});

test('FLW-T15 a server legend is followed as sent (blue reads Other models); the wrong-model key sits between Done and Blocked', async () => {
  const p = await mount({ legend: [{ colour: 'orange', models: ['sonnet'] }, { colour: 'green', models: ['opus'] }, { colour: 'blue', models: [] }] });
  try {
    await p.cards.dual.focus('activity'); await settle();
    const items = [...p.root.querySelectorAll('.flegend')[0].children]; const words = items.map((x) => x.textContent);
    assert.deepEqual(words.slice(0, 4), ['Sonnet', 'Opus', 'Other models', 'Pending step'], `words ${words}`);
    const i = words.indexOf('Skipped step'); assert.ok(i >= 0);
    assert.deepEqual(words.slice(i + 1, i + 4), ['Rework: back to Opus', 'Final clear', 'Done']);
    const w = words.indexOf('Wrong model for flow'); assert.equal(w, words.indexOf('Done') + 1, `after Done (${words})`);
    assert.equal(words[w + 1], 'Blocked'); assert.equal(words.at(-1), 'Blocked');
    assert.ok(items[w].querySelectorAll('span')[0].getAttribute('class').split(/\s+/).includes('miskey'), 'key span class miskey');
  } finally { p.done(); }
});

// Delta 2026-12-29 (T-0336, owner 12-29 "The information display doesn't need to be there ... It just need to be saying activity"; lead ruling): was "the narrow Activity card draws a purple running agent as an m-haiku
// mini dot" (T-0119: Haiku has its colour everywhere). The dots are gone from the page. The Haiku colour lives on in the legend, the graph (FLW-T11, FLW-T15 above) and the row of the agent, checked here; the
// count stands in the top tab, the side tab holds the name only and opens its tab (NAV-T6 s1 to s3).
test('FLW-T15 the Activity card behind draws no dot; in front, its purple running agent has the m-haiku colour', async () => {
  const agent = { id: 'H1', session: 's1', kind: 'helper', name: 'runner', model: 'claude-haiku-4-5', colour: 'purple', state: 'active', doing: 'x', started: NOW - 6e5, last: NOW - 2e3, cwd: '/x', ticket: 'T-1' };
  const p = await mount({}, [agent]);
  try {
    await settle(); const card = [...p.root.children].find((c) => c.dataset.card === 'activity'); assert.equal(card.querySelectorAll('.dmdot').length, 0);
    await p.cards.dual.focus('activity'); await settle(); assert.equal(card.querySelectorAll('.dmdot').length, 0); const row = card.querySelectorAll('[data-agent-row]')[0]; assert.ok(row, 'the row of the agent'); assert.ok([...row.querySelectorAll('.mdot'), ...row.querySelectorAll('.mbadge')].some((n) => n.classList.contains('m-haiku')), 'its colour');
  } finally { p.done(); }
});
