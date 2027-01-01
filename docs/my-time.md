# My time

The desk counts the time of one person, the time keeper, for each group of work. A group can have a daily limit.
The feature is off by default. The shapes and refusals are in `src/time-contract.mjs`.

## What is counted

The desk keeps moments: a time, a repo, a ticket, a session name. It never keeps message text, answer text, a title or a path.

- A message that the person wrote in a session on this machine.
- A message from another machine (`<inbox>/<machine>.moments`).
- An answer on a question page, handed in with `desk time answer T-0001 <iso time>`.
- A look at a desk page, while the tab is in front and there is input.
  A browser that a program drives sends none. A page where nobody chose a name in "I am" (or signed in) sends none.
- A timer, and minutes added by hand.

## How minutes are made

- A gap up to `gapMin` between two moments counts in full, for the later moment.
- After a longer gap, a message or an answer counts `leadMin`. A page look counts nothing.
- One minute counts once, also with two machines or two sessions.
- A timer wins over the other moments of its minutes. It stops at `timerMaxMin` and at the day start.
  A timer that stopped keeps its time when `timerMaxMin` gets shorter.
- The group comes from the ticket, then the repo of the ticket, then the session, then the repo. No match is Other.
  The name of the home folder is never a repo name.
- A page look with no ticket belongs to the group of the last message, answer or ticket page, inside the gap.

## What is not counted

The page shows a number for each of these. In doubt, a message does not count.

- Relay: a message that another program typed into a tmux session, or that starts with one of `relayStarts`.
- Unclear: a message in a tmux session before the hook was there, or in a session that the desk did not know.
  Also a queued message, when a relay went into the same session in the 30 minutes before it.
  Also the first message of a session that was started with a prompt as an argument. Its transcript marks it as typed.
  The desk sees this on its own machine only, and only where there is a `/proc` folder.
- Skipped: a line over 16 MB.
- Text that was in the files before the first start. Calls and other machines: add them by hand.

A replaced or shorter transcript is read again from its start. No message counts twice.

With the tmux mouse on, a click in an attached window runs `send-keys` too. A message less than 20 seconds after it is taken for a relay.

The keys of copy mode write no line, and neither does the key that leaves it.
If copy mode ends in another way (the program in the pane ends), the next relay into that pane writes no line.

## Warnings

- Each stage speaks once a day for a limit.
- A higher limit: the stages count again for the new limit.
- A lower limit: a stage that is reached now and did not speak yet warns at once, one time.

A past day is only read. Groups, limits and settings are changed on today.

## Configuration: myTime

| Key | Default | Use |
|---|---|---|
| `enabled` | false | Only `true` turns it on |
| `person` | null | The time keeper, one of `owners`. Null is the first owner |
| `relayLog` | null | The log of the tmux hook. Null: no message in tmux counts |
| `warnFile` | null | One line is added for each stage that speaks. Null: no line |
| `expect` | [] | Names of machines that must send; the page says when one does not |
| `tickMs`, `readBytes` | 20000, 4194304 | How frequently the desk reads, and how much at a time |

The zone is the setting on the tab, else `branches.dayZone`, else UTC.

## The tmux hook

1. Set `myTime.relayLog`.
2. Run `node scripts/time-relay-install.mjs`. It prints the change.
3. Run it again with `--apply`. To go back, use `--undo --apply`.

After an update of the script, run step 3 again: the running tmux server keeps the old hooks until then.

## Another machine

Run `node src/mac-moments.mjs --host <ssh host> --inbox <folder of the inbox>`. `--print` shows what goes out and sends nothing.

## Routes

Only the time keeper gets an answer. Another owner, a view user or an agent gets 403, a guest gets 404. Off: 404 for all.

| Route | Use |
|---|---|
| `GET /api/my-time` (`?day=`) | The day, the last 7 days, the warnings |
| `GET /api/my-time/bar` | The warnings and the total |
| `POST /api/my-time/groups` | Groups, limits, settings; the last 30 days are counted again |
| `POST /api/my-time/timer` | Start, stop, add minutes |
| `POST /api/my-time/beat` | A look at a page |
| `POST /api/my-time/dismiss` | Close a warning |
| `POST /api/my-time/delete` | Delete all counted time; groups and limits stay |
| `POST /api/my-time/moment` | The time of an answer. Agents too, on this machine only |

Moments stay 30 days, day totals 400 days, in `my-time.sqlite` in the data folder (mode 600).
