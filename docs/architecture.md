# Architecture

```
  browser --> server (src/server.mjs) --> store (SQLite, rules)
                 |  ^                          ^
                 |  +-- public listener       |
                 v      (sign-in required)    |
            collector --reads--> Claude Code transcripts (~/.claude/projects)
                 ^
                 +-- inbox <-- ssh push <-- remote reporter (other machines)
```

## Modules

Each outside link (repos, CI, Claude Code, chat, a tunnel) is a module behind one interface, `src/modules/contract.mjs`. The registry starts a module after those it needs and uses, and stops it while the desk runs. A request to a module that is off gets a quiet "off" answer. The store, the board and the sign-in are core and never stop. See [modules.md](modules.md).

## Store

SQLite through `node:sqlite`. Tickets, their history and the move rules (`transitions` in the config) live here. A move is allowed only when a rule for that from-to pair exists; the rule also holds the label and the prompt sent to the agent.

## Server

Two listeners. The local one trusts the `x-desk-user` header and must stay on loopback (see [SECURITY.md](../SECURITY.md)). The public one is optional, ignores the header and needs sign-in. Both serve the same pages and API.

The answers that a page compares carry a stamp, so numbers of two collector rounds are never drawn as one.

| Word | Where | What it says |
|---|---|---|
| `round` | `activity.round` of `/api/board`, `round` of `/api/flow`, and the two lists with `?stamp=1` | When the list of agents was put in place, in ms. The same number is the same list. `null`: there is no list. A desk with no collector and a guest get no `round`. |
| `settled` | `/api/flow/agents?stamp=1` and `/api/flow/tasks?stamp=1`, which answer `{ round, settled, rows }` | `false` while a round runs: the lists read the tables, and these are being written. |

`/api/board` leaves out each key of a ticket's `fields` that holds a picture as text (`src/board-lean.mjs`). `/api/tickets/<key>` has them all. `/api/board?pictures=1` is the whole answer.

A Claude sign-in of the Accounts page runs in a temporary folder with a mark file (process, start time, pid namespace, hash of the accounts folder). A stop by signal removes these folders; the start removes the ones whose desk has ended, and leaves any folder it is not sure of.

Two limits of the stop. After a plain Ctrl-C the sign-in command can end before the desk looks; a child of it in a session of its own is then not found and lives on; the folder is gone, unless that child makes it again. A browser that the sign-in command starts itself is ended together with the command.

## Collector

Reads Claude Code transcript files and builds the activity and flow views: which agents ran, on which model, for which ticket. It only reads; it never writes to a transcript folder, and it never changes a ticket.

## Stops of the main thread

The desk works in one thread, so a long step holds every page. `src/loop-lag.mjs` beats every 10 ms and writes one line for each window of 30 s with a stop over 100 ms. The line is about the longest stop. It changes no answer.

```
main thread blocked for 187 ms in the last 30 s; at 23:16:49.120; load 17.7; up 512 s; stops 2; steps branches build 121, send 40; unnamed 26; gc 0
```

| Field | What it says |
|---|---|
| `blocked for` | The time between two beats. Steps with no turn of the timers between them are one stop. |
| `at` | The local time when the stop began. |
| `load` | The 1 minute load of the machine when the line was written. |
| `up` | The age of the process. Under 300 s is the start. |
| `stops` | The number of stops over 100 ms in the window. |
| `steps` | The six longest steps, each without the time of a step inside it. `none`: no step has a mark. |
| `unnamed` | The rest of the stop, which no mark covers. |
| `(collect sweep, with a wait, 31)` | Behind `unnamed`, when a mark that began before the stop ended in it: the longest one, and its time in the stop. It held a wait, so it is no step. Steps that ran inside it are counted in it too, so read it as a hint; it is never more than `unnamed`. |
| `gc` | Garbage collections of 10 ms or more in the stop. It is part of the steps too, so do not add it. |

| Step | Where |
|---|---|
| `collect sweep`, `inbox`, `proc`, `tickets`, `store` | A phase of a collector round (each name starts with `collect`). `collect sweep` can hold a wait for the disk. |
| `last part`, `checkpoint` | The end of a round: the steps that look at the whole table, and the log that goes back into the database. |
| `ticket list`, `flow list`, `chain flow` | Before and after the round: the tickets for it, the new list of agents, the flow word. |
| `after round`, `auto-move` | The auto-move round. `after round` is the rest: the look at the tickets and the start of a Branches read. |
| `flow build`, `send` | A part of a Flow answer, and any other JSON answer with its hash and gzip. |
| `branches build`, `branches view`, `branches save` | The rows of one project, the answer for the page, the kept file. |

To add a step, wrap the call: `const v = step('my step', () => work());` from `src/stop-marks.mjs`. Three rules:

- The name is fixed text of small letters. Never a ticket, a branch, a path or the text of a person: it goes into the log.
- Do not mark inside a loop for each row. Round an async call, a mark measures only its start, up to the first await.
- `src/collector.mjs` does not import the marks. It also runs on other machines, so the server hands `note` to `collect()`.

## Auto-move

`src/auto-move.mjs` runs after a collection has ended, when `autoMove.mode` is not off. It reads the collector's active agents and the Branches reader's merged pull requests, decides in one pure function (`decide`), and acts through `store.update`, `store.move` and `store.autoNote` as its own agent user. It holds no copy of a move rule: a refusal is what the store throws, shown on the card from `fields.autoMove`. It goes forward only, never to Done or Duplicate. A move back by anyone else holds until somebody moves the ticket forward or a new agent starts on it; this is read from the history, so a restart changes nothing. Errors stay inside the round.

## Remote reporter

Runs on another machine, reads that machine's transcripts with the same parser and pushes a short masked snapshot over ssh into the inbox folder. The server merges inbox snapshots into the same views. See [remote-machines.md](remote-machines.md).

## Pages

Static modules under `public/`: board, ticket panel, activity, flow graph, accounts and usage. Each page calls the JSON API and holds no business rules; the server is the authority.

The top bar:

| Place | What stands there |
|---|---|
| Left | Board, Activity, Machines, Branches, CI, Ship, Handover, the tabs of new modules, Trial usage |
| Right | the age of the numbers, Flow, the person, My time, Settings, Accounts, Day or Night, New ticket, Sign out |

- Ship holds Deploy, Reports and Docs as sub-tabs in a strip under the bar. Each one keeps its address. A press on Ship opens the one you used last.
- Flow is a menu: an owner picks a level in it. For other persons it is a word.
- One button turns Day to Night and back.
- The bar is one row from 641 px up. Where it is short, words become icons; then the tabs scroll sideways. On a phone it has two rows.

One clock (`public/clock.js`) starts the regular reads of an open page, each `clock.rateMs`. Board and Activity are read on the same beat and drawn together, when their `round` is the same. A hidden tab asks nothing.
