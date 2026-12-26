// Account handover (T-0247): the papers of a run for a person who has only a shell. CARD.txt says what to do,
// resume-by-hand.sh holds the exact command of each session, sessions.tsv the list. Pure text; nothing here runs anything.
import { quote } from './handover-cli.mjs';
import { FILES } from './handover-contract.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export { quote };
const plain = (s) => String(s ?? 'unknown').replace(/[\x00-\x1f\x7f]+/g, ' '); // one line, so no text can end a comment
// The time of this machine, for people: 2026-12-24 23:45
export function localTime(at, seconds = false) { const d = new Date(at), two = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}${seconds ? `:${two(d.getSeconds())}` : ''}`; }
const STILL = 'ps -C claude,claude.exe -o pid,tty,args';
const flagHidden = (s) => s.argsHidden || s.why === 'args_hidden';
export const resumeCommand = (s) => (UUID.test(s.sessionId ?? '') && !s.cwd.includes('[hidden]') ? ['claude', '--resume', s.sessionId, ...s.args].map(quote).join(' ') : null);

// One quiet session first as the trial, then the ones the config names, then the rest.
export function resumeOrder(sessions, parkLast = []) {
  const busy = (s) => s.agents.filter((a) => a.running !== false).length;
  const named = parkLast.map((n) => sessions.find((s) => s.name === n)).filter(Boolean);
  const rest = sessions.filter((s) => !named.includes(s)).sort((a, b) => !resumeCommand(a) - !resumeCommand(b) || busy(a) - busy(b) || (a.name < b.name ? -1 : 1));
  return [...rest.slice(0, 1), ...named, ...rest.slice(1)];
}

export function sessionsTsv(sessions) {
  const cell = (v) => plain(v ?? '');
  return [['name', 'session_id', 'cwd', 'flags_json', 'branch', 'sha', 'pane', 'claude_pid', 'problem'],
    ...sessions.map((s) => [s.name, s.sessionId, s.cwd, JSON.stringify(s.args), s.branch, s.sha, s.pane, s.claudePid, s.why])].map((r) => r.map(cell).join('\t')).join('\n') + '\n';
}

// Each Claude that has no block of its own, so that nobody takes the list for all of them.
function leftOut(snapshot) {
  if (snapshot.notLooked.some((x) => ['processes', 'sessions'].includes(x))) return 'not known, the list of programs could not be read. Look yourself, see below.';
  const out = [...snapshot.strays.map((x) => `Claude ${x.pid} ${x.session ? `in tmux session ${x.session}${x.stopped ? ', stopped with Ctrl-Z' : ''}` : `outside tmux, under ${x.parent}`}`),
    ...snapshot.sessions.flatMap((s) => (s.extra ?? []).map((x) => `Claude ${x.pid} in the pane of ${s.name}, conversation ${x.sessionId ?? 'not known'}`))];
  return out.length ? plain(out.join('; ')) : 'no other Claude was seen.';
}

export function resumeScript({ run, snapshot, parkLast = [], projects }) {
  const list = resumeOrder(snapshot.sessions, parkLast);
  const head = `#!/bin/sh
# RESUME BY HAND, run ${run.id}, looked at ${localTime(snapshot.at)}
# Not in this list: ${leftOut(snapshot)}
# This is a list to read, not a program. The desk never runs it. If you run it whole, it stops at once.
#
# USE IT ONLY WHEN: the sessions have ended, and the desk cannot start them again (the desk is down, or tmux was lost).
# DO NOT USE IT WHILE a session still runs: the same conversation opened twice damages it.
#
# BEFORE THE FIRST ONE
#   See what still runs:          ${STILL}
#   See which windows are there:  tmux ls
#   Check who is signed in:       start "claude" in any folder, type /usage, then type /exit
#
# FOR EACH SESSION BELOW, in this order. Do the first one, see that it answers, then go on.
#   Window still there:  run line A, then type line B in that window. Leave the window with Ctrl-b, then d.
#   Window lost:         run line C. It makes a window with a plain shell. Then do line A, and type line B in it.
#   Skip a session that is in the "what still runs" list. No more than 3 at once.
#   A resumed session does nothing by itself. Tell it: You were stopped for an account change. Look at your last work and go on.
echo 'This is a list of commands to read and copy, not a program.'; exit 1
`;
  const made = new Map(), given = new Map(); // tmux session -> the block whose line C makes it ; conversation -> the block that has its command
  const blocks = list.map((s, i) => {
    const go = resumeCommand(s); const title = `\n# ---- ${i + 1} of ${list.length}: ${plain(s.name)}   (branch ${plain(s.branch)}, helpers seen: ${s.agents.length})\n`;
    const flags = flagHidden(s) ? '# A START FLAG IS HIDDEN: it looked like a secret, so no flag of this session was written down. Add its flags by hand.\n' : '';
    if (!go) return `${title}${flags}# No command: its conversation or folder is not known (${plain(s.why ?? 'its folder name was not written down')}). In its folder, "claude --resume" shows a list to pick from:\n# cd ${quote(plain(s.cwd))}\n`;
    if (given.has(s.sessionId)) return `${title}# No command: it is the same conversation as ${given.get(s.sessionId)}. Do not start it here too.\n`;
    given.set(s.sessionId, plain(s.name));
    const tmuxName = s.name.split(':')[0], shared = snapshot.sessions.some((o) => o !== s && o.name.split(':')[0] === tmuxName), first = made.get(tmuxName);
    if (!first) made.set(tmuxName, plain(s.name));
    const target = s.name !== tmuxName ? `=${s.name}` : shared ? s.pane : `=${tmuxName}`; // more than one Claude in it: the pane itself
    const make = first ? `tmux new-window -d -t ${quote(`=${tmuxName}:`)}` : `systemd-run --user --scope tmux new-session -d -s ${quote(tmuxName)}`;
    const where = shared ? `# ${plain(tmuxName)} holds more than one Claude.${first ? ` Window lost: do line C of ${first} first.` : ''} After line C, go between its windows with Ctrl-b, then n.\n` : '';
    const odd = s.why && s.why !== 'args_hidden' ? `# CHECK FIRST: ${plain(s.why)}. This may not be the right conversation.\n` : '';
    return `${title}${flags}${odd}${where}# conversation file: ${plain(s.transcript?.path ?? `${projects}, ${s.sessionId}.jsonl`)}
# A
tmux attach -t ${quote(target)}
# B
cd ${quote(s.cwd)} && ${go}
# C
${make} -c ${quote(s.cwd)} 'exec bash -l'
`;
  });
  return head + blocks.join('');
}

export function cardText({ run, snapshot, checks, cli, page = null, now = null, hold = null, notBack = [] }) { // now = the next step of the owner in a real run
  const open = checks.filter((c) => c.level === 'FAIL' || c.level === 'WAIT'); const seen = checks.filter((c) => c.level === 'WARN' || c.level === 'SKIP');
  const rows = (list) => list.map((c) => `  - ${plain(c.words)}\n    Do this: ${plain(c.fix)}`).join('\n');
  return `ACCOUNT HANDOVER CARD
Run ${run.id} (${run.kind === 'dry' ? 'dry run: it looked, it changed nothing' : 'real run'})
From account ${run.from} to account ${run.to}. Looked at ${localTime(snapshot.at)}.
You need only a shell on this machine. No Claude session and no web page is needed.
${run.kind === 'real' ? `
NOW: ${run.closedAt ? `this run has ended (${run.state}).` : now ? `${plain(now.title)}\n${now.lines.map((l) => `  ${plain(l)}`).join('\n')}` : 'the engine works. See: ' + cli + ' status'}

THE RUN
  Go on, or try again:    ${cli} continue
  With the live account:  ${cli} continue --as-live   (after claude /login and /exit)
  Before the first exit:  ${cli} abort
  After it:               ${cli} back-out   (every session again under the old account)
  Take all as they are:   ${cli} accept-all   (one alone: the line that  ${cli} status  shows for it)
  Close every Claude on other computers that types into this machine, or tell it to wait.
${notBack.length ? `\nNOT OPEN AT THE END, ${notBack.length}: type these lines, one after the other, in a plain shell\n${notBack.map((x) => `  ${plain(x.name)}${x.unsure ? ' (it may be open: look first)' : ''}\n${x.lines.map((l, i) => `    ${i + 1}. ${plain(l)}`).join('\n')}`).join('\n')}\n` : ''}
WHAT STAYS OFF until this run ends
  cc-watchdog, the timed lines that type into sessions, and the start at boot of other Claude sessions. They look for this file: ${hold}
  Also after a stop of the machine: go on with this run first. It starts the sessions; the start at boot does not.
  They are on again when the run has ended. To see it:  ls ${hold}   says "No such file", and  ${cli} doctor  says "hold: fine".
  What the start at boot left out does not come by itself then: look at the @reboot lines of  crontab -l  and run them once by hand.
` : ''}
WHERE THINGS ARE
  This folder:            ${run.dir}
  The sessions:           ${run.dir}/${FILES.sessions}
  One page each:          ${run.dir}/${FILES.snapshot}/
  Start them by hand:     ${run.dir}/${FILES.resume}
${page ? `  Web page:               ${page}\n` : ''}
SEE WHAT HAPPENED (works with the desk down)
  ${cli} status
  ${cli} card
  Look again:
  ${cli} start --dry-run --from ${run.from} --to ${run.to} --flow-after ${run.flowAfter}

WHAT WAS SEEN
  ${snapshot.sessions.length} Claude sessions, ${snapshot.others.length} other tmux sessions (these stay untouched).
${open.length ? `NOT READY, ${open.length} to clear first:\n${rows(open)}` : '  Nothing stops a handover.'}

THE SESSIONS (name, folder, conversation)
${snapshot.sessions.map((s) => `  ${plain(s.name)}   ${plain(s.cwd)}   ${plain(s.sessionId)}${flagHidden(s) ? '   A START FLAG IS HIDDEN, add it by hand' : ''}`).join('\n') || '  none'}

${seen.length ? `GOOD TO KNOW, ${seen.length}:\n${rows(seen)}\n` : ''}
CHANGE THE ACCOUNT BY HAND (${run.kind === 'real' ? 'only when the engine cannot go on' : 'a real run does this for you'})
  Do a dry run just before you begin. An old list can miss a new session.
  1. Close every Claude session on other computers that types into this machine, or tell it to wait.
  2. In each session, ask it to finish, stop its helpers and write down its next steps. Wait until it is quiet.
  3. In each session, type /exit. If it asks, choose to exit and stop the tasks. Do not choose "Move to background".
  4. See that none is left. This must show the heading line only:
       ${STILL}
     One left would renew the old sign-in, and the saved copy could stop working.
  5. Change the account:
       With the desk up:    Accounts page, Use beside ${run.to}. This also saves ${run.from}.${run.kind === 'real' && !run.closedAt ? '\n         Only after this run has ended (abort or back-out): the desk refuses it while the run is open.' : ''}
         If it says that the live sign-in has expired: start "claude" once, type /exit, then press Use again.
       With the desk down:  type  claude /login  and sign in as ${run.to}. Then type /exit.
         This does not save ${run.from}. To go back, sign in as ${run.from} the same way.
  6. Check it: start "claude" in any folder, type /usage, then /exit. /status can still show the old name; ignore it.
  7. Start the sessions again: read ${run.dir}/${FILES.resume}

SIGN IN AGAIN, when an account no longer works
  1. Accounts page, Add account, name ${run.to}. Untick Use now when a run is open: the run does the switch.
  2. Open the link in a browser where ${run.to} is the signed-in Claude account. Check the name at the top right first.
  3. Paste the code, press Save account and wait until the page shows the account.
     If it says that the browser was at another account: sign in to ${run.to} there and begin again. Use "Replace what is saved" only when that account is right.
  With the desk down: type  claude /login  in any shell.

DO NOT
  Do not start Claude in a window you have just closed, until the account is changed.
  Do not use cc-account while you change the account.
  Do not open the same conversation twice.
A conversation does not belong to an account. Any one account that works brings every session back.
`;
}
