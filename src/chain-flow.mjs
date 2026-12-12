// Chain flows (T-0119): the two flows (medium, advanced), the model expected per role, the on-record log of switches.
// Pure maps and a small file-backed state; imports no other src file.
import { readFileSync, writeFileSync, renameSync, mkdirSync, statSync, appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const FLOWS = ['medium', 'advanced'];
export const ADVANCED = { plan: 'fable', check: 'fable', context: 'opus', build: 'opus', test: 'opus', review: 'opus', run: 'sonnet', final: 'opus', rework: 'opus' };
export const MEDIUM = { plan: 'opus', check: 'opus', context: 'sonnet', build: 'sonnet', test: 'sonnet', review: 'opus', run: 'haiku', final: 'opus', rework: 'sonnet' };
export const MEDIUM_EFFORT = { build: 'medium', rework: 'medium' };
// Δ 2026-12-13 (T-0121): steps before the nine-stage tables (kept apart so those tables stay as pinned)
export const PRE_STEPS = { rewrite: { model: 'opus', effort: 'medium' } };
export const isFlow = (w) => FLOWS.includes(w);

export function expectedModel(flow, role, round = 1) {
  if (role in PRE_STEPS) return PRE_STEPS[role].model;
  const map = flow === 'medium' ? MEDIUM : ADVANCED;
  if (!(role in map)) return null;
  if (role === 'plan' && (round == null || round <= 1)) return 'fable';
  return map[role];
}
export const expectedEffort = (flow, role) => PRE_STEPS[role]?.effort ?? (flow === 'medium' ? (MEDIUM_EFFORT[role] ?? null) : null);

export function stageModels(flow) {
  const out = { plan: 'fable', planLater: expectedModel(flow, 'plan', 2), rewrite: expectedModel(flow, 'rewrite') };
  for (const r of ['check', 'context', 'build', 'test', 'run', 'review', 'final', 'rework']) out[r] = expectedModel(flow, r, 1);
  return out;
}

export function readFlowWord(file) {
  let w = '';
  try { w = readFileSync(file, 'utf8').trim().toLowerCase(); } catch { /* missing: medium */ }
  return { flow: w === 'advanced' ? 'advanced' : 'medium', found: isFlow(w) };
}

const MODEL_WORD = /fable|opus|sonnet|haiku/;
export function modelMismatch({ flow, role, round = null, model, ticket = null }) {
  if (!isFlow(flow)) return null;
  const want = expectedModel(flow, role, round);
  if (!want || model == null || model === '') return null;
  const m = String(model).toLowerCase();
  if (m.includes(want)) return null;
  if (flow === 'advanced' && role === 'build' && /^T-0*(102|103)$/i.test(String(ticket ?? '')) && m.includes('sonnet')) return null;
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

export function openChainFlow({ file, logFile, outboxFile = null, inboxDir = null, pinned = null, before = 'advanced', now = Date.now, staleMs = 90000 }) {
  const pin = isFlow(pinned) ? pinned : null;
  const bef = isFlow(before) ? before : 'advanced';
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
  let seen = null; // the file word and mtime already logged, so a stale mtime is not logged on every call
  const reconcile = () => {
    const r = readFlowWord(file);
    let mt = null; try { mt = statSync(file).mtimeMs; } catch { /* missing */ }
    const log = load();
    const key = `${r.flow}@${mt}`;
    if ((!log.length || log[log.length - 1].flow !== r.flow) && key !== seen) { seen = key; append({ at: mt == null ? now() : Math.min(now(), mt), flow: r.flow, by: 'file' }); }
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
    let w = bef;
    for (const e of entries) { if (e.at <= ms) w = e.flow; else break; }
    return w;
  };
  const set = (flow, by) => {
    if (!isFlow(flow)) throw Object.assign(new Error('flow is medium or advanced'), { code: 'bad_query' });
    if (pin) throw Object.assign(new Error('the chain flow is set in config'), { code: 'flow_pinned' });
    reconcile();
    writeWhole(file, flow + '\n');
    if (outboxFile) writeWhole(outboxFile, flow + '\n');
    const log = load();
    if (!log.length || log[log.length - 1].flow !== flow) append({ at: now(), flow, by: String(by ?? 'owner').slice(0, 40) });
    return current();
  };
  const none = { flow: null, at: null, synced: false };
  const mac = () => {
    const fw = fileWord();
    if (!inboxDir) return none;
    try {
      const p = join(inboxDir, 'mac.json');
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
