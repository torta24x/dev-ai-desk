// Account handover (T-0247): the one contract. States, steps, codes with their words and fix, row shapes, signatures.
// A dry run looks, checks, writes its folder and closes itself. It sends, stops, starts and switches nothing. Pure: no file, no clock, no process.
// Δ 2026-12-25 (T-0247, lead's ruling): one masked address may stand on the page and in the shell: behind the name of a before-desk-* slot (options.names).
// Never in a row, file, log, answer or page: a token, credential bytes or hashes, an e-mail (also masked), pane text,
// transcript text, the prompt of an agent (its description only, masked), a command line (its program name only).
import { cliOf } from './handover-cli.mjs';
import { DeskError } from './store.mjs';

export const CONTRACT = 1; // a run keeps the number it began with; another number at continue = engine_changed

// ---------------------------------------------------------------- states and phases
export const STATES = ['DRAFT', 'PREFLIGHT', 'SNAPSHOT', 'HELD', 'PAUSING', 'PACKETS_OK', 'PARKING', 'PARKED', 'FROM_SAVED', 'READY',
  'SWITCHING', 'SWITCHED', 'RESUMING', 'VERIFYING', 'CLOSED'];
export const SIDE_STATES = ['ABORTED', 'PARK_STUCK', 'TO_DEAD', 'SWITCH_FAILED', 'BACKED_OUT']; // a wait keeps its state; run.wait holds the code
export const END_STATES = ['CLOSED', 'ABORTED', 'BACKED_OUT']; // closedAt is set with these and only these
// The page strip and the log lines ("PHASE 1 LOOK PASS").
export const PHASES = [
  { n: 1, name: 'LOOK', label: 'Look', states: ['DRAFT', 'PREFLIGHT', 'SNAPSHOT'] },
  { n: 2, name: 'HOLD', label: 'Hold', states: ['HELD'] },
  { n: 3, name: 'PAUSE', label: 'Pause', states: ['PAUSING', 'PACKETS_OK'] },
  { n: 4, name: 'PARK', label: 'Park', states: ['PARKING', 'PARKED', 'FROM_SAVED', 'PARK_STUCK'] },
  { n: 5, name: 'SWITCH', label: 'Switch', states: ['READY', 'SWITCHING', 'SWITCHED', 'TO_DEAD', 'SWITCH_FAILED'] },
  { n: 6, name: 'RESUME', label: 'Resume', states: ['RESUMING'] },
  { n: 7, name: 'VERIFY', label: 'Verify', states: ['VERIFYING', 'CLOSED'] },
];
// Step names of the journal. Only an effect is a step. A proof looks at the world again each time and is never believed from
// the journal, so step() refuses these names.
export const STEPS = { LOOK: 'look', CHECK: 'check', WRITE: 'write',
  HOLD: 'hold', PAUSE: 'pause', EXIT: 'exit', SAVE: 'save_from', SWAP: 'swap', FLOW: 'flow', START: 'start', PROMPT: 'prompt', CANCEL: 'cancel', REWRITE: 'rewrite', WINDOW: 'window', RELEASE: 'release',
  /* proofs */ PACKET: 'packet', IDLE: 'idle', ZERO: 'zero_claude', LIVE: 'live', MARKER: 'marker', PREFIX: 'prefix' };
export const PROOFS = [STEPS.PACKET, STEPS.IDLE, STEPS.ZERO, STEPS.LIVE, STEPS.MARKER, STEPS.PREFIX];

// ---------------------------------------------------------------- codes
// level: FAIL stops a real run, WAIT waits and shows why, WARN is shown, SKIP = could not be looked at in this version.
// {from} {to} {names} {run} {dir} {n} are filled by say(). Every code has a fix.
// {cli} = the command of the shell with whole paths (handover-cli.mjs).
export const CODES = {
  ok: ['PASS', 'fine', 'nothing to do'],
  // look and preflight
  no_tmux: ['FAIL', 'tmux has no server or cannot be run', 'start tmux: {tmuxStart}; then start the sessions in tmux and do the dry run again'],
  stopped_before_look: ['WARN', 'the run had stopped before it looked at the sessions, and now none is open; it had held and ended nothing, and it does not know which ones there were', 'start them as after any stop of the machine, each with claude --resume in its folder'],
  no_client: ['FAIL', 'no tmux client is attached, so one wrong key could end every session', 'start the tmux keeper, then try again: {keeperStart}'],
  no_sessions: ['FAIL', 'no Claude session was found in tmux', 'start the sessions, then do the dry run again'],
  two_claudes: ['FAIL', 'more than one Claude in one pane: {names}', 'close the extra one by hand'],
  ambiguous_session: ['FAIL', 'cannot tell which conversation is open: {names}', 'ask /status in that session, or restart it with claude --resume <id>'],
  no_session: ['FAIL', 'no saved conversation was found: {names}', 'send one message in that session, then look again'],
  stale_id: ['FAIL', 'the conversation on the command line may not be the open one: {names}', 'restart that session with claude --resume <id>'],
  root_claude: ['FAIL', 'Claude is the first program of the window, so its window would close with it: {names}', 'start that session again from a shell in tmux'],
  args_hidden: ['FAIL', 'a start flag looks like a secret and was not written down: {names}', 'start that session without the secret in its command line'],
  stray_claude: ['FAIL', 'a Claude runs that is not one of the sessions: {names}', 'look again in a minute; if it stays, bring it back with fg, or close it yourself; the engine never stops it'],
  same_account: ['FAIL', 'from and to are the same account', 'pick two accounts'],
  no_account: ['FAIL', 'there is no saved account {names}', 'add it with Add account on the Accounts page'],
  from_not_live: ['FAIL', 'the live account is {names}, not {from}', 'choose the live account as from'],
  live_unknown: ['WARN', 'could not ask who is signed in now ({names})', 'wait a minute and look again; if it stays, open Claude once'],
  to_works: ['PASS', '{to} works now; {names}', 'nothing to do'],
  // 2027-01-01 (T-0431): with accounts.renew on
  to_ready: ['PASS', '{to} is ready{names}', 'nothing to do'],
  renewing: ['WAIT', 'the saved sign-in of {to} is being renewed now', 'look again in a minute'],
  to_renew_failed: ['WAIT', 'the saved sign-in of {to} could not be renewed yet ({names})', 'the desk tries again at {at}'],
  to_ends_soon: ['WARN', '{to} {names}', 'press Sign in again on the row of {to} on the Accounts page, any day before then'],
  to_not_proven: ['SKIP', 'whether {to} still works was not asked', 'sign in to {to} again on the Accounts page before a real run'],
  live_expiring: ['WAIT', 'the live sign-in ends soon', 'wait until Claude renews it'],
  from_no_ids: ['WARN', '{from} is saved without its account id', 'sign in to {from} again with Add account'],
  typer_unheld: ['WARN', 'something else types into tmux or starts Claude: {names}', 'it must be on hold before a real run'],
  dialog_open: ['WARN', 'a question waits for you: {names}', 'answer it in that session; the desk never presses it'],
  proof_running: ['WAIT', 'a local proof is running or queued: {names}', 'let it finish'],
  push_running: ['WAIT', 'a push is running: {names}', 'let it finish'],
  load_high: ['WAIT', 'the box is busy: load {n}', 'let the test runs finish'],
  not_looked: ['SKIP', 'could not look at: {names}', 'see the log of the run'],
  // engine
  bad_request: ['FAIL', 'the request is not complete: {names}', 'give from, to and the flow after'],
  run_open: ['FAIL', 'a run is open: {run}', 'finish or stop that run first'],
  run_taken: ['FAIL', 'this run is closed, or another engine works on it', 'run {cli} status; if no engine works, try again in a minute'],
  store_busy: ['FAIL', 'the desk store is busy', 'try again in a moment'],
  no_run: ['FAIL', 'there is no such run', 'run {cli} status to see the runs'],
  not_switched_on: ['FAIL', 'not switched on yet', 'use --dry-run: it looks and changes nothing'],
  launch_failed: ['FAIL', 'the engine could not be started', 'in a shell: {cli} start --dry-run --from <account> --to <account> --flow-after <word>'],
  no_service: ['WARN', 'user services cannot be started here', 'this works without them: {cli} start --dry-run --from <account> --to <account> --flow-after <word>'],
  no_folder: ['FAIL', 'the folder for runs cannot be written: {dir}', 'make that folder, or change handover.runsDir in the config'],
  engine_stopped: ['FAIL', 'the engine stopped before the end', 'start a new dry run'],
  engine_changed: ['FAIL', 'this run began with another version of the engine, so this one cannot go on with it', 'close the run with {cli} close; the sessions that are not open then stand in {dir}/CARD.txt with their lines'],
  step_unknown: ['FAIL', 'cannot tell whether the last step was done: {names}', 'look at the session yourself, then follow the card'],
  step_failed: ['FAIL', 'a step failed: {names}', 'read {dir}/log.txt, then do it again'],
  // notes and the hold
  packet_missing: ['WAIT', 'no packet yet: {names}', 'wait; when it does not come, look at that session, or park it with the snapshot only'],
  packet_old: ['WAIT', 'the packet is older than the pause message: {names}', 'wait for the new one; when it does not come, look at that session'],
  packet_big: ['FAIL', 'the packet is over 64 KB: {names}', 'ask that session to write it shorter'],
  packet_bad: ['FAIL', 'the packet is not complete: {names}', 'ask that session to write these parts again: line 1, STATUS (text after done: or doing:), NEXT (1 to 3 lines), END'],
  packet_secret: ['FAIL', 'the packet may hold a secret or an e-mail address: {names}', 'a value after token:, password: and the like must go; the word alone may stay'],
  packet_refused: ['FAIL', 'the session will not pause: {names}', 'read its reason in {dir}/packets, then talk to it, or park it with the snapshot only'],
  packet_differs: ['WARN', 'the packet and the look do not agree: {names}', 'nothing to do: the session checks it when it comes back'],
  hold_taken: ['FAIL', 'the hold belongs to another run: {run}', 'finish or stop that run, then run {cli} doctor'],
  hold_unknown: ['FAIL', 'the HOLD file or the record of runs cannot be read', 'it is {hold}, and all it stops stays stopped. While a run is open, {cli} continue writes it again; when none is open, remove it: rm {hold}'],
  hold_missing: ['FAIL', 'run {run} is open but its hold is gone', 'run {cli} continue: it sets the hold again'],
  hold_removed: ['WARN', 'a hold was left by run {run}, which is not open; it was removed', 'nothing to do'],
  // at rest, and the message
  session_gone: ['FAIL', 'the session is not running any more: {names}', 'look at its window; start it again by hand if it must go on'],
  session_changed: ['WAIT', 'another conversation or another Claude is in that window now: {names}', 'do the look again, so the record names the open conversation'],
  background_alive: ['WAIT', 'a shell it started is still running: {names}', 'let it finish, or stop it in that session'],
  turn_running: ['WAIT', 'the session works, or one of its helpers does: {names}', 'let it finish, or stop its helpers in that session'],
  helper_running: ['WAIT', 'a helper has not finished: {names}', 'let the helper finish'],
  tool_running: ['WAIT', 'a tool was called and has not answered: {names}', 'let it finish; if it hangs, press Escape in that session yourself'],
  session_moved: ['WAIT', 'the session worked between the two looks: {names}', 'nothing to do, it is looked at again'],
  program_busy: ['WAIT', 'a program it started is at work: {names}', 'let it finish'],
  git_open: ['WAIT', 'git is in the middle of something: {names}', 'finish or abort the merge or rebase; remove an old lock file only when no git runs'],
  draft_open: ['WAIT', 'text stands in the input box: {names}', 'send it or clear it in that session'],
  copy_mode: ['WAIT', 'the window is in copy mode: {names}', 'press q in that window'],
  screen_unknown: ['WAIT', 'the input box is not on the screen as expected: {names}', 'open that session and look'],
  idle_too_soon: ['WAIT', 'the two looks are too close together', 'nothing to do, it is looked at again'],
  idle_unknown: ['WAIT', 'could not see whether the session is at rest: {names}', 'look at the session yourself'],
  pause_not_delivered: ['FAIL', 'the message could not go in: {names}', 'open that session: finish its turn, answer its question or clear its box'],
  not_confirmed: ['FAIL', 'the message may or may not have arrived: {names}', 'look at the session: if the text stands in its box, press Enter or clear it; it is never sent again by itself'],
  message_refused: ['FAIL', 'the message was not sent: {names}', 'read log.txt of the run'],
  // the exit and the keys
  pane_copy_mode: ['FAIL', 'the pane is in copy mode, so no key was sent: {names}', 'press q in that pane, then retry'],
  pane_draft: ['FAIL', 'there is text in the input box that was not sent: {names}', 'send that text or save it and clear the box, then retry'],
  pane_busy: ['FAIL', 'the session is working: {names}', 'wait until it is idle, then retry'],
  pane_question: ['FAIL', 'a question is open in the session: {names}', 'answer it in that session, then retry'],
  pane_no_claude: ['FAIL', 'the Claude of the record does not hold its pane: {names}', 'look at that pane; bring Claude to the front with fg, then retry'],
  pane_screen: ['FAIL', 'the screen or the processes could not be read for sure: {names}', 'look at that pane, bring it back to an empty box, then retry'],
  pane_locked: ['FAIL', 'somebody else types into the pane now: {names}', 'wait a minute, then retry'],
  pane_box_changed: ['FAIL', 'the text on the screen is not only what was typed, so Enter was not pressed: {names}', 'clear that line yourself, then retry'],
  pane_other: ['FAIL', 'the pane of the record is gone or is another one: {names}', 'find the session with {cli} status, then do its step by hand from the card'],
  key_failed: ['FAIL', 'tmux did not take a key: {names}', 'look at that pane, then retry'],
  exit_menu_other: ['FAIL', 'the exit question has no line "Exit and stop tasks", so nothing was picked: {names}', 'answer it yourself, never with "Move to background", then retry'],
  exit_slow: ['FAIL', 'Claude did not end in time: {names}', 'look at that pane; when it has ended, retry; nothing is stopped by force'],
  shell_not_front: ['FAIL', 'no shell is in front in the pane: {names}', 'end the program in that pane yourself, then retry'],
  shell_not_empty: ['FAIL', 'the shell line is not empty: {names}', 'clear the line in that pane, then retry'],
  shell_has_claude: ['FAIL', 'a Claude still runs under the shell: {names}', 'type jobs in that pane and close it, then retry'],
  line_refused: ['FAIL', 'the line cannot be typed safely: {names}', 'start that session by hand from resume-by-hand.sh'],
  // the start and the proofs after it
  start_unknown: ['FAIL', 'cannot tell whether it was started, so nothing more was typed: {names}', 'look at that window: when Claude is up, do {cli} continue; when text stands on the line, clear it with Ctrl-u first'],
  not_started: ['FAIL', 'Claude did not come up, or it ended again soon after its start: {names}', 'read what that window says (is the folder still there?), then do {cli} continue: it tries again'],
  opened_twice: ['FAIL', 'the same conversation is open twice: {names}', 'type /exit in one of the two now, before either one works on'],
  pane_lost: ['FAIL', 'its tmux window is gone or is another one now: {names}', 'use line C of its block in {dir}/resume-by-hand.sh, then do {cli} continue'],
  folder_unknown: ['FAIL', 'its folder or its start flags could not be read: {names}', 'start it yourself in its folder with claude --resume, then do {cli} continue'],
  marker_missing: ['FAIL', 'no answer to the resume message yet: {names}', 'look at that session: when it works, press It is fine; when the message is not there, press Send again; when a sign-in or a limit stops it, sign in to an account that works (claude /login in any shell, then /exit) and do {cli} continue --as-live; one that still does not answer: type /exit in it, then {cli} continue starts it again'],
  transcript_changed: ['FAIL', 'the old conversation is not the beginning of the new one: {names}', 'stop that session with /exit and keep its file as it is; ask the desk lead'],
  transcript_cut: ['FAIL', 'the saved conversation is cut or damaged at its end: {names}', 'look at its last lines; it can still be started, but the end is lost. When that is all right, go on: it is the best there is'],
  sums_missing: ['FAIL', 'the conversation could not be read at rest: {names}', 'see that no Claude writes to it, then do it again'],
  sums_changed: ['FAIL', 'skills, hooks or CLAUDE.md files changed during the run: {names}', 'look at these files; when the change is yours, go on'],
  session_missing: ['FAIL', 'it is not open now: {names}', 'start it from {dir}/resume-by-hand.sh'],
  // the sign-in
  from_mismatch: ['WARN', 'the live sign-in was not {from}; it is saved under its own name: {names}', 'read the account names on the page before you go on'],
  from_unproven: ['WARN', '{from} is saved, not confirmed', 'nothing to do now; it is asked again at the hand back'],
  to_mismatch: ['FAIL', 'the saved sign-in of {to} belongs to another account', 'sign in to {to} again with Add account'],
  wrong_account: ['FAIL', 'the browser was signed in to another account; nothing was changed', 'sign in to {to} in the browser first, then sign in again'],
  switch_busy: ['WAIT', 'another program is changing the accounts now', 'wait a minute, then continue'],
  handover_open: ['FAIL', 'an account handover is open: {run}', 'finish or stop that run first'],
  // the engine of a real run
  owner_continue: ['WAIT', 'all {n} sessions are parked and {from} is saved', 'press Switch and continue, or run {cli} continue'],
  not_now: ['FAIL', 'that cannot be done now: {names}', 'run {cli} status: it shows what can be done'],
  engine_works: ['FAIL', 'the engine works on this run now', 'wait; {cli} status shows how far it is'],
  too_late: ['FAIL', 'a session was ended already, so this run cannot be aborted', 'use back out: it starts the ended sessions again under {from}'],
  signin_missing: ['FAIL', 'the part of the desk that saves and switches the sign-in is not there: {names}', 'install the version of the desk that has it'],
  not_set_up: ['FAIL', 'the handover is not set up: {names}', 'set it under handover in config.json of the desk'],
  window_shape: ['FAIL', 'its window was started in a way that hides Claude from tmux, so it can be neither paused nor parked: {names}', 'end that Claude and start it again from a plain shell'],
  work_started: ['FAIL', 'it started something after it was seen at rest, so it was not ended: {names}', 'choose "Stay" in its exit question, let the work finish, then retry'],
  proof_not_set: ['FAIL', 'it is not set which lock a local proof holds, so a session could be ended in the middle of one', 'set handover.proofLock in the config'],
  to_dead: ['FAIL', 'the saved sign-in of {to} does not work now ({names}); {from} is still live', 'sign in to {to} again on the Accounts page, then continue; or back out'],
  live_older: ['FAIL', 'the live sign-in is older than the one saved as {from}, and Anthropic did not say whose it is; nothing was overwritten and nothing was switched', 'continue to try again; if it stays, do claude /login, /exit, then {cli} continue --as-live'],
  save_failed: ['FAIL', 'the live sign-in could not be saved ({names}); nothing was switched', 'continue to try again; when nobody is signed in, do claude /login, /exit, then {cli} continue --as-live'],
  switch_failed: ['FAIL', 'the switch to {to} was not proven ({names}); {from} is live again', 'sign in to {to} again, then continue; or back out'],
  no_way_back: ['FAIL', 'neither {to} nor {from} could be proven live ({names})', 'in a shell: claude /login, sign in, /exit, then {cli} continue --as-live; every session can come back under any account'],
  wrong_live: ['FAIL', 'the live account is {names}, not {to}', 'end what changed it, then continue'],
  as_live_unproven: ['FAIL', 'no working account is live ({names})', 'in a shell: claude /login, sign in, type /exit, then {cli} continue --as-live'],
  no_tmux_server: ['FAIL', 'tmux does not run on this machine, so there is no window to start a session in', 'type in a shell: {tmuxStart}; then continue: {cli} continue'],
  window_taken: ['FAIL', 'a tmux session of its name is there, and it is not the window of the record: {names}', 'look at it: tmux attach -t ={session}; when it is a free shell, type there: {line}; then continue'],
  window_failed: ['FAIL', 'its window could not be made: {names}', 'is its folder still there? Make the window with line C of its block in {dir}/resume-by-hand.sh, type line B there, then continue'],
  message_arrived: ['FAIL', 'the message is in its conversation, but it did not answer: {names}', 'look at that session: when it works, press It is fine; else tell it to go on'],
  not_back: ['WARN', 'not open at the end of the run: {names}', 'type its lines, they are at the end of the card and on the page; the same ones are in {dir}/resume-by-hand.sh'],
  from_put_back: ['WARN', 'the live sign-in was empty, so the saved sign-in of {from} was put back: {from} is live again', 'nothing to do'],
  live_refused: ['WARN', 'Anthropic refuses the live sign-in of {names}; no sign-in was changed', 'it can be a passing trouble: look again in a minute (Continue, or Look again); if it stays: type claude in a shell and sign in as {from}'],
  nobody_live: ['FAIL', 'no working account is live on this machine now ({names}), and the saved sign-in of {from} could not be put back; no sign-in was changed', 'in any shell: claude /login, sign in to an account that works, then type /exit; every session goes on under it'],
  not_set: ['WARN', 'handover.{names} is not set: {why}', 'set handover.{names} in config.json of the desk; docs/config.md says how'],
  closed_by_order: ['WARN', 'closed by {names}, not by the engine', 'nothing to do'],
  pilot_failed: ['FAIL', 'the first session did not come back, so no other was started: {names} ({why})', '{do}. Then continue. Or type /exit in it and back out'],
  prompt_not_delivered: ['FAIL', 'the resume message could not go in: {names}', 'open that session, answer its question or clear its box, then continue'],
  cancel_not_delivered: ['WARN', 'these sessions were paused and could not be told to go on: {names}', 'tell them: the handover is cancelled, carry on'],
  flow_failed: ['WARN', 'the flow word could not be set to {names}', 'set it on the Flow page'],
};
export const LEVELS = ['PASS', 'WARN', 'SKIP', 'WAIT', 'FAIL'];
// What a text says when the caller gives nothing for it. tmuxStart and keeperStart come from the config: each machine starts them in its own way.
const DEFAULTS = { cli: cliOf, tmuxStart: () => 'systemd-run --user --scope tmux new-session -d -s keeper', keeperStart: () => 'tmux attach in a terminal of its own, and leave it open', dir: () => 'the folder of the run', hold: () => 'the file HOLD in the folder of all runs',
  at: () => 'its next look', do: () => 'look at that session', why: () => 'see its row', session: () => 'its name', line: () => 'its line B' };
// say('two_claudes', { names: ['a', 'b'] }) -> { code, level, words, fix }
export function say(code, vars = {}) {
  const c = CODES[code]; if (!c) throw new Error(`handover: unknown code ${code}`);
  const fill = (s) => s.replace(/\{(\w+)\}/g, (_, k) => { const v = vars[k] ?? DEFAULTS[k]?.(); return Array.isArray(v) ? (v.join(', ') || 'none') : String(v ?? 'unknown'); });
  return { code, level: c[0], words: fill(c[1]), fix: fill(c[2]) };
}
// Thrown by the engine for any refusal: e.code, e.message (words), e.reason (fix). The API and the CLI show all three.
export const refuse = (code, vars) => { const s = say(code, vars); return new DeskError(code, s.words, s.fix); };

// The one mask: known token shapes and e-mail addresses. Narrow on purpose: an id, a version or a folder must stay as it is.
const HIDE = /\bsk-ant-[\w-]+|\bgh[a-z]_\w{16,}|\bgithub_pat_\w+|\bxox[a-z]-[\w-]+|\bAKIA[0-9A-Z]{16}\b|\beyJ[\w-]+\.[\w-]+\.[\w-]+|[\w.+*-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}/g;
export const mask = (text) => text.replace(HIDE, '[hidden]');

// ---------------------------------------------------------------- names
export const RUN_ID = /^H-\d{8}-\d{6}-[0-9a-f]{4}$/; // H-20261224-231500-a1b2, local time
export const NAME = /^[A-Za-z0-9_-]{1,40}$/; // account slot, same rule as src/accounts.mjs
export const UNIT = { real: 'desk-handover', dry: 'desk-handover-dry' }; // a dry run never blocks a real one
export const FILES = { run: 'run.json', sessions: 'sessions.tsv', card: 'CARD.txt', resume: 'resume-by-hand.sh', log: 'log.txt',
  snapshot: 'snapshot', sums: 'sums', packets: 'packets', prompts: 'prompts', word: 'OWNER-WORD.md', hold: 'HOLD' }; // folder 0700, files 0600; snapshot/<name>.md, sums/manifest.json
export const EXIT = { ok: 0, usage: 2, fail: 3, owner: 4 }; // CLI

// Not in config.handover: the opener (handover-run.mjs) adds them from the desk's own blocks, as inputLine = prompt.inputLine, inputFrame = chat.inputFrame, lockDir = chat.lockDir.
export const BORROWED_KEYS = ['inputLine', 'inputFrame', 'lockDir'];

// What the owner can ask of a real run. view().actions holds those that are possible now.
export const ACTIONS = ['continue', 'continue_as_live', 'accept_all', 'abort', 'back_out', 'close', 'back'];
export const SESSION_ACTIONS = ['snapshot_only', 'send_again', 'accept'];

// ---------------------------------------------------------------- shapes (JSDoc; null = could not be read, never a guess)
/**
 * @typedef {object} Box  Everything outside the engine, handed in: tests pass a made-up one.
 * @property {(cmd:string,args:string[])=>Promise<{code:number,stdout:string,stderr:string}>} exec  tmux, ps, cat, readlink, git ('realExec' of sessions.mjs)
 * @property {()=>Promise<string>} crontab   the text of the crontab; '' when there is none
 * @property {string} home
 * @property {string} claudeDir    ~/.claude ; projects/ and sessions/ are under it
 * @property {string} procDir      '/proc'
 * @property {string} runsDir      where run folders are made
 * @property {()=>number} now
 * @property {()=>number} load     the 1-minute load
 *
 * @typedef {object} SessionRow   one Claude in tmux
 * @property {string} name         tmux session name (unique in a snapshot; a 2nd pane gets name + ':' + window)
 * @property {string} pane         '%12'
 * @property {number} panePid
 * @property {number} claudePid
 * @property {string|null} procStart   field 22 of /proc/<pid>/stat, as text
 * @property {string|null} sessionId
 * @property {string|null} why     null, or a CODES word: two_claudes ambiguous_session no_session stale_id root_claude args_hidden
 * @property {string} cwd
 * @property {string[]} args       start flags as found, without the resume flag; [] when argsHidden
 * @property {{pid:number,sessionId:string|null}[]} [extra]  other Claudes in the same pane, only when there are any (why = two_claudes)
 * @property {boolean} argsHidden  a flag looked like a secret, so none was written down; true also when why holds another code
 * @property {string|null} model   model last seen in the transcript
 * @property {string|null} branch
 * @property {string|null} sha
 * @property {string|null} ticket  'T-0247' when one is known
 * @property {'idle'|'busy'|'shell'|'waiting'|null} status  word of the session file
 * @property {boolean} dialog      a question is open
 * @property {{pid:number,comm:string,ticks:number,detached:boolean}[]} children  comm = program name only
 * @property {{id:string,description:string,running:boolean|null}[]} agents
 * @property {string[]} workflows  run ids
 * @property {{id:string,when:string,durable:boolean}[]} crons  no prompt text
 * @property {string|null} statusFile   path of its STATUS file, when one is found
 * @property {{path:string,bytes:number}|null} transcript
 *
 * @typedef {object} Snapshot
 * @property {string} at           ISO
 * @property {SessionRow[]} sessions   sorted by name
 * @property {{name:string,command:string}[]} others     tmux sessions without Claude: stay untouched
 * @property {{pid:number,parent:string,session:string|null,stopped:boolean}[]} strays  a Claude that is none of the sessions: outside tmux, or stopped in it; parent = program name, session = tmux name
 * @property {{where:string,line:number|null,what:string,kind:'types'|'starts',held:boolean}[]} typers  where = 'crontab' or a file; what = program or script name
 * @property {{held:boolean,holder:Holder|null,waiting:Holder[]}|null} proof   by /proc/locks
 * @property {{pid:number,session:string|null}[]} pushes
 * @property {number} load
 * @property {{tmux:string|null,claude:string|null,clients:number}} versions
 * @property {string[]} notLooked  names of the parts that could not be read
 *   Holder = {pid:number, session:string|null, detached:boolean}  (session = tmux name; detached = outlives its Claude)
 *
 * @typedef {object} Accounts     made by the engine from accounts.list() and liveNow({fresh:true}); holds no e-mail
 * @property {string[]} slots
 * @property {{slot:string|null,verified:boolean,code:string|null,checkedAt:string}|null} live
 * @property {string[]} [renewing]  slots whose saved sign-in is being renewed now (T-0431)
 *
 * @typedef {object} Check         {code, level, words, fix, about:string}  about = 'tmux', 'sessions', 'accounts', 'typers', 'proof', 'load', ...
 *
 * @typedef {object} RunRow
 * @property {string} id
 * @property {'dry'|'real'} kind
 * @property {string} from
 * @property {string} to
 * @property {string|null} flowBefore
 * @property {string} flowAfter
 * @property {string} startedBy
 * @property {'cli'|'page'} door
 * @property {string} state
 * @property {'PASS'|'WAIT'|'FAIL'|null} result    set at the end of the look: the worst level (WARN and SKIP count as PASS)
 * @property {string|null} wait    a CODES word
 * @property {string|null} failed  a CODES word: why the engine itself stopped
 * @property {string|null} backOf   the run this one hands back
 * @property {string} dir
 * @property {number} contract
 * @property {string|null} engineSha
 * @property {string} createdAt
 * @property {string|null} beatAt
 * @property {string|null} closedAt
 * @property {{sessions:number,agents:number,others:number,strays:number,typers:number}|null} counts
 */

// ---------------------------------------------------------------- signatures
/**
 * src/handover-snapshot.mjs (W2)
 *   openSnapshot({ box, config, scan })  config = config.handover ; scan = restarter.scan
 *     .take() -> Promise<Snapshot>       reads only; throws refuse('no_tmux'); any other part it cannot read goes to notLooked
 *     .checks({ snapshot, accounts, from, to }) -> Check[]    pure; one PASS row per subject that is fine; every code by say()
 *     .manifest() -> Promise<{files:Record<string,string>, leftOut:string[]}>   leftOut = paths passed over (its length is the count); files = path -> sha256 of skills, hooks, CLAUDE.md under config.sumRoots; never credentials or .claude.json
 *   snapshotPage(session, snapshot) -> string    text of snapshot/<name>.md
 *
 * src/handover-store.mjs (W1)
 *   openHandoverStore({ file, now }) -> { createRun(row, {quick}), run(id) -> RunRow|null, runs({limit}) -> RunRow[], openRun() -> RunRow|null (kind real),
 *     patch(id, {state,result,wait,failed,counts,flowBefore}), close(id, state), putLook(id, {snapshot,checks}), look(id) -> {snapshot,checks}|null,
 *     note({run,phase,session,step,what:'intent'|'done'|'fail',code}), last({run,phase,session,step}) -> StepRow|null, steps(run) -> StepRow[], end() }
 *   A step row's phase is the number n of PHASES. act() waits for its own proof and throws when it does not come.
 *     take(id, owner, staleBefore) -> { patch, close, putLook, beat, note } for this engine. An open run has one owner (a random id);
 *       another engine gets it only when its beat is older than staleBefore. All five refuse 'run_taken' once the run is closed or
 *       taken (beat is silent). patch() takes STATES and SIDE_STATES that are no end; close() takes END_STATES.
 *   openJournal({ store, run, owner }) -> { step({phase, step, session, probe, act}) -> Promise<{did:boolean, value}> }
 *
 * src/handover.mjs (W1): the one state machine; the CLI and the API call only this
 *   openHandover({ file, config, box, accounts, scan, flowWord, env, launchExec = box.exec, sha (text, or a function asked by run()), snapshot, onLine, page }) ->
 *   REAL RUNS (pull request 5). openHandover also takes: setFlow(word) -> void (chainFlow.set), sleep(ms), tools (tests only: any of
 *   holds idle judge talk keys park resume verify, in the shapes of those modules). config = config.handover plus BORROWED_KEYS.
 *   THE DOOR checks the owner and the passcode BEFORE each call marked (P). The engine cannot, it only writes down by and door.
 *     begin({from,to,flowAfter,startedBy,door, dryRun, fromAtLimit=false, parkLast=null (null = config), words=null}) -> RunRow
 *        dryRun true = a dry run. (P) dryRun === false = a real run, refused 'not_switched_on' unless config.send and config.park are true.
 *        fromAtLimit = no pause message: the desk writes the notes. Then call launch(id).
 *     (P) continue(id, {by, door, asLive=false, launch=true}) -> Promise<RunRow>    'Switch and continue', and also 'Retry' at any stop
 *     (P) abort(id, {by, door, launch=true}) -> Promise<RunRow>      only before the first exit, else 'too_late'
 *     (P) backOut(id, {by, door, launch=true}) -> Promise<RunRow>    from the first exit on: every session again under {from}
 *     (P) session(id, {name, action, by, door, launch=true}) -> Promise<RunRow>     action = SESSION_ACTIONS:
 *            snapshot_only = park it with the notes of the desk ; send_again = its last message may be sent once more ; accept = the owner looked, it is fine
 *     (P) back(id, {by, door, fromAtLimit=false, launch=true}) -> Promise<RunRow>   Hand back: a NEW run, from and to swapped, flowAfter = that run's flowBefore
 *        id null = the newest real run. They write the order down, and start the service when no engine works. launch: false = the
 *        caller does run(id) itself. A refusal throws as everywhere: not_now engine_works too_late no_run not_switched_on.
 *     held() -> run id | null    who holds the accounts (for accountsRoute). 'unknown' counts as held.
 *     begin(...) -> RunRow       see above; makes the row only
 *     run(id) -> Promise<View>   does it, here, in this process. A real run comes back at each stop for the owner, and closed at the end
 *     launch(id) -> Promise<RunRow>   does it in its own user service (systemd-run); the page uses begin() then launch()
 *     view(id = null) -> View|null    null = the newest run; reads the store only
 *     history() -> RunRow[]           newest first
 *     card(id = null) -> string|null  text of CARD.txt
 *     doctor() -> Promise<Check[]>
 *     choices() -> Promise<{slots:string[], live:string|null, flow:string|null, flows:string[]}>   for the start form
 *     end()
 *   realBox({ home, config, exec = realExec }) -> Box
 *   View = { run: RunRow, phases: [{n,name,label,state:'done'|'now'|'next'|'fail'}], alive: boolean, sessions: SessionRow[],
 *            snapshot: Snapshot without sessions | null, checks: Check[], steps: StepRow[],
 *            options: { fromAtLimit, parkLast: string[], ending: null|'abort'|'back_out', actualFrom: string, actualTo: string, asLive: boolean },
 *            waiting: { code, level, words, fix, names: string[], owner: boolean, at } | null    owner true = the engine has stopped and waits
 *                     for the owner; false = the engine goes on by itself and shows why it waits. run.wait is its code.
 *            card: { title, lines: string[] } | null    the owner step: the exact text for the page, the CLI and the card
 *            actions: string[]    of ACTIONS: the buttons that may be shown now ([] for a dry run)
 *            progress: ProgressRow[] }     one for each session, in the order of sessions; [] for a dry run
 *   ProgressRow = { name, state, code: string|null, words: string|null, fix: string|null, packet: 'own'|'desk'|null, parkedAt, startedAt, marker: boolean|null, prefix: boolean|null, actions: string[] }
 *        state: 'waits' | 'told' | 'ready' (notes written) | 'parked' | 'started' | 'back' (answered, conversation whole) | 'accepted' | 'cancelled' ; times are ISO or null
 *   StepRow = { seq, phase, session, step, what, code, at }
 *
 * src/handover-api.mjs (W3), local listener only, owners only
 *   A real run, each with body.passcode (src/handover-door.mjs), each -> 202 RunRow:
 *   POST /api/handover/start          {from,to,flowAfter,fromAtLimit,parkLast,words}
 *   POST /api/handover/<id>/continue {asLive} | /abort | /back-out | /back {fromAtLimit} | /session {name,action}
 *   In an answer view().card is called `step` (card is the text of CARD.txt); the list has real: true when a real run is switched on.
 *   GET  /api/handover          -> { runs: RunRow[], last: View|null, card: string|null, choices }
 *   GET  /api/handover/<id>     -> { ...View, card }
 *   POST /api/handover/dry-run  {from,to,flowAfter} -> 202 RunRow
 */
export const ROUTES = { list: '/api/handover', dryRun: '/api/handover/dry-run', start: '/api/handover/start' };
