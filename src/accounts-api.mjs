// The accounts routes that check who is live and restart sessions. Returns {status, body}, or null when the
// route is not one of these (server.mjs then carries on with its older accounts block).
import { DeskError } from './store.mjs';
import { FIX } from './accounts.mjs';

const ownerOnly = (isOwner) => { if (!isOwner) throw new DeskError('owner_only', 'only an owner manages accounts'); };
const noTmux = () => new DeskError('no_tmux', 'restarting sessions is off on this desk', FIX.no_tmux());
const BAD = 'force and dryRun are true or false; panes are tmux pane ids like %12';

function restartOptions(b) {
  const o = b !== null && typeof b === 'object' && !Array.isArray(b) ? b : {};
  const flag = (v) => { if (v !== undefined && typeof v !== 'boolean') throw new DeskError('bad_query', BAD); return v === true; };
  const force = flag(o.force); const dryRun = flag(o.dryRun);
  if (o.panes !== undefined && !(Array.isArray(o.panes) && o.panes.every((p) => typeof p === 'string' && /^%\d+$/.test(p)))) throw new DeskError('bad_query', BAD);
  return { force, dryRun, panes: o.panes ?? null };
}

export async function accountsRoute({ method, path, query, isOwner, accounts, restarter, readBody }) {
  if (method === 'GET' && path === '/api/accounts/live') {
    const live = await accounts.liveNow({ fresh: isOwner && query?.get('fresh') === '1' });
    return { status: 200, body: isOwner ? live : { ...live, email: null } };
  }
  const us = /^\/api\/accounts\/([A-Za-z0-9_-]+)\/use$/.exec(path);
  if (method === 'POST' && us) { ownerOnly(isOwner); return { status: 200, body: await accounts.useVerified(us[1]) }; }
  if (method === 'GET' && path === '/api/accounts/sessions') {
    ownerOnly(isOwner); if (!restarter) throw noTmux();
    return { status: 200, body: await restarter.scan() };
  }
  if (method === 'POST' && path === '/api/accounts/restart-sessions') {
    ownerOnly(isOwner); if (!restarter) throw noTmux();
    return { status: 200, body: await restarter.restart(restartOptions(await readBody())) };
  }
  return null;
}
