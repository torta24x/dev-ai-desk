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
  for (const s of Array.isArray(steps) ? steps : []) {
    if (!validStep(s)) continue;
    let a = HAS_ROUND.has(s.from) ? byRound(s.from, s.round) : null; let b = null;
    if (HAS_ROUND.has(s.to) && (s.to !== 'plan' || Number.isInteger(s.toRound))) b = byRound(s.to, s.toRound ?? s.round);
    else b = a ? firstAfter(a, s.to) : last(s.to);
    if (!a && b && !HAS_ROUND.has(s.from)) a = lastBefore(b, s.from);
    if (!a || !b || a === b) continue;
    put(a, b, labelOf(s.from, s.to, typeof s.verdict === 'string' ? s.verdict.slice(0, 40) : '', confidenceOf(s)), s.note);
  }
  return [...edges.values()];
}
