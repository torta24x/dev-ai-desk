// Δ 2026-12-04 (Dev Desk prompt loop): the fable-chain naming contract (~/.claude/skills/fable-chain/SKILL.md,
// "Naming contract") read from agent descriptions, and the edges that link one ticket's agents into one chain:
// plan -> check, check -> plan (revise), check -> context (need-context), context -> plan, check -> build/test (ready),
// build/test -> run, run -> plan (red), run -> review (green). "ops:" and "explore:" are not roles: plain helpers.
// The ticket's fields.promptLoop ([{round, from, to, verdict, note, confidence}]) names verdicts and adds steps the
// order of the agents alone cannot tell; without it the order of the agents gives the chain.
const ROUNDED = /^\s*(plan|check|context|run)\s+(T-\d{4,})\s+r(\d+)\s*:/i;
const SINGLE = /^\s*(build|test|review)\s+(T-\d{4,})\s*:/i;
const ROLES = new Set(['plan', 'check', 'context', 'run', 'build', 'test', 'review']);
const HAS_ROUND = new Set(['plan', 'check', 'context', 'run']);

export function loopRole(s) {
  const t = String(s ?? '');
  let m = ROUNDED.exec(t); if (m) return { role: m[1].toLowerCase(), ticket: m[2].toUpperCase(), round: Number(m[3]) };
  m = SINGLE.exec(t); return m ? { role: m[1].toLowerCase(), ticket: m[2].toUpperCase(), round: null } : null;
}

const BACK = new Set(['check>plan', 'check>context', 'run>plan']);
const DEFAULT_LABEL = { 'check>plan': 'revise', 'check>context': 'need-context', 'run>plan': 'red', 'run>review': 'green' };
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
const validStep = (s) => s && typeof s === 'object' && ROLES.has(s.from) && ROLES.has(s.to) && (s.round == null || Number.isInteger(s.round));

// agents: [{id, started, role, round}] of one ticket. Returns [{from, to, loop: forward|back|ready, label?, note?}].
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
    else if (a.role === 'build' || a.role === 'test') { const b = r.find((x) => x.role === 'run'); if (b) put(a, b); }
    else if (a.role === 'check') {
      const s = r.find((x) => ['plan', 'context', 'build', 'test'].includes(x.role)); if (!s) continue;
      if (s.role === 'plan' || s.role === 'context') { put(a, s, labelOf(a.role, s.role)); continue; }
      const stop = r.findIndex((x) => x.role === 'plan');
      for (const b of (stop < 0 ? r : r.slice(0, stop))) if (b.role === 'build' || b.role === 'test') put(a, b, 'ready');
    } else if (a.role === 'run') {
      const nr = r.findIndex((x) => x.role === 'run'); const until = nr < 0 ? r : r.slice(0, nr);
      const p = until.find((x) => x.role === 'plan'); const v = r.find((x) => x.role === 'review');
      if (p) put(a, p, 'red'); else if (nr >= 0) put(a, r[nr]); else if (v) put(a, v, 'green');
    }
  }
  // the ticket's own record: verdicts, notes and confidence, and any step the order did not show
  const byRound = (role, round) => list.filter((x) => x.role === role && x.round === round).at(-1) ?? null;
  const firstAfter = (a, role) => rest(a).find((x) => x.role === role) ?? null;
  const lastBefore = (b, role) => list.slice(0, at.get(b.id)).filter((x) => x.role === role).at(-1) ?? null;
  const last = (role) => list.filter((x) => x.role === role).at(-1) ?? null;
  const checkAtOrBelow = (round) => (Number.isInteger(round) ? list.filter((x) => x.role === 'check' && (x.round ?? 0) <= round).at(-1) ?? null : null);
  const repeat = new Map(); // same-card revise edges: count and notes
  for (const s of Array.isArray(steps) ? steps : []) {
    if (!validStep(s) || s.verdict === 'skipped') continue; // a recorded skip marks stages (chainStages), never an edge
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
  return [...edges.values()];
}

// ---- every chain node always drawn (owner 2026-12-05, T-0094) ----
// "show exactly each and every node of the process in the dev desk. Nothing should be skipped. Even there is nothing to
// show, accept it as it is." A step with no agent is a placeholder: pending (not reached yet) or skipped (a later step
// ran, the ticket is closed, or the ticket records the skip). Slots in order; build and test share one slot.
export const STAGE_MODEL = { plan: 'fable', check: 'fable', context: 'opus', build: 'opus', test: 'opus', run: 'sonnet', review: 'opus' };
const SLOTS = [['plan'], ['check'], ['context'], ['build', 'test'], ['run'], ['review']];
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

// agents: [{id, started, role, round}] of one ticket (as chainEdges); edges: what chainEdges gave.
// Returns { nodes: placeholders, edges: their edges (never one chainEdges gave), accepted: ids of checks accepted as is }.
export function chainStages(agents, edges = [], { ticket, closed = false, status = null, skips = null, steps = null, promptLoop = null,
  hasContextStep = false, config = {} } = {}) {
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
  const nodes = []; const state = new Map();
  slots.forEach((slot, i) => {
    const laterRan = slots.slice(i + 1).some((s) => s.some((r) => of(r).length));
    for (const role of slot) {
      if (of(role).length) continue;
      const rec = records.get(role);
      const st = rec || laterRan || isClosed ? 'skipped' : 'pending';
      const by = st === 'skipped' ? rec?.by ?? 'lead' : null;
      const stage = { state: st, ...(by ? { by } : {}), ...(st === 'skipped' && rec?.note ? { note: rec.note } : {}) };
      state.set(role, st);
      nodes.push({ id: id(role), kind: 'stage', ticket, loop: { role, round: CARD_ROLES.has(role) ? cardRound : null }, stage,
        label: st === 'pending' ? `${role}: pending` : `${role}: skipped by ${by}`, colour: modelColour(STAGE_MODEL[role], config), model: null, blocked: false });
    }
  });
  // edges between consecutive slots where either side is a placeholder
  const have = new Set(edges.map((e) => `${e.from}>${e.to}`)); const out = new Map();
  const add = (e) => { const k = `${e.from}>${e.to}`; if (!have.has(k)) out.set(k, e); };
  const readyStep = (role) => loop.find((s) => s.from === 'check' && s.to === role && s.verdict !== 'skipped') ?? null;
  const anyReady = loop.some((s) => s.from === 'check' && (s.to === 'build' || s.to === 'test') && s.verdict !== 'skipped');
  for (let i = 0; i + 1 < slots.length; i++) {
    const froms = slots[i].map((r) => ({ role: r, id: of(r).at(-1)?.id ?? id(r), ph: !of(r).length }));
    const tos = slots[i + 1].map((r) => ({ role: r, id: of(r)[0]?.id ?? id(r), ph: !of(r).length }));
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
