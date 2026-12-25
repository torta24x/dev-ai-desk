// Account handover (T-0247): one message of the run into one Claude. It types nothing itself: deliver() of chat-pane.mjs does,
// and only into an idle pane. pane = an own openChatPane() with the desk's lock folder, so desk and engine never type at once.
// The law here: a message whose arrival is not certain is never sent again. queued = not one byte typed, call again later;
// everything after the first byte is sent or not_confirmed for good. This memory ends with the process: across a restart the
// journal of the engine keeps the law (onSending is awaited before the first byte, so the intent can be written there).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanText, headerFor, openChatPane, realExecIn } from './chat-pane.mjs';
import { mask } from './handover-contract.mjs';
import { bare, HELPER, readStat, withoutHelperList } from './handover-keys.mjs';

export const FIRST_NUMBER = 900_000; // the desk chat counts its own prompts from 1
const STATES = ['sent', 'queued', 'not_confirmed'];

export { withoutHelperList };
// The line right above the input box says that only helpers run.
function onlyHelpers(raw, frame) {
  const lines = raw.split('\n').map(bare), end = lines.findLastIndex((l) => frame.test(l)), top = lines.slice(0, Math.max(0, end)).findLastIndex((l) => frame.test(l));
  return top > 0 && HELPER.test(lines.slice(0, top).findLast((l) => l.trim()) ?? '');
}

// The pane for openTalk. While helpers run the session file says busy although the turn is over, and chat-pane would queue the
// message until they end. So it is told "shell" then, by the screen it took last: check() reads the file after the screen.
export function openTalkPane({ box, config, sleep }) {
  const frame = new RegExp(config.inputFrame), waits = new Map(); // pane -> its last screen says that only helpers run
  const exec = async (cmd, args) => {
    if (args[0] !== 'capture-pane') return box.exec(cmd, args);
    const pane = args[args.indexOf('-t') + 1]; waits.delete(pane); const r = await box.exec(cmd, args); if (r?.code !== 0) return r;
    const raw = String(r.stdout ?? ''); waits.set(pane, onlyHelpers(raw, frame)); return { ...r, stdout: withoutHelperList(raw, frame) };
  };
  const readSession = (pid) => {
    let f; try { f = JSON.parse(readFileSync(join(box.claudeDir, 'sessions', `${Number(pid)}.json`), 'utf8')); } catch { return null; }
    const pane = /%\d+$/.exec(f?.tmux ?? '')?.[0]; return f?.status === 'busy' && waits.get(pane) === true ? { ...f, status: 'shell' } : f;
  };
  return openChatPane({ exec, execIn: box.execIn ?? realExecIn, inputLine: config.inputLine, inputFrame: config.inputFrame, lockDir: config.lockDir, settleMs: config.settleMs,
    ...(sleep ? { sleep } : {}), readStat: (pid) => readStat(box.procDir, pid) || null, readSession });
}

export function openTalk({ pane, config: { startedBy: starter } = {} }) {
  const told = new Map(); // number -> { session, text, answer }, only what may have reached a pane or is on its way
  const refused = (why) => ({ state: 'refused', why });

  // session = a SessionRow of the snapshot. One try, no waiting inside.
  // -> { state: 'sent' | 'queued' | 'refused' | 'not_confirmed', why }
  async function say({ session, text, n, startedBy = starter, onSending = () => {} }) {
    if (!Number.isSafeInteger(n) || n < FIRST_NUMBER) return refused('bad_number');
    if (typeof text !== 'string' || !text.trim()) return refused('no_text');
    if (cleanText(text) !== text) return refused('text_has_control_signs'); // it goes in as it is or not at all
    if (mask(text) !== text) return refused('text_has_a_secret');
    const id = `P-${n}`, key = session?.sessionId, pid = session?.claudePid; let header;
    if (!key || !Number.isInteger(pid)) return refused('no_session');
    try { header = headerFor(startedBy, id); } catch { return refused('bad_name'); }
    const old = told.get(n); if (old) return old.session === key && old.text === text ? old.answer : refused('number_used');
    // A new number does not make a doubtful message a new one.
    for (const o of told.values()) if (o.session === key && o.text === text && (await o.answer).state === 'not_confirmed') return refused('may_have_arrived');
    if (told.has(n)) return say({ session, text, n, startedBy, onSending }); // taken while this one waited above
    const answer = tell({ pid, sessionId: key, pane: session.pane }, { id, header, body: `\n${text}` }, onSending);
    told.set(n, { session: key, text, answer });
    const r = await answer; if (r.state === 'queued' || r.state === 'refused') told.delete(n);
    return r;
  }

  async function tell(s, prompt, onSending) {
    let step = 'before'; // before: nothing typed for certain; after: deliver went on to type
    try {
      const r = await pane.deliver(s, { ...prompt, onSending: async () => { await onSending(); step = 'after'; } });
      if (r?.state === 'stopped' && r.why === 'load_failed') return { state: 'queued', why: r.why }; // tmux did not take the text, so none was typed
      // Any other stop may be before or after the paste, and deliver does not say which: a doubt.
      return STATES.includes(r?.state) ? { state: r.state, why: r.why ?? null } : { state: 'not_confirmed', why: r?.why ?? 'no_answer' };
    } catch { return step === 'before' ? refused('not_started') : { state: 'not_confirmed', why: 'broke_off' }; }
  }
  return { say };
}
