# Dev Desk

One manager agent, one ticket board, every repo.

- `src/store.mjs` ticket store and every rule (SQLite file in `data/`, built into Node 22, no packages to install)
- `src/server.mjs` HTTP API and the board page, binds 127.0.0.1 only
- `src/cli.mjs` the `desk` command the manager agent uses
- `public/index.html` the board
- `manager/CLAUDE.md` the manager's rules
- `config.json` users, owners, agent cap, model names, port (copy of `config.example.json`, not in git)
- `allowedHosts` (in `config.json`, default `[]`) extra host names the local listener answers to. It trusts the `x-desk-user` header, so it answers only requests whose Host (and Origin, when sent) is 127.0.0.1, localhost, [::1] or `host`, which stops a web page that rebinds its own name to this machine. Keep `host` on 127.0.0.1: the local listener is never for the network; reach it through the SSH tunnel below, or use the `public` listener, which needs a sign-in. A name added here (case-insensitive, IPv6 with or without brackets, no port) is one more name this machine is reached by locally, never a network name.

- `src/mac-reporter.mjs` runs on the Mac (owner 2026-12-03): reads the Mac's Claude sessions every 30 s and pushes a snapshot (ids, project, model, 100-char title and ask line, the whole prompt up to 20,000 characters, state, times; secrets and emails masked, home folders as `~`; no results, tool calls or files) over ssh into `data/inbox/mac.json`. Prompts are sent since T-0105 (2026-12-06, owner: "prompts in dev desk nodes are not visibale"); the board masks them again on arrival. Over `--max-bytes` (default 8 MB) ended agents go without their prompt, oldest first; `--days N` (default 1) widens the window for a one-off backfill. The board lists those agents with a Mac label and a machine filter; a snapshot older than 3 min shows them as ended. On the Mac: `node src/mac-reporter.mjs --print` to see what would be sent, `--once` for one push; launchd job `com.maple.devdesk-mac-reporter` keeps it running. After a `src/collector.mjs` change, copy `src/mac-reporter.mjs`, `src/collector.mjs` and `src/flow-chain.mjs` to the Mac together.

- Chain flow switch (T-0119): the owner-only Flow switch (Medium / Advanced) in the header writes `~/.claude/hooks/chain-flow` on QServer and the outbox `data/inbox/chain-flow`. The Mac reporter pulls that word on each push and writes the Mac's own file (up to 30 s).
- Rewrite step (T-0121): Opus at effort medium, drawn first in the chain graph before plan; step shapes come from the catalog `public/flowshapes.js` (+ legend in `flowshapes.css`).
  After pulling on the Mac, restart the launchd job `com.maple.devdesk-mac-reporter`.

Run: `npm start`. Test: `npm test`. Reach from another machine through an SSH tunnel: `ssh -L 4780:127.0.0.1:4780 Qserver_IP`.

## System tab (T-0122)

Shows CPU, RAM, load and the ten busiest command names for this machine and for every machine that reports into the inbox, refreshed every 30 s. A machine with no fresh report is marked stale. Config (`config.json`, block `system`): `refreshMs` (30000, floor 2000), `topN` (10, max 50), `staleMs` (90000), `name` (null = the host name). Served at `GET /api/system`.

- Mac reporter: `src/mac-reporter.mjs` adds a `system` field (cpu, RAM, load, top command names, never arguments); `--top N` sets the count.
- D3: on Linux the top list is the CPU used between two samples (read from /proc); the first 30 s after start it is the life-long ps average.
- D4: on a Mac the used RAM is total minus free, inactive, speculative and purgeable pages from `vm_stat`.
- Update the Mac copy (run on the Mac, inside its dev-desk folder): `scripts/mac-reporter-update.sh <ssh-host> <remote-dev-desk-dir> [launchd-label]`.
- The Mac needs five files: `src/mac-reporter.mjs src/collector.mjs src/flow-chain.mjs src/chain-flow.mjs src/system.mjs` (`chain-flow.mjs` is imported by collector and flow-chain).

## Prompts from the page (T-0128)
- `access.enabled` (default false): the public listener then needs a valid Cloudflare Access JWT on every request; `access.teamDomain`, `access.aud` and `access.emails` (email to desk user) must be set or startup fails.
- Header is believed only from the local tunnel; the JWT's user must be the person who signs in with the passcode.
- `prompt.publicOn` (default false) shows the Prompts tab on the public listener; it needs `access.enabled`. The local listener always has it.
- `prompt.targets` maps a name to a tmux target; the pane gets one fixed line with the thread id, never the owner's text.
- `prompt.maxChars`, `maxReplyChars`, `perMinute`, `deliverMs`, `queueMinutes`, `pollMs`, `inputLine` tune limits and delivery.
- The manager reads text with `desk prompts`, `desk prompt P-n`, `desk reply P-n <text>`.
