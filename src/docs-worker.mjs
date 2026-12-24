// The worker thread of the Docs tab (T-0241): every directory walk, file read, real-path test and mask runs here.
// Δ 2026-12-24 (T-0241): new file. In: { type: 'scan', seq, inForce } and { type: 'file', seq, id }.
// Out: { type: 'result', seq, stamp, count, partial, ms, mapText, flowsText } | { type: 'error', seq, message } (a code)
//      { type: 'file', seq, text } (text null = no such file, whatever the reason: the thread never says why).
// The answers are finished JSON strings. The id map stays here: a path never leaves this thread.
import { parentPort, workerData } from 'node:worker_threads';
import { FLOWS, FLOW_LABELS, SET_FLOWS } from '../public/chainflow.js';
import { allStageModels, expectedEffort } from './chain-flow.mjs';
import { CHAIN_EDGES, kindOf } from './flow-chain.mjs';
import { codeOf } from './docs-reader.mjs';
import { readFlows } from './docs-flows.mjs';
import { maskDoc, readDoc, scanDocs } from './docs-scan.mjs';

const { docs, home } = workerData, { homes, flows, maxFileBytes, maxFiles, skipFolders, skipFiles } = docs;
const limits = { maxFileBytes, maxFiles, skipFolders, skipFiles }, cache = new Map();
const MAX_SOURCE = 524_288; // characters of a flow source; the real ones are far under it
const masks = new Map(); // key -> { rev, text }: a source is masked again only when it changed
let ids = new Map();

// sources = what the scan read: { [key]: { id, name, read, lines, text } | null }
function flowsText(sources, inForce) {
  try {
    // Masked before it is read, so no part of the model can hold a private word. null = not configured; text null = there, but could not be read, or over the limit.
    const masked = (key) => {
      const s = sources[key]; if (!s) return null; if (s.text === null || s.text.length > MAX_SOURCE) { masks.delete(key); return { ...s, text: null }; }
      let m = masks.get(key); if (m?.rev !== s.rev) masks.set(key, m = { rev: s.rev, text: maskDoc(s.text, { home }) });
      return { ...s, text: m.text };
    };
    const skill = masked('skill'), guard = masked('guard'), rules = masked('rules');
    return JSON.stringify(readFlows({ skill, guard, rules, flows: FLOWS, setFlows: SET_FLOWS, labels: FLOW_LABELS, stageModels: allStageModels(), effortOf: expectedEffort, edges: CHAIN_EDGES, kindOf, inForce }));
  } catch (e) { return JSON.stringify({ on: true, at: Date.now(), failed: codeOf(e) }); } // the map still answers
}

parentPort.on('message', (m) => {
  if (m?.type === 'file') {
    let text = null; try { const e = ids.get(m.id); if (e) text = readDoc(e, { maxFileBytes, home }) ?? null; } catch { /* gone, a link now, not a plain file, not to be read */ }
    return parentPort.postMessage({ type: 'file', seq: m.seq, text });
  }
  if (m?.type !== 'scan') return;
  try {
    const t0 = performance.now(), r = scanDocs({ homes, limits, home, cache, flows }); ids = r.ids;
    parentPort.postMessage({ type: 'result', seq: m.seq, stamp: r.stamp, count: r.count, partial: r.partial, mapText: r.mapText, flowsText: flowsText(r.sources, m.inForce ?? null), ms: Math.round(performance.now() - t0) });
  } catch (e) { parentPort.postMessage({ type: 'error', seq: m.seq, message: codeOf(e) }); }
});
