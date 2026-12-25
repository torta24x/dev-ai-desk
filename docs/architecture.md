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

## Store

SQLite through `node:sqlite`. Tickets, their history and the move rules (`transitions` in the config) live here. A move is allowed only when a rule for that from-to pair exists; the rule also holds the label and the prompt sent to the agent.

## Server

Two listeners. The local one trusts the `x-desk-user` header and must stay on loopback (see [SECURITY.md](../SECURITY.md)). The public one is optional, ignores the header and needs sign-in. Both serve the same pages and API.

A Claude sign-in of the Accounts page runs in a temporary folder with a mark file (process, start time, pid namespace, hash of the accounts folder). A stop by signal removes these folders; the start removes the ones whose desk has ended, and leaves any folder it is not sure of.

Two limits of the stop. After a plain Ctrl-C the sign-in command can end before the desk looks; a child of it in a session of its own is then not found and lives on; the folder is gone, unless that child makes it again. A browser that the sign-in command starts itself is ended together with the command.

## Collector

Reads Claude Code transcript files and builds the activity and flow views: which agents ran, on which model, for which ticket. It only reads; it never writes to a transcript folder, and it never changes a ticket.

## Auto-move

`src/auto-move.mjs` runs after a collection has ended, when `autoMove.mode` is not off. It reads the collector's active agents and the Branches reader's merged pull requests, decides in one pure function (`decide`), and acts through `store.update`, `store.move` and `store.autoNote` as its own agent user. It holds no copy of a move rule: a refusal is what the store throws, shown on the card from `fields.autoMove`. It goes forward only, never to Done or Duplicate. A move back by anyone else holds until somebody moves the ticket forward or a new agent starts on it; this is read from the history, so a restart changes nothing. Errors stay inside the round.

## Remote reporter

Runs on another machine, reads that machine's transcripts with the same parser and pushes a short masked snapshot over ssh into the inbox folder. The server merges inbox snapshots into the same views. See [remote-machines.md](remote-machines.md).

## Pages

Static modules under `public/`: board, ticket panel, activity, flow graph, accounts and usage. Each page calls the JSON API and holds no business rules; the server is the authority.
