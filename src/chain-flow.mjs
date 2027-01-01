// Chain flows (T-0119): the flows (medium, advanced levels 1 to 3; fable only in history), the model expected per role, the on-record log of switches.
// File-backed state here; the pure maps come from public/chainflow.js.
import { readFileSync, writeFileSync, renameSync, mkdirSync, statSync, appendFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';

// Δ 2026-12-15 (T-0126): the pure tables and model functions live in public/chainflow.js (one source); re-exported here
// Δ 2026-12-22 (T-0206): SET_FLOWS, canSetFlow and ADVANCED2 join the re-export; the timer hours are gone
import { FLOWS, SET_FLOWS, ADVANCED, ADVANCED2, MEDIUM, FABLE, FABLE_PRE_STEPS, MEDIUM_EFFORT, PRE_STEPS, isFlow, canSetFlow, expectedModel, expectedEffort, stageModels, allStageModels, AGENT_LETTERS, letterOf, agentWho } from '../public/chainflow.js';
export { FLOWS, SET_FLOWS, ADVANCED, ADVANCED2, MEDIUM, FABLE, FABLE_PRE_STEPS, MEDIUM_EFFORT, PRE_STEPS, isFlow, canSetFlow, expectedModel, expectedEffort, stageModels, allStageModels, AGENT_LETTERS, letterOf, agentWho };
// Δ 2026-12-22 (T-0206): the retired timed word, and the word a leftover of it becomes (never medium)
const TIMED = 'fable', AFTER_TIMED = 'advanced';

export function readFlowWord(file) {
  let w = '';
  try { w = readFileSync(file, 'utf8').trim().toLowerCase(); } catch { /* missing: medium */ }
  return isFlow(w) ? { flow: w, found: true } : { flow: 'medium', found: false }; // Δ 2026-12-22 (T-0206): fable is still read here, reconcile turns it into advanced
}

const MODEL_WORD = /fable|opus|sonnet|haiku/;
const FORMER = { test: 'opus', run: 'sonnet' }; // Δ 2026-12-29 (T-0390): the models of before still pass at L1 and L2, as in the guard
export function modelMismatch({ flow, role, round = null, model, ticket = null }) {
  if (!isFlow(flow)) return null;
  const want = expectedModel(flow, role, round);
  if (!want || model == null || model === '') return null;
  const m = String(model).toLowerCase();
  if (m.includes(want)) return null;
  if ((flow === 'advanced' || flow === 'advanced2') && role === 'build' && /^T-0*(102|103)$/i.test(String(ticket ?? '')) && m.includes('sonnet')) return null;
  if ((flow === 'advanced' || flow === 'advanced2') && FORMER[role] && m.includes(FORMER[role])) return null;
  return { expected: want, got: MODEL_WORD.exec(m)?.[0] ?? String(model).slice(0, 40) };
}

const timeOf = (v) => (typeof v === 'number' ? v : Date.parse(String(v ?? '')));
export function ticketFlow({ fieldFlow = null, agents = [], createdAt = null, flowAt, now = Date.now() }) {
  if (isFlow(fieldFlow)) return fieldFlow;
  const earliest = (list) => list.map((a) => timeOf(a.started)).filter(Number.isFinite).sort((x, y) => x - y)[0];
  const p = earliest(agents.filter((a) => a.role === 'plan' && (a.round == null || a.round <= 1)));
  if (p !== undefined) return flowAt(p);
  const any = earliest(agents);
  if (any !== undefined) return flowAt(any);
  const c = timeOf(createdAt);
  if (Number.isFinite(c)) return flowAt(c);
  return flowAt(now);
}

// Δ 2026-12-22 (T-0206): untilFile (<chain-flow>-until) is a leftover of the fable timer: it is only ever removed
export function openChainFlow({ file, untilFile = file + '-until', logFile, outboxFile = null, inboxDir = null, other = null, pinned = null, before = 'advanced', now = Date.now, staleMs = 90000 }) {
  const pin = canSetFlow(pinned) ? pinned : null;
  const bef = canSetFlow(before) ? before : 'advanced';
  let entries = null;
  const writeWhole = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path + '.part', text); renameSync(path + '.part', path); };
  const load = () => {
    if (entries) return entries;
    entries = [];
    let text = '';
    try { text = readFileSync(logFile, 'utf8'); } catch { /* none yet */ }
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      try { const e = JSON.parse(line); if (Number.isFinite(e?.at) && isFlow(e?.flow)) entries.push(e); } catch { /* bad line skipped */ }
    }
    entries.sort((a, b) => a.at - b.at);
    return entries;
  };
  const append = (e) => { load(); mkdirSync(dirname(logFile), { recursive: true }); appendFileSync(logFile, JSON.stringify(e) + '\n'); entries.push(e); entries.sort((a, b) => a.at - b.at); };
  const dropUntil = () => rmSync(untilFile, { force: true });
  const lastFlow = () => { const l = load(); return l.length ? l[l.length - 1].flow : null; };
  const mtimeOf = () => { try { return statSync(file).mtimeMs; } catch { return null; } };
  let seen = null; // the file word and mtime already logged, so a stale mtime is not logged on every call
  // Δ 2026-12-22 (T-0206): a leftover fable word (any until) becomes advanced, logged once; an until file never stays.
  const reconcile = () => {
    let r = readFlowWord(file);
    if (r.flow === TIMED) {
      writeWhole(file, AFTER_TIMED + '\n');
      if (lastFlow() !== AFTER_TIMED) append({ at: now(), flow: AFTER_TIMED, by: 'fable retired' });
      r = { flow: AFTER_TIMED, found: true };
    }
    dropUntil();
    const mt = mtimeOf();
    const key = `${r.flow}@${mt}`;
    if (lastFlow() !== r.flow && key !== seen) { seen = key; append({ at: mt == null ? now() : Math.min(now(), mt), flow: r.flow, by: 'file' }); }
    if (outboxFile && r.found) {
      let o = null; try { o = readFileSync(outboxFile, 'utf8').trim(); } catch { /* none */ }
      if (o !== r.flow) writeWhole(outboxFile, r.flow + '\n');
    }
    return r;
  };
  const fileWord = () => { reconcile(); return readFlowWord(file).flow; };
  const current = () => {
    const r = reconcile();
    if (pin) return { flow: pin, source: 'config', since: null };
    return { flow: r.flow, source: r.found ? 'file' : 'default', since: entries.length ? entries[entries.length - 1].at : null };
  };
  const flowAt = (ms) => {
    const r = reconcile();
    if (pin) return pin;
    if (!Number.isFinite(ms)) return r.flow;
    let last = null;
    for (const e of entries) { if (e.at <= ms) last = e; else break; }
    if (!last) return bef;
    if (last.flow === TIMED && Number.isFinite(last.until) && last.until * 1000 <= ms) return AFTER_TIMED; // Δ 2026-12-21 (T-0172): a fable stretch ends at its until
    return last.flow;
  };
  // Δ 2026-12-22 (T-0206): only a SET_FLOWS word, no hours; order: word file, until file away, outbox, log.
  const set = (flow, by) => {
    if (!canSetFlow(flow)) throw Object.assign(new Error(`flow is ${SET_FLOWS.join(', ')}`), { code: 'bad_query' });
    if (pin) throw Object.assign(new Error('the chain flow is set in config'), { code: 'flow_pinned' });
    reconcile();
    writeWhole(file, flow + '\n');
    dropUntil();
    if (outboxFile) writeWhole(outboxFile, flow + '\n');
    if (lastFlow() !== flow) append({ at: now(), flow, by: String(by ?? 'owner').slice(0, 40) });
    return current();
  };
  const none = { flow: null, at: null, synced: false };
  // `mac` is the name of the answer key since T-0119; the machine is `other`: the first one of flow.machines (T-0425), or none.
  const mac = () => {
    const fw = fileWord();
    if (!inboxDir || !other) return none;
    try {
      const p = join(inboxDir, `${other}.json`);
      const j = JSON.parse(readFileSync(p, 'utf8'));
      const at = statSync(p).mtimeMs;
      const flow = isFlow(j?.chainFlow) ? j.chainFlow : null;
      const stale = now() - at > staleMs; // Δ 2026-12-13 (T-0122 R3): one clock with the System tab
      return { flow, at, synced: flow !== null && flow === fw && !stale, stale };
    } catch { return none; }
  };
  const log = () => [...load()];
  return { current, flowAt, set, mac, log, fileWord };
}
