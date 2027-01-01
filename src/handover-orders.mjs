// Account handover (T-0247): what the owner may ask of a real run, and what he is shown of it. The doors (page and shell) check who
// asks and his passcode; here is only what is possible now. An order is written down, so it is not lost when the engine is down.
import { cliOf } from './handover-cli.mjs';
import { ACTIONS, CONTRACT, SESSION_ACTIONS, STEPS, refuse } from './handover-contract.mjs';

const LIVE = ['PARKED', 'FROM_SAVED', 'READY', 'TO_DEAD', 'SWITCHING', 'SWITCHED', 'SWITCH_FAILED', 'RESUMING', 'VERIFYING'];
const BACK = ['RESUMING', 'VERIFYING'], NO_ANSWER = ['marker_missing', 'message_arrived'];

// The newest journal line of each step of each session.
const newest = (steps) => { const m = new Map(); for (const l of steps) m.set(`${l.step}|${l.session ?? ''}`, l); return (step, session = null) => m.get(`${step}|${session ?? ''}`) ?? null; };

// row, f = the facts of the run, steps = its journal, works = an engine works on it now, last = it is the newest real run.
export function actionsOf({ row, f, steps, works, last, accept = 0, down = false }) { // accept = how many sessions can be taken as they are ; down = one was tried and is not up
  if (row.kind !== 'real') return [];
  if (row.closedAt) return row.state === 'CLOSED' && last && row.flowBefore ? ['back'] : [];
  if (row.contract !== CONTRACT) return works ? [] : ['close']; // this engine cannot go on with it
  const exits = steps.some((l) => l.step === STEPS.EXIT), starts = new Set(steps.filter((l) => l.step === STEPS.START).map((l) => l.session)).size, out = [];
  const still = Boolean(f.stopped) || !works;
  if (still) out.push('continue'); if (f.stopped && (f.ending === 'back_out' || (LIVE.includes(row.state) && !f.ending))) out.push('continue_as_live');
  if (accept > 1) out.push('accept_all');
  if (!f.ending && !exits) out.push('abort');
  if (!f.ending && exits && starts <= 1) out.push('back_out'); // more than one is up under the new account: finish, then hand back
  if (f.stopped && !works && down && BACK.includes(row.state) && f.ending !== 'abort' && !out.includes('back_out')) out.push('close'); // one can never start: the run ends by his order and names it
  return ACTIONS.filter((a) => out.includes(a));
}

export function progressOf({ row, f, steps, sessions, own, up: lives = () => true }) { // up(s) = its Claude runs now
  const last = newest(steps), at = (l) => (l?.what === 'done' ? l.at : null);
  return sessions.map((s) => {
    const x = own(s.name), told = last(STEPS.PAUSE, s.name), exit = last(STEPS.EXIT, s.name), up = last(STEPS.START, s.name), again = (l) => l && l.what !== 'done' && !['queued', 'again'].includes(l.code);
    const state = f.ending === 'abort' && at(last(STEPS.CANCEL, s.name)) ? 'cancelled' : x.accepted ? 'accepted' : x.marker && x.prefix ? 'back' : at(up) ? 'started' : at(exit) ? 'parked' : at(last(STEPS.CANCEL, s.name)) ? 'cancelled' : x.packet ? 'ready' : told && told.code !== 'queued' ? 'told' : 'waits';
    // While an abort runs there is nothing to say about one session; going back out it is the same as coming back.
    const sent = (step) => last(step, s.name)?.what === 'done', back = BACK.includes(row.state) && f.ending !== 'abort', pausing = row.state === 'PAUSING' && !x.packet && !f.ending;
    const MAY = { snapshot_only: pausing, accept: back && !x.accepted && Boolean(x.code) && !row.closedAt && lives(s),
      send_again: (pausing && (again(last(STEPS.REWRITE, s.name)) || again(told) || (sent(STEPS.PAUSE) && f.stopped && x.code === 'packet_missing'))) || (back && !x.accepted && !x.marker && (again(last(STEPS.PROMPT, s.name)) || (sent(STEPS.PROMPT) && NO_ANSWER.includes(x.code)))) };
    const actions = row.closedAt || f.ending === 'abort' ? [] : SESSION_ACTIONS.filter((a) => MAY[a]);
    return { name: s.name, state, code: x.code ?? null, words: null, fix: null, packet: x.packet ?? null, parkedAt: at(exit), startedAt: at(up), marker: x.marker ?? null, prefix: x.prefix ?? null, actions };
  });
}

const signIn = (to, cli) => [`1. On the Accounts page press Add account and type the name ${to}. Leave Use now unticked: the run does the switch.`, `2. Open the link in a browser where ${to} is the signed-in Claude account. Check the name at the top right first: a name saved without its account id takes whichever account signs in.`,
  '3. Paste the code and press Save account.', `If it says that the browser was at another account, sign in there to ${to} and begin again. Use "Replace what is saved as ${to}" only when that other account is the right one for this name.`, `4. Wait until the page shows ${to}. Then press Continue, or run: ${cli} continue`];
const byHand = (cli) => ['1. In any shell of this machine type: claude /login', '2. Sign in to an account that works.', '3. Type /usage: it shows the limits when this account works. Then type /exit. No Claude may run when you go on.', `4. Run: ${cli} continue --as-live`,
  'Every conversation is on this disk and belongs to no account: one sign-in that works brings all of them back.'];
// The next step of the owner, in the same words on the page, in the shell and in CARD.txt.
export function ownerCard({ row, f, sessions, checks, cli = cliOf(), toEnds = null }) { // toEnds = until when the saved sign-in of To works by itself (T-0431)
  const w = f.waiting; if (row.closedAt || !w?.owner) return null; const from = f.actualFrom ?? row.from, to = f.actualTo ?? row.to;
  if (w.code === 'owner_continue') return { title: 'Ready to switch', lines: [`1. All ${sessions.length} sessions are parked. ${from} is saved${checks.some((c) => c.code === 'from_unproven') ? ', not confirmed' : ''}.`, `2. Press Switch and continue, or run: ${cli} continue`, ...(toEnds ? [`Press Switch and continue before ${toEnds}. After that ${to} needs a new sign-in.`] : []),
    `3. When it is done, the page line "Live account: ${to}, asked Anthropic at ..." and ${cli} status are the proof. /status inside a session can still show the old name; ignore it.`, 'Not now? Back out starts every session again under the old account.'] };
  if (w.code === 'to_dead' || w.code === 'switch_failed') return { title: `Sign in to ${to} again`, lines: [`${w.words}.`, ...signIn(to, cli), 'Or press Back out: every session comes back under the old account.',
    `Does neither account work? In any shell type: claude /login, sign in to one that works, type /exit, then run: ${cli} continue --as-live`] };
  if (['no_way_back', 'as_live_unproven', 'save_failed', 'live_older'].includes(w.code)) return { title: 'Sign in by hand', lines: [`${w.words}.`, ...(['save_failed', 'live_older'].includes(w.code) ? ['First press Continue once: it tries again. If it stops here again:'] : []), ...byHand(cli)] };
  return { title: 'It waits for you', lines: [`1. ${w.words}.`, `2. Do this: ${w.fix}.`, `3. Then press Continue, or run: ${cli} continue`, `It worked when the page, or ${cli} status, shows the next step and not this one.`] };
}

// -> { back, continue, abort, backOut, session }: checks and writes an order, then starts the engine when none works.
export function openOrders({ store, cutoff, on, launch, begin, closeRun, up }) {
  const newestReal = () => store.runs({ limit: 1000 }).find((x) => x.kind === 'real') ?? null;
  const rows = (row, s) => progressOf({ row, ...s, sessions: store.look(row.id)?.snapshot?.sessions ?? [], own: (n) => store.facts(row.id, n), up }), takeable = (list) => list.filter((p) => p.actions.includes('accept')).map((p) => p.name);
  const facts = (row) => { const s = { f: store.facts(row.id), steps: store.steps(row.id), last: newestReal()?.id === row.id }; const list = store.look(row.id)?.snapshot?.sessions ?? []; return { ...s, accept: takeable(rows(row, s)).length, down: !row.closedAt && list.some((x) => { const own = store.facts(row.id, x.name); return own.code && !own.accepted && !up(x); }) }; };
  const idOf = (id) => { if (!on()) throw refuse('not_switched_on'); const row = id ? store.run(id) : newestReal(); if (!row || row.kind !== 'real') throw refuse('no_run'); return row.id; };
  const no = (what, row) => refuse('not_now', { names: what.replaceAll('_', ' '), run: row.id });
  async function give(given, what, { by, door, launch: go = true }, args, allowed) {
    const id = idOf(given); if (typeof by !== 'string' || !by || !['cli', 'page'].includes(door)) throw refuse('bad_request', { names: 'who and door' });
    const works = store.order(id, { what, args, by, door }, cutoff(), (row, f, busy) => allowed(row, { ...facts(row), f, row, works: busy }));
    if (!works && go) await launch(id); return store.run(id);
  }
  const can = (what, extra = () => {}) => (row, s) => { if (actionsOf(s).includes(what)) return; extra(row, s); throw no(what, row); };
  return {
    actions: (row, works) => actionsOf({ row, ...facts(row), works }),
    continue: (id, o = {}) => give(id, 'continue', o, { asLive: o.asLive === true }, can(o.asLive === true ? 'continue_as_live' : 'continue', (row, s) => { if (!row.closedAt && s.works) throw refuse('engine_works'); })),
    abort: (id, o = {}) => give(id, 'abort', o, {}, can('abort', (row, s) => { if (!row.closedAt && !s.f.ending) throw refuse('too_late', { from: row.from }); })),
    backOut: (id, o = {}) => give(id, 'back_out', o, {}, can('back_out')),
    session: (id, { name, action, ...o } = {}) => give(id, 'session', o, { name, action }, (row, s) => {
      const p = rows(row, s).find((x) => x.name === name);
      if (!p?.actions.includes(action)) throw no(`${action} ${name}`, row); }),
    acceptAll: (id, o = {}) => { const row = store.run(idOf(id)); return give(row.id, 'accept_all', o, { names: takeable(rows(row, facts(row))) }, can('accept_all')); },
    // Of a run that another version began, or in which a session can never start: no engine is started for it.
    async close(id, { by, door } = {}) {
      const row = store.run(idOf(id)); if (typeof by !== 'string' || !by || !['cli', 'page'].includes(door)) throw refuse('bad_request', { names: 'who and door' });
      if (!actionsOf({ row, ...facts(row), works: Boolean(row.beatAt) && row.beatAt >= cutoff() }).includes('close')) throw no('close', row); return closeRun(row, { by, door });
    },
    async back(id, { by, door, fromAtLimit = false, launch: go = true } = {}) {
      const old = store.run(idOf(id)), s = facts(old); if (!actionsOf({ row: old, ...s, works: false }).includes('back')) throw no('back', old);
      const run = begin({ from: s.f.actualTo ?? old.to, to: s.f.actualFrom ?? old.from, flowAfter: old.flowBefore, startedBy: by, door, dryRun: false, fromAtLimit, backOf: old.id });
      return go ? launch(run.id) : run;
    },
  };
}
