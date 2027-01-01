# Account handover

A handover moves every Claude session of this machine from one Claude account to another, and back, without losing a conversation.
A conversation is a file on this disk and belongs to no account. So one sign-in that works brings every session back.

It has 7 steps: Look, Hold, Pause, Park, Switch, Resume, Verify.

**A real run is off until `handover.send` and `handover.park` are both `true` in the config.** Until then the page says so, and only the
dry run works.

## What it says

The **Handover** tab and `node bin/handover.mjs status` say the same three things at each moment:

- **Now**: what happens.
- **Waits for**: what holds it up, or "Nothing".
- **You**: the one thing you do next.

## The first real run, step by step

Do this at a quiet hour, with time to stay near for about an hour.

1. **Set the five settings of this machine** in the config of the desk, under `handover` (each one is in `docs/config.md`):
   - `proofLock`: the lock file of a long local test run. Without it a real run is refused.
   - `typerFiles`: the scripts that type into tmux or start Claude, for example the watchdog. Without them nobody warns you about one.
   - `tmuxStart`: the line that starts tmux as the start of the machine does. Without it you get a general line after a stop of the machine.
   - `keeperStart`: the line that keeps one client on tmux. Without a client the run sends no key.
   - `windowOptions`: the tmux options of your sessions. Without them a watchdog may not know a session that the run had to make again.
   A dry run and `node bin/handover.mjs doctor` warn about each one that is missing.
2. **Sign in to both accounts.** On the Accounts page both names must be there. The one that is live now is your From.
   To sign in: press Add account, open the link in a browser where that account is the signed-in Claude account (check the name at the
   top right first), and paste the code. Leave **Use now** unticked: the run does the switch.
   Each row shows the day its sign-in ends. Sign in again before that day, about once a month for each account.
3. **Close the Claude sessions on other computers that type into this machine**, or tell each one to wait.
   They could type `claude --continue` into a window that has just been closed.
4. **Look at what the helpers do.** `node scripts/handover-holds-install.mjs` prints how cc-watchdog and the crontab lines learn to wait
   during a run. The person who looks after the desk applies it once, with `--apply`.
5. **Switch it on.** Set `handover.send` and `handover.park` to `true` and restart the desk. Then run `node bin/handover.mjs doctor`.
6. **Dry run.** Handover tab: choose From, To and Flow after, press **Dry run**. Open **Checks**. Clear each FAIL; let each WAIT end.
7. **Start.** Type your desk passcode, press **Start**.
   Each session is asked to stop and to write its notes. When it is at rest it is ended; its tmux window stays.
   This can take an hour. The page shows each session, and a button where one needs you.
8. **Wait for "Ready to switch".** All sessions have ended and the old account is saved. Nothing goes on until you say so.
9. **Press Switch and continue**, with the passcode. The desk switches the account and starts one session as a trial.
   When it answers and its conversation is whole, the others follow, a few at a time.
10. **Check.** The line "Live account: ..., asked Anthropic at ..." names the new account, and the page says "Done". It says so only when every session
   is open; else it names what is not open and gives you the lines to type.
   `/status` inside a session can still show the old name; ignore it.
11. **Go back later** with **Hand back** on that run. It is a new run the other way, with steps 6 to 10 again.

You can close the page at any time. The run is a service of its own (`desk-handover`): a restart of the desk does not end it.

## The buttons

Each one needs your desk passcode, the one you sign in to the desk with. It is never kept. After 5 wrong ones the door is closed for
15 minutes, for the page and the shell together.

| Button | In a shell | When |
|---|---|---|
| Start | `node bin/handover.mjs start --from a --to b --flow-after word` | No run is open. |
| Switch and continue, Continue | `node bin/handover.mjs continue` | It waits for you, or the engine stopped. Each step is looked at first; nothing is done twice. |
| Continue with the account that is live | `node bin/handover.mjs continue --as-live` | You signed in by hand with `claude /login`. Also while it backs out. |
| Abort | `node bin/handover.mjs abort` | No session was ended by the run yet. The sessions are told to go on. One that has gone in the meantime is started again, or the page gives you its line. |
| Back out | `node bin/handover.mjs back-out` | Sessions have ended. They start again under the old account. |
| Hand back | `node bin/handover.mjs back` | The newest run is done. |
| Park with what the desk knows | `node bin/handover.mjs session <name> --snapshot-only` | A session writes no notes. The desk writes them. |
| Send again | `node bin/handover.mjs session <name> --send-again` | A message may not have arrived. Look at the session first. |
| All of them are fine | `node bin/handover.mjs accept-all` | More than one session did not answer as expected, and you looked at each one. |
| Close this run | `node bin/handover.mjs close` | The desk was changed while the run was open, or one session can never start and Back out is not possible. The page then names what is not open, with its lines. |
| It is fine | `node bin/handover.mjs session <name> --accept` | You looked at a session that did not answer as expected. |

**From is at its limit** (`--from-at-limit`): the sessions cannot answer any more, so no message is sent. The desk writes the notes from
what it can read, and a helper that is at rest is ended with its session.

## In a shell

It works with the desk down. Type each command in the folder of the desk, with Node 22.
The page, the card and the command itself always show it with whole paths. That line works in any folder: copy it from there.

```bash
node bin/handover.mjs start --dry-run --from <account> --to <account> --flow-after <word>
node bin/handover.mjs status
node bin/handover.mjs card
node bin/handover.mjs doctor
```

These four need no passcode. An order of a real run needs a terminal and asks for the passcode there, without showing it. There is no
option for it. After an order the command shows each change; Ctrl-C ends the showing, not the run.
Exit: 0 fine, 2 wrong use, 3 something fails, 4 it waits for you.

## When something goes wrong

| What you see | Do this |
|---|---|
| The engine has stopped | Press **Continue**. |
| The sign-in of the new account does not work | Sign in to it again on the Accounts page, then **Continue**. Or **Back out**. |
| No account works | In a shell: `claude /login`, sign in to any account, `/exit`, then `node bin/handover.mjs continue --as-live`. |
| The live sign-in is older than the saved one | Nothing was overwritten. Press **Continue** once. If it stays, do the row above. |
| The browser was at another account | Nothing was changed. Sign in to the right account and begin again. Use **Replace what is saved** only when that account is right for the name. |
| The Accounts page says that a handover is open | Right: only the run may switch now. Finish or stop it. |
| The Accounts page says that its folder cannot be read | The desk runs, only the accounts do not. Make the folder that the page names (`paths.accountsDir` in `config.json`) one that your user can read and write (mode 700), then open the page again. |
| A prompt on the Prompts tab or in the chat stays Queued | Right while a handover is open: the desk types nothing into a session. It is sent when the handover has ended. |
| The desk is down | `node bin/handover.mjs status`, then `node bin/handover.mjs continue`. |
| "Ended, 1 session is not open" | The run is over, but that session is down. The page, the card and `status` show its lines, one command each. Copy and type them one at a time. |
| "not proven open" | A program that runs may have that conversation open. Look first with the line shown. Never open a conversation twice. |
| The exit question of a session names a "shell" | A helper that waits on a command of its own shows there as a "shell", not as a helper. The run never ends that by itself: it asks you. Let it finish, or stop it in that session, then **Continue**. |
| It asks you to look at a session with "[Pasted text ...]" in its box | A long text shows only as "[Pasted text #n +m lines]", so after a stop at that moment the run cannot prove that the text is its own. Look: press Enter there when it is, else clear the box. Then **Continue**. |
| Nothing works | Follow `CARD.txt` in the folder of the run, then `resume-by-hand.sh`. |

Never force a session to end. While a run is open do not start Claude in a closed window, and do not use `cc-account`.

## Read the checks

| Word | Meaning |
|---|---|
| FAIL | Fix this first. |
| WAIT | Fine later: something is still running. |
| WARN | You should know this. |
| SKIP | Not looked at. |
| PASS | Fine. |

A dry run reads the sessions, their branches and helpers, what else types into tmux, a running proof or push, the load, and who is
signed in. It sends nothing and stops, starts and switches nothing. The desk never chooses To for you.
It also asks whether the saved sign-in of To works now, and says the day it ends. With 10 days or less left that line is a WARN. It renews nothing.
With `accounts.renew` on (see "The life of a saved sign-in" in [sign-in.md](sign-in.md)) it says "is ready until" and the date. It is WAIT while To is being renewed: look again in a minute.
A run waits for such a renewal, 3 minutes at most, and never ends it. It starts none while it is open, so the card says before which time you must press **Switch and continue**.

## The folder of a run

| File | What it is |
|---|---|
| CARD.txt | The steps by hand, with your session names. Works with the desk down and no Claude running. |
| resume-by-hand.sh | The command that brings back each session. Read it first; nothing runs it for you. |
| sessions.tsv | Each session with its conversation id, folder and start flags. |
| snapshot/ | One page for each session: agents, workflows, background programs. |
| packets/ | The notes that each session wrote for itself, or the desk for it. |
| OWNER-WORD.md | What you chose at the start. |
| sums/manifest.json | Checksums of the skills, hooks and rules, compared at the end. |
| run.json, log.txt | The run itself and its lines. |

A card is as old as its run. Before a change by hand, do a new dry run.

## What is never written

Tokens, credential files or their hashes, the passcode, e-mail addresses, the text of a screen or a conversation, and the prompt of an
agent (only its short description). Notes that seem to hold a secret are refused. A wrong passcode leaves only its time and your name.
The folder of a run is open to you alone (0700, files 0600).

## What waits while a run is open

The file `HOLD` in `handover.runsDir` says that a run is open. While it is there, the desk refuses a switch of the account, a sign-in again
to the live one and a restart of the sessions, at the local and at the public address. It also types no prompt of the Prompts tab or
of the chat, and presses no Stop: a prompt stays Queued, says why, and is sent when the run has ended.
This holds with the Handover tab off too, because a shell can start a run without it. Only the run, or `doctor` when no run is open,
takes the file away. Do not delete it yourself.

## What can type into a session

Every file of the desk that can type into tmux, start or end a program, or that holds such a command. A test (HND-T84) searches the code
and fails when a file is missing here. "asks" = it looks for `HOLD` right before the first key.

| File | What it does | Rule | Why |
|---|---|---|---|
| `src/modules/ci/index.mjs` | ends its own gh and git reads when CI is disconnected | no need | It ends only children that it started itself. |
| `src/usage.mjs` | ends its own docker read when the use of your app is disconnected | no need | It ends only the docker client that it started itself. |
| `src/signin-reset.mjs` | ends its own command that sends a reset link, after 10 seconds | no need | It ends only the program that it started itself, and types nothing. |
| `src/prompts.mjs` | types the line of a queued prompt; looks at the pane mode before each key | asks | It would wake a session that has just been told to stop. |
| `src/chat-api.mjs` | opens the pane for the chat | asks | It hands the question on to the sender of the chat. |
| `src/chat-pane.mjs` | pastes a chat prompt, presses Enter or Escape | asks | Stop asks here; a prompt is asked for by the sender, src/chat-send.mjs, before its first byte. |
| `src/sessions.mjs` | Restart sessions; types the line of a prompt for src/prompts.mjs | asks | Asked before the first key of each window; looks at the pane mode before each key. After `/exit` it goes on to the start, so no session is left without its Claude. |
| `src/accounts.mjs` | starts and ends the program of a sign-in | no need | It is no session and has a folder of its own. The run itself may ask you for a sign-in. The change of the live account does ask. |
| `src/accounts-renew.mjs` | starts the program that renews a saved sign-in | no need | It is no session, types nothing and has a folder of its own. src/accounts.mjs looks for `HOLD` right before it starts one. |
| `src/handover.mjs` | gives you the start line of a session | no need | Text for a person; the keys are pressed by src/handover-keys.mjs. |
| `src/handover-keys.mjs` | presses the keys of the run | the run itself | It holds the sessions, and looks at the window before each key. |
| `src/handover-talk.mjs` | pastes the messages of the run | the run itself | It holds the sessions. |
| `src/handover-return.mjs` | starts the sessions again, or gives you the line | the run itself | It holds the sessions, and first looks whether the conversation is open anywhere. |
| `src/handover-resume.mjs` | builds the start line | the run itself | It is typed by src/handover-keys.mjs only. |
| `src/handover-window.mjs` | makes a window that was lost | the run itself | Only when no tmux session of that name is there. |
| `src/handover-idle.mjs` | looks whether a session is at rest | no need | It only reads the screen with the same module as the chat. |
| `src/handover-snapshot.mjs` | searches scripts for these words | no need | It only reads those scripts. |
| `src/handover-card.mjs` | writes the commands for you | no need | Text for a person; nothing runs it. |
| `src/handover-contract.mjs` | holds the words of each stop | no need | Text for a person; nothing runs it. |
| `src/limit-process.mjs` | writes the start line of a session into the resume plan after a usage limit | no need | Text only; the restart itself goes through src/sessions.mjs, which asks. |
| `src/server.mjs` | ends the desk itself with the signal it was given, after the clean-up | no need | It signals only its own process. |
| `src/mac-reporter.mjs` | ends its own upload when it hangs | no need | It is the program that it started itself, on the other machine. |
| `bin/ci-run.mjs` | starts and ends one test command | no need | It is the program that it started itself, outside tmux. |
| `scripts/export-oss.mjs` | runs git and other tools for the public copy | no need | Started by hand; it knows no session. |
| `scripts/handover-holds-install.mjs` | searches the crontab for these words | no need | It only reads them, and puts the question for `HOLD` into the lines. |
| `scripts/report-runner.mjs` | opens a window of its own for each report and ends that window | no need | It types into no session: the words go in at the start of its own window, and it ends only the name it gave. |
| `scripts/time-relay-install.mjs` | sets two tmux hooks that run one printf into a log file | no need | It types into no session: it only writes down that somebody else typed, with the time and the name of the session. |
| `scripts/t0215-proof.mjs` | starts and ends a test desk | no need | It is the program that it started itself, in a scratch folder. |

Programs outside the desk (cc-watchdog, the crontab lines) ask because `scripts/handover-holds-install.mjs --apply` put the question there.

## On, off, and the folders

- The handover is a module. It is on when `config.json` says `"handover": { "enabled": true }`, or when you connect it on the Modules page. The page wins.
- It needs two other modules: Sessions and Claude. Claude goes off only together with the handover.
- While a run is open, no module goes on or off.
- Handover off takes the tab away. It does not take the hold away: a run that the shell began still holds the accounts.
- The engine, the shell and `scripts/handover-holds-install.mjs` read the same folders:
  - Claude: `paths.claudeDir` and `paths.accountsDir` of the config, then a Claude connector, then the Modules page.
  - Runs: `handover.runsDir` of the config, then of `config.example.json`. Set it in `config.json` only.
- `handover-holds-install.mjs` knows the script that starts your sessions at boot by its name: `start-sessions.sh` or `start-<word>-sessions.sh`.

## Who can do it

Owners, at the local address of the desk only. The public address answers 404 and shows no tab. The name on the page alone starts a dry
run and no more. Keys: `docs/config.md`, `handover`.
