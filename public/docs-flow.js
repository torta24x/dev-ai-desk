// Δ 2026-12-24 (T-0241): draws one chain level (public/docs-flow-layout.js) as a UML activity diagram, with the level chips above and the
// sources below. Every word comes from the flow model; text goes in by textContent only.
// Delta 2026-12-25 (T-0251): a step wears the classes of docs-box.css (uml-box, uml-head, uml-row), so the chain modes look like the file boxes.
import { COLOUR_CLASS, DEFAULT_LEGEND, hoverRows } from './chainflow.js';
import { arrowKind, diffOf, inForceOf, isLater, layoutLevels, levelFacts, levelOf, stepsOf, stepsOfAll, wasWord } from './docs-flow-layout.js';
const NS = 'http://www.w3.org/2000/svg';
const colourOf = (model) => { const row = DEFAULT_LEGEND.find((l) => l.models.includes(model)); return row ? COLOUR_CLASS[row.colour] : 'm-none'; };
const clock = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const lines = (a, b) => (a === b ? `line ${a}` : `lines ${a} to ${b}`);
const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export function drawFlow(host, layout, { document, model, flow, inForce = model?.inForce, onLevel, onSource, onList }) {
  const set = (n, cls, testid, data = {}, words) => { if (cls) n.setAttribute('class', cls); if (testid) n.dataset.testid = testid; for (const [k, v] of Object.entries(data)) if (v != null && v !== false) n.dataset[k] = v === true ? '1' : String(v); if (words != null) n.textContent = words; return n; };
  const el = (tag, ...a) => set(document.createElement(tag), ...a);
  const svg = (tag, attrs = {}, ...a) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return set(n, ...a); };
  const tip = (g, words) => { if (words) g.append(svg('title', {}, null, null, {}, words)); };
  const sources = new Map((model.sources ?? []).map((s) => [s.key, s]));
  const nameOf = (key) => sources.get(key)?.name ?? key; const saidAt = (s) => (s?.line ? `${nameOf(s.key)} ${lines(s.line, s.line)}` : null);
  const go = (src) => { const id = src && sources.get(src.key)?.id; return id ? () => onSource?.({ key: src.key, line: src.line ?? null, id, name: nameOf(src.key) }) : null; };
  const level = levelOf(model, flow), now = inForceOf(model, inForce), steps = stepsOf(model, level);
  const root = el('div', 'dfw dual'); root.dataset.flow = flow ?? ''; // .dual carries the model colours of theme.css
  root.style.setProperty('--dfw-w', `${layout.w}px`);

  /* level chips */
  const bar = el('div', 'dfw-levels'); bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Chain level');
  for (const l of [...(model.levels ?? [])].sort((a, b) => Boolean(a.retired) - Boolean(b.retired))) {
    const own = l === now, n = own ? 0 : diffOf({ steps: stepsOf(model, l) }, now && { steps: stepsOf(model, now) }).length;
    const words = own ? 'in force' : l.retired ? `retired${l.sameAs ? `, same as ${levelOf(model, l.sameAs)?.label ?? l.sameAs}` : ''}` : n ? `${n} differ` : '';
    const b = el('button', 'dfw-level', 'docs-level', { flow: l.flow, inforce: own, retired: l.retired, differ: now && !own ? n : null }); b.type = 'button'; b.setAttribute('aria-pressed', String(l.flow === flow));
    if (own) b.append(el('span', 'dfw-dot')); b.append(el('span', null, null, {}, l.label ?? l.flow)); if (words) b.append(el('span', 'dfw-sub', null, {}, `${own ? '' : ', '}${words}`));
    b.addEventListener('click', () => onLevel?.(l.flow)); bar.append(b);
  }
  if (!now) bar.append(el('span', 'dfw-nolevel', 'docs-level-unread', {}, 'level not readable'));
  root.append(bar);

  /* what could not be read */
  const unread = [...(model.unread ?? [])]; if (!steps.length && !unread.some((u) => u.what === 'models')) unread.unshift({ what: 'models', key: 'skill', why: `no steps for ${level?.label ?? flow}` });
  if (steps.length && layout.unplaced.length) unread.push({ what: 'place', why: `no place in the diagram for ${list(layout.unplaced)}; see the table` });
  if (steps.length && layout.unrouted.length) unread.push({ what: 'lines', why: `no line drawn for ${list(layout.unrouted)}` });
  const WHAT = { models: 'The flows', order: 'The order', role: 'A role', 'level lines': 'The level lines' };
  const gaps = el('div', 'dfw-gaps');
  // Delta 2026-12-29 (T-0330): an arrow without a sentence is no fault of the diagram: it is said in the source line, not on top.
  for (const u of unread.filter((x) => x.what !== 'said' && (!x.flow || x.flow === flow))) { // one column that is gone is said at its own level only
    const s = sources.get(u.key), where = u.why === 'no source configured' ? `docs.flows.${u.key}` : [s?.name, u.line && `line ${u.line}`].filter(Boolean).join(' ');
    gaps.append(el('p', `dfw-unread${u.what === 'models' ? ' all' : ''}`, 'docs-flow-unread', { what: u.what }, u.key ? `${WHAT[u.what] ?? u.what} could not be read: ${u.why}${where ? ` (${where})` : ''}` : u.why.replace(/^./, (c) => c.toUpperCase())));
  }
  if (gaps.children.length) root.append(gaps);

  /* the diagram: lanes under, lines and signs in one svg, steps as buttons on top */
  if (layout.boxes.length) {
    const stage = el('div', 'dfw-stage', 'docs-flow'); stage.style.setProperty('--h', `${layout.h}px`); stage.setAttribute('role', 'group'); stage.setAttribute('aria-label', `Activity diagram, ${level?.label ?? flow}`);
    const box = (n, b) => { for (const k of ['x', 'y', 'w', 'h']) n.style.setProperty(`--${k}`, `${b[k]}px`); return n; };
    const of = (...t) => layout.boxes.filter((b) => t.includes(b.type));
    for (const b of of('lane')) {
      const lane = box(el('div', `dfw-lane ${colourOf(b.model)}`, 'docs-lane', { model: b.model ?? '', unread: b.model == null }), b), h = el('div', 'dfw-head'); h.style.setProperty('--head', `${b.head}px`);
      h.append(el('span', 'dfw-chip'), el('span', 'dfw-model', null, {}, b.model ?? 'could not be read')); lane.append(h); stage.append(lane);
    }
    const art = svg('svg', { width: layout.w, height: layout.h, viewBox: `0 0 ${layout.w} ${layout.h}` }, 'dfw-art');
    for (const a of layout.arrows) {
      const g = svg('g', {}, `dfw-arrow${a.loop ? ' loop' : ''}`, 'docs-flow-arrow', { from: a.edge.from, to: a.edge.to, kind: a.kind, loop: a.loop, after: a.edge.after }); g.setAttribute('aria-hidden', 'true');
      g.append(svg('path', { d: a.points.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(''), fill: 'none' }, 'dfw-line'));
      const [[px, py], [x, y]] = a.points.slice(-2), dx = Math.sign(x - px), dy = Math.sign(y - py); // the head: 9 px back from its tip, closed; css fills it
      g.append(svg('path', { d: `M${x - 9 * dx - 4 * dy} ${y - 9 * dy - 4 * dx}L${x} ${y}L${x - 9 * dx + 4 * dy} ${y - 9 * dy + 4 * dx}Z` }, 'dfw-tip'));
      tip(g, [`${a.edge.from} to ${a.edge.to}${a.label ? ` ${a.label}` : ''}`, saidAt(a.said) ? `said at ${saidAt(a.said)}` : a.guard ? 'line not found' : null].filter(Boolean).join(', '));
      art.append(g);
    }
    for (const a of layout.arrows.filter((x) => x.label)) { // over the lines, so that a crossing line does not strike a guard out
      const [x, y] = a.labelAt; if (a.loop) { const g = svg('g', { transform: `translate(${x} ${y - 9})` }, 'dfw-loop', 'docs-loop'); g.setAttribute('aria-hidden', 'true'); g.append(svg('path', { d: 'M9 3.2A4 4 0 1 0 9.6 6.4', fill: 'none' }), svg('path', { d: 'M9.6 0.6V3.6H6.6', fill: 'none' })); art.append(g); }
      art.append(svg('text', { x: x + (a.loop ? 14 : 0), y }, `dfw-guard${a.loop ? ' loop' : ''}`, 'docs-guard', { guard: a.guard }, a.label));
    }
    for (const b of of('start', 'end', 'decision', 'fork', 'join')) {
      const g = svg('g', {}, `dfw-node ${b.type}`, 'docs-node', { type: b.type, at: b.role }), cx = b.x + b.w / 2, cy = b.y + b.h / 2, r = b.w / 2;
      if (b.type === 'start') g.append(svg('circle', { cx, cy, r: r - 1 }, 'full'));
      else if (b.type === 'end') g.append(svg('circle', { cx, cy, r: r - 1 }, 'ring'), svg('circle', { cx, cy, r: r - 6 }, 'full'));
      else if (b.type === 'decision') g.append(svg('path', { d: `M${cx} ${b.y}L${b.x + b.w} ${cy}L${cx} ${b.y + b.h}L${b.x} ${cy}Z` }, 'diamond'));
      else g.append(svg('rect', { x: b.x, y: b.y, width: b.w, height: b.h, rx: 2 }, 'full'));
      tip(g, b.type === 'decision' ? `decision after ${b.role}` : { start: 'start', end: 'end', fork: 'both start together', join: 'both must end' }[b.type]); art.append(g);
    }
    for (const b of of('note')) {
      const g = svg('g', {}, 'dfw-note', 'docs-note', { at: b.at, what: b.what, unread: b.unread }), f = 8, r = b.x + b.w;
      g.append(svg('path', { d: `M${b.tie[0].join(' ')}L${b.tie[1].join(' ')}` }, 'tie'), svg('path', { d: `M${b.x} ${b.y}H${r - f}L${r} ${b.y + f}V${b.y + b.h}H${b.x}Z` }, 'sheet'), svg('path', { d: `M${r - f} ${b.y}V${b.y + f}H${r}`, fill: 'none' }, 'fold'));
      g.append(svg('text', { x: b.x + 8, y: b.y + 15 }, null, null, {}, b.text)); tip(g, saidAt(b.said)); art.append(g);
    }
    stage.append(art);
    for (const b of of('step')) {
      const s = box(el('button', `dfw-step uml-box ${colourOf(b.model)}`, 'docs-step', { role: b.role, variant: b.variant, model: b.model, effort: b.effort, differ: Boolean(b.differ), unread: b.unread }), b); s.type = 'button';
      const what = b.model == null ? 'could not be read' : [b.model, b.effort].filter(Boolean).join(', '); const was = b.differ && `${b.differ.model}${b.differ.model === b.model ? `, ${b.differ.effort ?? 'no effort'}` : ''}`;
      const line = (cls, inner, words) => { const n = el('span', cls); n.append(el('span', inner, null, {}, words)); return n; };
      s.append(line('uml-head', 'uml-title', b.id), line('uml-row dfw-by', 'uml-text', what)); if (b.differ) s.append(line('uml-row dfw-was', 'uml-text', `in force: ${wasWord(b, b.differ)}`));
      s.setAttribute('aria-label', b.model == null ? `${b.id}, could not be read: ${b.unread}` : `${b.id}, model ${b.model}, ${b.effort ? `effort ${b.effort}` : 'no effort'}${b.differ ? `, differs from the level in force: ${was}` : ''}`);
      s.title = [b.unread, saidAt(b.src)].filter(Boolean).join(', ');
      const open = go(b.src); if (open) s.addEventListener('click', open); else s.setAttribute('aria-disabled', 'true'); stage.append(s);
    }
    root.append(stage);
  }

  /* the source line */
  const foot = el('div', 'dfw-sources', 'docs-sources');
  const part = (...kids) => { const p = el('span', 'dfw-part'); p.append(...kids); foot.append(p); };
  const source = (key, line, words) => { const open = go({ key, line }), n = el(open ? 'button' : 'span', open ? 'dfw-src link' : 'dfw-src', 'docs-source', { key, line }, words); if (open) { n.type = 'button'; n.addEventListener('click', open); } return n; };
  const at = steps.filter((s) => s.src?.line).map((s) => s.src); if (at.length) { const l = at.map((s) => s.line), a = Math.min(...l), z = Math.max(...l); part('Models: ', source(at[0].key, a, `${nameOf(at[0].key)} ${lines(a, z)}`)); }
  if (steps.length) {
    if (model.order?.read) part('Order: ', source(model.order.src.key, model.order.src.line, `${nameOf(model.order.src.key)} ${lines(model.order.src.line, model.order.src.line)}`)); else part('Order: could not be read');
    const said = (model.edges ?? []).map((e) => e.said).filter((s) => s?.line); const words = [source('desk', null, "the desk's own list")];
    if (said.length) { const l = said.map((s) => s.line), a = Math.min(...l), z = Math.max(...l); words.push(', said at ', source(said[0].key, a, lines(a, z))); } part('Loops: ', ...words);
  }
  part('Level: ', source('word', null, inForce?.found ? (inForce.source === 'config' ? 'config' : 'word file') : 'not readable'));
  if (model.at) part(`read ${clock(model.at)}`);
  const more = (id, what, words, n) => { if (!n) return; const b = el('button', 'dfw-src link', id, {}, words); b.type = 'button'; b.addEventListener('click', () => onList?.(what)); part(b); };
  const f = (model.findings ?? []).length; more('docs-findings', 'findings', f === 1 ? '1 difference' : `${f} differences`, f);
  more('docs-notdrawn', 'notDrawn', `not drawn: ${model.notDrawn?.length}`, model.notDrawn?.length); more('docs-notcompared', 'notCompared', `not compared: ${model.notCompared?.length}`, model.notCompared?.length);
  const mute = unsaidOf(model).length; more('docs-unsaid', 'unsaid', mute === 1 ? LEVEL_WORDS.sources.missingOne : fill(LEVEL_WORDS.sources.missing, { n: mute }), mute);
  root.append(foot);

  /* the same as a table */
  if (steps.length) {
    const d = el('details', 'dfw-table', 'docs-flow-table'), t = el('table'), h = el('tr'); d.append(el('summary', null, null, {}, 'As a table'), t);
    for (const c of ['Role', 'Round', 'Model', 'Effort', 'Source line']) { const th = el('th', null, null, {}, c); th.setAttribute('scope', 'col'); h.append(th); } t.append(h);
    for (const s of steps) { const r = el('tr'); for (const c of [s.role, s.variant ?? '', s.model ?? `could not be read: ${s.unread ?? ''}`, s.effort ?? 'none', saidAt(s.src) ?? '']) r.append(el('td', null, null, {}, c)); t.append(r); }
    root.append(d);
  }
  host.replaceChildren(root);
  return { box: (id) => layout.boxes.find((b) => b.id === id || b.role === id) ?? null, destroy() { root.remove(); } };
}

/* ---- the simple picture of the levels ----
   Delta 2026-12-29 (T-0330): the first view of Docs, for a person who never saw this desk. Owner 12-29 "I think documentation needs an update. So we have
   the advanced L1, L2, L3 versions of things that is not reflected anywhere. I need it to be like a graph format. Like how we have created a deployment
   graph, the similar way it has to be there with slight level of animation. Think it from a customer user perspective, it is very difficult."
   Every plain text stands here once; docs/chain-flows.md says the same sentences. {x} = a value of the answer. Models, efforts, levels and counts come from it. */
export const LEVEL_WORDS = Object.freeze({
  page: { view: 'Agent levels', map: 'Map', graphs: 'Diagrams', full: 'Full diagram', simple: 'Simple graph', level: 'Level', inUse: 'in use', noLevel: 'Level in use: not known',
    hint: 'A press only shows a level here. Change it in the top bar.', who: 'At {level}: ', does: '{model} does {steps}.', doesAll: '{model} does all {n} steps.', lost: 'Not known: {steps}.', chip: '{model} {n}', chipTitle: '{model} does {n} of {total} steps at {level}', play: 'Play', playTitle: 'Play the path again', band: 'From your ask to finished work',
    note: 'The names with a coloured dot are AI models. The level sets which model does each step.', unknown: 'not known', effort: '{effort} effort', sentBack: 'if sent back', withStep: 'with {step}',
    compare: 'Compare the levels', words: 'What the words mean', sources: 'Where this comes from', stage: 'The steps at {level}' },
  names: { start: 'Your ask', end: 'Done', again: '{plan} again' },
  steps: { // the first sentence, 2 to 5 words, is also the short line in the box of the step
    start: 'What you ask for, in your own words.', rewrite: 'Makes your ask clear. Your own words stay in it.', plan: 'Plans the work. It reads the code and writes the instructions for the build.',
    again: 'Improves the plan. This comes after a weak plan or a failed test.', check: 'Finds gaps in the plan. A second agent checks the plan. It sends a weak plan back.', context: 'Looks up missing facts. It answers a question of the check from the code.',
    build: 'Writes the code.', test: 'Writes the tests. This runs at the same time as the build.', run: 'Runs the tests. A failed test sends the work back to the plan.', review: 'Looks for faults. It reads the change.',
    final: 'Reads everything again. It says done or fix.', rework: 'Fixes what was found. The faults come from the final review.', end: 'The work is done and handed to you.' },
  words: {
    level: ['Level', 'A level sets which AI model does each step. One level is in use at a time.'], model: ['AI model', 'A program that reads and writes text and code. Here: {names}.'], agent: ['Agent', 'One run of an AI model on one step.'],
    effort: ['Effort', 'How long the model may think.'], back: ['Sent back', 'A step found a fault. The work goes to an earlier step.'], rising: 'A higher level gives more steps to {model}.' },
  when: { ready: 'when the plan is ready', green: 'when the tests pass', clear: 'when all is clear', revise: 'when the plan must change', 'need-context': 'when facts are missing', red: 'when a test fails', rework: 'when a fix is needed', other: 'when the answer is {word}' },
  labels: { revise: 'change the plan', 'need-context': 'needs facts', red: 'tests failed', rework: 'needs a fix', after: 'after a fix' },
  panel: { does: 'What it does', is: 'What it is', next: 'Next', back: 'Sent back', limit: 'Limit', source: 'Source', line: '{name} line {n}', roundsCheck: 'After {n} rounds without a ready plan the owner decides.', roundsFinal: 'After {n} rounds without all clear the owner decides.', sure: 'The check must be {n} of 100 sure or more.' },
  compare: { step: 'Step', changed: 'changed from {level}', count: 'Steps on {model}' },
  sources: { models: '{name} lines {a} to {b}', modelsAt: 'Models: ', desk: 'Steps and arrows: the list of this desk', level: 'Level in use: {what}', file: 'the level file', config: 'the config', read: 'Read at {time}',
    unsaid: 'No sentence in the skill file for this arrow: {from} to {to}{when}. The arrow comes from the list of this desk.', older: '{n} older lines name another level', olderOne: '1 older line names another level', notDrawn: 'Only in the full diagram: {names}.',
    missing: '{n} arrows without a sentence', missingOne: '1 arrow without a sentence', missingTitle: 'Arrows without a sentence', limits: 'Not shown here: exceptions for single tickets, and the switch that takes one model out of use.' },
  faults: { reading: 'Reading the levels', failed: 'The levels could not be read ({code}).', models: 'The model table could not be read. No model is shown.', order: 'The order rules of the guard script could not be read.', rules: 'The rules file could not be read.', row: 'A row of the model table was not understood (line {n}).',
    noTable: 'The skill file has no table of steps.', noFile: 'The skill file could not be read.', noKey: 'No skill file is set for this desk (config key docs.flows.skill).', noColumn: 'The skill file has no column for this level.' },
});
for (const part of Object.values(LEVEL_WORDS)) Object.freeze(part);
const P = LEVEL_WORDS.page, fill = (text, values) => text.replace(/\{(\w+)\}/g, (all, k) => (k in values ? String(values[k]) : all));
const capital = (word) => String(word).replace(/^./, (c) => c.toUpperCase());

// The name of a step is the one of the Flow graph (hoverRows of chainflow.js), so the desk has one set of names. A role it does not know keeps its own word.
export function stepWord(role, variant = null) {
  if (role === 'start' || role === 'end') return LEVEL_WORDS.names[role];
  const name = hoverRows({ kind: 'stage', loop: { role }, stage: {} }, {}).find((r) => r.k === 'Who')?.v ?? role; return isLater({ role, variant }) ? fill(LEVEL_WORDS.names.again, { plan: name }) : name;
}
const textOf = (b) => LEVEL_WORDS.steps[b.at ?? (isLater(b) ? 'again' : b.role)] ?? ''; // what the step does, for the panel and the word list
const shortOf = (b) => textOf(b).split('.')[0].replace(/^./, (c) => c.toLowerCase());
export const modelWord = (model, effort = null) => (model == null ? P.unknown : `${capital(model)}${effort ? `, ${fill(P.effort, { effort })}` : ''}`);
const whenOf = (guard) => (guard ? LEVEL_WORDS.when[guard] ?? fill(LEVEL_WORDS.when.other, { word: guard }) : '');
// The names of both ends of an arrow. A way back to the plan ends at the plan of a later round, when the table has one.
function endsOf(model, e) {
  const plans = stepsOfAll(model).filter((s) => s.role === 'plan'); const name = (role, last) => (role === 'plan' && plans.length ? stepWord(role, plans.at(last ? -1 : 0).variant) : stepWord(role));
  return { from: name(e.from, false), to: name(e.to, arrowKind(e) === 'back') };
}
// The arrows with a condition that no sentence of the skill says: [{ from, to, text }].
export function unsaidOf(model) {
  const edges = model.edges ?? [], guards = [...new Set((model.unread ?? []).filter((u) => u.what === 'said').map((u) => u.guard))];
  const mute = guards.flatMap((g) => { const all = edges.filter((e) => e.guard === g), none = all.filter((e) => !e.said); return none.length ? none : all; }); // one condition may stand on two arrows, and one of them may have its sentence
  return mute.map((e) => ({ from: e.from, to: e.to, text: fill(LEVEL_WORDS.sources.unsaid, { ...endsOf(model, e), when: e.guard ? `, ${whenOf(e.guard)}` : '' }) }));
}

export function drawLevels(host, { document, model, flow, w, tall = false, onLevel, onStep, onSource, onList }) {
  const put = (n, data) => { for (const [k, v] of Object.entries(data)) if (v == null || v === false) delete n.dataset[k]; else n.dataset[k] = v === true ? '1' : String(v); return n; };
  const el = (tag, cls, testid, data = {}, words) => { const n = document.createElement(tag); if (cls) n.className = cls; if (testid) n.dataset.testid = testid; if (words != null) n.textContent = words; return put(n, data); };
  const button = (cls, testid, data, words, act) => { const b = el('button', cls, testid, data, words); b.setAttribute('type', 'button'); b.addEventListener('click', act); return b; };
  const svg = (tag, attrs, cls, testid, data = {}, words) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); if (cls) n.setAttribute('class', cls); if (testid) n.dataset.testid = testid; if (words != null) n.textContent = words; return put(n, data); };
  const layout = layoutLevels(model, { w }), graph = layout.mode === 'graph', nodes = new Map(); let facts, picked = null, plays = 0;
  const now = () => facts.levels.find((l) => l.flow === flow) ?? null, labelOf = () => now()?.label ?? '';
  const inOrder = () => { const known = DEFAULT_LEGEND.flatMap((l) => l.models); const at = (m) => (known.includes(m) ? known.indexOf(m) : known.length); return [...facts.models].sort((a, b) => at(a) - at(b)); }; // sort keeps the table order of the others

  const root = put(el('div', 'lv dual', 'docs-levels'), { mode: layout.mode, form: layout.form, plays }); // .dual carries the model colours of theme.css

  /* the levels, the key, Play */
  const row = el('div', 'lv-row'), bar = el('div', 'lv-levels', 'docs-levelbar'), who = el('p', 'lv-who', 'docs-level-says'); bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', P.level); const levels = new Map(); row.append(bar, el('span', 'lv-hint', 'docs-level-hint', {}, P.hint));
  if (graph) { const b = button('lv-play', 'docs-play', {}, P.play, () => play()); b.title = P.playTitle; row.append(b); }
  const fault = el('div', 'lv-fault', 'docs-levels-fault'); fault.setAttribute('role', 'status'); root.append(row, who, fault);
  function drawBar() {
    levels.clear(); const parts = [el('span', 'lv-word', null, {}, P.level)];
    for (const l of facts.levels) {
      const b = button('lv-level', 'docs-level', { flow: l.flow, inuse: l.inUse }, null, () => onLevel?.(l.flow)); if (l.inUse) b.append(el('span', 'lv-now')); b.append(el('span', null, null, {}, l.label));
      if (l.inUse) b.append(' ', el('span', 'lv-inuse', 'docs-inuse', {}, P.inUse)); levels.set(l.flow, b); parts.push(b);
    }
    if (!facts.levels.some((l) => l.inUse)) parts.push(el('span', 'lv-nolevel', 'docs-level-unread', {}, P.noLevel)); bar.replaceChildren(...parts);
  }
  // One line in words: who does what at the level on show, in the order of the work. The dot before a name is the key of the colours.
  function drawWho() {
    const steps = now()?.steps ?? [], by = new Map(); for (const s of steps) by.set(s.model, [...(by.get(s.model) ?? []), stepWord(s.role, s.variant)]); const lost = by.get(null); by.delete(null); who.hidden = !by.size;
    const parts = [...by].map(([m, names]) => {
      const n = names.length, name = el('span', `lv-chip ${colourOf(m)}`, 'docs-key-model', { model: m, n }), [before, after] = (n === facts.total ? fill(P.doesAll, { n }) : fill(P.does, { steps: list(names) })).split('{model}'); name.title = fill(P.chipTitle, { model: capital(m), n, total: facts.total, level: labelOf() });
      name.append(el('span', 'lv-mark'), el('strong', null, null, {}, capital(m))); const part = el('span'); part.append(before, name, after, ' '); return part;
    });
    who.replaceChildren(fill(P.who, { level: labelOf() }), ...parts, ...(lost ? [fill(P.lost, { steps: list(lost) })] : []));
  }
  function drawFault() {
    const lost = (model.unread ?? []).find((u) => u.what === 'models' && (!u.flow || u.flow === flow)), none = !now()?.steps.some((s) => s.src); const F = LEVEL_WORDS.faults; fault.hidden = !lost && !none; put(fault, { what: fault.hidden ? null : 'models' });
    const why = !lost || lost.flow ? F.noColumn : lost.why === 'no source configured' ? F.noKey : lost.why === 'could not be read' ? F.noFile : F.noTable;
    fault.replaceChildren(...(fault.hidden ? [] : [el('strong', null, null, {}, F.models), ' ', el('span', null, null, {}, why)]));
  }

  /* the stage: a canvas of its own px, which the page zooms; or the same boxes as a list */
  const stage = el('div', 'lv-stage', 'docs-levels-stage'), canvas = graph ? el('div', 'lv-canvas', 'docs-levels-canvas') : el('ol', 'lv-list', 'docs-steps-list'); stage.setAttribute('role', 'group'); stage.append(canvas); root.append(stage);
  const build = layout.boxes.find((b) => b.role === 'build');
  function boxOf(b) {
    const cap = b.type === 'cap', name = stepWord(cap ? b.at : b.role, b.variant); const n = button(cap ? 'lv-step lv-cap' : 'lv-step', cap ? 'docs-cap' : 'docs-step', { at: b.at, role: b.role, variant: b.variant, i: b.i }, null, () => onStep?.(b.id));
    const by = el('span', 'lv-by'), kind = el('span', 'lv-kind'); if (b.i !== null) n.style.setProperty('--i', String(b.i)); by.append(kind);
    if (!cap) by.prepend(el('span', 'lv-mark'));
    const does = cap || layout.form === 'compact' && graph ? '' : shortOf(b); // the compact boxes have no room for it at a readable size: the panel says it
    const effort = cap ? null : el('span', 'lv-effort'); if (effort) by.append(effort);
    const tag = graph || cap ? null : b.role === 'test' && build ? fill(P.withStep, { step: stepWord('build') }) : b.i === null ? P.sentBack : null; put(n, { side: Boolean(!graph && tag && b.role !== 'test') });
    n.append(el('span', 'lv-name', null, {}, name), ...(tag ? [' ', el('span', 'lv-tag', null, {}, tag)] : []), ' ', ...(does ? [el('span', 'lv-does', 'docs-step-does', {}, does), ' '] : []), ...(cap ? [] : [by])); nodes.set(b.id, { n, b, name, kind, effort, does }); return n;
  }
  if (graph) {
    const px = (n, b) => { for (const [k, v] of [['left', b.x], ['top', b.y], ['width', b.w], ['height', b.h]]) if (v != null) n.style.setProperty(k, `${v}px`); return n; };
    px(canvas, { w: layout.w, h: layout.h }); put(canvas, { fit: true, cx: layout.first.cx, cy: layout.first.cy });
    const band = el('div', 'lv-band', 'docs-band'); band.append(el('strong', 'lv-title', null, {}, P.band), el('span', 'lv-note', null, {}, P.note));
    const art = svg('svg', { width: layout.w, height: layout.h, viewBox: `0 0 ${layout.w} ${layout.h}`, 'aria-hidden': 'true' }, 'lv-art'), tops = [];
    for (const a of layout.arrows) {
      const g = svg('g', {}, `lv-arrow ${a.kind}`, 'docs-arrow', { from: a.from, to: a.to, kind: a.kind, guard: a.guard }); const [[px_, py], [x, y]] = a.points.slice(-2), dx = Math.sign(x - px_), dy = Math.sign(y - py);
      g.append(svg('path', { d: a.points.map(([p, q], i) => `${i ? 'L' : 'M'}${p} ${q}`).join(''), fill: 'none' }, 'lv-line'), svg('path', { d: `M${x - 9 * dx - 4 * dy} ${y - 9 * dy - 4 * dx}L${x} ${y}L${x - 9 * dx + 4 * dy} ${y - 9 * dy + 4 * dx}Z` }, 'lv-tip')); art.append(g);
      if (a.kind === 'after') g.append(svg('circle', { cx: a.points[0][0], cy: a.points[0][1] - 5, r: 4 }, 'lv-from', 'docs-arrow-start')); // where it starts: over the edge of the box, which lies on top of the lines
      const says = a.kind === 'after' ? LEVEL_WORDS.labels.after : a.labelAt ? LEVEL_WORDS.labels[a.guard] ?? a.guard : null;
      if (says) tops.push(svg('text', { x: a.labelAt.x, y: a.labelAt.y, 'text-anchor': a.labelAt.anchor }, `lv-says ${a.kind}`, 'docs-arrow-label', { from: a.from, to: a.to, guard: a.guard }, says));
    }
    art.append(...tops); const dot = el('span', 'lv-dot', 'docs-dot'); dot.setAttribute('aria-hidden', 'true'); dot.style.setProperty('offset-path', `path("${layout.way}")`); canvas.append(band, art, dot, ...layout.boxes.map((b) => px(boxOf(b), b)));
  } else canvas.append(...layout.boxes.map((b) => { const li = el('li'); li.append(boxOf(b)); return li; }));
  function size(to) { if (graph) stage.style.setProperty('height', `${Math.ceil(layout.h * Math.min(1, (to - 32) / layout.w)) + 32}px`); }
  function drawSteps() {
    stage.setAttribute('aria-label', fill(P.stage, { level: labelOf() }));
    for (const s of now()?.steps ?? facts.levels[0]?.steps ?? []) {
      const at = nodes.get(s.id); if (!at) continue; const says = modelWord(s.model, s.effort); at.n.className = `lv-step ${colourOf(s.model)}`;
      put(at.n, { model: s.model, effort: s.effort, unread: s.model == null, changed: s.changed }); at.kind.textContent = `${modelWord(s.model)}${s.effort ? ', ' : ''}`; at.effort.textContent = s.effort ? fill(P.effort, { effort: s.effort }) : ''; at.n.setAttribute('aria-label', [at.name, at.does, says].filter(Boolean).join(', '));
    }
  }

  /* the folds */
  const fold = (testid, words) => { const d = el('details', 'lv-fold', testid), body = el('div', 'lv-body'); d.append(el('summary', null, null, {}, words), body); root.append(d); return [d, body]; };
  const [compare, table] = fold('docs-compare', P.compare), [, meanings] = fold('docs-words', P.words), [, origin] = fold('docs-levels-sources', P.sources); if (tall && graph) compare.open = true;
  function drawCompare() {
    const t = el('table', 'lv-table'), head = el('tr'), C = LEVEL_WORDS.compare; const th = (words, scope, data = {}) => { const n = el('th', null, null, data, words); n.setAttribute('scope', scope); return n; }; head.append(th(C.step, 'col'));
    for (const l of facts.levels) { const n = th(null, 'col', { flow: l.flow }); n.append(el('span', null, null, {}, l.label)); if (l.inUse) n.append(' ', el('span', 'lv-inuse', null, {}, P.inUse)); head.append(n); } const thead = el('thead'), tbody = el('tbody'); thead.append(head);
    (facts.levels[0]?.steps ?? []).forEach((s, i) => {
      const r = el('tr'); r.append(th(stepWord(s.role, s.variant), 'row'));
      facts.levels.forEach((l, k) => { const c = l.steps[i], says = modelWord(c.model, c.effort), n = el('td', colourOf(c.model), 'docs-compare-cell', { flow: l.flow, role: c.role, variant: c.variant, changed: c.changed, unread: c.model == null }); n.append(...(c.model == null ? [] : [el('span', 'lv-mark')]), el('span', null, null, {}, says));
        n.setAttribute('aria-label', `${says}${c.changed ? `, ${fill(C.changed, { level: facts.levels[k - 1].label })}` : ''}`); r.append(n); }); tbody.append(r);
    });
    t.append(thead, tbody); if (facts.top) { const r = el('tr'), tfoot = el('tfoot'); r.append(th(fill(C.count, { model: capital(facts.top) }), 'row'), ...facts.levels.map((l) => el('td', null, 'docs-compare-count', { flow: l.flow }, l.steps.some((s) => s.model != null) ? l.count[facts.top] ?? 0 : P.unknown))); tfoot.append(r); t.append(tfoot); }
    table.replaceChildren(t);
  }
  const markColumn = () => { for (const n of table.querySelectorAll('[data-flow]')) put(n, { show: n.dataset.flow === flow }); };
  function drawWords() {
    const W = LEVEL_WORDS.words, d = el('dl', 'lv-words'); const say = ([word, text], more = '') => d.append(el('dt', null, null, {}, word), el('dd', null, null, {}, `${text}${more}`)); say(W.level, facts.rising ? ` ${fill(W.rising, { model: capital(facts.top) })}` : '');
    if (facts.models.length) say([W.model[0], fill(W.model[1], { names: list(inOrder().map(capital)) })]); say(W.agent); say(W.effort); say(W.back);
    for (const b of layout.boxes) { const text = textOf(b); if (text) say([nodes.get(b.id).name, text]); } meanings.replaceChildren(d);
  }
  const sourceOf = (k) => (model.sources ?? []).find((s) => s.key === k) ?? { key: k, name: k, id: null };
  const link = (testid, data, words, act) => button('lv-link', testid, data, words, act);
  function drawSources() {
    const S = LEVEL_WORDS.sources, F = LEVEL_WORDS.faults, out = [], line = (...kids) => { const p = el('p'); p.append(...kids); out.push(p); return p; };
    const at = facts.levels.flatMap((l) => l.steps).map((s) => s.src).filter((s) => s?.line); if (at.length) { const l = at.map((s) => s.line), src = sourceOf(at[0].key), a = Math.min(...l), words = fill(S.models, { name: src.name, a, b: Math.max(...l) }); line(S.modelsAt, src.id ? link('docs-source', { key: src.key, line: a }, words, () => onSource?.({ key: src.key, line: a, id: src.id, name: src.name })) : words); }
    line(S.desk); line(fill(S.level, { what: model.inForce?.found ? (model.inForce.source === 'config' ? S.config : S.file) : P.unknown })); if (model.at) line(fill(S.read, { time: clock(model.at) }));
    for (const u of unsaidOf(model)) put(line(u.text), { testid: 'docs-unsaid', from: u.from, to: u.to });
    for (const u of model.unread ?? []) { const says = u.what === 'order' ? F.order : u.what === 'level lines' ? F.rules : u.what === 'role' ? fill(F.row, { n: u.line }) : null; if (says) line(says); }
    const old = (model.findings ?? []).filter((f) => f.kind === 'in-force-text').length; if (old) line(link('docs-findings', {}, old === 1 ? S.olderOne : fill(S.older, { n: old }), () => onList?.('findings')));
    const away = [...layout.unplaced, ...layout.unrouted.map((x) => x.split(' to ').map((r) => stepWord(r)).join(' to '))]; if (away.length) line(fill(S.notDrawn, { names: list(away) })); line(S.limits); origin.replaceChildren(...out);
  }

  /* what the page asks for */
  function mark() { for (const [f, b] of levels) b.setAttribute('aria-pressed', String(f === flow)); root.dataset.flow = flow ?? ''; drawWho(); drawFault(); drawSteps(); markColumn(); }
  // One dot walks the path once and each step answers it; css does it. The other keyframe name starts it again.
  function play() { if (!graph) return; plays++; put(root, { run: root.dataset.run === 'a' ? 'b' : 'a', plays }); }
  function show(next, { play: moves = false } = {}) { flow = next; mark(); if (moves) play(); }
  function update(next) { model = next; facts = levelFacts(model); drawBar(); drawCompare(); drawWords(); drawSources(); mark(); }
  function pick(id) { if (picked !== id) put(nodes.get(picked)?.n ?? root, { picked: null }); picked = nodes.has(id) ? id : null; if (picked) put(nodes.get(picked).n, { picked: true }); }

  // The side panel of one box: [{ text: the name of the row, note: its words, id: the file it opens }].
  function rowsOf(id) {
    const at = nodes.get(id)?.b, L = LEVEL_WORDS.panel; if (!at) return []; if (at.type === 'cap') return [{ text: L.is, note: textOf(at) }];
    const rows = [], text = textOf(at); if (text) rows.push({ text: L.does, note: text });
    const own = facts.levels.map((l) => [l, l.steps.find((s) => s.id === id)]); for (const [l, s] of own) rows.push({ text: l.inUse ? `${l.label}, ${P.inUse}` : l.label, note: modelWord(s?.model, s?.effort) });
    // the arrows with the same condition make one sentence: "Build and Test writing, when the plan is ready"
    const say = (back) => { const by = new Map(); for (const e of (model.edges ?? []).filter((x) => x.from === at.role && (arrowKind(x) === 'back') === back)) { const when = e.after ? LEVEL_WORDS.labels.after : whenOf(e.guard); by.set(when, [...(by.get(when) ?? []), endsOf(model, e).to]); } return [...by].map(([when, names]) => `${list(names)}${when ? `, ${when}` : ''}`); };
    const next = say(false), back = say(true); if (next.length) rows.push({ text: L.next, note: next.length > 1 ? `${next.join('. ')}.` : next[0] }); if (back.length) rows.push({ text: L.back, note: `${back.join('. ')}.` });
    const LIMITS = { 'round stop': at.role === 'final' ? L.roundsFinal : L.roundsCheck, 'confidence floor': L.sure }, limits = (model.notes ?? []).filter((n) => n.at === at.role && n.value != null && LIMITS[n.what]).map((n) => fill(LIMITS[n.what], { n: n.value })); if (limits.length) rows.push({ text: L.limit, note: limits.join(' ') });
    const src = own.map(([, s]) => s?.src).find((s) => s?.line); if (src) { const s = sourceOf(src.key); rows.push({ text: L.source, note: fill(L.line, { name: s.name, n: src.line }), id: s.id }); } return rows;
  }
  const summary = () => [labelOf(), ...inOrder().map((m) => fill(P.chip, { model: capital(m), n: now()?.count[m] ?? 0 }))].filter(Boolean).join(', ');

  update(model); size(w ?? layout.w); host.replaceChildren(root);
  return { show, update, play, pick, rowsOf, summary, size, layout, stage, canvas, node: (id) => nodes.get(id)?.n ?? null, titleOf: (id) => nodes.get(id)?.name ?? '', destroy() { root.remove(); } };
}
