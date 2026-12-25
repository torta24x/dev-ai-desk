// Account handover (T-0247): starts a parked conversation again, in its own window, folder and with its own flags. The worst
// outcome is one conversation opened twice, so all here leans to "do not type": living() looks before anything is typed, and
// what cannot be told is 'unknown', never "not started". A session file counts only with its living process (pid and start time).
import { quote } from './handover-card.mjs';
import { say as contractSay } from './handover-contract.mjs';
import { openState } from './handover-open.mjs';
import { DeskError } from './store.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, SHELL = /^-?(?:ba|z|da|k)?sh$/;
const POLL_MS = 500, SETTLE_MS = 3000; // a start counts when the same Claude is still there after SETTLE_MS
const BY_HAND = 'By hand: resume-by-hand.sh in the folder of the run has the lines of this session';

// ---------------------------------------------------------------- the line
// One word of an interactive shell line. A control character would act as a key (a new line = Enter, a tab = completion), and
// "!" beside a single quote can be history: both go into $'..' as octal numbers.
function word(s) {
  const t = String(s); if (t.startsWith('=') && quote(t) === t) return `'${t}'`; // zsh reads a leading "=" in its own way
  if (!/\p{Cc}/u.test(t) && !(t.includes("'") && t.includes('!'))) return quote(t);
  const octal = (c) => [...Buffer.from(c)].map((n) => `\\${n.toString(8).padStart(3, '0')}`).join('');
  return `$'${t.replace(/[\p{Cc}'!\\]/gu, octal)}'`;
}
export const startLine = (s) => `cd ${word(s.cwd)} && claude --resume ${s.sessionId}${s.args.map((a) => ` ${word(a)}`).join('')}`;
// Why the engine may not start this one by itself; null = it may.
function whyNot(s) {
  if (s.argsHidden || s.why === 'args_hidden') return 'args_hidden';
  if (!UUID.test(s.sessionId ?? '')) return 'no_session';
  if (s.why) return s.why;
  // U+FFFD = the name was not readable text, so the real folder is not known.
  return !Array.isArray(s.args) || !s.cwd?.startsWith('/') || /\[hidden\]|�/.test(s.cwd) ? 'folder_unknown' : null;
}

// ---------------------------------------------------------------- the order
// The first one, alone: the named one, else the one with the fewest agents that is not in parkLast. One that cannot be started
// by itself proves nothing, so it is no trial.
export function pilot(sessions, parkLast = [], named = null) {
  const can = sessions.filter((s) => !whyNot(s)), agents = (s) => (s.agents ?? []).filter((a) => a.running !== false).length;
  const free = can.filter((s) => !parkLast.includes(s.name));
  return can.find((s) => named && s.name === named) ?? (free.length ? free : can).toSorted((a, b) => agents(a) - agents(b) || (a.name < b.name ? -1 : 1))[0] ?? null;
}
export function batches(sessions, size) {
  if (!Number.isInteger(size) || size < 1) throw new Error('handover: batchSize must be a whole number from 1');
  return Array.from({ length: Math.ceil(sessions.length / size) }, (_, i) => sessions.slice(i * size, (i + 1) * size));
}

export function openResume({ box, keys, config = {}, say = contractSay, parkedLine = null,
  sleep = box.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))) }) {
  const waitMs = (config.startWaitSec ?? 60) * 1000;
  const run = async (cmd, ...args) => { try { const r = await box.exec(cmd, args); return r?.code === 0 ? String(r.stdout ?? '') : null; } catch { return null; } };
  const busy = new Map(); // conversation -> the start that goes on now
  function stop(code, s) {
    let w; try { w = say(code, { names: s.name }); } catch { w = { words: code, fix: '' }; } // a code that is not in the contract yet
    const words = w.words.includes(s.name) ? w.words : `${s.name}: ${w.words}`;
    const flag = code === 'args_hidden' ? '; add the hidden flag yourself' : '';
    return new DeskError(code, words, `${w.fix ? `${w.fix}. ` : ''}${BY_HAND}${flag}`);
  }

  const living = (s) => openState(box, s); // the whole machine, not only the window

  // The window of the record: the same pane, with the same shell in it, in the same tmux session.
  async function rightPane(s) {
    const [pane, pid, ...name] = (await run('tmux', 'display-message', '-p', '-t', s.pane, '#{pane_id}|#{pane_pid}|#{session_name}'))?.replace(/\n$/, '').split('|') ?? [];
    return pane === s.pane && Number(pid) === s.panePid && name.join('|') === s.name.split(':')[0];
  }
  const lookAt = async (s) => { try { return await keys.shell(s).look(); } catch { return null; } };
  async function shellFree(s) {
    const v = await lookAt(s); return SHELL.test(v?.front ?? '') && v.empty === true && v.mode === false && !v.code;
  }

  async function probe(s) {
    if (!UUID.test(s.sessionId ?? '')) return 'unknown';
    // Twice: a shell that got its Enter just now needs a moment until Claude can be seen.
    for (let i = 0; i < 2; i++) {
      if (i) await sleep(POLL_MS);
      const l = await living(s); if (l.state === 'one') return 'done'; if (l.state !== 'none') return 'unknown';
      if (!whyNot(s) && !(await rightPane(s) && await shellFree(s))) return 'unknown';
    }
    return 'not_done';
  }

  // own = the journal says that a start of this one began and was not seen to its end; left = that this run ended it. Only then may
  // the start line, or the note of the park, that stands there whole get its Enter.
  async function act(s, { own = false, left = false } = {}) {
    const no = whyNot(s), right = !no && await rightPane(s), press = async (text, o) => { try { return (await keys.shell(s).enter(text, o))?.sent === true; } catch { return false; } };
    let late = null; // what the look just before the Enter found, when it was not "none"
    const last = async () => { const l = await living(s); late = l.state === 'none' ? null : l; return late && (l.state === 'two' ? 'opened_twice' : 'start_unknown'); };
    let free = right && await shellFree(s);
    if (left && right && !free && parkedLine && await press(parkedLine)) { await sleep(POLL_MS); free = await shellFree(s); }
    // The last look before the keys is the one for a living Claude. It counts for each session, also for one started by hand.
    const l = UUID.test(s.sessionId ?? '') ? await living(s) : { state: 'none' };
    if (l.state === 'one') return { typed: false, pid: l.pid };
    if (l.state === 'two') throw stop('opened_twice', s);
    if (no) throw stop(no, s);
    if (!right) throw stop('pane_lost', s);
    if (l.state !== 'none') throw stop('start_unknown', s);
    const going = own && !free && await press(startLine(s), { last });
    if (late?.state === 'two') throw stop('opened_twice', s);
    if (!free && !going) { const v = await lookAt(s); throw stop(v?.empty === true && v.code ? v.code : 'start_unknown', s); } // nothing on the line: the plain reason is the true one
    let r = going ? { sent: true } : null; if (!going) try { r = await keys.shell(s).type(startLine(s), { last }); } catch { /* not known if a part was typed */ }
    if (r?.sent !== true) {
      if (late?.state === 'two') throw stop('opened_twice', s);
      if (late) { if (late.state === 'one' && await shellFree(s)) return { typed: false, pid: late.pid }; throw stop('start_unknown', s); } // a line that still stands there has to go first
      const now = await probe(s); // done = the Enter arrived though its answer did not ; not_done = refused, and the line is still empty
      if (now !== 'done') throw stop(now === 'not_done' && r?.code ? r.code : 'start_unknown', s);
    }
    const end = box.now() + waitMs; let seen = null;
    for (;;) {
      await sleep(POLL_MS); const now = await living(s), at = box.now();
      if (now.state === 'two') throw stop('opened_twice', s);
      if (now.state === 'one') { if (seen?.pid !== now.pid) seen = { pid: now.pid, at }; else if (at - seen.at >= SETTLE_MS) return { typed: true, pid: now.pid }; }
      else if (now.state === 'none') seen = null;
      if (at >= end + (seen ? SETTLE_MS : 0)) {
        const v = await lookAt(s), left = !v || (SHELL.test(v.front ?? '') && !v.empty); // text on the line: the Enter may still come
        throw stop(now.state === 'none' && !left ? 'not_started' : 'start_unknown', s);
      }
    }
  }
  // One start at a time for a conversation: the second one looks after the first has ended.
  function alone(s, o) {
    const mine = (busy.get(s.sessionId) ?? Promise.resolve()).then(() => act(s, o)), quiet = mine.catch(() => {});
    busy.set(s.sessionId, quiet); quiet.then(() => { if (busy.get(s.sessionId) === quiet) busy.delete(s.sessionId); });
    return mine;
  }
  return { start: (s) => ({ probe: () => probe(s), act: (o) => alone(s, o) }), pilot: (list, parkLast = config.parkLast) => pilot(list, parkLast, config.pilot), batches };
}
