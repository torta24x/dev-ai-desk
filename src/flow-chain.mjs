// Δ 2026-12-04 (Dev Desk prompt loop): the fable-chain naming contract (~/.claude/skills/fable-chain/SKILL.md,
// "Naming contract") read from agent descriptions, and the edges that link one ticket's agents into one chain:
// plan -> check, check -> plan (revise), check -> context (need-context), context -> plan, check -> build/test (ready),
// build/test -> run, run -> plan (red), run -> review (green). "ops:" and "explore:" are not roles: plain helpers.
// The ticket's fields.promptLoop ([{round, from, to, verdict, note, confidence}]) names verdicts and adds steps the
// order of the agents alone cannot tell; without it the order of the agents gives the chain.
// Δ 2026-12-05 (T-0097): final (Opus consolidator) and rework (Opus, sent back by final) are rounded roles; build, test,
// run and rework read a module tag, W<n> as the first word after the colon ("build T-0097: W2 page" is module W2).
const ROUNDED = /^\s*(plan|check|context|run|final|rework)\s+(T-\d{4,})\s+r(\d+)\s*:(.*)$/is;
const SINGLE = /^\s*(build|test|review)\s+(T-\d{4,})\s*:(.*)$/is;
const ROLES = new Set(['plan', 'check', 'context', 'run', 'build', 'test', 'review', 'final', 'rework']);
const HAS_ROUND = new Set(['plan', 'check', 'context', 'run', 'final', 'rework']);
const HAS_MODULE = new Set(['build', 'test', 'run', 'rework']);
const MODULE_TAG = /^\s*(W\d{1,2})(?![\p{L}\p{N}_])/iu;

export function loopRole(s) {
  const t = String(s ?? '');
  let m = ROUNDED.exec(t); let r = null;
  if (m) r = { role: m[1].toLowerCase(), ticket: m[2].toUpperCase(), round: Number(m[3]) };
  else if ((m = SINGLE.exec(t))) r = { role: m[1].toLowerCase(), ticket: m[2].toUpperCase(), round: null };
  if (!r) return null;
  const tag = HAS_MODULE.has(r.role) ? MODULE_TAG.exec(m.at(-1)) : null;
  return tag ? { ...r, module: tag[1].toUpperCase() } : r;
}

const BACK = new Set(['check>plan', 'check>context', 'run>plan', 'final>rework']);
const DEFAULT_LABEL = { 'check>plan': 'revise', 'check>context': 'need-context', 'run>plan': 'red', 'run>review': 'green', 'run>final': 'green', 'final>rework': 'rework' };
const kindOf = (from, to) => (BACK.has(`${from}>${to}`) ? 'back' : from === 'check' && (to === 'build' || to === 'test') ? 'ready' : 'forward');
function confidenceOf(s) {
  const c = s.confidence;
  if (typeof c === 'number' && Number.isFinite(c) && c >= 0) return Math.round(c <= 1 ? c * 100 : c);
  const m = /(\d{1,3})\s*%?/.exec(typeof c === 'string' ? c : '') ?? /confidence\D{0,3}(\d{1,3})/i.exec(String(s.note ?? ''));
  return m ? Number(m[1]) : null;
}
const labelOf = (from, to, verdict, conf) => {
  const base = verdict || DEFAULT_LABEL[`${from}>${to}`] || (kindOf(from, to) === 'ready' ? 'ready' : '');
  return conf != null && kindOf(from, to) === 'ready' ? `${base}, confidence ${conf}%` : base;
};
// "done" is a valid end only (final -> done, verdict clear): it makes no edge here, chainStages reads it for the Done card.
const validStep = (s) => s && typeof s === 'object' && ROLES.has(s.from) && (ROLES.has(s.to) || s.to === 'done') && (s.round == null || Number.isInteger(s.round));
const modKey = (a) => a.module ?? '';
// a tagged agent never links to a run of another module; an untagged run takes any
const runFor = (a, x) => x.role === 'run' && (!a.module || !x.module || x.module === a.module);

// agents: [{id, started, role, round, module?}] of one ticket. Returns [{from, to, loop: forward|back|ready, label?, note?}].
export function chainEdges(agents, steps = []) {
  const list = [...agents].sort((x, y) => (x.started ?? 0) - (y.started ?? 0));
  const at = new Map(list.map((a, i) => [a.id, i]));
  const rest = (a) => list.slice(at.get(a.id) + 1);
  const edges = new Map();
  const put = (a, b, label = '', note = null) => {
    const k = `${a.id}>${b.id}`; const e = { from: a.id, to: b.id, loop: kindOf(a.role, b.role) };
    if (label) e.label = label; if (note) e.note = String(note).slice(0, 200);
    edges.set(k, e);
  };
  for (const a of list) {
    const r = rest(a);
    if (a.role === 'plan') { const b = r.find((x) => x.role === 'check' && x.round >= a.round); if (b) put(a, b); }
    else if (a.role === 'context') { const b = r.find((x) => x.role === 'plan'); if (b) put(a, b); }
    else if (a.role === 'build' && a.module && list.some((x) => x.role === 'test' && x.module === a.module)) {
      for (const b of list) if (b.role === 'test' && b.module === a.module) put(a, b); // build Wk -> test Wk, either order
    } else if (a.role === 'build' || a.role === 'test' || a.role === 'rework') {
      // same module first; a rework then takes any later run, a build or test never a run of another module
      const b = (a.module && r.find((x) => x.role === 'run' && x.module === a.module)) || r.find((x) => (a.role === 'rework' ? x.role === 'run' : runFor(a, x)));
      if (b) put(a, b);
    } else if (a.role === 'review') { const b = r.find((x) => x.role === 'final'); if (b) put(a, b); }
    else if (a.role === 'final') {
      const nf = r.findIndex((x) => x.role === 'final');
      for (const b of (nf < 0 ? r : r.slice(0, nf))) if (b.role === 'rework') put(a, b, 'rework');
    }
    else if (a.role === 'check') {
      const s = r.find((x) => ['plan', 'context', 'build', 'test'].includes(x.role)); if (!s) continue;
      if (s.role === 'plan' || s.role === 'context') { put(a, s, labelOf(a.role, s.role)); continue; }
      const stop = r.findIndex((x) => x.role === 'plan');
      for (const b of (stop < 0 ? r : r.slice(0, stop))) if (b.role === 'build' || b.role === 'test') put(a, b, 'ready');
    } else if (a.role === 'run') {
      // Δ 2026-12-05 (T-0097): runs per module key and per final segment: red to a plan before the next run of its key;
      // a rerun of its key in the segment with nothing between; else green to every review of the segment and its final
      const nr = r.findIndex((x) => x.role === 'run' && modKey(x) === modKey(a));
      const p = (nr < 0 ? r : r.slice(0, nr)).find((x) => x.role === 'plan');
      if (p) { put(a, p, 'red'); continue; }
      const nf = r.findIndex((x) => x.role === 'final'); const seg = nf < 0 ? r : r.slice(0, nf + 1);
      const ns = seg.findIndex((x) => x.role === 'run' && modKey(x) === modKey(a));
      if (ns >= 0 && !seg.slice(0, ns).some((x) => ['plan', 'rework', 'final'].includes(x.role))) { put(a, seg[ns]); continue; }
      for (const b of seg) if (b.role === 'review' || b.role === 'final') put(a, b, 'green');
    }
  }
  // the ticket's own record: verdicts, notes and confidence, and any step the order did not show
  const byRound = (role, round) => list.filter((x) => x.role === role && x.round === round).at(-1) ?? null;
  const firstAfter = (a, role) => rest(a).find((x) => x.role === role) ?? null;
  const lastBefore = (b, role) => list.slice(0, at.get(b.id)).filter((x) => x.role === role).at(-1) ?? null;
  const last = (role) => list.filter((x) => x.role === role).at(-1) ?? null;
  const checkAtOrBelow = (round) => (Number.isInteger(round) ? list.filter((x) => x.role === 'check' && (x.round ?? 0) <= round).at(-1) ?? null : null);
  const repeat = new Map(); // same-card revise edges: count and notes
  const reworkOf = new Map(); // final id -> {label, notes}: a recorded rework labels every final rk -> rework edge
  for (const s of Array.isArray(steps) ? steps : []) {
    if (!validStep(s) || s.verdict === 'skipped' || s.to === 'done') continue; // a recorded skip marks stages (chainStages), never an edge
    if (s.from === 'final' && s.to === 'rework') {
      const f = byRound('final', s.round); if (!f) continue;
      const v = typeof s.verdict === 'string' ? s.verdict.slice(0, 40) : '';
      const had = reworkOf.get(f.id) ?? { notes: [] };
      had.label = v.toLowerCase().startsWith('rework') ? v : 'rework'; if (s.note) had.notes.push(String(s.note));
      reworkOf.set(f.id, had); continue;
    }
    let a = HAS_ROUND.has(s.from) ? byRound(s.from, s.round) : null; let b = null;
    // Δ 2026-12-05 (T-0094): a revise re-prompts the SAME planner (no new check or plan agent): a check step whose round
    // has no check agent falls back to the last check at or below that round.
    if (!a && s.from === 'check') a = checkAtOrBelow(s.round);
    if (HAS_ROUND.has(s.to) && (s.to !== 'plan' || Number.isInteger(s.toRound))) b = byRound(s.to, s.toRound ?? s.round);
    else b = a ? firstAfter(a, s.to) : last(s.to);
    if (!a && b && !HAS_ROUND.has(s.from)) a = lastBefore(b, s.from);
    let same = false;
    if (a && !b && s.from === 'check' && s.to === 'plan') { b = lastBefore(a, 'plan'); same = true; } // back to the same planner card
    if (!a || !b || a === b) continue;
    const label = labelOf(s.from, s.to, typeof s.verdict === 'string' ? s.verdict.slice(0, 40) : '', confidenceOf(s));
    if (same) { // two recorded revises between the same two cards: one edge, "revise x2", notes joined
      const k = `${a.id}>${b.id}`; const had = repeat.get(k);
      if (had) {
        had.n++; if (s.note) had.notes.push(String(s.note));
        put(a, b, `${had.label} x${had.n}`, had.notes.join(' | ') || null); continue;
      }
      repeat.set(k, { n: 1, label, notes: s.note ? [String(s.note)] : [] });
    }
    put(a, b, label, s.note);
  }
  for (const [fid, { label, notes }] of reworkOf) {
    const f = list[at.get(fid)]; const r = rest(f); const nf = r.findIndex((x) => x.role === 'final');
    for (const b of (nf < 0 ? r : r.slice(0, nf))) if (b.role === 'rework') put(f, b, label, notes.join(' | ') || null);
  }
  return [...edges.values()];
}

// ---- every chain node always drawn (owner 2026-12-05, T-0094) ----
// "show exactly each and every node of the process in the dev desk. Nothing should be skipped. Even there is nothing to
// show, accept it as it is." A step with no agent is a placeholder: pending (not reached yet) or skipped (a later step
// ran, the ticket is closed, or the ticket records the skip). Slots in order; build and test share one slot.
// Δ 2026-12-05 (T-0097): final is the last slot; rework is never a slot (like context when not needed). After the final
// slot a Done card per chain ticket: done on a recorded clear for the newest final, or the ticket status done.
export const STAGE_MODEL = { plan: 'fable', check: 'fable', context: 'opus', build: 'opus', test: 'opus', run: 'sonnet', review: 'opus', final: 'opus', rework: 'opus' };
const SLOTS = [['plan'], ['check'], ['context'], ['build', 'test'], ['run'], ['review'], ['final']];
const CARD_ROLES = new Set(['plan', 'check', 'context']);

// Model colours: from config.flow.colours only; these defaults apply when the config has none.
export const DEFAULT_COLOURS = { orange: ['fable'], green: ['opus'] };
export function modelColour(model, config = {}) {
  const c = config?.flow?.colours ?? {};
  const m = String(model ?? '').toLowerCase();
  for (const cls of ['orange', 'green']) if ((c[cls] ?? DEFAULT_COLOURS[cls]).some((p) => m.includes(String(p).toLowerCase()))) return cls;
  return 'blue';
}

// Skip records: promptLoop steps with verdict "skipped" (both ends) and fields.chainSkips [{stage, by, note}].
function skipRecords(steps, skips) {
  const out = new Map();
  const add = (stage, by, note) => {
    if (!ROLES.has(stage) || out.has(stage)) return;
    out.set(stage, { by: typeof by === 'string' && by.trim() ? by.trim().slice(0, 40) : 'lead', note: note ? String(note).slice(0, 200) : null });
  };
  for (const s of [...(Array.isArray(steps) ? steps : []), ...(Array.isArray(skips) ? skips : [])]) {
    if (!s || typeof s !== 'object') continue;
    if (s.verdict === 'skipped' && (s.from || s.to)) { add(s.from, s.by, s.note); add(s.to, s.by, s.note); }
    else if (typeof s.stage === 'string') add(s.stage.toLowerCase(), s.by, s.note);
  }
  return out;
}

// The reviews the final step runs: config.flow.finalReviews only (no name in code); null when absent or not strings.
export function finalReviews(config = {}) {
  const r = config?.flow?.finalReviews;
  return Array.isArray(r) && r.every((x) => typeof x === 'string') ? [...r] : null;
}

// agents: [{id, started, role, round, module?}] of one ticket (as chainEdges); edges: what chainEdges gave.
// perModule (buildFlow: ticket created on or after config.flow.moduleSince): a build tagged Wk with no test or run of
// Wk gets stage:<T>:test:Wk / stage:<T>:run:Wk instead of the plain test / run placeholders.
// Returns { nodes: placeholders, edges: their edges (never one chainEdges gave), accepted: ids of checks accepted as is }.
export function chainStages(agents, edges = [], { ticket, closed = false, status = null, skips = null, steps = null, promptLoop = null,
  hasContextStep = false, config = {}, perModule = false } = {}) {
  const loop = (Array.isArray(steps) ? steps : Array.isArray(promptLoop) ? promptLoop : []).filter((s) => s && typeof s === 'object');
  const list = [...agents].sort((x, y) => (x.started ?? 0) - (y.started ?? 0));
  const of = (role) => list.filter((a) => a.role === role);
  const isClosed = Boolean(closed) || status === 'done' || status === 'duplicate';
  const contextSlot = of('context').length > 0 || Boolean(hasContextStep) || loop.some((s) => s.from === 'context' || s.to === 'context');
  const slots = SLOTS.filter((s) => s[0] !== 'context' || contextSlot);
  const records = skipRecords(loop, skips);
  const rounds = list.filter((a) => CARD_ROLES.has(a.role) && Number.isInteger(a.round)).map((a) => a.round);
  const cardRound = rounds.length ? Math.max(...rounds) : 1;
  const id = (role) => `stage:${ticket}:${role}`;
  const reviews = finalReviews(config);
  const withReviews = (n) => (reviews ? { ...n, reviews: [...reviews] } : n);
  // per-module gaps: builds tagged Wk with no test / run tagged Wk
  const mods = perModule ? [...new Set(of('build').map((a) => a.module).filter(Boolean))] : [];
  const gap = (role) => mods.filter((m) => !of(role).some((a) => a.module === m));
  const testGaps = gap('test'), runGaps = gap('run');
  const suppressed = (role) => (role === 'test' && testGaps.length > 0) || (role === 'run' && runGaps.length > 0);
  const nodes = []; const state = new Map();
  slots.forEach((slot, i) => {
    const laterRan = slots.slice(i + 1).some((s) => s.some((r) => of(r).length));
    for (const role of slot) {
      if (of(role).length || suppressed(role)) continue;
      const rec = records.get(role);
      const st = rec || laterRan || isClosed ? 'skipped' : 'pending';
      const by = st === 'skipped' ? rec?.by ?? 'lead' : null;
      const stage = { state: st, ...(by ? { by } : {}), ...(st === 'skipped' && rec?.note ? { note: rec.note } : {}) };
      state.set(role, st);
      const n = { id: id(role), kind: 'stage', ticket, loop: { role, round: CARD_ROLES.has(role) ? cardRound : null }, stage,
        label: st === 'pending' ? `${role}: pending` : `${role}: skipped by ${by}`, colour: modelColour(STAGE_MODEL[role], config), model: null, blocked: false };
      nodes.push(role === 'final' ? withReviews(n) : n);
    }
  });
  const stageOf = (role, later) => {
    const rec = records.get(role); const st = rec || later || isClosed ? 'skipped' : 'pending';
    const by = st === 'skipped' ? rec?.by ?? 'lead' : null;
    return { state: st, ...(by ? { by } : {}), ...(st === 'skipped' && rec?.note ? { note: rec.note } : {}) };
  };
  const placeholder = (pid, loopOf, stage, role, word) => ({ id: pid, kind: 'stage', ticket, loop: loopOf, stage,
    label: stage.state === 'pending' ? `${word}: pending` : `${word}: skipped by ${stage.by}`, colour: modelColour(STAGE_MODEL[role], config), model: null, blocked: false });
  // per-module test and run placeholders: skipped once a later step of the module (or a review or final) ran
  const postRun = of('review').length > 0 || of('final').length > 0;
  const modNodes = [];
  for (const m of mods) {
    const tGap = testGaps.includes(m), rGap = runGaps.includes(m);
    if (tGap) modNodes.push(placeholder(`${id('test')}:${m}`, { role: 'test', round: null, module: m }, stageOf('test', !rGap || postRun), 'test', `test ${m}`));
    if (rGap) modNodes.push(placeholder(`${id('run')}:${m}`, { role: 'run', round: null, module: m }, stageOf('run', postRun), 'run', `run ${m}`));
  }
  nodes.push(...modNodes);
  // a rework with no final after it: the next round's final placeholder
  const finals = of('final'); const reworks = of('rework');
  const newestFinal = finals.at(-1) ?? null; const newestRework = reworks.at(-1) ?? null;
  const openRework = newestRework && (!newestFinal || (newestFinal.started ?? 0) < (newestRework.started ?? 0)) ? newestRework : null;
  let nextFinal = null;
  if (openRework) {
    const k = Number.isInteger(openRework.round) ? openRework.round : (newestFinal?.round ?? 0);
    const st = isClosed ? 'skipped' : 'pending';
    nextFinal = withReviews({ id: `${id('final')}:r${k + 1}`, kind: 'stage', ticket, loop: { role: 'final', round: k + 1 },
      stage: { state: st, ...(st === 'skipped' ? { by: 'lead' } : {}) }, label: st === 'pending' ? 'final: pending' : 'final: skipped by lead',
      colour: modelColour(STAGE_MODEL.final, config), model: null, blocked: false });
    nodes.push(nextFinal);
  }
  // Done: lit by a recorded clear for the newest final (agent, not a later placeholder) or the ticket status done
  const loopClear = newestFinal && !nextFinal && loop.some((s) => s.from === 'final' && s.to === 'done' && s.verdict === 'clear'
    && s.round === newestFinal.round);
  const doneState = loopClear || status === 'done' ? 'done' : status === 'duplicate' ? 'skipped' : 'pending';
  const doneId = `done:${ticket}`;
  nodes.push({ id: doneId, kind: 'stage', ticket, loop: { role: 'done', round: null },
    stage: { state: doneState, ...(doneState === 'skipped' ? { by: 'lead' } : {}) },
    label: doneState === 'done' ? 'done: clear' : doneState === 'pending' ? 'done: pending' : 'done: skipped by lead', colour: null, model: null, blocked: false });
  // edges between consecutive slots where either side is a placeholder
  const have = new Set(edges.map((e) => `${e.from}>${e.to}`)); const out = new Map();
  const add = (e) => { const k = `${e.from}>${e.to}`; if (!have.has(k)) out.set(k, e); };
  const readyStep = (role) => loop.find((s) => s.from === 'check' && s.to === role && s.verdict !== 'skipped') ?? null;
  const anyReady = loop.some((s) => s.from === 'check' && (s.to === 'build' || s.to === 'test') && s.verdict !== 'skipped');
  const present = (r) => of(r).length > 0 || !suppressed(r);
  for (let i = 0; i + 1 < slots.length; i++) {
    const froms = slots[i].filter(present).map((r) => ({ role: r, id: of(r).at(-1)?.id ?? id(r), ph: !of(r).length }));
    const tos = slots[i + 1].filter(present).map((r) => ({ role: r, id: of(r)[0]?.id ?? id(r), ph: !of(r).length }));
    for (const f of froms) for (const t of tos) {
      if (!f.ph && !t.ph) continue;
      const st = t.ph ? state.get(t.role) : state.get(f.role);
      if (f.role === 'check' && t.ph && (t.role === 'build' || t.role === 'test') && anyReady) {
        const s = readyStep(t.role);
        const e = { from: f.id, to: t.id, loop: 'ready', label: s ? labelOf('check', t.role, typeof s.verdict === 'string' ? s.verdict.slice(0, 40) : '', confidenceOf(s)) : 'ready', stage: st };
        if (s?.note) e.note = String(s.note).slice(0, 200);
        add(e);
      } else add({ from: f.id, to: t.id, loop: 'forward', stage: st });
    }
  }
  // a recorded need-context with no context agent: a back arrow from its check to the context placeholder
  if (contextSlot && !of('context').length) {
    for (const s of loop) {
      if (s.from !== 'check' || s.to !== 'context' || s.verdict === 'skipped') continue;
      const c = of('check').filter((a) => !Number.isInteger(s.round) || (a.round ?? 0) <= s.round).at(-1);
      if (!c) continue;
      const k = `${c.id}>${id('context')}`; out.delete(k);
      const e = { from: c.id, to: id('context'), loop: 'back', label: labelOf('check', 'context', typeof s.verdict === 'string' ? s.verdict.slice(0, 40) : '', null), stage: state.get('context') };
      if (s.note) e.note = String(s.note).slice(0, 200);
      out.set(k, e);
    }
  }
  // per-module edges: build Wk -> test Wk (placeholder) -> run Wk (placeholder or card) -> the review slot
  const sid = (n) => n.stage.state;
  const reviewHead = of('review')[0]?.id ?? id('review');
  for (const m of mods) {
    const b = of('build').filter((a) => a.module === m).at(-1);
    const tPh = modNodes.find((n) => n.id === `${id('test')}:${m}`); const rPh = modNodes.find((n) => n.id === `${id('run')}:${m}`);
    const tId = tPh?.id ?? of('test').filter((a) => a.module === m).at(-1)?.id;
    const rId = rPh?.id ?? of('run').filter((a) => a.module === m)[0]?.id;
    if (tPh) add({ from: b.id, to: tPh.id, loop: 'forward', stage: sid(tPh) });
    if (rPh && !tPh && !of('test').some((a) => a.module === m)) add({ from: b.id, to: rPh.id, loop: 'forward', stage: sid(rPh) });
    if (tId && rId && (tPh || rPh)) add({ from: tId, to: rId, loop: 'forward', stage: sid(rPh ?? tPh) });
    if (rPh) add({ from: rPh.id, to: reviewHead, loop: 'forward', stage: sid(rPh) });
  }
  // the next round's final placeholder: from the runs after the open rework (last of each module), or the reworks themselves
  if (nextFinal) {
    const after = list.filter((a) => (a.started ?? 0) > (newestFinal?.started ?? -Infinity));
    const runs = after.filter((a) => a.role === 'run');
    const lastRuns = [...new Map(runs.map((a) => [a.module ?? '', a])).values()];
    for (const a of (lastRuns.length ? lastRuns : after.filter((x) => x.role === 'rework'))) add({ from: a.id, to: nextFinal.id, loop: 'forward', stage: sid(nextFinal) });
  }
  // newest final (agent or placeholder) -> Done
  const finalId = nextFinal?.id ?? newestFinal?.id ?? id('final');
  if (loopClear) add({ from: finalId, to: doneId, loop: 'clear', label: 'clear' });
  else add({ from: finalId, to: doneId, loop: 'forward', ...(doneState === 'done' ? {} : { stage: doneState }) });
  const newEdges = [...out.values()];
  // accepted as is: a check with a ready arrow out, no back arrow from any check, no recorded revise or need-context,
  // and no plan round above 1 in agents or records
  const checks = new Set(of('check').map((a) => a.id)); const all = [...edges, ...newEdges];
  const noBack = !all.some((e) => e.loop === 'back' && checks.has(e.from));
  const noRevise = !loop.some((s) => s.from === 'check' && (s.verdict === 'revise' || s.verdict === 'need-context'));
  const planOne = !of('plan').some((a) => (a.round ?? 1) > 1)
    && !loop.some((s) => (s.from === 'plan' && (s.round ?? 1) > 1) || (s.to === 'plan' && (s.toRound ?? 1) > 1));
  const accepted = noBack && noRevise && planOne ? [...checks].filter((c) => all.some((e) => e.loop === 'ready' && e.from === c)) : [];
  return { nodes, edges: newEdges, accepted };
}
