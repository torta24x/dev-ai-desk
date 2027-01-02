# My time

The desk counts the time of one person, the time keeper, for each group of work. A group can have a daily limit.
The feature is off by default. The shapes and refusals are in `src/time-contract.mjs`.

## What is counted

The desk keeps moments: a time, a repo, a ticket, a session name. It also keeps spans: a start, an end and one fixed name.
It never keeps message text, answer text, a title or a path.

- A message that the person wrote in a session on this machine.
- A message from another machine (`<inbox>/<machine>.moments`).
- An answer on a question page, handed in with `desk time answer T-0001 <iso time>`.
- A look at a desk page, while the tab is in front and there is input.
  A browser that a program drives sends none. A page where nobody chose a name in "I am" (or signed in) sends none. A desk with one person has no "I am": it counts that person.
- A timer, and minutes added by hand.
- The focus of another machine, and the time on our own pages. See "Focus and our own pages".

## How minutes are made

- A gap up to `gapMin` between two moments counts in full, for the later moment.
- After a longer gap, a message or an answer counts `leadMin`. A page look counts nothing.
- One minute counts once, also with two machines or two sessions.
- A timer wins over all else in its minutes. It stops at `timerMaxMin` and at the day start.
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

## Focus and our own pages

Two inputs are spans, not moments.

1. The focus of another machine: `<inbox>/<machine>.focus`, one JSON object, written again each minute.
   A program on that machine makes it. It holds the last `hours` hours, and it replaces what the desk has for them.
   With `first` it replaces only what is after that time: a store that began again takes nothing away.
   At most 100 different names in a file, with no control or format character.
2. Our own pages: 5 minute slots, handed in with `desk time page T-0001 <slot>:<beats> ...`.
   A slot number is the epoch time in ms divided by 300000. A beat is 30 seconds, at most 10 in a slot.
   A slot that is sent again only grows. A slot from the future, over 168 hours old or from before "Delete" is dropped and counted.
   So is a slot of a ticket that the desk does not have. At most 20000 slots are kept for a person.
   Slots of several tickets in one window lie one after the other, by ticket name, and end with the window.

The collector of the slots reads the time documents of the pages:

- It adds up the beats of one ticket and slot, at most 10 beats, before it sends.
- It checks the ticket (`T-` and digits) and that slot and beats are whole numbers.
- It never puts document text in a shell line, only the numbers and the ticket it checked.

The keys of the focus file. Another key, or a wrong value, and the desk does not take the file:

| Key | Value |
|---|---|
| `machine`, `source` | The name of the file, and `mac-focus` |
| `at`, `hours` | When it was made (ms), and how far it looks back (1 to 72) |
| `note` | `windows`, `titled` (counts), `lastWindow`, `lastAway` (seconds, or null) |
| `note.first` | May be left out. `first` is the start of the oldest event that machine still has (seconds, or null) |
| `spans` | A list of `{ group, start, seconds }`. `group` is a group name, a ticket, or null when no rule fits |

One minute counts once. The order of the sources, the strongest first:

1. a timer
2. focus with a group
3. a page slot (our own pages)
4. messages, answers and page looks
5. focus with no group: it goes to Other, and only where nothing else counts

Of two spans of the same kind, the one that began later has the minutes.
A message under a focus span stays in the list and adds no time.

A group with a new name keeps its old name as a part when focus spans carry that name. So its last 30 days stay with it.
Another group cannot take that name while the part is there. Take the part out first.

A new time keeper starts at zero: no file, slot or message from before the change is counted for him.
The rows of the person before him stay in the data file, and nobody else sees them. Delete takes only the rows of the keeper of now.

When the focus of a machine is missing, the page says "mac focus: no data since 14:05", "no data yet" or "file not taken".
The reason is one word, `why` in `notSeen.focus` of the answer:

| Word | Meaning |
|---|---|
| `file` | No new file for 3 minutes |
| `windows` | The program saw no window at all. The kept spans stay |
| `titles` | The windows have no title: a permission is missing on that machine |
| `away` | The part that sees input is silent for 10 minutes. With no word of it at all, the kept spans stay |
| `window` | The part that sees windows is silent for 10 minutes |
| `clock` | The clock of that machine is more than 5 minutes behind |
| `old` | An older file came after a newer one |
| another word | The file was not taken: its shape or its size is wrong. The kept spans stay |

Limits:

- Minutes added by hand are not placed in time. A late file can bring them again; take them off with + min.
- A slot stands at the start of its 5 minutes, not where the beats were.
- A partly lost store of the other machine cannot be seen, except by `first`.
- After "Delete" the file in the inbox still holds up to 72 hours of spans on the disk. They do not come back into the count.
- Everybody who opens a page with the time block counts as the time keeper, and can read its slot numbers.

## Warnings

- Each stage speaks once a day for a limit.
- A stage that is not reached any more is not shown. Reached again, it is shown again, with no second line in the file.
  A warning that the person closed stays closed.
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
| `POST /api/my-time/slots` | Slots of one of our own pages. Agents too, on this machine only |

Moments and spans stay 30 days, day totals 400 days, in `my-time.sqlite` in the data folder (mode 600).
