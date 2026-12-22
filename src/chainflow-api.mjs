// The chain flow switch API (T-0119): GET /api/chainflow for any board user, POST for an owner. Rules live in chain-flow.mjs.
import { join } from 'node:path';
import { DeskError } from './store.mjs';
import { openChainFlow, isFlow, allStageModels, FABLE_HOURS } from './chain-flow.mjs';

export function chainFlowRoute({ method, path, who, owners = [], body = null, chainFlow = null }) {
  if (!chainFlow) throw new DeskError('not_found', 'no chain flow on this board');
  if (path !== '/api/chainflow') throw new DeskError('not_found', 'no such route');
  const view = () => { const c = chainFlow.current(); const pinned = c.source === 'config';
    return { ...c, until: c.until ?? null, leftMs: c.leftMs ?? null, hours: { ...FABLE_HOURS }, pinned, canSwitch: owners.includes(who) && !pinned, mac: chainFlow.mac(),
    models: allStageModels() }; }; // Δ 2026-12-13 (T-0122): the model maps for the flow chip. Δ 2026-12-21 (T-0172): + fable, until, leftMs, hours (C1)
  if (method === 'GET') return view();
  if (method === 'POST') {
    if (!owners.includes(who)) throw new DeskError('owner_only', 'only an owner switches the chain flow');
    try { chainFlow.set(body?.flow, who, { hours: body?.hours }); } catch (e) { if (e.code === 'bad_query' || e.code === 'flow_pinned') throw new DeskError(e.code, e.message); throw e; }
    return view();
  }
  throw new DeskError('not_found', 'no such route');
}

export function openDeskChainFlow({ config = {}, home, dataDir, inboxDir }) {
  return openChainFlow({
    file: config.chainFlowFile ?? join(home, '.claude', 'hooks', 'chain-flow'),
    logFile: join(dataDir, 'chain-flow-log.jsonl'),
    outboxFile: join(inboxDir, 'chain-flow'),
    inboxDir,
    staleMs: Number(config.system?.staleMs) > 0 ? Number(config.system.staleMs) : 90000, // Δ 2026-12-13 (T-0122 R3): same clock as /api/system
    pinned: isFlow(config.chainFlow) ? config.chainFlow : null, // a pinned fable is ignored by openChainFlow (T-0172)
    before: config.flow?.chainFlowBefore ?? 'advanced' });
}
