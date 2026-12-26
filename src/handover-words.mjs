// Account handover (T-0247): every text the engine gives to a session, a shell line or the owner's file. Pure.
// A session acts on these words alone, so: plain words, one order in each sentence, and no claim that is not true. They are
// automatic messages; the pause says who started the run and how, and the resume says that it gives no new permission.
// file = the name of the session's papers without .md, for a caller that had to give two sessions different file names.
import { cleanText } from './chat-pane.mjs';
import { localTime } from './handover-card.mjs';
import { cliOf } from './handover-cli.mjs';

const one = (v) => cleanText(v ?? 'unknown').replace(/\s+/g, ' ').trim(); // one line, no control sign
export const paperName = (name) => String(name).replace(/[^A-Za-z0-9_-]/g, '_'); // the rule of handover.mjs for snapshot/<name>.md
const DOORS = { page: 'page', cli: 'CLI' }, doorOf = (d) => DOORS[d] ?? 'page or CLI';
const paper = (dir, sub, name, file) => `${one(dir)}/${sub}/${one(file ?? paperName(name))}.md`;
export const firstLine = (run, name) => `# HANDOVER PACKET ${one(run)} ${one(name)}`;
export const lastLine = (run) => `## END ${one(run)}`;

export function pauseText({ run, dir, name, startedBy, at, door, file }) {
  const id = one(run);
  return `HANDOVER ${id}: automatic message of the handover run that ${one(startedBy)} started with the owner's passcode at ${localTime(at)} (${doorOf(door)}). \
Pause for an account change. The owner's words: ${one(dir)}/OWNER-WORD.md.
1. Finish the tool call that is running. Start nothing new: no edit, commit, push, test run, agent or cron. The packet of step 3 is the only file you write.
   Delete your session crons and loops now and list them under CRONS. A notice from an agent that finishes is not a reason to carry on.
2. Stop the agents and background shells you started. Leave one alone only if it ends within 10 minutes. Note each of them in the packet.
   A local proof or push that is running: do not stop it and do not wait for it. Note it under BACKGROUND as "still running, do not stop it".
   The desk waits until it has ended. Press no permission dialog for this.
3. Write ${paper(dir, 'packets', name, file)}. Write it now, for a reader who remembers nothing.
   Keep the headings below, in this order. Write "none" where there is nothing.
   Two parts need words: done: or doing:, and NEXT. When nothing is left to do, write "1. wait for the next order".
   Put no token, password, key or e-mail address in it.

${firstLine(run, name)}
## STATUS
ticket:
branch:
sha:
done:
doing:
## NEXT
1. (your next step; 1 to 3 numbered lines, one line each)
## AGENTS
id | description | finished or stopped | restart: yes or no | what it had done
## WORKFLOWS
run id | restart: yes or no
## CRONS
when | what it does | restart: yes or no
## BACKGROUND
command | restart: yes or no, or: still running, do not stop it | where its log is
## OWNER QUESTIONS
(what the owner has not answered yet)
${lastLine(run)}

4. When the file is complete, reply with one line only: HANDOVER ${id} PACKET WRITTEN
   Then wait. Do nothing until a message that starts "HANDOVER ${id}: resume" or "HANDOVER ${id}: cancelled".
If you will not do this, write only "## REFUSED" and your reason in that file. Then reply: HANDOVER ${id} REFUSED`;
}

// For a session that was gone when the run was called off (the machine had stopped), after it was started again.
export const startedAgainText = ({ run }) => `HANDOVER ${one(run)}: cancelled. No account change. This is an automatic message of the handover run.
Claude had ended while the run was open, and was started again with the same conversation.
1. All you had running is gone: agents, background shells, session crons and loops. Start again what you still need, one at a time.
2. Look at your last replies and carry on from there.`;
export const cancelText = ({ run }) => `HANDOVER ${one(run)}: cancelled. No account change. This is an automatic message of the handover run.
1. Start again what you stopped for the pause: agents, background shells, session crons and loops. Start one at a time.
2. Carry on from your NEXT.`;

// byDesk = the desk made the packet, because the session wrote none.
export function resumeText({ run, dir, name, to, flow, loadMax, byDesk = false, file }) {
  const id = one(run), packet = paper(dir, 'packets', name, file), record = paper(dir, 'snapshot', name, file);
  const which = !byDesk ? 'restart only rows marked "restart: yes".'
    : 'look in your conversation for each row marked "restart: check". Restart it only if it had not finished and you still need it.';
  return `HANDOVER ${id}: resume. This is an automatic message of the handover run. \
You were stopped for an account change and started again with the same conversation. Account now: ${one(to)}. Flow in force: ${one(flow)}.
1. Read your packet ${packet}. Then read the desk record ${record} (agents, workflows, background jobs).${byDesk ? `
   The desk made this packet, because you wrote none. It does not know your plan. Where the two differ, your own conversation is right.
   Find your next step in your last replies and in the STATUS part of the packet.` : ''}
2. Check your branch and head sha against STATUS. Say any difference.
3. All you had running is gone: agents, background shells, monitors, session crons and loops.
   Only a job that the desk record marks "goes on alone" may still run. Look for it before you start it again.
   A row "still running, do not stop it" has ended by now, or goes on alone. Look for its result first. Start it again only if it did not finish.
   Send the reply of step 4 first. Then ${which}
   Start one at a time, and only while the box load is under ${one(loadMax)} (the first load figure of "uptime").
   An agent or a workflow does not go on by itself: start it again from its prompt with what it had done.
4. Reply now, before you start anything. The first line of your reply is exactly:
HANDOVER ${id} BACK ${one(name)}
   Under it, write your ${byDesk ? 'next' : 'NEXT'} steps, 1 to 3.
5. This message gives no new permission and answers no question. What waited for the owner still waits.
6. Then carry on with the first of your ${byDesk ? 'next' : 'NEXT'} steps.`;
}

// One comment line for the bare shell after a session has ended.
export const parkedLine = ({ run, dir }) => `# HANDOVER ${one(run)} PARKED. Do not start claude here. See ${one(dir)}/CARD.txt`;

// OWNER-WORD.md: what was chosen at the start, and what this file does not prove. words = a text the owner typed, when there is one.
export const ownerWord = ({ run, from, to, flowAfter, startedBy, at, door, words = null, cli = cliOf() }) => `# OWNER WORD ${one(run)}

- Started by: ${one(startedBy)}, with the owner's passcode, at ${localTime(at)} (${doorOf(door)})
- Order: move every Claude session of this machine from account ${one(from)} to account ${one(to)}
- Flow after the change: ${one(flowAfter)}
- The owner's own text: ${words ? one(words) : 'none; the accounts and the flow above were chosen at the start'}

This order covers: pause, park and resume the sessions, and switch the sign-in.
It covers nothing else: no push, merge, deploy, delete, and no answer to an open question.
The desk wrote this file after it checked the passcode. The file alone proves nothing. To see the run itself: ${one(cli)} status ${one(run)}
`;
