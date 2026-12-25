// The three sentences of an account handover (T-0247): what happens now, what it waits for, and the one thing the owner does next.
// Δ 2026-12-25 (T-0247): new file, pure. The page and the shell (bin/handover.mjs) both say exactly this, so they never differ.
// nowOf(view) -> { what, waits, you, level: 'good'|'run'|'wait'|'bad', stopped } ; view = the View of src/handover-contract.mjs; view.cli = the command of the shell with whole paths.
export const ACT = { continue: 'Continue', continue_as_live: 'Continue with the account that is live', abort: 'Abort', back_out: 'Back out', back: 'Hand back', accept_all: 'All of them are fine', close: 'Close this run' };
export const SESSION_ACT = { snapshot_only: 'Park with what the desk knows', send_again: 'Send again', accept: 'It is fine' };
export const SESSION_STATE = { waits: 'not yet', told: 'asked', ready: 'notes written', parked: 'ended', started: 'started', back: 'works again', accepted: 'accepted by you', cancelled: 'told to go on' };
// The state of one session in a table. At the end of a run the list of who is not open wins over what the session did before.
export function stateOf(v, p) {
  const x = v.run.closedAt ? (v.options?.notBack ?? []).find((y) => y.name === p.name) : null; return x ? { word: x.unsure ? 'not proven open' : 'not open', todo: x.unsure ? 'Look first' : 'Start by hand' } : { word: SESSION_STATE[p.state] ?? p.state, todo: null };
}
const NOTHING = 'Nothing.', NOTHING_TO_DO = 'Nothing. It goes on by itself, also when you close this.';

export const isOpen = (v) => Boolean(v && v.run.kind === 'real' && !v.run.closedAt);
const waitsForOwner = (v) => v.waiting?.owner === true;
// The engine ended without saying why. When it waits for the owner it has ended on purpose.
export const engineStopped = (v) => isOpen(v) && v.alive !== true && !waitsForOwner(v);
// The buttons that may be shown. A stopped engine can always be told to go on.
export const actionsOf = (v) => { const a = v?.actions ?? []; return engineStopped(v) && !a.includes('continue') ? ['continue', ...a] : a; };
export const continueWord = (v) => (v?.waiting?.code === 'owner_continue' ? 'Switch and continue' : ACT.continue);
const end = (s) => (/[.?!]$/.test(s) ? s : `${s}.`), first = (s) => s.slice(0, 1).toUpperCase() + s.slice(1);
export const sentence = (s) => end(first(String(s ?? '')));

function doing(v) {
  const r = v.run, list = v.progress ?? [], all = list.length, n = (fn) => list.filter(fn).length, to = v.options?.actualTo ?? r.to, from = v.options?.actualFrom ?? r.from;
  const back = n((p) => p.state === 'back' || p.state === 'accepted');
  if (v.options?.ending === 'abort') return 'Stopping this run. The sessions that were asked to pause are told to go on. The account stays as it is.';
  if (v.options?.ending === 'back_out') return `Going back. The ended sessions start again under ${from}: ${back} of ${all} work again.`;
  switch (r.state) {
    case 'DRAFT': case 'PREFLIGHT': case 'SNAPSHOT': return 'Looking at the sessions. Nothing is changed yet.';
    case 'HELD': return 'Keeping other programs from typing into the sessions.';
    case 'PAUSING': return `${v.options?.fromAtLimit ? 'Writing the notes of each session. No message is sent' : 'Asking each session to stop and write its notes'}: ${n((p) => !['waits', 'told'].includes(p.state))} of ${all} ready.`;
    case 'PACKETS_OK': return `The notes of all ${all} sessions are written.`;
    case 'PARKING': case 'PARK_STUCK': return `Ending the sessions one by one: ${n((p) => p.parkedAt)} of ${all} ended.`;
    case 'PARKED': return `All ${all} sessions have ended. Saving the sign-in of ${from}.`;
    case 'FROM_SAVED': case 'READY': return `All ${all} sessions have ended and ${from} is saved.`;
    case 'TO_DEAD': return `All ${all} sessions have ended. The sign-in of ${to} does not work.`;
    case 'SWITCHING': case 'SWITCH_FAILED': return `Switching the sign-in from ${from} to ${to}.`;
    case 'SWITCHED': return `The sign-in is ${to} now.`;
    case 'RESUMING': return `Starting the sessions again under ${to}: ${n((p) => p.startedAt)} of ${all} started.`;
    case 'VERIFYING': return `Checking that each session answers and lost nothing: ${back} of ${all} are fine.`;
    default: return `The run is at ${r.state}.`;
  }
}

// The end of a run, in words that the record proves. notBack = the sessions that are not open now ; endLive = who is signed in, asked
// at the end. "Done" and "work" stand only when every session is open, and an account is named only when Anthropic named it.
function ended(v) {
  const r = v.run, o = v.options ?? {}, from = o.actualFrom ?? r.from, want = r.state === 'CLOSED' ? o.actualTo ?? r.to : from, has = (code) => (v.checks ?? []).find((c) => c.code === code), count = (n) => `${n} session${n === 1 ? '' : 's'}`;
  const list = o.notBack ?? [], down = list.filter((x) => !x.unsure).map((x) => x.name), maybe = list.filter((x) => x.unsure).map((x) => x.name), all = (v.progress ?? []).length, rest = all - list.length, be = (n) => (n === 1 ? 'is' : 'are');
  const live = o.endLive, nobody = has('nobody_live'), proven = live?.verified === true && !nobody, right = proven && live.slot === want, named = (slot) => (o.names?.[slot] ? `${slot} (${o.names[slot]})` : slot), name = live?.slot && named(live.slot);
  const refused = !nobody && live?.verified !== true && has('live_refused');
  const who = nobody ? 'No working account is live.' : refused ? 'Anthropic refuses the live sign-in.' : !proven ? 'It is not proven who is signed in now.' : !live.slot ? 'The live account is an account that is not saved.' : has('from_put_back') && live.slot === from ? `${from} was put back from its saved copy and is live.` : `The live account is ${name}.`;
  const open = [down.length && `${count(down.length)} ${be(down.length)} not open: ${down.join(', ')}`, maybe.length && `${count(maybe.length)} ${be(maybe.length)} not proven open: ${maybe.join(', ')}`].filter(Boolean).join('; ');
  const say = (words, names) => (names.length ? ` ${words}: ${names.join(', ')}.` : ''), closed = r.state === 'CLOSED', cut = r.state === 'ABORTED', byOrder = Boolean(has('closed_by_order')), under = (words) => (right && !has('from_put_back') ? `${words} under ${named(want)}${closed || open ? '' : ' again'}.` : `${words}. ${who}`);
  const again = (o.startedAgain ?? []).filter((n) => !list.some((x) => x.name === n)), past = cut ? (v.progress ?? []).filter((p) => p.parkedAt && !again.includes(p.name) && !list.some((x) => x.name === p.name)).map((p) => p.name) : [];
  let what, you;
  if (cut) {
    const untouched = !byOrder && !open && !again.length && !past.length;
    what = `${open ? `Ended, ${open}.` : untouched ? 'Stopped before any session was ended.' : 'Stopped.'}${byOrder ? ' This run was closed by your order, before its end.' : ''}${say('These had ended and are started again', again)}${say('These are open again after they had ended', past)} ${right && !has('from_put_back') ? `The account is still ${named(want)}.` : who}`;
    you = untouched ? 'See Checks for the reason, then start again when you want.' : past.length || byOrder ? 'Look at each session. Start what is not open with its lines in resume-by-hand.sh, in the folder of the run.' : 'Look at the sessions that were started again, then go on with your work.';
  } else {
    what = open ? `Ended, ${open}. ${rest > 0 ? under(rest === 1 ? 'The other one works' : `The other ${rest} work`) : who}` : closed ? `Done. ${under(`All ${all} sessions work`)}` : `Backed out. ${under('The sessions work')}`;
    you = closed ? `Go on with your work.${(v.actions ?? []).includes('back') ? ` To go back to ${from} later, press Hand back.` : ''}` : 'Start again when you want.';
  }
  if (open) you = 'Start each one by hand with its lines below.';
  if (nobody || refused) you = `${sentence((nobody || refused).fix ?? 'sign in with claude /login')}${open ? ` Then: ${you}` : ''}`;
  return { what, waits: NOTHING, you, level: open || nobody || refused || r.failed ? 'bad' : closed && right ? 'good' : 'wait', stopped: false };
}
// The owner's step in full: { title, lines, sessions } or null. lines = the texts for the shell ; sessions = the same commands for the page, each
// by itself. A run that has ended has a step only when a session is not open.
export function stepLines(v) {
  if (isOpen(v)) return v.step ?? (typeof v.card === 'object' ? v.card : null) ?? null;
  const sessions = (v?.options?.notBack ?? []).map(({ name, lines = [], unsure = false }) => ({ name, lines, unsure, note: unsure ? `${name}: look first. A program that runs may have it open. When it is not open, its lines are in ${v.run?.dir ? `${v.run.dir}/` : 'the folder of the run, '}resume-by-hand.sh.` : name })); if (!sessions.length) return null;
  const how = `Type each line in a shell, one at a time.${sessions.some((s) => s.lines.length > 1) ? ' The last line of a session goes into the window that the line before it opens. Leave that window with Ctrl-b, then d.' : ''}`;
  return { title: 'Start these by hand', how, sessions, lines: [how, ...sessions.flatMap((s) => [s.note, ...s.lines.map((l, i) => `${i + 1}. ${l}`)])] };
}

export function nowOf(v) {
  if (v.run.closedAt) return ended(v);
  const what = doing(v), w = v.waiting;
  if (engineStopped(v)) return { what: `The engine has stopped. It was here: ${what}`, waits: 'Your order to go on.', you: `Press Continue${v.cli ? `, or run ${v.cli} continue` : ''}. It looks at each step first and does nothing twice.`, level: 'bad', stopped: true };
  if (!w) return { what, waits: NOTHING, you: NOTHING_TO_DO, level: 'run', stopped: false };
  const owner = waitsForOwner(v), you = sentence(w.fix);
  return { what, waits: w.code === 'owner_continue' ? `You. ${sentence(w.words)}` : sentence(w.words), you: owner || w.level === 'FAIL' ? you : `${you} Then it goes on by itself.`, level: w.level === 'FAIL' ? 'bad' : 'wait', stopped: false };
}
// Changes with the first sign of life after an order. Until then the old words still stand in the record.
export const markOf = (v) => JSON.stringify([v?.run.state, v?.run.beatAt, v?.run.closedAt, v?.waiting?.at]);
export const ORDER_IN = { what: 'Your order is written down. The engine starts.', waits: 'The engine.', you: NOTHING_TO_DO, level: 'run', stopped: false };
// The proof of the switch: the engine asked Anthropic who is signed in. null until it did.
export function liveLine(v) {
  const at = v?.options?.liveAt, d = new Date(at ?? NaN); if (Number.isNaN(d.getTime())) return null;
  return `Live account: ${v.options.actualTo}, asked Anthropic at ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
