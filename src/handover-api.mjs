// The account handover on the server (T-0247): what the page may ask. Local listener and owners only: server.mjs answers 404
// anywhere else. A dry run needs an owner's name only: it sends, stops, starts and switches nothing. Every order of a real run needs
// that owner's desk passcode too (src/handover-door.mjs), because the local listener believes the name in a header.
// Δ 2026-12-25 (T-0247): the orders of a real run. The passcode goes to the gate and nowhere else.
// Δ 2026-12-24 (T-0247): new file. Every rule lives in handover.mjs. Here: the door, and what may leave. Only the keys of the
// contract go out, and each text goes through a mask of known token shapes and e-mail addresses. That mask is narrow on purpose:
// a wider one would eat a session id or a path, and the steps by hand would no longer work.
import { ROUTES, RUN_ID, SESSION_ACTIONS, mask, refuse } from './handover-contract.mjs';
import { DeskError } from './store.mjs';

const hide = (v) => (typeof v === 'string' ? mask(v) : v);
// shape: true = a plain value or a list of them; [shape] = a list; { key: shape } = an object with these keys and no other.
// WORDS = a map of names to words: only its texts go out.
const WORDS = Symbol('words');
function only(v, shape) {
  if (v === null || v === undefined) return v ?? null;
  if (shape === true) return Array.isArray(v) ? v.filter((x) => typeof x !== 'object').map(hide) : typeof v === 'object' ? null : hide(v);
  if (shape === WORDS) return typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'string').map(([k, x]) => [hide(k), hide(x)])) : {};
  if (Array.isArray(shape)) return Array.isArray(v) ? v.map((x) => only(x, shape[0])) : [];
  return Object.fromEntries(Object.entries(shape).filter(([k]) => v[k] !== undefined).map(([k, s]) => [k, only(v[k], s)]));
}
const keys = (words, more = {}) => ({ ...Object.fromEntries(words.split(' ').map((k) => [k, true])), ...more });
const HOLDER = keys('pid session detached');
const RUN = keys('id kind from to flowBefore flowAfter startedBy door state result wait failed backOf dir contract engineSha createdAt beatAt closedAt', { counts: keys('sessions agents others strays typers') });
const SESSION = keys('name pane panePid claudePid procStart sessionId why cwd args argsHidden model branch sha ticket status dialog workflows statusFile',
  { children: [keys('pid comm ticks detached')], agents: [keys('id description running')], crons: [keys('id when durable')], transcript: keys('path bytes'), worksIn: keys('dir branch') });
const SNAPSHOT = keys('at load notLooked', { others: [keys('name command')], strays: [keys('pid parent session stopped')], typers: [keys('where line what kind held')],
  proof: { held: true, holder: HOLDER, waiting: [HOLDER] }, pushes: [keys('pid session')], versions: keys('tmux claude clients') });
const VIEW = { run: RUN, cli: true, phases: [keys('n name label state')], alive: true, sessions: [SESSION], snapshot: SNAPSHOT, checks: [keys('code level words fix about')], steps: [keys('seq phase session step what code at')],
  options: keys('fromAtLimit parkLast ending actualFrom actualTo asLive liveAt startedAgain', { notBack: [keys('name lines unsure')], endLive: keys('slot verified code'), names: WORDS }), waiting: keys('code level words fix names owner at'), step: keys('title lines'), actions: true,
  progress: [keys('name state code words fix packet parkedAt startedAt marker prefix actions')] };
const out = (v) => (v?.card === undefined ? v : { ...v, step: v.card }); // the engine's card is the owner's next step; `card` is the text of CARD.txt
// The orders of a run that is there: the last word of the address -> the call. Only the named fields of the body go on.
const ORDERS = {
  continue: (h, id, b, by) => h.continue(id, { ...by, asLive: b.asLive === true }),
  abort: (h, id, b, by) => h.abort(id, by),
  'accept-all': (h, id, b, by) => h.acceptAll(id, by),
  close: (h, id, b, by) => h.close(id, by),
  'back-out': (h, id, b, by) => h.backOut(id, by),
  back: (h, id, b, by) => h.back(id, { ...by, fromAtLimit: b.fromAtLimit === true }),
  session: (h, id, b, by) => {
    const wrong = [[typeof b.name === 'string' && b.name.length <= 200 && b.name, 'the session'], [SESSION_ACTIONS.includes(b.action), 'the action']].filter(([ok]) => !ok).map(([, n]) => n);
    if (wrong.length) throw refuse('bad_request', { names: wrong }); return h.session(id, { name: b.name, action: b.action, ...by });
  },
};
const ORDER = new RegExp(`^${ROUTES.list}/(H-[0-9a-f-]+)/(${Object.keys(ORDERS).join('|')})$`);
const texts = (v) => Array.isArray(v) && v.length <= 100 && v.every((x) => typeof x === 'string' && x.length <= 200);
const LIST = { runs: [RUN], last: VIEW, card: true, choices: keys('slots live flow flows'), real: true };

const going = new WeakMap(); // engine -> runs that carry out an order now: a second press is refused, not queued
async function oneAtATime(handover, id, fn) {
  const busy = going.get(handover) ?? going.set(handover, new Set()).get(handover); if (busy.has(id)) throw refuse('engine_works');
  busy.add(id); try { return await fn(); } finally { busy.delete(id); }
}

async function start({ b, who, handover }) {
  const wrong = [[b.parkLast === undefined || b.parkLast === null || texts(b.parkLast), 'park last'], [b.words === undefined || b.words === null || (typeof b.words === 'string' && b.words.length <= 4000), 'your words']].filter(([ok]) => !ok).map(([, n]) => n);
  if (wrong.length) throw refuse('bad_request', { names: wrong });
  const run = handover.begin({ from: b.from, to: b.to, flowAfter: b.flowAfter, startedBy: who, door: 'page', dryRun: false, fromAtLimit: b.fromAtLimit === true, ...(b.parkLast ? { parkLast: b.parkLast } : {}), ...(b.words ? { words: b.words } : {}) });
  return handover.launch(run.id);
}

async function answer({ method, path, who, headers, sameOrigin, handover, door, readBody }) {
  if (method === 'GET' && path === ROUTES.list) {
    const runs = handover.history(), open = runs.find((r) => r.kind === 'real' && !r.closedAt)?.id ?? null; // a dry run never hides the run that is open
    const choices = await handover.choices().catch(() => null); // the accounts could not be read: the last run is still shown
    return { status: 200, body: only({ runs, last: out(handover.view(open)), card: handover.card(open), choices, real: handover.real === true }, LIST) };
  }
  const order = method === 'POST' ? ORDER.exec(path) : null;
  if (order || (method === 'POST' && path === ROUTES.start)) {
    if (!sameOrigin(headers)) throw new DeskError('bad_origin', 'refused');
    if (order && !RUN_ID.test(order[1])) throw new DeskError('not_found', 'no such route');
    const got = await readBody(); const b = got !== null && typeof got === 'object' && !Array.isArray(got) ? got : {};
    if (!door) throw new DeskError('bad_passcode', 'passcodes are not set up on this desk', 'in the folder of the running desk: node src/passcode.mjs <name>, then restart the desk');
    door.pass(who, b.passcode); // the gate comes before every look at the run
    const run = order ? await oneAtATime(handover, order[1], () => ORDERS[order[2]](handover, order[1], b, { by: who, door: 'page' })) : await start({ b, who, handover });
    return { status: 202, body: only(run, RUN) };
  }
  if (method === 'POST' && path === ROUTES.dryRun) {
    if (!sameOrigin(headers)) throw new DeskError('bad_origin', 'refused');
    const b = await readBody(); const last = handover.view(); // no wait between this look and begin(): two presses make one run
    if (last?.alive && last.run.kind === 'dry' && !last.run.closedAt) throw refuse('run_open', { run: last.run.id });
    const run = handover.begin({ from: b?.from, to: b?.to, flowAfter: b?.flowAfter, startedBy: who, door: 'page', dryRun: true });
    return { status: 202, body: only(await handover.launch(run.id), RUN) };
  }
  const id = path.startsWith(`${ROUTES.list}/`) ? path.slice(ROUTES.list.length + 1) : '';
  if (method !== 'GET' || !RUN_ID.test(id)) throw new DeskError('not_found', 'no such route');
  const view = handover.view(id); if (!view) throw refuse('no_run');
  return { status: 200, body: only({ ...out(view), card: handover.card(id) }, { ...VIEW, card: true }) };
}

// -> { status, body }, or a DeskError that server.mjs turns into its status. Any other fault is a plain 500 there.
export async function handoverRoute({ isOwner = false, ...rest }) {
  if (isOwner !== true) throw new DeskError('owner_only', 'only an owner sees the handover');
  try { return await answer(rest); } catch (e) { throw e instanceof DeskError ? new DeskError(e.code, hide(e.message), hide(e.reason)) : e; }
}
