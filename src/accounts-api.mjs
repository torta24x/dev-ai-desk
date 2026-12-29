// The accounts routes that check who is live and restart sessions. Returns {status, body}, or null when the
// route is not one of these (server.mjs then carries on with its older accounts block).
import { cliOf } from './handover-cli.mjs';
import { DeskError } from './store.mjs';
import { FIX } from './accounts.mjs';
import { RUN_ID } from './handover-contract.mjs';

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

// Δ 2026-12-25 (T-0247): while a handover run is open, only that run may change who is live or restart sessions.
const refuseHeld = (run) => { if (run) throw new DeskError('handover_open', `an account handover is open${RUN_ID.test(run) ? ` (${run})` : ', but its run could not be read'}; nothing was changed`,
  `Look at the Handover tab at the local address of the desk, or type ${cliOf()} status in a shell. Finish or stop that run first.`); };

// held() -> the id of the open handover run, or null.
export async function accountsRoute({ method, path, query, isOwner, accounts, restarter, readBody, held = () => null }) {
  if (method === 'GET' && path === '/api/accounts/live') {
    const live = await accounts.liveNow({ fresh: isOwner && query?.get('fresh') === '1' });
    if (isOwner) return { status: 200, body: live };
    // Δ 2026-12-29 (T-0334): the hidden names are for an owner. For anybody else a live account outside the list is only that: unlisted.
    const { hidden, only } = live, seen = (n) => !only || only.includes(n);
    return { status: 200, body: { ...live, email: null, ...(hidden ? { hidden: [] } : {}), ...(seen(live.current) ? {} : { current: '' }), ...(live.verified && !seen(live.slot) ? { slot: null, unlisted: true } : {}) } };
  }
  const us = /^\/api\/accounts\/([A-Za-z0-9_-]+)\/use$/.exec(path);
  if (method === 'POST' && us) {
    const guard = () => refuseHeld(held()); ownerOnly(isOwner); guard(); // asked again under the lock: a run may open while this waits
    return { status: 200, body: await accounts.useVerified(us[1], { guard, listed: true }) };
  }
  // A sign-in again to the live account waits; one to the other account is what the run may be asking for.
  const code = /^\/api\/accounts\/login\/([0-9a-f-]{36})\/code$/.exec(path);
  if (method === 'POST' && code) {
    const guard = () => { const run = held(); if (run && accounts.loginIsLive(code[1])) refuseHeld(run); }; ownerOnly(isOwner); guard();
    const b = await readBody(); return { status: 200, body: await accounts.finishLogin(code[1], b.code, { guard, replace: b.replace === true, useNow: b.useNow === true, canUse: () => !held() }) };
  }
  if (method === 'GET' && path === '/api/accounts/sessions') {
    ownerOnly(isOwner); if (!restarter) throw noTmux();
    return { status: 200, body: await restarter.scan() };
  }
  if (method === 'POST' && path === '/api/accounts/restart-sessions') {
    ownerOnly(isOwner); refuseHeld(held()); if (!restarter) throw noTmux();
    return { status: 200, body: await restarter.restart(restartOptions(await readBody())) };
  }
  return null;
}
