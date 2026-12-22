// Chain flows (T-0119): the flows (medium, advanced, and fable since T-0172, timed), the model expected per role, the on-record log of switches.
// File-backed state here; the pure maps come from public/chainflow.js.
import { readFileSync, writeFileSync, renameSync, mkdirSync, statSync, appendFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';

// Δ 2026-12-15 (T-0126): the pure tables and model functions live in public/chainflow.js (one source); re-exported here
// Δ 2026-12-21 (T-0172): FABLE, FABLE_PRE_STEPS, FABLE_HOURS, allStageModels join the re-export (the timed fable flow)
import { FLOWS, ADVANCED, MEDIUM, FABLE, FABLE_PRE_STEPS, FABLE_HOURS, MEDIUM_EFFORT, PRE_STEPS, isFlow, expectedModel, expectedEffort, stageModels, allStageModels } from '../public/chainflow.js';
export { FLOWS, ADVANCED, MEDIUM, FABLE, FABLE_PRE_STEPS, FABLE_HOURS, MEDIUM_EFFORT, PRE_STEPS, isFlow, expectedModel, expectedEffort, stageModels, allStageModels };
// the timed word and the word it falls back to when its time is up (owner 12-21: "after 6 hours, we will go back to advanced mode")
const TIMED = 'fable', AFTER_TIMED = 'advanced';
const untimed = (f) => isFlow(f) && f !== TIMED;

export function readFlowWord(file) {
  let w = '';
  try { w = readFileSync(file, 'utf8').trim().toLowerCase(); } catch { /* missing: medium */ }
  return { flow: w === 'advanced' || w === TIMED ? w : 'medium', found: isFlow(w) }; // Δ 2026-12-21 (T-0172): fable is a word too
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

// Δ 2026-12-21 (T-0172): untilFile holds the fable end in epoch SECONDS (the guard reads <chain-flow>-until); a timed flow has no pin
export function openChainFlow({ file, untilFile = file + '-until', logFile, outboxFile = null, inboxDir = null, pinned = null, before = 'advanced', now = Date.now, staleMs = 90000 }) {
  const pin = untimed(pinned) ? pinned : null;
  const bef = untimed(before) ? before : 'advanced';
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
  const readUntil = () => { try { const t = readFileSync(untilFile, 'utf8').trim(); return /^\d+$/.test(t) ? Number(t) : null; } catch { return null; } };
  const dropUntil = () => rmSync(untilFile, { force: true });
  const lastFlow = () => { const l = load(); return l.length ? l[l.length - 1].flow : null; };
  const mtimeOf = () => { try { return statSync(file).mtimeMs; } catch { return null; } };
  let seen = null; // the file word and mtime already logged, so a stale mtime is not logged on every call
  // Δ 2026-12-21 (T-0172): a fable word needs a future until; past, missing or bad = advanced written back, logged by "timer".
  // A non-fable word deletes only a past until (a hand switch writes the until first, then the word).
  const reconcile = () => {
    let r = readFlowWord(file);
    let mt = mtimeOf();
    load();
    let until = null;
    if (r.flow === TIMED) {
      until = readUntil();
      if (until == null || now() >= until * 1000) {
        if (until != null && mt != null && mt < until * 1000 && lastFlow() !== TIMED) append({ at: Math.min(now(), mt), flow: TIMED, by: 'file', until });
        writeWhole(file, AFTER_TIMED + '\n'); dropUntil();
        if (lastFlow() !== AFTER_TIMED) append({ at: until != null ? until * 1000 : now(), flow: AFTER_TIMED, by: 'timer' });
        mt = mtimeOf(); seen = `${AFTER_TIMED}@${mt}`;
        r = { flow: AFTER_TIMED, found: true }; until = null;
      }
    } else { const u = readUntil(); if (u != null && now() >= u * 1000) dropUntil(); }
    const key = `${r.flow}@${mt}`;
    if (lastFlow() !== r.flow && key !== seen) { seen = key; append({ at: mt == null ? now() : Math.min(now(), mt), flow: r.flow, by: 'file', ...(until != null ? { until } : {}) }); }
    if (outboxFile && r.found) {
      const want = until != null ? `${TIMED} ${until}` : r.flow; // the outbox carries the end with the word: one line "fable <until>"
      let o = null; try { o = readFileSync(outboxFile, 'utf8').trim(); } catch { /* none */ }
      if (o !== want) writeWhole(outboxFile, want + '\n');
    }
    return { ...r, until };
  };
  const fileWord = () => { reconcile(); return readFlowWord(file).flow; };
  const current = () => {
    const r = reconcile();
    if (pin) return { flow: pin, source: 'config', since: null };
    const c = { flow: r.flow, source: r.found ? 'file' : 'default', since: entries.length ? entries[entries.length - 1].at : null };
    return r.until == null ? c : { ...c, until: r.until, leftMs: Math.max(0, Math.round(r.until * 1000 - now())) }; // Δ 2026-12-21 (T-0172): until + leftMs only while fable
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
  // Δ 2026-12-21 (T-0172): set('fable', by, { hours }) with hours in FABLE_HOURS; order: until file, word file, outbox, log.
  // A fable restart appends a line; medium or advanced deletes the until file.
  const set = (flow, by, { hours } = {}) => {
    if (!isFlow(flow)) throw Object.assign(new Error(`flow is ${FLOWS.join(', ')}`), { code: 'bad_query' });
    if (pin) throw Object.assign(new Error('the chain flow is set in config'), { code: 'flow_pinned' });
    let until = null;
    if (flow === TIMED) {
      if (!Number.isFinite(hours) || hours < FABLE_HOURS.min || hours > FABLE_HOURS.max) {
        throw Object.assign(new Error(`hours is a number from ${FABLE_HOURS.min} to ${FABLE_HOURS.max}`), { code: 'bad_query' });
      }
      until = Math.floor(now() / 1000 + hours * 3600);
    }
    reconcile();
    if (until != null) writeWhole(untilFile, `${until}\n`);
    writeWhole(file, flow + '\n');
    if (until == null) dropUntil();
    if (outboxFile) writeWhole(outboxFile, (until != null ? `${TIMED} ${until}` : flow) + '\n');
    if (until != null || lastFlow() !== flow) append({ at: now(), flow, by: String(by ?? 'owner').slice(0, 40), ...(until != null ? { until } : {}) });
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
