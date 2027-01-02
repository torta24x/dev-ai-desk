# dev-ai-desk

Dev-orch (the repo is called dev-ai-desk): one manager agent, one ticket board, every repo. Each link to the outside is a module: a repo, a CI, a server, Claude Code, a chat.

## Install and update

- Install with an AI chat: copy the whole text of [INSTALL-PROMPT.md](INSTALL-PROMPT.md) into any AI chat. It takes you through each step, also when you have never used a terminal. Never paste a password or a token there.
- Install by hand: `git clone https://github.com/torta24x/dev-ai-desk.git`, `cd dev-ai-desk`, `node scripts/install.mjs`, then the NEXT lines that it prints (Node 22.13 or higher). All steps: [docs/install.md](docs/install.md).
- A `config.json` with `branches.enabled` false (an old copy of the example has it) keeps Branches off, also when you add a repo on the page. Press Connect at Repos on the page Settings, Modules: that wins over the file.
- Then connect your repos, server and accounts in the browser, under Settings, Connectors. Tokens go in there and nowhere else.
- Each outside link of the desk is a module that you connect and disconnect on the page Settings, Modules. What they are and how to write one: [docs/modules.md](docs/modules.md).
- Update: `git pull` on `main`, then start again. This repo is the only source; no copy of it is a source.
- To push: run `node scripts/public-safe.mjs --install` once. Each push is then checked for private words, paths, addresses and pictures.

- `src/store.mjs` ticket store and every rule (SQLite file in `data/`, built into Node 22, no packages to install)
- `src/server.mjs` HTTP API and the board page, binds 127.0.0.1 only
- `src/cli.mjs` the `desk` command the manager agent uses
- `public/index.html` the board
- `manager/CLAUDE.md` the manager's rules
- `config.json` users, owners, agent cap, model names, port (the installer writes a small one; every key is in `config.example.json`; not in git)
- `allowedHosts` (in `config.json`, default `[]`) extra host names the local listener answers to. It trusts the `x-desk-user` header, so it answers only requests whose Host (and Origin, when sent) is 127.0.0.1, localhost, [::1] or `host`, which stops a web page that rebinds its own name to this machine. Keep `host` on 127.0.0.1: the local listener is never for the network; reach it through the SSH tunnel below, or use the `public` listener, which needs a sign-in. A name added here (case-insensitive, IPv6 with or without brackets, no port) is one more name this machine is reached by locally, never a network name.

- `src/mac-reporter.mjs` runs on another computer of yours, macOS or Linux: it reads the Claude sessions there every 60 s and pushes a snapshot over ssh into the inbox folder of the desk. A snapshot holds ids, project, model, a 100-char title and ask line, the whole prompt up to 20,000 characters, state and times; secrets and e-mails are masked, home folders show as `~`; no results, tool calls or files. The board masks the prompts again on arrival. Over `--max-bytes` (default 8 MB) ended agents go without their prompt, oldest first; `--days N` (default 1) widens the window for a one-off backfill. The board gives those agents a machine label and a filter; a snapshot older than 3 min shows them as ended. `node src/mac-reporter.mjs --print` shows what would be sent, `--once` sends one push. How to set it up and keep it running: [docs/remote-machines.md](docs/remote-machines.md).
- Reporter in one file: `dist/ag-reporter.mjs` is one bundled Node file (built from `src/ag-reporter.mjs` by `node scripts/bundle-reporter.mjs`; AGR-T1 fails when it is stale) that runs on a server, Windows too, and POSTs the agents of one `--project` folder (ids, project, model, 100-char title and ask line, state, times; no whole prompt) to `POST /api/inbox/<machine>` on the public listener with its own bearer token (env `AG_REPORTER_TOKEN` or `--token-file`). The door (`src/inbox-api.mjs`) is off until `config.inbox.tokenHashes` holds a sha256 hex per machine; it refuses reserved names, caps the body at 1 MB, checks the shape, limits sends per minute (`config.inbox.perMinute`, 6) and writes aside then renames. Activity chips add "last seen" for a machine whose file is over 3 min old. Install: `docs/ag-reporter-install.md`.

- Chain flow switch: the owner-only Flow menu (Medium, Advanced L1, L2, L3) in the header writes one word (`medium`, `advanced`, `advanced2` or `advanced3`; no timer) to `hooks/chain-flow` in the Claude folder of this machine and to the outbox `data/inbox/chain-flow`. The reporter of another machine pulls that word on each push and writes the file there (within 10 s, at its next check).
- Rewrite step (T-0121): Opus at effort medium, drawn first in the chain graph before plan; step shapes come from the catalog `public/flowshapes.js` (+ legend in `flowshapes.css`).
  After a pull on another machine, start its reporter again.

Run: `npm start`. Test: `npm test`. Reach from another machine through an SSH tunnel: `ssh -L 4780:127.0.0.1:4780 <user>@<server>`.

## CI tab and ci-run

The CI tab (T-0112) shows the CI runs on this machine the way GitHub shows its runs: name, branch, sha, who started it, state, durations, stages, shards, steps and their logs. It is read-only and keeps no store: every answer comes from files the runners already write. `pnpm ci:replay` reports (`testing/reports/ci/replay-*.json` in the folders of `ci.replayRoots`, plus `ci.replayHome`), nightly logs (`ci.nightlyDir`) and the run folders `ci-run` writes (`ci.runsDir`, default `ci-runs` in the data folder). The first three are read only when `config.json` names them.

- `ci.enabled` (in `config.json`, default `false`): the tab and every `/api/ci` route exist only when it is `true`.
- `ci.publicLogs` (default `false`): `false` keeps log text and downloads off the public listener; steps and durations still show there.

Secret hiding is a best-effort pattern filter, not a guarantee: do not put secrets in CI command lines or logs; the CI tab ships off (ci.enabled false, publicLogs false).

`ci-run` records commands that write nothing of their own (pre-push, preflight, local gates):

    ci-run [--kind <kind>] [--name <text>] [--ticket T-n] [--dir <runs dir>] -- <command> [args…]

It runs the command in its own process group, passes its output through unchanged and appends it to `<runs dir>/<id>/log.txt`, writes `run.json` (schema v1, `src/ci-schema.mjs`) at start, on every stage marker and at the end, and exits with the command's own exit code. Runs dir: `--dir`, else `CI_RUNS_DIR`, else `ci.runsDir` of the config of the desk (`DESK_CONFIG`, else `config.json` in `DESK_HOME` or beside the program), else `ci-runs` in its data folder (`DESK_HOME`, else `data`), so a run lands where the desk reads (folders 0700, files 0600). A first Ctrl-C or SIGTERM is passed to the command's whole process group (the run is cancelled), a second one kills the group. On cancel, the whole group is SIGKILLed as soon as the command itself exits, so cleanup a trap starts in the background dies with it; do cleanup in the foreground of the trap. The run ends when the command itself exits: anything it left running in its group (a background job, a dev server) gets 500 ms to finish its output and is then SIGKILLed; the exit code stays the command's. `command` in `run.json` is filtered with `redactCommand` from `src/ci-redact.mjs`, which reads the joined command line, so a secret in the argument after its flag or tool word (`curl -u`, `sshpass -p`, `--db-pass x`) is stored as `[hidden]`.
The default `name` is cut from that filtered command; a `--name` and the step names go through the same filter as log lines. If recording fails, one line goes to stderr and the command still runs.

## System tab (T-0122)

Shows CPU, RAM, load and the ten busiest command names for this machine and for every machine that reports into the inbox, refreshed every 30 s. A machine with no fresh report is marked stale. Config (`config.json`, block `system`): `refreshMs` (30000, floor 2000), `topN` (10, max 50), `staleMs` (90000), `name` (null = the host name). Served at `GET /api/system`.

- Reporter: `src/mac-reporter.mjs` adds a `system` field (cpu, RAM, load, top command names, never arguments); `--top N` sets the count.
- D3: on Linux the top list is the CPU used between two samples (read from /proc); the first 30 s after start it is the life-long ps average.
- D4: on a Mac the used RAM is total minus free, inactive, speculative and purgeable pages from `vm_stat`.
- Update the copy on the other machine (run there, inside its folder of the desk): `scripts/mac-reporter-update.sh <ssh-host> <remote-dev-desk-dir> [launchd-label]`.
- That machine needs ten files; `scripts/mac-reporter-update.sh` holds the list and copies them (the collector, the flow maps and `public/chainflow.js` are imported by the reporter).
- The script does not copy itself. Update the script first, on the other machine: `scp <ssh-host>:<remote-dev-desk-dir>/scripts/mac-reporter-update.sh scripts/`, then run it.

## Reports tab (T-0205)

Lists the report pages that cron jobs refresh; a click on the name opens the page. The rows come from `<inbox>/reports.json`, read on each open, so a new row needs no restart. Served at `GET /api/reports` to every signed-in person.

- Shape: `{ "reports": [{ "id": "ci-trend", "name": "CI trend", "what": "Runs against green runs", "url": "https://...", "schedule": "daily 09:30", "lastPublished": "2026-12-22", "share": "owner" }] }`.
- `id` and `name` are needed; a row without them is dropped. `share` is `owner` or `public`. A `url` that is not http or https shows the name without a link.
- Never sent to the page: `job`, `note` and any other key.
- The publish jobs write the file; the desk only reads it. `reports` is a reserved inbox name, never a machine.

## Docs tab (T-0241, T-0251, T-0252)

A map of the md files in the folders that `docs.homes` names, the chain flows and the diagrams. It is off until `docs.enabled` is true, for owners only, at the local address only. Keys and masking: `docs/config.md`.

- Map: one box for each folder with its counts. A click opens a folder; a box is then one file and its rows are its headings.
- Click a file: its links light up and the panel lists them. When its neighbours do not all fit, the file moves to the middle.
- Double click, or Enter twice: the text; on a heading row it starts at that heading. Right click or the menu key: Open, Copy path, Only this folder.
- Keys: `N` neighbours, `/` search, `Esc` one step back, `Backspace` one folder back, `+` `-` `0` zoom.
- Code: `public/docs.js` (page), `docs-map-place.js` (where a box stands), `docs-box.js` (drawing), `docs-panel.js`, `docs-menu.js`.

## Prompts from the page (T-0128)
- `access.enabled` (default false): the public listener then needs a valid Cloudflare Access JWT on every request; `access.teamDomain`, `access.aud` and `access.emails` (email to desk user) must be set or startup fails.
- Header is believed only from the local tunnel; the JWT's user must be the person who signs in with the passcode.
- `prompt.enabled` (default false) is the switch for the Prompts tab and its API. Off: every prompt route answers 404.
- Each owner send carries the sender's own passcode (set on the Accounts page); a wrong one is 401 and counts toward `perMinute`.
- `prompt.publicOn` (default false) also opens it on the public listener; it needs `prompt.enabled` and `access.enabled`.
- `prompt.targets` maps a name to a tmux target; the pane gets one fixed line with the thread id, never the owner's text.
- `prompt.maxChars`, `maxReplyChars`, `perMinute`, `deliverMs`, `queueMinutes`, `pollMs`, `inputLine` tune limits and delivery.
- The manager reads text with `desk prompts`, `desk prompt P-n`, `desk reply P-n <text>`.

## Third-party code

Copied into `public/`, each under its own licence; the desk serves the licence texts too.

- Lucide icons (ISC): paths in `public/flowshapes.js`; text in `public/LUCIDE-LICENSE.txt`.
