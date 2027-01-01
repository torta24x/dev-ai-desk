// Delta 2026-12-22 (T-0210): the sender of the desk chat: who may send, in which order the gates run, and the one queue.
// It never touches a pane itself (src/chat-pane.mjs does) and never writes a chat table itself (src/chat-log.mjs does).
// A prompt is written down as "sending" before its first byte; whatever happens after that, it is never typed again.
import { readFileSync } from 'node:fs';
import { cleanText, headerFor } from './chat-pane.mjs';
import { DeskError } from './store.mjs';

const MIN = 60_000, DAY = 24 * 60 * MIN, STOP_EVERY_MS = 5000, ANSWER_GIVE_UP_MS = 31 * MIN;
const NONCE = /^[A-Za-z0-9_-]{16,64}$/, NAME = /^[A-Za-z0-9_.-]{1,40}$/;
const SAY = {
  owner_only: 'only an owner does this', bad_query: 'unknown value', bad_text: 'text is empty', too_long: 'text is too long', locked: 'too many wrong passcodes; wait 15 minutes',
  rate_limited: 'wait a minute', day_limit: 'daily limit reached', bad_passcode: 'wrong passcode', send_off: 'sending is switched off', not_proven: 'sending is not proven on this machine yet',
  handover_open: 'an account handover is open; the desk presses nothing until it has ended', not_running: 'the session is not running', not_busy: 'the session is not busy', queue_full: 'too many prompts wait for this session', not_queued: 'it is not waiting any more', marked_text: 'the text holds a mark that Claude Code or the desk uses itself', not_found: 'no such prompt',
};
// Marks that Claude Code puts into a message itself, and the desk's own first line: in a prompt they could pass for the
// word of the system or of another person. Looked for in the text as a reader sees it, without invisible characters.
const MARK = /<\s*\/?\s*(?:system-reminder|user-prompt-submit-hook|command-|bash-|ide_|pasted_content|task-notification|local-command)/i, SECOND_HEADER = /^\s*from\s+the\s+desk\s*,/im;
const holdsMark = (text) => { const t = text.replace(/\p{Default_Ignorable_Code_Point}/gu, '').normalize('NFKC'); return MARK.test(t) || SECOND_HEADER.test(t); };
const refuse = (code) => new DeskError(code, SAY[code]);

// c = the checked chat config. findSession(waiting row) = the session as the sender of that prompt may see it now, or null.
// tmuxVersion() = what "tmux -V" says on this machine.
// Δ 2026-12-25 (T-0247): held() -> the handover run that holds the sessions, or null. While it holds, nothing is typed and no waiting time runs out.
export function openChatSend({ c, owners, pane, reader, log, passcodes, proofFile, tmuxVersion, findSession, now = Date.now, held = () => null }) {
  const isOwner = (who) => owners.includes(who);
  const recent = new Map(), wrong = new Map(), stops = new Map(); // who -> times; session -> time of its last Stop
  const known = new Map(); // who + nonce -> P-n: a repeated request is not a new prompt
  const why = new Map(), givenUp = new Set(); // P-n -> why it still waits; P-n whose answer cannot be read
  const within = (map, who, ms) => { const l = (map.get(who) ?? []).filter((t) => now() - t < ms); map.set(who, l); return l; };

  function readProof() {
    try { const p = JSON.parse(readFileSync(proofFile, 'utf8')); return p?.ok === true && p.mode === 'claude' && typeof p.tmux === 'string' ? p : null; } catch { return null; }
  }
  let version = null, askedAt = -Infinity;
  const askVersion = async () => { if (now() - askedAt < MIN) return; askedAt = now(); try { version = String(await tmuxVersion()).trim() || null; } catch { version = null; askedAt = -Infinity; } };
  const proof = () => { const p = readProof(), ok = Boolean(p) && version !== null && p.tmux === version; return { ok, claude: ok ? String(p.claudeVersion ?? '') : null }; };
  const mayType = () => log.sendOn() && proof().ok;

  function passcodeGate(who, passcode, asked, no) {
    if (within(wrong, who, c.lockMinutes * MIN).length >= c.passcodeTries) no('locked');
    return () => {
      if (!asked || (typeof passcode === 'string' && passcodes?.check(who, passcode) === true)) return;
      within(wrong, who, c.lockMinutes * MIN).push(now()); within(recent, who, MIN).push(now()); no('bad_passcode');
    };
  }

  // -> { id, state, why, at }. Every refusal leaves one audit line with the size and the reason, never the text.
  async function submit({ who, session, row, text, nonce, passcode, askPasscode }) {
    await askVersion(); // the only wait: from here to the stored row nothing can come in between, so no limit is passed twice
    const clean = typeof text === 'string' ? cleanText(text) : ''; const chars = [...clean].length;
    const no = (code) => { log.note(who, 'chat_send', { session: session?.sessionId ?? null, chars, reason: code }); throw refuse(code); };
    if (!NONCE.test(typeof nonce === 'string' ? nonce : '') || !NAME.test(who)) no('bad_query');
    if (!clean.trim()) no('bad_text');
    if (holdsMark(clean)) no('marked_text');
    if (chars > (isOwner(who) ? c.maxChars : c.maxCharsOthers)) no('too_long');
    const passcodeOk = passcodeGate(who, passcode, askPasscode, no);
    const key = `${who}\0${nonce}`, again = known.has(key);
    if (!again) {
      if (within(recent, who, MIN).length >= c.perMinute) no('rate_limited');
      if (!isOwner(who) && log.sentSince(who, now() - DAY) >= c.perDayOthers) no('day_limit');
    }
    passcodeOk();
    if (!log.sendOn()) no('send_off');
    if (!proof().ok) no('not_proven');
    if (!session?.pane || session.state === 'ended') no('not_running');
    if (!again && log.waiting().filter((p) => p.state === 'queued' && p.session === session.sessionId).length >= c.maxQueued) no('queue_full');
    const { again: _again, ...out } = log.open({ who, nonce, text: clean, repo: row.repo, branch: row.branch, row: row.id, ticket: row.ticket, session: session.sessionId, name: session.name, pane: session.pane, private: session.private });
    if (!_again) within(recent, who, MIN).push(now());
    if (known.size > 1000) known.clear();
    known.set(key, out.id); wake(); return out;
  }

  function cancel({ who, id }) {
    if (log.cancel(id, who, isOwner(who))) { why.delete(id); return { id, state: 'cancelled' }; }
    const p = log.waiting().find((x) => x.id === id); throw refuse(p && (isOwner(who) || p.who === who) ? 'not_queued' : 'not_found');
  }

  async function stop({ who, session, passcode, askPasscode }) {
    await askVersion();
    const no = (code) => { log.note(who, 'chat_stop', { session: session?.sessionId ?? null, reason: code }); throw refuse(code); };
    if (!isOwner(who)) no('owner_only');
    passcodeGate(who, passcode, askPasscode, no)();
    if (!log.sendOn()) no('send_off');
    if (!proof().ok) no('not_proven');
    if (!session?.pane) no('not_running');
    if (held()) no('handover_open');
    if (now() - (stops.get(session.sessionId) ?? -Infinity) < STOP_EVERY_MS) no('rate_limited');
    stops.set(session.sessionId, now());
    let r; try { r = await pane.stop(session, { held }); } catch { r = { stopped: false, why: 'not_running' }; }
    if (r.stopped !== true) stops.delete(session.sessionId); // nothing was pressed: it may be tried again at once
    if (r.stopped !== true) no(['not_running', 'handover_open'].includes(r.why) ? r.why : 'not_busy');
    log.note(who, 'chat_stop', { session: session.sessionId }); return r.box === true ? { stopped: true, box: true } : { stopped: true }; // box: the next prompt waits until somebody clears it
  }

  // Off is always possible for an owner: no passcode, no lockout, no proof. On needs all three.
  async function setSwitch({ who, to, passcode, askPasscode }) {
    if (to !== 'off') await askVersion();
    const no = (code) => { log.note(who, 'chat_switch', { reason: code }); throw refuse(code); };
    if (!isOwner(who)) no('owner_only');
    if (to === 'off') { log.setSend(false, who); return { send: to }; }
    if (to !== 'on') no('bad_query');
    passcodeGate(who, passcode, askPasscode, no)();
    if (!proof().ok) no('not_proven');
    log.setSend(true, who); return { send: to };
  }

  // ---- the queue: one prompt in flight per session, the oldest first ----
  async function confirm(p) {
    let seen = false; try { seen = log.ownRow(p.id, await reader.first(p.session)) >= 0; } catch { /* read again on the next tick */ }
    if (seen) log.state(p.id, 'confirmed'); else if (now() - p.stateAt > c.confirmSeconds * 1000) log.state(p.id, 'not_confirmed', 'not seen in the chat');
  }
  async function answer(p) {
    let done = false; try { done = await log.answer(p.id, { idle: findSession(p)?.state === 'idle' }); } catch { /* read again on the next tick */ }
    if (!done && now() - p.stateAt > ANSWER_GIVE_UP_MS) givenUp.add(p.id);
  }
  async function type(p) {
    if (!mayType()) { why.set(p.id, log.sendOn() ? 'not_proven' : 'send_off'); return; }
    const session = findSession(p); if (!session?.pane) { why.set(p.id, 'not_running'); return; }
    if (session.pane !== p.pane || session.sessionId !== p.session) { log.state(p.id, 'failed', 'The session moved'); why.delete(p.id); return; } // it was meant for another place
    const body = `\n${isOwner(p.who) ? '' : `${c.othersLine}\n`}${p.text}`;
    let mark = null; try { mark = (await reader.first(p.session)).after; } catch { /* no transcript yet: then the time decides */ }
    // The last word before the first byte: still switched on, still queued (not cancelled), and now on record.
    let out; try { out = await pane.deliver(session, { id: p.id, header: headerFor(p.who, p.id), body, onSending: () => { if (!mayType() || held() || !log.state(p.id, 'sending', null, mark)) throw new Error('not queued any more'); } }); }
    catch { log.state(p.id, 'not_confirmed', 'the desk had an error'); return; } // refused by the store while it is still queued
    if (out.state === 'queued') why.set(p.id, out.why); else { why.delete(p.id); log.state(p.id, out.state, out.why); }
  }
  const open = () => log.waiting().filter((p) => !givenUp.has(p.id));
  const attempt = (fn) => { try { fn(); } catch { /* the store was busy: the next round does it */ } };
  let going = null; const tick = () => (going ?? (closed ? Promise.resolve() : (going = round().finally(() => { going = null; })))); // never two rounds at once, and none after close
  let heldAt = -Infinity, closed = false;
  async function round() {
    const wait = Boolean(held()); if (wait) heldAt = now();
    for (const p of open()) {
      // Rounds never overlap, so a prompt that is "sending" here was left by an error after its first byte: never again.
      if (p.state === 'sending') attempt(() => log.state(p.id, 'not_confirmed', 'the desk had an error'));
      if (p.state === 'queued' && now() - Math.max(p.at, heldAt) > c.queueMinutes * MIN) attempt(() => { log.state(p.id, 'failed', 'waited too long'); why.delete(p.id); });
    }
    const bySession = new Map(); for (const p of open()) bySession.set(p.session, [...(bySession.get(p.session) ?? []), p]);
    await Promise.allSettled([...bySession.values()].map(async (list) => {
      for (const p of list) { if (p.state === 'sent') await confirm(p); else if (p.state === 'confirmed') await answer(p); }
      if (list.some((p) => p.state === 'sent' || p.state === 'sending')) return;
      const first = list.find((p) => p.state === 'queued'); if (first && !wait) await type(first);
    }));
  }
  // The timer is there only while a prompt or its answer is open. The first try comes one step after the send: time to cancel.
  let timer = null, running = false;
  function wake() { if (!closed && !timer && !running) { timer = setTimeout(run, c.deliverMs); timer.unref?.(); } }
  async function run() {
    timer = null; running = true; let more = true;
    try { await tick(); more = open().length > 0; } catch { /* the store was busy: tried again */ } finally { running = false; }
    if (more) wake();
  }

  log.recover(); const ready = askVersion().then(() => { if (!closed && open().length) wake(); });
  return { submit, cancel, stop, setSwitch, proof, sendOn: () => log.sendOn(), ready, tick,
    whyOf: (id) => (held() ? 'handover_open' : why.get(id) ?? null), active: () => timer !== null || running, close: () => { closed = true; clearTimeout(timer); timer = null; },
    idle: async () => { await ready; await going; } }; // 2027-01-01 (T-0425): after close, this says when the last round has ended
}
