// NAM-T7 [sev:high] Dev Desk T-0389 (D13): the page draws the name: on the card (every size of room), in the hover, lists, panel, mini dot and the Names key.
// Owner words (12-29, verbatim): "In the whole graph system where we're doing the agents definition, let's have them named. So a reviewer will
// have its own name, right? But have an initial. So R is for review, D for development, T is for testing, something of that sort,
// and have a generic name to them, agent, so that it is very clearly understandable."
// Earlier asks it holds: 12-12 wrong model is shown (red text, dotted border); 12-15 "same context in 2 lines" (the sentence stays one line on a wrong-model named card, the rest on hover).
// Fake DOM; payloads are hand-built as the server gives them (node.who from agentWho). Models are those of today (a Fable build wants Opus: S8).
// NAM-T7 s1 every cell of the room table (10 cards x 8 models and states x 1 and 2 digits = 160 cards) · s2 wrong model: sentence, WANTS, name, each apart
// NAM-T7 s3 no who = today's words · s4 one title, the aria label, the face (Arial first) · s5 the card changes when the name changes
// NAM-T7 s6 lists, panel, mini dot · s7 the Names key: 7 spans, closed, Shapes first with 13 children
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import * as F from '../public/flow.js';
import * as CF from '../public/chainflow.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), read = (f) => readFileSync(join(ROOT, f), 'utf8');
const T = 'T-9001', PX = 6.6;
const MODELS = { Fable: 'claude-fable-5-2', Opus: 'claude-opus-5-5', Sonnet: 'claude-sonnet-5-5', Haiku: 'claude-haiku-4-5' }; // badge labels Fable 5.2, Opus 5.5, Sonnet 5.5, Haiku 4.5: the widths of table 6.3
import { CELLS } from './fixtures/nam/cells.mjs';
const MODEL_COLOUR = { Fable: 'orange', Opus: 'green', Sonnet: 'blue', Haiku: 'purple' };

const E = (from, to, loop) => ({ from, to, ...(loop ? { loop } : {}) });
const head = () => [{ id: `ask:${T}`, kind: 'ask', ticket: T, label: 'a made-up ask' }, { id: `ticket:${T}`, kind: 'ticket', ticket: T, label: `${T} made-up job` },
  { id: 'L', kind: 'lead', ticket: T, agentId: 'L', label: 'lead', colour: 'green', model: MODELS.Opus, state: 'ended', blocked: false, doing: 'ended' }];
function card({ role, round = null, model = 'Opus', live = false, n = 1, ticket = T, module = null, group = T, extra = {}, away = false, text = null }) {
  const letter = CF.letterOf(role), label = text ?? `${role} ${ticket}${round != null ? ` r${round}` : ''}: ${module ? `${module} ` : ''}made-up ${role} work`;
  const who = CF.agentWho({ letter, n, role, ticket, module }, { text: label, away });
  return { id: 'c1', kind: 'helper', ticket: group, agentId: 'c1', loop: { role, round, ...(module ? { module } : {}) }, colour: MODEL_COLOUR[model], model: MODELS[model], state: live ? 'active' : 'ended',
    blocked: false, label, doing: live ? 'working' : 'ended', ...(role === 'final' ? { reviews: ['a one', 'b two', 'c three'] } : {}), who, ...extra };
}
function draw(nodes, { look = null } = {}) {
  const graph = { nodes: [...head(), ...nodes], edges: [E(`ask:${T}`, `ticket:${T}`), E(`ticket:${T}`, 'L'), ...nodes.map((x) => E('L', x.id, 'forward'))], ...(look ? { look } : {}) };
  const doc = makeDocument(), svg = doc.createElementNS(F.SVG, 'svg'); const layout = F.layoutFlow(graph); F.drawFlow(svg, layout, { document: doc });
  const el = (id) => svg.querySelectorAll('[data-node]').find((x) => x.dataset.node === id);
  const all = (id, sel) => el(id).querySelectorAll(sel);
  return { doc, svg, layout, el, all, texts: (id, sel = 'text') => all(id, sel).map((x) => x.textContent), cls: (id) => el(id).getAttribute('class').split(/\s+/) };
}
const num = (x, k) => Number(x.getAttribute(k));
const nameText = (d, id) => d.all(id, 'text').find((x) => x.getAttribute('class')?.split(/\s+/).includes('fwho'));
const geometry = (d, id) => { const b = d.all(id, 'rect').find((x) => x.getAttribute('class') === 'badge'), dot = d.all(id, 'circle').find((x) => x.getAttribute('class') === 'flive'), t = nameText(d, id);
  return { bx: num(b, 'x'), by: num(b, 'y'), dotLeft: dot ? num(dot, 'cx') - num(dot, 'r') : null, x: t && num(t, 'x'), y: t && num(t, 'y'), text: t?.textContent }; };

test('NAM-T7 s1 every cell of the table: the room, full or short, and no touch, for 1 and 2 digit numbers (160 cards)', () => {
  assert.equal(CELLS.length, 80); let n = 0;
  for (const c of CELLS) for (const [digits, number, want] of [[1, 1, c.one], [2, 10, c.two]]) {
    const node = card({ role: c.role, round: c.round, model: c.model, live: c.live, n: number }); const d = draw([node]); const g = geometry(d, 'c1'); const id = `${c.label} ${c.model} ${c.live ? 'live' : 'ended'} ${digits} digit`;
    assert.ok(g.text, `${id}: a name is drawn (class fwho)`);
    const full = node.who.name, short = full.replace(/ agent$/, ''); assert.equal(g.text, want === 'full' ? full : short, `${id}: ${want}`);
    const room = g.bx - (c.live ? 22 : 6) - g.x; assert.ok(Math.abs(room - c.room) < 0.06, `${id}: room ${room} against the table ${c.room}`);
    const end = g.x + g.text.length * PX; assert.ok(end <= g.bx - (c.live ? 22 : 6) + 0.01, `${id}: ends ${end} before ${g.bx - (c.live ? 22 : 6)}`);
    if (want === 'short') assert.ok(full.length * PX > room, `${id}: the full name really does not fit`);
    if (c.live) assert.ok(end + 6 <= g.dotLeft + 0.01, `${id}: ends 6 px left of the dot`);
    assert.ok(g.y > g.by - 12 && g.y < g.by + 20, `${id}: in the bottom row`); n++;
  }
  assert.equal(n, 160);
});

const wrong = (extra = {}) => card({ role: 'build', model: 'Fable', n: 2, module: 'W2', extra: { mismatch: { expected: 'opus', got: 'fable' }, ...extra } });
test('NAM-T7 s2 wrong model and named: WANTS on a line of its own, the name in the bottom row, the sentence on one line, each apart', () => {
  for (const look of [null, 'r14']) {
    const d = draw([wrong()], { look }); const tx = d.all('c1', 'text'); const wants = tx.find((x) => /fwants/.test(x.getAttribute('class'))), who = tx.find((x) => /fwho/.test(x.getAttribute('class')));
    assert.ok(wants && who, `look ${look}: both words`); assert.equal(wants.textContent, 'WANTS OPUS'); assert.equal(who.textContent, 'D2 Dev agent');
    assert.ok(num(wants, 'y') < num(who, 'y') - 8, `look ${look}: WANTS above the name`); assert.ok(num(wants, 'y') >= 40 && num(wants, 'y') <= 46);
    assert.equal(tx.filter((x) => /WANTS/.test(x.textContent)).length, 1); assert.ok(!tx.some((x) => /D2 Dev agent WANTS|WANTS OPUS D2/.test(x.textContent)), 'the two are never one text');
    assert.ok(d.cls('c1').includes('mismatch') || d.el('c1').getAttribute('class').includes('mismatch'), 'red text and dotted border: the class stays');
    if (look) { const story = tx.filter((x) => /fstory/.test(x.getAttribute('class'))); assert.equal(story.length, 1, 'one sentence line'); assert.ok(num(story[0], 'y') < num(wants, 'y')); assert.ok(num(wants, 'x') > 14 + 10, 'WANTS sits under the sentence, right of the icon'); }
    else assert.equal(tx.filter((x) => /ft2/.test(x.getAttribute('class'))).length, 0, 'the doing row gives the line to WANTS');
  }
  const live = draw([wrong({ state: 'active', doing: 'working' })]), g = geometry(live, 'c1'); assert.ok(g.text.startsWith('D2 Dev'), g.text);
  const pill = draw([wrong({ promptChars: 900, ask: 'a made-up first line' })], { look: 'r14' }); const px = pill.all('c1', 'text').map((x) => x.textContent); assert.ok(px.includes('WANTS OPUS') && px.includes('D2 Dev agent'), `with a prompt pill: ${px}`);
  const fin = card({ role: 'final', round: 1, model: 'Fable', n: 4, extra: { mismatch: { expected: 'opus', got: 'fable' } } }); const fd = draw([fin]);
  assert.equal(fd.all('c1', 'text').filter((x) => /freview/.test(x.getAttribute('class'))).length, 2, 'a final card shows 2 review names beside WANTS'); assert.ok(fd.texts('c1').includes('WANTS OPUS'));
  const blocked = draw([wrong({ blocked: true })]); const bt = blocked.texts('c1'); assert.ok(bt.includes('BLOCKED'), 'BLOCKED stands in the bottom row'); assert.ok(!bt.includes('WANTS OPUS'), 'BLOCKED replaces it, as today');
  assert.ok(blocked.texts('c1', 'title').some((t) => t.startsWith('D2 Dev agent |')), 'the name is in the title of a blocked card');
});

test('NAM-T7 s3 a card with no name says the words of before', () => {
  const plain = card({ role: 'build', module: 'W2', model: 'Sonnet', extra: { who: undefined } }); delete plain.who;
  const d = draw([plain]); assert.ok(d.texts('c1').includes('BUILD W2'), `bottom row ${d.texts('c1')}`); assert.equal(nameText(d, 'c1'), undefined, 'no fwho text'); assert.ok(!d.texts('c1').some((x) => /agent/i.test(x)));
  const rw = card({ role: 'rework', round: 1, module: 'W2', model: 'Sonnet' }); delete rw.who; assert.ok(draw([rw]).texts('c1').includes('REWORK R1 W2'));
  const wm = card({ role: 'build', model: 'Fable', extra: { mismatch: { expected: 'opus', got: 'fable' } } }); delete wm.who; const wd = draw([wm]); assert.equal(wd.all('c1', 'text').filter((x) => /fwants|fwho/.test(x.getAttribute('class'))).length, 0, 'an unnamed wrong-model card: today\'s code');
  assert.ok(wd.texts('c1').some((x) => /WANTS OPUS/.test(x)));
  const lead = { ...head()[2], id: 'L2', agentId: 'L2' }; const ld = draw([lead]); assert.ok(ld.texts('L2').includes('LEAD'));
});

test('NAM-T7 s4 one title that starts with the long name; the aria label starts with it; the face is Arial first', () => {
  const n = card({ role: 'test', model: 'Haiku', n: 3, module: 'W1', live: true }); const d = draw([n]); const titles = d.texts('c1', 'title'); assert.equal(titles.length, 1, `one title, got ${titles.length}`);
  assert.ok(titles[0].startsWith('T3 Test agent, writer | '), titles[0]); assert.ok(titles[0].includes(n.label));
  assert.ok(d.el('c1').getAttribute('aria-label').startsWith('T3 Test agent, writer: '), d.el('c1').getAttribute('aria-label'));
  const run = card({ role: 'run', round: 1, model: 'Haiku', n: 7 }); assert.ok(draw([run]).el('c1').getAttribute('aria-label').startsWith('T7 Test agent, runner: '));
  const css = read('public/chainflow.css'); const rule = /\.fnode \.ft3\.fwho\s*\{([^}]*)\}/.exec(css); assert.ok(rule, 'the rule for .fnode .ft3.fwho'); assert.match(rule[1], /font-family:\s*Arial\s*,/, 'Arial first');
  assert.match(rule[1], /letter-spacing:\s*0/); assert.match(rule[1], /sans-serif/);
  const ru = draw([card({ role: 'rewrite', model: 'Opus', n: 1, text: 'rewrite T-9001: a made-up brief' })].map((x) => ({ ...x, kind: 'helper' })));
  assert.ok(ru.texts('c1', 'title').some((t) => t.startsWith('W1 Rewrite agent')), `the rewrite disk hover starts W1 Rewrite agent: ${ru.texts('c1', 'title')}`); assert.ok(ru.texts('c1').includes('REWRITE'), 'the word REWRITE stays');
  const away = card({ role: 'build', model: 'Sonnet', n: 3, ticket: 'T-0326', group: T, away: true, text: 'build T-0326: made-up away' }); const ad = geometry(draw([away]), 'c1');
  assert.ok(/^D3 Dev( agent)? T-0326$/.test(ad.text) || ad.text === 'D3 Dev', `an away card says its ticket where it fits: ${ad.text}`);
});

test('NAM-T7 s5 a redraw with another name changes the card (the signature moves with the name)', () => {
  const doc = makeDocument(), svg = doc.createElementNS(F.SVG, 'svg'); const mk = (nodes) => F.layoutFlow({ nodes: [...head(), ...nodes], edges: [E(`ask:${T}`, `ticket:${T}`), E(`ticket:${T}`, 'L'), ...nodes.map((x) => E('L', x.id, 'forward'))] });
  const bare = card({ role: 'build', model: 'Sonnet' }); delete bare.who; F.drawFlow(svg, mk([bare]), { document: doc });
  const words = () => svg.querySelectorAll('[data-node]').find((x) => x.dataset.node === 'c1').querySelectorAll('text').map((x) => x.textContent);
  assert.ok(!words().some((x) => /Dev/.test(x)));
  F.drawFlow(svg, mk([card({ role: 'build', model: 'Sonnet', n: 9 })]), { document: doc }); assert.ok(words().includes('D9 Dev agent'), `after the name came: ${words()}`);
  F.drawFlow(svg, mk([card({ role: 'build', model: 'Sonnet', n: 10 })]), { document: doc }); assert.ok(words().includes('D10 Dev agent'), `after D9 became D10: ${words()}`);
  F.drawFlow(svg, mk([{ ...card({ role: 'build', model: 'Sonnet', n: 10 }), who: { ...card({ role: 'build', model: 'Sonnet', n: 10 }).who, fit: ['D10 Dev agent', 'D10 Dev'], long: 'D10 Dev agent' } }]), { document: doc }); assert.ok(words().includes('D10 Dev agent'));
});

// ---- the page: lists, panel, mini dot, Names key (public/activity.js on a fake document) ----
globalThis.document = makeDocument(); const doc = globalThis.document;
const { wireCards } = await import('../public/cards.js');
const settle = () => new Promise((r) => setTimeout(r, 25));
const AGENT = (id, name, who, more = {}) => ({ id, kind: 'helper', name, description: name, ticket: T, model: MODELS.Sonnet, colour: 'blue', state: 'active', blocked: false, doing: 'working', machine: 'qserver', started: 1, last: 2, tokens: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 }, ...(who ? { who } : {}), ...more });
async function mount({ named = true } = {}) {
  const who = (letter, n, role, text) => (named ? CF.agentWho({ letter, n, role, ticket: T, module: /W2/.test(text) ? 'W2' : null }, { text }) : undefined);
  const d2 = AGENT('a1', `build ${T}: W2 amend`, who('D', 2, 'build', `build ${T}: W2 amend`)), p2 = AGENT('a2', `plan ${T} r2: made-up again`, who('P', 2, 'plan', `plan ${T} r2: made-up again`)), ops = AGENT('a3', 'ops: made-up chore', null);
  const done = { id: 'a1', ticket: T, title: `build ${T}: W2 amend`, agent: 'agent a1', model: MODELS.Sonnet, colour: 'blue', started: 1, finished: 2, took_ms: 1, tokens: {}, result: 'ok', ...(named ? { who: who('D', 2, 'build', `build ${T}: W2 amend`) } : {}) };
  const FLOW = { nodes: [{ id: `ask:${T}`, kind: 'ask', label: 'x', ticket: T }, { id: `ticket:${T}`, kind: 'ticket', label: `${T} x`, ticket: T }], edges: [E(`ask:${T}`, `ticket:${T}`)], summary: { active: 3, chains: 1, blocked: 0, tokens: 0, models: [], needYou: 0, ids: {}, counts: { all: 3, active: 3, ended: 0 } }, legend: [], repos: [], windows: [], window: '2h', detail: {} };
  const root = doc.createElement('div'); doc.body.append(root); const filters = doc.createElement('section'); filters.className = 'filters'; const main = doc.createElement('main'); doc.body.append(filters, main);
  const api = async (path) => { if (path === '/api/flow' || path.startsWith('/api/flow?')) return FLOW; if (path.startsWith('/api/flow/agents/')) return { ...d2, prompt: 'made-up prompt' }; if (path.startsWith('/api/flow/agents')) return [d2, p2, ops]; if (path.startsWith('/api/flow/tasks')) return [done];
    if (path === '/api/flow/usage') return { byModel: {}, bySource: {}, total: 0 }; throw new Error('no ' + path); };
  const board = { config: () => ({ dual: { focused: 0.8 } }), tickets: () => [], cols: [['inbox', 'Inbox']], viewer: () => 'owner1', busy: () => false, parts: [filters, main], render: () => {} };
  const cards = wireCards({ document: doc, root, board, api, storage: null, now: () => Date.parse('2026-12-29T12:00:00Z'), schedule: () => () => {} });
  await cards.dual.focus('activity'); await settle(); return { root, cards, api, done: () => { cards.destroy(); root.remove(); } };
}
// the fake DOM keeps a node's own text in _text once a child is added (the machine tag sits inside the same <b>); the browser keeps both
const own = (b) => (b._text ? b._text : b.textContent);
const bold = (el) => el.querySelectorAll('b').map((b) => b.textContent);

test('NAM-T7 s6 the Agents list, the done list, the panel and the mini dot say the name; the raw words stay on hover and in the heading', async () => {
  const p = await mount();
  try {
    const rows = p.root.querySelectorAll('[data-agent-row]'); assert.ok(rows.length >= 3, `${rows.length} agent rows`);
    const row = (id) => rows.find((r) => r.dataset.agentRow === id); const first = (r) => own(r.querySelectorAll('b')[0]);
    assert.equal(first(row('a1')), `D2 Dev agent ${T}: part W2 amend`); assert.equal(first(row('a2')), `P2 Plan agent ${T} r2: made-up again`); assert.equal(first(row('a3')), 'ops: made-up chore');
    assert.equal(row('a1').getAttribute('title'), `build ${T}: W2 amend`, 'the row title is the raw description'); assert.equal(row('a3').getAttribute('title'), 'ops: made-up chore');
    const tasks = p.root.querySelectorAll('[data-task-row]'); assert.ok(tasks.length >= 1, 'a done row'); { assert.equal(own(tasks[0].querySelectorAll('b')[0]), `D2 Dev agent ${T}: part W2 amend`); assert.equal(tasks[0].getAttribute('title'), `build ${T}: W2 amend`); }
    await doc.fire(row('a1'), 'click'); await settle();
    const panel = doc.body.querySelectorAll('.apanel')[0] ?? p.root.querySelectorAll('.apanel')[0]; assert.ok(panel, 'the panel opened');
    assert.equal(panel.getAttribute('aria-label'), 'Agent D2 Dev agent'); assert.equal(panel.querySelectorAll('.key')[0].textContent, 'D2 Dev agent'); assert.equal(panel.querySelectorAll('.ptitle')[0].textContent, `build ${T}: W2 amend`, 'the heading stays raw');
    const { createActivity } = await import('../public/activity.js'); const a = createActivity({ document: doc, api: p.api, openPanel: () => true, now: () => Date.parse('2026-12-29T12:00:00Z'), schedule: () => () => {}, overlay: null, debounceMs: 0 });
    const el = doc.createElement('div'); doc.body.append(el); await a.mini(el); const mini = el.querySelectorAll('.dmdot').map((x) => x.title);
    assert.ok(mini.includes(`D2 Dev agent ${T}: part W2 amend`), `mini dot titles: ${JSON.stringify(mini)}`); assert.ok(mini.includes('ops: made-up chore')); a.destroy();
  } finally { p.done(); }
});

test('NAM-T7 s6b with no name the lists and the panel say what they said before', async () => {
  const p = await mount({ named: false });
  try {
    const rows = p.root.querySelectorAll('[data-agent-row]'); const first = (r) => own(r.querySelectorAll('b')[0]);
    assert.equal(first(rows.find((r) => r.dataset.agentRow === 'a1')), `build ${T}: W2 amend`); await doc.fire(rows.find((r) => r.dataset.agentRow === 'a1'), 'click'); await settle();
    const panel = doc.body.querySelectorAll('.apanel')[0] ?? p.root.querySelectorAll('.apanel')[0]; assert.equal(panel.getAttribute('aria-label'), `Agent build ${T}: W2 amend`); assert.equal(panel.querySelectorAll('.key')[0].textContent, 'Helper agent');
  } finally { p.done(); }
});

test('NAM-T7 s7 the Names key: closed, after Shapes (13 children), one span for each of the 7 letters', async () => {
  const p = await mount();
  try {
    const keys = p.root.querySelectorAll('.fshapekey'); assert.equal(keys.length, 2, 'two keys: Shapes and Names'); const [shapes, names] = keys;
    assert.ok(!shapes.classList.contains('fnamekey') && names.classList.contains('fnamekey')); assert.equal(shapes.children.length, 13, 'Shapes first, as before');
    assert.equal(shapes.parentNode, names.parentNode, 'one toolbar'); const sibs = [...shapes.parentNode.children]; assert.ok(sibs.indexOf(names) > sibs.indexOf(shapes), 'Names after Shapes');
    assert.ok(!names.hasAttribute('open') && !names.open && !shapes.open, 'both closed'); assert.equal(names.getAttribute('aria-label'), 'Agent names'); assert.equal(names.getAttribute('title'), 'Agent names');
    assert.equal(names.querySelectorAll('summary')[0].textContent, 'Names'); const spans = names.querySelectorAll('span'); assert.equal(spans.length, 7);
    assert.deepEqual(spans.map((s) => s.querySelectorAll('b')[0].textContent), ['W', 'P', 'C', 'X', 'D', 'T', 'R']);
    assert.deepEqual(spans.map((s) => s.textContent.replace(/\s+/g, ' ').trim()), ['W Rewrite agent', 'P Plan agent', 'C Check agent', 'X Context agent', 'D Dev agent', 'T Test agent, writer or runner', 'R Review agent']);
    assert.ok(!/\b[EBVF]\b/.test(bold(names).join(' ')), 'no E, B, V or F');
  } finally { p.done(); }
});
