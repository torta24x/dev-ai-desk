// Account handover (T-0247): a real run, from the hold to the last exit, and the frame all its states stand in. handover-signin.mjs
// changes the account, handover-return.mjs brings the sessions back. handover.mjs opens it; it never runs unless send and park are on.
// The frame: each state is done again from its beginning after a crash. An effect outside is looked for first (probe), written down
// before (intent) and after (done). A proof is looked at again each time. A stop for the owner is written down, then the engine ends.
// Two things must never happen, so in doubt it stops: nobody can sign in any more ; a conversation lost, or opened twice.
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { headerFor } from './chat-pane.mjs';
import { FILES, PHASES, STEPS, refuse, say } from './handover-contract.mjs';
import { openHolds } from './handover-holds.mjs';
import { judge, openIdle } from './handover-idle.mjs';
import { openKeys } from './handover-keys.mjs';
import { checkPacket, deskPacket } from './handover-packet.mjs';
import { openPark } from './handover-park.mjs';
import { openResume } from './handover-resume.mjs';
import { asLive, backToFrom, ready, save, swap } from './handover-signin.mjs';
import { FIRST_NUMBER, openTalk, openTalkPane } from './handover-talk.mjs';
import { Orders, Stop, ended, stop } from './handover-rest.mjs';
import { abort, comeBack, verify } from './handover-return.mjs';
import * as verifier from './handover-verify.mjs';
import { livingOf, openWindows } from './handover-window.mjs';
import { paperName, parkedLine, pauseText } from './handover-words.mjs';

const PHASE = { [STEPS.HOLD]: 2, [STEPS.PAUSE]: 3, [STEPS.CANCEL]: 3, [STEPS.REWRITE]: 3, [STEPS.EXIT]: 4, [STEPS.SAVE]: 4, [STEPS.SWAP]: 5, [STEPS.FLOW]: 5, [STEPS.WINDOW]: 6, [STEPS.START]: 6, [STEPS.PROMPT]: 6 };
export const DEFAULTS = { pollSec: 5, pauseDeliverMin: 60, packetMin: 20, idleWaitMin: 60, strayWaitMin: 3, markerMin: 10, loadWaitMin: 30, batchSize: 3, liveMinLeftMin: 30, settleMs: 400, tmuxStart: null, keeperStart: null, windowOptions: {} };
const MIN = 60_000, STATUS_MAX = 1024 * 1024, BUSY_TRIES = 3;
const NO_LIMIT = ['proof_running', 'push_running']; // these end by themselves and must not be cut off
const FATAL = ['run_taken', 'store_busy'];


const sizeOf = (s) => { try { return statSync(s.transcript.path).size; } catch { return null; } };
// Two session names never share a file.
export function paperNames(sessions) {
  const files = new Map(), used = new Set();
  for (const s of sessions) { const base = paperName(s.name); let name = base; for (let i = 2; used.has(name); i++) name = `${base}-${i}`; used.add(name); files.set(s.name, name); }
  return files;
}

export function openTools({ box, config, run, given = {}, sleep }) {
  const keys = given.keys ?? openKeys({ box, config, sleep });
  const pane = () => openTalkPane({ box, config, sleep });
  for (const k of ['inputLine', 'inputFrame', 'lockDir']) if (typeof config[k] !== 'string' || !config[k]) throw new Error(`handover config: ${k} must be set`);
  if (!(Number.isInteger(config.batchSize) && config.batchSize > 0)) throw new Error('handover config: batchSize must be a whole number from 1');
  return { keys, windows: given.windows ?? openWindows({ box, keys, config, sleep }), idle: given.idle ?? openIdle({ box, config, sleep }), judge: given.judge ?? judge, verify: given.verify ?? verifier,
    talk: () => given.talk ?? openTalk({ pane: pane(), config: { startedBy: run.startedBy } }),
    park: given.park ?? openPark({ box, keys, config, sleep, parkedLine: parkedLine({ run: run.id, dir: run.dir }) }), resume: given.resume ?? openResume({ box, keys, config, sleep, parkedLine: parkedLine({ run: run.id, dir: run.dir }) }) };
}

// r = everything a state needs. o: { id, store, mine, box, config, accounts, flowWord, setFlow, tools, sleep, put, folder, line, read, papers }
export function openReal(o) {
  const { id, store, mine, box, config } = o; let talk = null; const mem = new Map();
  const r = { ...o, mem,
    row: () => store.run(id), facts: (session = null) => store.facts(id, session), keep: (session, more) => mine.put(session, more),
    get sessions() { return (store.look(id)?.snapshot?.sessions ?? []).map((s) => ({ ...s, ...store.facts(id, s.name).window })); } /* with the window it has now */, last: (step, session = null) => store.last({ run: id, phase: PHASE[step], session, step }),
    note: (step, session, what, code = null) => mine.note({ run: id, phase: PHASE[step], session, step, what, code }) };
  const phaseOf = (state) => PHASES.find((p) => p.states.includes(state)) ?? PHASES[0];
  r.words = (code, names = [], more = {}) => { const row = r.row(), f = r.facts(); return say(code, { from: f.actualFrom ?? row.from, to: f.actualTo ?? row.to, run: id, dir: row.dir, n: r.sessions.length, names, cli: o.cli, hold: join(box.runsDir, FILES.hold), tmuxStart: config.tmuxStart ?? undefined, keeperStart: config.keeperStart ?? undefined, ...more }); };
  r.to = () => r.facts().actualTo ?? r.row().to; r.from = () => r.facts().actualFrom ?? r.row().from; r.files = () => paperNames(r.sessions);
  r.state = (state, more = {}) => { const was = r.row(); r.keep(null, { waiting: null, since: box.now(), ...more }); mine.patch({ state, wait: null });
    if (phaseOf(was.state).n < phaseOf(state).n) r.line(was, `PHASE ${phaseOf(was.state).n} ${phaseOf(was.state).name} PASS`); };
  // Why it waits; owner = the engine ends here and the owner has to say something.
  r.wait = (code, names = [], { owner = false, ...more } = {}) => {
    const now = r.facts().waiting; const w = r.words(code, names, more); if (now && now.code === code && now.owner === owner && now.words === w.words) return;
    r.keep(null, { waiting: { ...w, names, owner, at: new Date(box.now()).toISOString() }, ...(owner ? { stopped: true, go: false } : {}) }); mine.patch({ wait: code });
    const p = phaseOf(r.row().state); r.line(r.row(), `PHASE ${p.n} ${p.name} ${w.level} ${code}: ${w.words}. Fix: ${w.fix}`);
  };
  r.goOn = () => { if (r.facts().waiting) { r.keep(null, { waiting: null }); mine.patch({ wait: null }); } };
  r.check = (code, names = [], about = 'run', level = null) => { const c = { ...r.words(code, names), about, ...(level && { level }) }, all = store.look(id)?.checks ?? []; if (!all.some((x) => x.code === code && x.words === c.words)) mine.putLook({ checks: [...all, c] }); };
  r.orders = () => { if (store.pending(id)) throw new Orders(); };
  r.nap = async (sec = config.pollSec) => { await o.sleep(sec * 1000); mine.beat(); r.orders(); };
  r.past = (from, minutes) => box.now() - Math.max(from ?? 0, r.facts().since ?? 0) >= minutes * MIN;

  // An effect outside. probe 'done' = it is so already, whoever did it.
  r.effect = async (step, session, probe, act) => {
    let p = 'unknown'; try { p = await probe(); } catch { /* unknown */ }
    if (p === 'done') { if (r.last(step, session)?.what !== 'done') r.note(step, session, 'done'); return false; }
    if (p !== 'not_done') throw refuse('step_unknown', { names: session ? `${step} ${session}` : step });
    r.note(step, session, 'intent');
    try { await act(); } catch (e) { if (!FATAL.includes(e?.code)) r.note(step, session, 'fail', typeof e?.code === 'string' && e.reason ? e.code : 'step_failed'); throw e; }
    r.note(step, session, 'done'); return true;
  };

  r.living = (s) => livingOf(box, s);
  // A run was killed somewhere between "it will be sent" and "it was sent". What is true is looked up: first in the conversation, then in
  // the box, then in the conversation again. -> 'sent', 'send' (it surely never went in), 'wait' (it works now, look later), 'doubt'
  r.arrived = async (now, step, text) => {
    const n = r.facts(now.name).numbers?.[step]; if (!n || !r.tools.verify.told || !r.tools.keys.claude) return 'doubt';
    const header = headerFor(r.row().startedBy, `P-${n}`), from = now.transcript?.bytes ?? 0, look = () => r.tools.verify.told(now, header, id, { from });
    const a = await look(); if (a) return 'sent'; if (a === null) return 'doubt';
    const box = await r.tools.keys.claude(now).message(`${header}\n${text}`); if (box === 'entered') return 'sent';
    const b = await look(); if (b) return 'sent'; return b === null || box === 'other' ? 'doubt' : box === 'empty' ? 'send' : 'wait';
  };
  // One message to one session. -> { state: 'sent' | 'queued' | 'doubt' | 'refused', why }. What may have arrived is never sent again:
  // the journal holds that across a crash. Only the owner's "send again" lifts it.
  r.tell = async (step, s, text) => {
    const now = r.living(s), own = r.facts(s.name), key = now && `${now.claudePid} ${now.procStart}`; let b = r.last(step, s.name);
    // Another start of Claude since then (the machine had stopped): what the old one heard or did not hear is no answer of this one.
    if (b && now && own.toldTo?.[step] && own.toldTo[step] !== key) { r.again(step, s.name); b = r.last(step, s.name); }
    // The owner said "send again" of a message that was sent and never answered: only when it is not in the conversation.
    if (own.lookAgain === step && now && b?.what === 'done') {
      const was = await r.arrived(now, step, text); if (was === 'wait') return { state: 'queued', why: 'busy' };
      r.keep(s.name, { lookAgain: null }); if (was === 'send') { r.again(step, s.name); b = r.last(step, s.name); } else r.keep(s.name, { arrived: true });
    }
    if (b?.what === 'done') return { state: 'sent' };
    if (b?.what === 'fail' && !['queued', 'again'].includes(b.code)) return { state: b.code === 'message_refused' ? 'refused' : 'doubt' };
    if (!now) return { state: 'queued', why: 'not_running' };
    if (b?.what === 'intent') {
      const was = await r.arrived(now, step, text); if (was === 'wait') return { state: 'queued', why: 'busy' };
      if (was === 'sent') { r.note(step, s.name, 'done'); return { state: 'sent' }; } if (was === 'doubt') { r.note(step, s.name, 'fail', 'not_confirmed'); return { state: 'doubt' }; }
    }
    const f = r.facts(s.name).numbers ?? {}; let n = f[step]; if (!n) { n = FIRST_NUMBER + mine.number(s.name, step); r.keep(s.name, { numbers: { ...f, [step]: n } }); }
    talk ??= r.tools.talk(); let wrote = false; r.put(join(r.row().dir, 'prompts', `${r.files().get(s.name)}.${step}.md`), text);
    const a = await talk.say({ session: now, text, n, startedBy: r.row().startedBy, onSending: () => { r.keep(s.name, { sentAt: { ...r.facts(s.name).sentAt, [step]: box.now() }, toldTo: { ...r.facts(s.name).toldTo, [step]: key } }); r.note(step, s.name, 'intent'); wrote = true; } });
    if (a.state === 'sent') { if (!wrote) r.note(step, s.name, 'intent'); r.note(step, s.name, 'done'); return a; }
    if (a.state === 'queued') { if (wrote) r.note(step, s.name, 'fail', 'queued'); return a; }
    r.note(step, s.name, 'fail', a.state === 'refused' && !wrote ? 'message_refused' : 'not_confirmed'); return { state: a.state === 'refused' && !wrote ? 'refused' : 'doubt', why: a.why };
  };
  r.sentAt = (step, name) => r.facts(name).sentAt?.[step] ?? null;
  // The same words may go once more, under a new number: the owner said so, or the session is another start of Claude now.
  r.again = (step, name) => { r.note(step, name, 'fail', 'again'); const f = r.facts(name); r.keep(name, { numbers: { ...f.numbers, [step]: null }, toldTo: { ...f.toldTo, [step]: null }, arrived: null }); talk = null;
    if (step === STEPS.PROMPT) r.keep(name, { marker: null, prefix: null, from: sizeOf(r.sessions.find((x) => x.name === name)) ?? f.from }); }; // the answer is looked for behind this point
  // An effect that was begun here and not seen to its end: only then can text on the screen be our own.
  r.begun = (step, name) => { const l = r.last(step, name); return Boolean(l) && l.what !== 'done'; };
  r.left = (s) => r.last(STEPS.EXIT, s.name)?.what === 'done';
  return r;
}

// ---------------------------------------------------------------- the orders of the owner, taken in one transaction with their marks
function take(r) {
  return r.mine.orders((o) => {
    const f = r.facts(), more = { stopped: false, since: r.box.now() };
    if (o.what === 'continue' && r.sessionsKnown()) for (const s of r.sessions) if (r.facts(s.name).starts) r.keep(s.name, { starts: 0 });
    if (o.what === 'continue') Object.assign(more, { go: true, asLive: Boolean(o.args.asLive), ...(f.waiting?.code === 'sums_changed' ? { sumsOk: f.sumsSeen } : {}),
      ...(f.waiting?.code === 'transcript_cut' ? { cutOk: [...(f.cutOk ?? []), ...f.waiting.names] } : {}) }); // he looked at them: they may come back as they are
    // An abort that crossed the first exit on its way: the ended sessions must come back.
    if (o.what === 'abort') more.ending = f.ending ?? (r.sessionsKnown() && r.sessions.some((s) => r.last(STEPS.EXIT, s.name)) ? 'back_out' : 'abort');
    if (o.what === 'back_out') more.ending = f.ending ?? 'back_out';
    if (o.what === 'session') {
      const { name, action } = o.args;
      if (action === 'snapshot_only') r.keep(name, { deskOnly: true }); if (action === 'accept') r.keep(name, { accepted: true });
      if (action === 'send_again') for (const step of [STEPS.PROMPT, STEPS.REWRITE, STEPS.PAUSE]) {
        const l = r.last(step, name); if (!l || l.code === 'queued') continue; if (l.what === 'done') r.keep(name, { lookAgain: step, sentAt: { ...r.facts(name).sentAt, [step]: r.box.now() } }); else r.again(step, name); break;
      }
    }
    if (o.what === 'accept_all') for (const n of o.args.names) r.keep(n, { accepted: true }); // it was up when he pressed; when it ends after that, the end names it
    r.keep(null, { ...more, waiting: null }); r.mine.patch({ wait: null });
    r.line(r.row(), `ORDER ${o.what}${o.args.name ? ` ${o.args.action} ${o.args.name}` : ''} by ${o.by} (${o.door})`);
  });
}

// In these states nothing but the account that is live matters any more, so "continue --as-live" is heard at once.
const LIVE = ['FROM_SAVED', 'READY', 'TO_DEAD', 'SWITCH_FAILED', 'SWITCHING', 'SWITCHED', 'RESUMING', 'VERIFYING'];
const HANDLERS = { HELD: toPause, PAUSING: pause, PACKETS_OK: toPark, PARKING: park, PARK_STUCK: toPark, PARKED: save, FROM_SAVED: save, READY: ready, TO_DEAD: ready,
  SWITCH_FAILED: ready, SWITCHING: swap, SWITCHED: comeBack, RESUMING: comeBack, VERIFYING: verify };

// Until the run is closed or waits for the owner. look() = phase 1 of handover.mjs; it closes a run that cannot go on.
export async function drive(r, look) {
  r.sessionsKnown = () => Boolean(r.store.look(r.id)?.snapshot);
  for (;;) {
    if (r.row().closedAt) return;
    take(r); const f = r.facts(), row = r.row();
    if (f.stopped) { r.papers(); if (r.mine.leave()) return; continue; }
    try {
      if (f.ending === 'abort') { await abort(r); continue; }
      if (['DRAFT', 'PREFLIGHT', 'SNAPSHOT'].includes(row.state)) { if (!(await look())) return; await hold(r); continue; }
      r.tools.holds.hold(r.id); // it was set once; a hold that somebody took away comes back before anything else
      if (f.ending === 'back_out' && !f.signinBack) { await backToFrom(r); continue; }
      if (f.asLive && LIVE.includes(row.state)) { await asLive(r); continue; }
      await HANDLERS[row.state](r);
    } catch (e) {
      if (e instanceof Orders) continue; if (FATAL.includes(e?.code) || r.row().closedAt) throw e;
      if (e instanceof Stop) { r.wait(e.stop, e.names, { owner: true, ...e.more }); continue; }
      // The text of an unknown error may quote a file: only its name is kept.
      if (e?.code === 'no_tmux') { r.wait('no_tmux', [], { owner: true }); continue; } // with the line of this machine
      const known = typeof e?.code === 'string' && e.reason; if (!known) { r.wait('step_failed', [String(e?.code ?? e?.name ?? 'error')], { owner: true }); r.keep(null, { fault: String(/\n\s+at .*/.exec(e?.stack ?? '')?.[0] ?? '').trim().slice(0, 200) }); continue; }
      r.keep(null, { stopped: true, go: false, waiting: { code: e.code, level: 'FAIL', words: e.message, fix: e.reason, names: e.session ? [e.session] : [], owner: true, at: new Date(r.box.now()).toISOString() } }); r.mine.patch({ wait: e.code });
      r.line(r.row(), `PHASE ${PHASES.find((p) => p.states.includes(r.row().state))?.n ?? 1} FAIL ${e.code}: ${e.message}. Fix: ${e.reason}`);
    }
  }
}

// ---------------------------------------------------------------- 2 hold, 3 pause
async function hold(r) {
  await r.effect(STEPS.HOLD, null, () => (r.tools.holds.heldBy() === r.id ? 'done' : 'not_done'), () => { r.tools.holds.hold(r.id); }); r.state('HELD');
}
async function toPause(r) { for (const d of ['packets', 'prompts']) r.folder(join(r.row().dir, d)); r.state('PAUSING'); }

const packetFile = (r, s) => join(r.row().dir, 'packets', `${r.files().get(s.name)}.md`);
function writeDesk(r, s, resting = []) {
  let statusText = null; try { if (s.statusFile && statSync(s.statusFile).size <= STATUS_MAX) statusText = readFileSync(s.statusFile, 'utf8'); } catch { /* none */ }
  // Some of these may have been dead before; the desk cannot tell. So never "restart: yes".
  const known = new Map(s.agents.map((a) => [a.id, a])), stopped = resting.map((id) => ({ id, description: known.get(id)?.description ?? 'a helper', running: true, parked: true }));
  r.put(packetFile(r, s), deskPacket({ session: { ...s, agents: [...stopped, ...s.agents.filter((a) => !resting.includes(a.id))] }, statusText, run: r.id })); r.keep(s.name, { packet: 'desk', code: null });
}
function readPacket(r, s) {
  const path = packetFile(r, s); let text = null, mtime = 0; try { const st = statSync(path); if (st.isFile() && st.size <= STATUS_MAX) { text = readFileSync(path, 'utf8'); mtime = st.mtimeMs; } } catch { /* none yet */ }
  const c = checkPacket({ text, run: r.id, name: s.name, sentAt: Math.floor(r.sentAt(STEPS.PAUSE, s.name) ?? r.box.now()), mtime, snapshot: s }); return { ...c, text, mtime };
}
// Notes that were refused are asked for once more, with the names of the parts; what is refused then is for the owner.
const REFUSED = { packet_bad: 'is not complete', packet_secret: 'may hold a secret or an e-mail address' };
const partWords = (names) => names.map((n) => ({ other: 'a part with a heading that is not in the list', 'line 1': 'the first line', END: 'the last line', STATUS: 'STATUS (text after done: or doing:)', NEXT: 'NEXT (1 to 3 lines)' }[n] ?? n)).join(', ');
const rewriteText = (r, s, c) => `HANDOVER ${r.id}: your packet ${REFUSED[c.code]}. This is an automatic message of the handover run, and it comes only once.
File: ${packetFile(r, s)}
Parts to write again: ${partWords(c.names)}.
1. Write these parts again in that file, in the form of the pause message.${c.code === 'packet_secret' ? ' A value after token:, password: and the like must go; the word alone may stay.' : ''} Keep the other parts, the first line and the last line.
2. Start nothing else. Then reply with the one line of step 4 of the pause message, and wait again.`;
async function pause(r) {
  const { config } = r, f = r.facts(), row = r.row(), files = r.files(), seen = new Map();
  for (;;) {
    const open = [];
    for (const s of r.sessions) {
      const own = r.facts(s.name); if (own.packet) continue;
      if (await ended(r, s)) { const c = readPacket(r, s); if (c.ok) { r.put(packetFile(r, s), c.text); r.keep(s.name, { packet: 'own', code: null }); } else writeDesk(r, s); r.line(row, `  ${s.name}: its Claude has ended by itself`); continue; }
      if (f.fromAtLimit || own.deskOnly) { writeDesk(r, s); continue; }
      const t = await r.tell(STEPS.PAUSE, s, pauseText({ run: r.id, dir: row.dir, name: s.name, startedBy: row.startedBy, at: row.createdAt, door: row.door, file: files.get(s.name) }));
      let code, late;
      if (t.state === 'queued') { code = t.why === 'waiting' ? 'dialog_open' : 'pause_not_delivered'; late = r.past(null, config.pauseDeliverMin); }
      else if (t.state === 'refused') { code = 'message_refused'; late = true; }
      else {
        const c = readPacket(r, s);
        if (c.ok) { r.put(packetFile(r, s), c.text); r.keep(s.name, { packet: 'own', code: null }); r.line(row, `  ${s.name}: notes written`); if (c.warn.length) r.check('packet_differs', [`${s.name} (${c.warn.join(', ')})`], 'notes'); continue; }
        // Two looks at the same file: one that is still being written is not refused.
        const same = `${c.code} ${c.names} ${c.mtime}`, still = seen.get(s.name) === same; seen.set(s.name, same);
        if (REFUSED[c.code] && (still || r.last(STEPS.REWRITE, s.name))) await r.tell(STEPS.REWRITE, s, rewriteText(r, s, c));
        code = t.state === 'doubt' && c.code === 'packet_missing' ? 'not_confirmed' : c.code;
        late = c.code === 'packet_refused' || r.past(r.sentAt(STEPS.REWRITE, s.name) ?? r.sentAt(STEPS.PAUSE, s.name), config.packetMin);
      }
      if (own.code !== code) r.keep(s.name, { code }); open.push({ name: s.name, code, late });
      r.orders();
    }
    if (!open.length) { r.state('PACKETS_OK'); return; }
    const named = (list) => [list[0].code, list.filter((x) => x.code === list[0].code).map((x) => x.name)];
    if (open.every((x) => x.late)) throw stop(...named(open));
    r.wait(...named(open.filter((x) => !x.late))); await r.nap();
  }
}
function toPark(r) { r.state('PARKING'); }

// ---------------------------------------------------------------- 4 park: the one way door. Only a session seen at rest twice, with nothing moved between, is ended.
async function park(r) {
  const { config, mem } = r, { idle, judge: judged, park: hand } = r.tools, f = r.facts(), tries = new Map(); mem.clear();
  for (;;) {
    const left = hand.order(r.sessions, f.parkLast).filter((s) => !r.left(s)); if (!left.length) { r.goOn(); r.state('PARKED'); return; }
    const first = left.filter((s) => !f.parkLast.includes(s.name)), now = first.length ? first : left.slice(0, 1), open = []; let moved = false;
    for (const old of left) {
      r.orders(); const s = r.living(old) ?? old; // started again by hand: this one has to end now
      const door = hand.park(s), go = async (resting = []) => { await r.effect(STEPS.EXIT, s.name, door.probe, () => door.act({ resting })); r.keep(s.name, { code: null }); r.line(r.row(), `  ${s.name}: parked`); moved = true; };
      if (!now.includes(old)) { if (!mem.has(s.name)) mem.set(s.name, await idle.look(s)); continue; }
      if ((await door.probe()) === 'done') { await go(); continue; } // it ended by itself
      const after = await idle.look(s); if (after.screen === 'draft' && r.begun(STEPS.EXIT, s.name) && await door.typed?.()) after.screen = 'idle'; // our own /exit, no draft
      const j = judged(mem.get(s.name) ?? null, after, { restingHelpersOk: f.fromAtLimit === true });
      if (!j.idle) { if (j.code !== 'idle_too_soon' || !mem.has(s.name)) mem.set(s.name, after); open.push({ code: j.code, name: j.names?.length ? `${s.name} (${j.names.join(', ')})` : s.name }); r.keep(s.name, { code: j.code === 'idle_too_soon' ? null : j.code }); continue; }
      if (r.facts(s.name).packet === 'desk') writeDesk(r, s, j.resting ?? []);
      r.orders(); // the last look before a session ends: from here on an abort is a back out
      try { await go(j.resting ?? []); } catch (e) {
        if (FATAL.includes(e?.code)) throw e;
        const n = (tries.get(s.name) ?? 0) + 1; tries.set(s.name, n); mem.delete(s.name);
        if (['pane_busy', 'pane_locked'].includes(e?.code) && n < BUSY_TRIES) { open.push({ code: 'session_moved', name: s.name }); continue; } // it began to work again: it is looked at again
        r.keep(s.name, { code: typeof e?.code === 'string' && e.reason ? e.code : 'step_failed' }); r.state('PARK_STUCK'); throw e;
      }
    }
    if (moved) { r.keep(null, { since: r.box.now() }); r.goOn(); continue; }
    const real = open.filter((x) => x.code !== 'idle_too_soon'), why = real[0] ?? open[0], names = open.filter((x) => x.code === why.code).map((x) => x.name);
    if (real.length && !NO_LIMIT.includes(why.code) && r.past(null, config.idleWaitMin)) throw stop(why.code, names);
    if (real.length) r.wait(why.code, names); await r.nap();
  }
}
