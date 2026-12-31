// T-0119: pure helpers for the chain-flow words on the Flow graph. No DOM, no imports.
export const COLOUR_CLASS = { orange: 'm-fable', green: 'm-opus', blue: 'm-other', purple: 'm-haiku' };
export const DEFAULT_LEGEND = [{ colour: 'orange', models: ['fable'] }, { colour: 'green', models: ['opus'] }, { colour: 'blue', models: ['sonnet'] }, { colour: 'purple', models: ['haiku'] }];
// Δ 2026-12-15 (T-0126): the stage-model tables live here (src/chain-flow.mjs re-exports them): one source for flows, models and head words
// Δ 2026-12-22 (T-0206): three Advanced levels replace the timed fable flow. SET_FLOWS = the words the switch, the API and the
// Mac reporter may set; FLOWS = the words history, tickets and config exceptions may hold (fable stays readable, T-0172)
export const SET_FLOWS = ['medium', 'advanced', 'advanced2', 'advanced3'];
export const FLOWS = [...SET_FLOWS, 'fable'];
// The one label table. word: the ticket tag (upper case) and its aria tail; button, aria, chip: the header switch (none for fable)
export const FLOW_LABELS = {
  medium: { word: 'medium', button: 'Medium', chip: 'Medium' },
  advanced: { word: 'advanced', button: 'L1', aria: 'Advanced level 1', chip: 'Advanced L1' },
  advanced2: { word: 'advanced L2', button: 'L2', aria: 'Advanced level 2', chip: 'Advanced L2' },
  advanced3: { word: 'advanced L3', button: 'L3', aria: 'Advanced level 3', chip: 'Advanced L3' },
  fable: { word: 'fable' },
};
export const ADVANCED = { plan: 'fable', check: 'fable', context: 'opus', build: 'opus', test: 'sonnet', review: 'opus', run: 'haiku', final: 'opus', rework: 'opus' }; // Δ 2026-12-29 (T-0390): Sonnet writes, Haiku runs the tests at L1 and L2
export const ADVANCED2 = { ...ADVANCED, context: 'fable', review: 'fable', final: 'fable' }; // Δ 2026-12-22 (T-0206): level 2
export const MEDIUM = { plan: 'opus', check: 'opus', context: 'sonnet', build: 'sonnet', test: 'sonnet', review: 'opus', run: 'haiku', final: 'opus', rework: 'sonnet' };
// Δ 2026-12-22 (T-0206): FABLE is level 3 (advanced3) and the map of the old fable stretches in the log
export const FABLE = { plan: 'fable', check: 'fable', context: 'fable', build: 'fable', test: 'fable', review: 'fable', run: 'fable', final: 'fable', rework: 'fable' };
export const FABLE_PRE_STEPS = { rewrite: 'fable' }; // level 3 and fable run the rewrite on fable too (PRE_STEPS stays opus @medium)
export const MEDIUM_EFFORT = { build: 'medium', rework: 'medium' };
export const PRE_STEPS = { rewrite: { model: 'opus', effort: 'medium' } };
export const isFlow = (f) => FLOWS.includes(f);
export const canSetFlow = (f) => SET_FLOWS.includes(f);
export const flowWord = (f) => (isFlow(f) ? FLOW_LABELS[f].word : String(f));
const allFable = (f) => f === 'advanced3' || f === 'fable';
export function expectedModel(flow, role, round = 1) {
  if (allFable(flow)) return Object.hasOwn(FABLE, role) ? FABLE[role] : Object.hasOwn(FABLE_PRE_STEPS, role) ? FABLE_PRE_STEPS[role] : null; // Δ 2026-12-21 (T-0172): before PRE_STEPS, rewrite too
  if (role in PRE_STEPS) return PRE_STEPS[role].model;
  const map = flow === 'medium' ? MEDIUM : flow === 'advanced2' ? ADVANCED2 : ADVANCED;
  if (!(role in map)) return null;
  if (role === 'plan' && (round == null || round <= 1)) return 'fable';
  return map[role];
}
export const expectedEffort = (flow, role) => (allFable(flow) ? null : PRE_STEPS[role]?.effort ?? (flow === 'medium' ? (MEDIUM_EFFORT[role] ?? null) : null)); // Δ 2026-12-21 (T-0172): no effort rule when every role is on fable
export function stageModels(flow) {
  const out = { plan: 'fable', planLater: expectedModel(flow, 'plan', 2), rewrite: expectedModel(flow, 'rewrite') };
  for (const r of ['check', 'context', 'build', 'test', 'run', 'review', 'final', 'rework']) out[r] = expectedModel(flow, r, 1);
  return out;
}
// Δ 2026-12-21 (T-0172): every flow's stage map in one object keyed by FLOWS, so no API file types the list twice
export const allStageModels = () => Object.fromEntries(FLOWS.map((f) => [f, stageModels(f)]));
export function kindWord(n, base) { const b = String(base).toUpperCase(); return n?.kind === 'ticket' && isFlow(n.flow) ? `${b} · ${flowWord(n.flow).toUpperCase()}` : b; }
export const mismatchWord = (n) => n?.mismatch?.expected ? `WANTS ${String(n.mismatch.expected).toUpperCase()}` : null;
export const mismatchLabel = (n) => n?.mismatch?.expected ? `, wrong model: expected ${n.mismatch.expected}, got ${n.mismatch.got}` : '';
export const stageModelWord = (n, fallback) => n?.expect ? String(n.expect).toUpperCase() : fallback;
export const sigOf = (n) => [n.flow ?? null, n.mismatch?.expected ?? null, n.mismatch?.got ?? null, n.expect ?? null];
export function bottomWord(role, n, room) { const w = mismatchWord(n); if (!w) return role; const s = `${role} ${w}`; return s.length <= room ? s : w; }
// Δ 2026-12-15 (T-0126): the one head-word table; the model suffix is computed from stageModels, never typed
const HEAD_WORDS = { rewrite: 'REWRITE', plan: 'PROMPT LOOP: PLAN', check: 'CHECK', context: 'CONTEXT', build: 'BUILD', test: 'TEST', run: 'TEST RUN', review: 'REVIEW', final: 'FINAL REVIEW', done: 'DONE' };
const up = (m) => String(m).toUpperCase();
function headsFor(flows) {
  const one = flows.length === 1 ? stageModels(flows[0]) : null;
  const w = (key, suffix) => (one && suffix ? `${HEAD_WORDS[key]} (${suffix})` : HEAD_WORDS[key]);
  const plan = one ? (one.planLater === one.plan ? `(${up(one.plan)})` : `(${up(one.plan)} R1, THEN ${up(one.planLater)})`) : null;
  return {
    2.1: w('rewrite'), 2.25: one ? `${HEAD_WORDS.plan} ${plan}` : HEAD_WORDS.plan, 2.5: w('check', one && up(one.check)),
    2.75: w('context', one && up(one.context)), 3.2: one ? w('test', `${up(one.test)}, TDD`) : `${HEAD_WORDS.test} (TDD)`,
    3.4: w('run', one && up(one.run)), 3.7: w('review'), 3.8: w('final', one && up(one.final)), 3.9: w('done'), build: w('build', one && up(one.build)),
  };
}
export function loopHeads(graph) {
  const flows = new Set((graph?.nodes ?? []).filter((n) => n.kind === 'ticket' && isFlow(n.flow)).map((n) => n.flow));
  if (!flows.size) return null;
  return headsFor([...flows].length > 1 ? [...flows] : [[...flows][0]]);
}
// Δ 2026-12-15 (T-0126): column heads contract for flow.js; never null, advanced words when no flow ticket
export const COLUMN_WORDS = ['OWNER ASKED', 'TICKET', 'LEAD AGENT', 'HELPER AGENTS (ONE TASK EACH)', 'HANDS OFF TO', 'NEXT'];
export function columnHeads(graph) {
  const loop = loopHeads(graph) ?? headsFor(['advanced']);
  return { 0: COLUMN_WORDS[0], 1: COLUMN_WORDS[1], 2: COLUMN_WORDS[2], 3: COLUMN_WORDS[3], 4: COLUMN_WORDS[4], next: COLUMN_WORDS[5], ...loop };
}
// Δ 2026-12-15 (T-0137): contract stubs for the r14 look; bodies land after the red tests (T-0138 words, T-0139 hover rows)
export const LOOKS = ['r14'];
export const isLook = (v) => typeof v === 'string' && LOOKS.includes(v);
export const lookOf = (graph) => (graph && isLook(graph.look) ? graph.look : null);
// Δ 2026-12-15 (T-0138, T-0139): the words of the r14 look, in plain language. Every number comes from the node, its label,
// its edges or graph.detail (agentId -> { started, last, blockedText, runCounts }); nothing is counted or guessed here.
const STEPS = {
  rewrite: ['Rewrite', 'Rewriting the ask', ': '], plan: ['Plan', 'Planning', ': '], check: ['Check', 'Checking the plan', ': '],
  context: ['Fact finding', 'Finding facts for the plan', ': '], build: ['Build', 'Building', ' '], test: ['Test writing', 'Writing tests', ' for '],
  run: ['Test run', 'Running the tests', ': '], review: ['Review', 'Reviewing the work', ': '], final: ['Final review', 'Running the final review', ': '],
  rework: ['Rework', 'Fixing what the review found', ': '], done: ['Done', null, '']
};
const ROW_MAX = 60, STORY_MAX = 90;
const cutTo = (t, max) => { const x = String(t ?? ''); return x.length > max ? `${x.slice(0, max - 3).trimEnd()}...` : x; };
const lcfirst = (t) => (t ? t[0].toLowerCase() + t.slice(1) : t);
const roleOf = (n) => (n?.loop?.role in STEPS ? n.loop.role : null);
const isAgent = (n) => (n?.kind === 'lead' || n?.kind === 'helper') && Boolean(n.agentId);
function stepName(n, withModule = true) {
  const r = roleOf(n); if (!r) return null;
  let w = STEPS[r][0];
  if (r === 'plan' && n.loop.round > 1) w = `Plan round ${n.loop.round}`;
  return withModule && n.loop.module ? `${w} part ${n.loop.module}` : w;
}
function objectOf(n) {
  const l = String(n?.label ?? '').trim(); const i = l.indexOf(':');
  return roleOf(n) && i >= 0 ? l.slice(i + 1).trim() : l;
}
const NOW_TOOLS = { Edit: 'editing', Write: 'editing', MultiEdit: 'editing', NotebookEdit: 'editing', Read: 'reading' };
function nowWords(doing) {
  const d = String(doing ?? '').trim(); if (!d || d === 'working') return null;
  const m = /^(\S+)(?:\s+(.*))?$/.exec(d); const tool = m[1];
  if (tool in NOW_TOOLS) { const f = String(m[2] ?? '').trim().split('/').filter(Boolean).at(-1); return f ? `${NOW_TOOLS[tool]} ${f}` : `${NOW_TOOLS[tool]} a file`; }
  if (tool === 'Bash') return 'running a command';
  if (tool === 'Grep' || tool === 'Glob') return 'searching the code';
  if (tool === 'Agent' || tool === 'Task') return 'waiting on a helper';
  return 'writing its answer';
}
function phrase(n) { // the active sentence without now-words
  const r = roleOf(n);
  if (!r || r === 'done') return `Working on ${String(n.label ?? '').trim()}`.trimEnd();
  const [, act, join] = STEPS[r];
  const lead = r === 'plan' && n.loop.round > 1 ? `Planning again, round ${n.loop.round}` : act;
  const o = partWords(objectOf(n), n.loop?.module);
  return o ? `${lead}${join}${o}` : lead;
}
const nodeOf = (g, id) => (g?.nodes ?? []).find((x) => x.id === id) ?? null;
const outsOf = (n, g) => (g?.edges ?? []).filter((e) => e.from === n.id);
const insOf = (n, g) => (g?.edges ?? []).filter((e) => e.to === n.id);
const detailOfNode = (n, g) => g?.detail?.[n.agentId] ?? null;
// the run edge that counts: red or green; with times the newest target wins, else the last edge
function runEdge(n, g) {
  const es = outsOf(n, g).filter((e) => e.label === 'red' || e.label === 'green'); if (!es.length) return null;
  const t = (e) => { const x = nodeOf(g, e.to); return x ? detailOfNode(x, g)?.started : undefined; };
  if (es.every((e) => Number.isFinite(t(e)))) return es.reduce((a, b) => (t(b) > t(a) ? b : a));
  return es.at(-1);
}
const confidence = (e) => { const m = /confidence\s+(\d+)%/.exec(String(e?.label ?? '')); return m ? `, ${m[1]}% sure` : ''; };
// the ended-verdict sentence of a check, run or final (counts: only for the run sentence); null when no edge says one
function verdictOf(n, g, withCounts = true) {
  const r = roleOf(n); if (!r || !isAgent(n)) return null;
  const outs = outsOf(n, g); const tr = (e) => roleOf(nodeOf(g, e.to));
  if (r === 'check') {
    const ready = outs.find((e) => e.loop === 'ready' || tr(e) === 'build' || tr(e) === 'test');
    if (ready) return `Check said ready${confidence(ready)}`;
    if (outs.some((e) => tr(e) === 'plan')) return 'Check sent the plan back for changes';
    if (outs.some((e) => tr(e) === 'context')) return 'Check asked for more facts';
  } else if (r === 'run') {
    const e = runEdge(n, g); if (!e) return null;
    const rc = withCounts ? detailOfNode(n, g)?.runCounts : null;
    const c = rc ? `${rc.pass} pass and ${rc.fail} fail` : null;
    if (e.label === 'red') return c ? `Tests failed, ${c}, back to planning` : 'Tests failed, back to planning';
    const to = nodeOf(g, e.to); const step = lcfirst(stepName(to, false) ?? 'the next step');
    return c ? `Tests passed, ${c}` : `Tests passed, on to ${step}`;
  } else if (r === 'final') {
    if (outs.some((e) => e.loop === 'clear' || tr(e) === 'done')) return 'Final review clear, ready to hand off';
    if (outs.some((e) => e.loop === 'rework' || tr(e) === 'rework')) return 'Final review sent it back for fixes';
  }
  return null;
}
// Delta 2026-12-29 (T-0391): the test words of a step that carries the desk's `testing` summary, one place for the story, the hover and the aria label.
// matched: "all lines match"; a round was run and not all match (a mismatch, or some line matches): "not all lines match yet"; else null (the words as before).
export function testWords(n) {
  const t = n?.testing; if (!t || typeof t !== 'object') return null;
  return t.state === 'matched' ? 'all lines match' : t.round > 0 && (t.state === 'mismatch' || t.matched > 0) ? 'not all lines match yet' : null; // a reworded sheet (open, nothing matched) reads as before
}
function rawStory(n, g, withNow) {
  if (!n || !(n.kind === 'lead' || n.kind === 'helper' || n.kind === 'stage')) return null;
  if (n.kind === 'stage') {
    const r = roleOf(n); const st = n.stage?.state; const name = stepName(n);
    if (r === 'done') return st === 'done' ? 'All done, final review clear' : st === 'skipped' ? 'Closed without a final review' : 'Done waits for the final review';
    if (!name) return null;
    const tw = testWords(n); if (tw) return st === 'skipped' ? `${name} skipped by ${n.stage.by || 'lead'}, ${tw}` : tw;
    if (st === 'accepted') return `${name} accepted as is`;
    if (st === 'skipped') return `${name} skipped by ${n.stage.by || 'lead'}, no agent ran`;
    const ins = insOf(n, g).map((e) => nodeOf(g, e.from)).filter((x) => roleOf(x));
    const from = ins.find((x) => roleOf(x) === 'check') ?? ins[0];
    if (!from) return `${name} has not started`;
    return roleOf(from) === 'check' ? `${name} waits for the check to say ready` : `${name} waits for the ${lcfirst(stepName(from, false))} to finish`;
  }
  if (n.blocked) { const t = detailOfNode(n, g)?.blockedText; return t ? `Stopped by an error: ${t}` : 'Stopped by an error, needs a look'; }
  const base = phrase(n);
  if (n.state === 'active') { const w = withNow ? nowWords(n.doing) : null; return w ? `${base}, now ${w}` : base; }
  if (roleOf(n) && n.stage?.state === 'accepted') return `${stepName(n)} accepted as is`;
  return verdictOf(n, g) ?? `Finished ${lcfirst(base)}`;
}
export function storyOf(n, graph, opts) {
  const s = rawStory(n, graph, true);
  return s == null ? null : cutTo(s, STORY_MAX);
}
const agoWords = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return s < 60 ? `${s} s ago` : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86400)} d ago`; };
function spanWords(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 1) return `${Math.max(0, Math.round(ms / 1000))} s`;
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  if (h < 24) return r ? `${h} h ${r} min` : `${h} h`;
  const d = Math.floor(h / 24), hh = h % 24; return hh ? `${d} d ${hh} h` : `${d} d`;
}
export function hoverRows(n, graph, opts) {
  const { now = Date.now(), modelLabel = String } = opts ?? {};
  if (!n) return [];
  const rows = []; const put = (k, v, max = ROW_MAX) => { if (v != null && String(v).trim() !== '') rows.push({ k, v: cutTo(String(v), max) }); };
  if (n.kind === 'ask' || n.kind === 'ticket') {
    put('Who', n.kind === 'ask' ? 'Owner asked' : 'Ticket'); put('Doing', n.label, STORY_MAX); return rows;
  }
  if (!(n.kind === 'lead' || n.kind === 'helper' || n.kind === 'stage')) return [];
  const name = stepName(n); const model = n.model ? modelLabel(n.model) : null;
  if (n.kind === 'stage') put('Who', n.expect && name ? `${name}, planned for ${n.expect}` : name);
  else if (n.who) put('Who', [n.who.long, n.loop?.module && `part ${n.loop.module}`, n.loop?.round != null && `round ${n.loop.round}`, n.who.away && `of ${n.who.ticket}`, model].filter(Boolean).join(', '), STORY_MAX); // T-0389
  else if (name) put('Who', model ? `${name}, ${model}` : name);
  else put('Who', `${n.kind === 'lead' ? 'Lead' : 'Helper'} agent${model ? `, ${model}` : ''}`);
  put('Doing', storyOf(n, graph), STORY_MAX);
  const d = isAgent(n) ? detailOfNode(n, graph) : null;
  if (n.state === 'active' && Number.isFinite(d?.started)) put('Since', `Started ${agoWords(now - d.started)}`);
  else if (n.state !== 'active' && isAgent(n) && Number.isFinite(d?.started) && Number.isFinite(d?.last)) put('Since', `Ended ${agoWords(now - d.last)}, took ${spanWords(d.last - d.started)}`);
  const rc = d?.runCounts;
  if (rc) put('Result', `Tests: ${rc.pass} pass, ${rc.fail} fail`);
  else if (d?.blockedText && n.blocked) put('Result', `Error: ${d.blockedText}`);
  else put('Result', verdictOf(n, graph, false));
  if (roleOf(n) === 'final' && Array.isArray(n.reviews) && n.reviews.length) put('Checks', n.reviews.join(', '));
  const e = roleOf(n) === 'run' ? runEdge(n, graph) ?? outsOf(n, graph)[0] : outsOf(n, graph)[0];
  const to = e ? nodeOf(graph, e.to) : null; const tn = to && roleOf(to) ? stepName(to) : null;
  if (tn) put('Next', e.loop === 'back' ? `back to ${tn}` : tn);
  return rows;
}

// T-0389: the agent names. One letter table; the number per ticket is kept by src/collector.mjs (flow_name).
export const AGENT_LETTERS = Object.freeze([['W', 'Rewrite', ['rewrite']], ['P', 'Plan', ['plan']], ['C', 'Check', ['check']],
  ['X', 'Context', ['context']], ['D', 'Dev', ['build', 'rework']], ['T', 'Test', ['test', 'run']], ['R', 'Review', ['review', 'final']]]
  .map(([letter, word, roles]) => Object.freeze({ letter, word, roles: Object.freeze(roles) })));
export const letterOf = (role) => AGENT_LETTERS.find((a) => a.roles.includes(role))?.letter ?? null;
export const partWords = (text, module) => (module && String(text).toUpperCase().startsWith(module) ? `part ${text}` : String(text));
export const NAME_PX = 6.6; // px a character of .fwho (12 px Arial bold), a little over the widest full name measured (6.46)
const TAIL = /^\s*\w+\s+T-\d{4,}((?:\s+r\d+)?\s*:?\s*)(.*)$/is;
export function agentWho({ letter, n, role, ticket, module = null }, { text = null, away = false, team = null } = {}) { // team: the name of the team (D24), "Dax D2 Dev" in place of "D2 Dev agent"
  const a = AGENT_LETTERS.find((x) => x.letter === letter); if (!a) return null;
  const id = `${letter}${n}`, short = `${id} ${a.word}`, name = team ? `${team} ${short}` : `${short} agent`;
  const long = name + (role === 'test' ? ', writer' : role === 'run' ? ', runner' : '');
  const m = TAIL.exec(String(text ?? ''));
  return { id, name, long, ticket, fit: away ? [`${name} ${ticket}`, `${short} ${ticket}`, short] : team ? [name, `${team} ${id}`, short] : [name, short],
    row: `${long} ${ticket}${m ? `${m[1]}${partWords(m[2], module)}` : ''}`.trimEnd(), ...(away ? { away: true } : {}) };
}
export const bottomName = (n, roomPx) => n.who.fit.find((t) => t.length * NAME_PX <= roomPx + 0.01) ?? n.who.fit.at(-1);
