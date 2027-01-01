# Remote machines

The reporter shows agents running on another computer on your desk. The other machine pushes a short, masked snapshot over ssh every 60 seconds; the desk never dials out.

There are two ways in:

| Way | Program | Use it when | Switch on the desk |
|---|---|---|---|
| ssh | `src/mac-reporter.mjs` (this page) | the other machine has an ssh login on the desk machine | none: it writes into the inbox folder itself |
| HTTPS with a token | `dist/ag-reporter.mjs` ([install](ag-reporter-install.md)) | it has no login there | the module "Other machines" |

The row of "Other machines" shows the start line of the second way, with the address of your desk:

```
node ag-reporter.mjs --url https://YOUR-DESK --machine YOUR-MACHINE --project "YOUR-FOLDER" --token-file "set later"
```

- "Other machines" off: the inbox door answers 404 and no new file comes through it. The files that are there stay and grow old.
- It does not stop an ssh reporter. Stop that one on its own machine.

## Set up

1. On the desk machine, make sure the inbox folder exists (default `data/inbox`) and that ssh login with a key works from the other machine.
2. On the other machine, test once: `node src/mac-reporter.mjs --once --print --host YOUR_HOST --inbox /path/to/dev-ai-desk/data/inbox`
   - `--print` prints one snapshot with the system block and sends nothing.
   - `--once` without `--print` sends one agents snapshot. With the sys loop on (the default), that `<machine>.json` has no system block and no `.sys` file is written.
   - `--print-sys` prints one system payload (the `.sys` content) and sends nothing.
3. Keep it running. On macOS copy [the launchd example](../examples/launchd/dev-ai-desk-reporter.plist.example), replace the placeholders and load it with `launchctl load`.
4. If the other machine cannot reach the desk directly, keep an ssh tunnel up with [the tunnel example](../examples/tunnel/tunnel-keep.sh.example).

The machine names `local`, `github` and `reports`, and the names in `flow.oldNames` of the desk, are reserved at the inbox door. Never run a reporter with `--machine reports`: it would overwrite the list of the Reports tab.

## Host, inbox and machine name

The reporter has no host and no inbox folder of its own. The first place that has a value counts:

1. `--host`, `--inbox`, `--machine`
2. `DESK_REPORT_HOST`, `DESK_REPORT_INBOX`, `DESK_REPORT_MACHINE` (see [config.md](config.md))
3. `data/reporter.json` in the folder of the reporter: `{ "machine": "laptop", "host": "YOUR_HOST", "inbox": "/path/to/dev-ai-desk/data/inbox" }`

- With no host or no inbox it sends nothing, says what to give and ends with code 2. `--print` and `--print-sys` need neither.
- With no machine name it sends `other`. Give a name, or two machines write one file.
- Older reporters had a fixed host, inbox and machine name. `scripts/mac-reporter-update.sh` copies them from the old file into `data/reporter.json`, so an old start line goes on working.
- If you update with `git pull` and not with that script, put `--host` and `--inbox` into the start line first.

## Two loops

| Loop | Interval | Sends | ssh kill |
|---|---|---|---|
| Agents | `--every` (60 s) | `<inbox>/<machine>.json`, no system block while the sys loop is on | 120 s (none for `--once` and `--backfill`) |
| Sys | check `--sys-every` (10 s, at least 5); push `--sys-push` (60 s) | a check with no payload; `<inbox>/<machine>.sys` every 60 s or on a Refresh stamp | 20 s |

- The desk touches `<inbox>/watching` each time a viewer has the Machines tab open and in focus.
- The desk writes the watch window in seconds as the file's content (one number). The default is 30.
- The check reads that file's age on the desk's clock. Younger than the window, the reply holds the line `watching`.
  - An empty file, or text that is not a number, counts as 30.
- The sys loop sends `{ machine, at, system, usage }` every `--sys-push`. Only with `--watch-push` does a viewer make it send every check period.
- The usage read runs beside the sys loop. A slow read never delays a push: each push carries the last rows read.
- The reporter writes `<machine>.sys.part`, then renames it, so the desk never reads half a file.
- `--sys-every 0` turns the sys loop off. The system block then goes back into `<machine>.json`, as before.
- Each loop has one ssh call open at a time. A call that is still open at its kill time is stopped; the next tick opens a new connection.
- The kill timer of a call stops when the call ends. Stopping the reporter ends both loops at once.
- `--inbox` and `--machine` values with characters other than `A-Z a-z 0-9 . _ / ~ -` go to the desk in single quotes.
  - A quoted value is used as text: a `~` in it does not become the home folder.
- All reporter ssh calls share one kept connection: `ControlMaster=auto`, `ControlPath=~/.ssh/dev-desk-%C`, `ControlPersist=120`, `ServerAliveInterval=10`, `ServerAliveCountMax=2`.

## Cadence and Refresh (T-0171)
<!-- Delta 2026-12-21 (T-0171, owner: "make this as a service on mac to check and send at lower frequency lets say 1 min with manual refresh option on dev desk"). -->

| Flag or file | Default | Does |
|---|---|---|
| `--every` | 60 s (at least 10) | Agents push period (`<machine>.json`) |
| `--sys-every` | 10 s (at least 5, 0 = off) | Check period: one payload-free ssh call reads the flow word, `watching` and the refresh stamp |
| `--sys-push` | 60 s (never under `--sys-every`) | `.sys` push period |
| `--watch-push` | off | On: push `.sys` every check period while a viewer watches (the T-0158 rule) |
| `<inbox>/refresh-<machine>` | none | The desk writes it on a Refresh press: one integer, desk ms |

- The check prints `refresh <digits>` only when the stamp holds 1 to 16 digits. Other content prints nothing.
- A stamp newer than the last one served makes the next check push `.sys` at once (within one check period).
- The push reads the stamp before it writes `.sys`, so the new file is always newer than the stamp it answers.
- A failed push changes nothing: the next check period tries again. A link error is logged once, until its text changes.
- The reporter uses one host only (`--host`). No second address, no fallback.
  - The alias must resolve to the public address. `scripts/mac-reporter-update.sh` prints what it resolves to.
    - It asks `ssh -G` for the reporter's host: the `--host` in the plist of the label, else the one in `data/reporter.json`.
    - It warns when that host is in 10/8, 172.16/12 or 192.168/16 (a LAN address).
- A failed `.sys` push sets "watching" back to off, so the next tick checks before it pushes again.
- Only a good push clears a link error; a good check between failed pushes logs nothing.
- In the launchd plist use `--every 60`, or no `--every`.

## Claude usage of this machine (`--accounts`)

- Default: none. With no `--accounts`, the reporter reads no credentials file and no keychain item; `usage` is `[]`.
- Form: `--accounts "Company=~/.claude,Personal=~/.claude-other"`. Each part is `label=config folder[=keychain item]`.
- For each account: the folder's `.credentials.json` when it exists, else one `security find-generic-password` read (5 s limit).
- The keychain item name is not proven yet. Run the key-names probe on that machine first and put the name as the third part.
- Each account needs its own keychain item. Only the first account may use the default item.
  - A second account with no item, or with an item an earlier account uses, gets `not readable`. It never shows another account's numbers.
- Each account is asked at most once in 60 s. Any failure gives the row the note `not readable`.
- Only the account row leaves the machine: label, machine, 5-hour and week percent, reset times, time, note. Never a token, email or id.
- `--accounts` calls the usage host from that machine with each `.sys` push (at most once in 60 s), also when no viewer watches and when the desk's `claudeUsage` switch is off.

## Roll-out order

1. Merge, then set the desk's `system` block in its live config.
2. Restart the desk when it is idle.
3. Only then install the new reporter on the other machine with `scripts/mac-reporter-update.sh` (ten files). Take the new version of that script first: it does not copy itself. A new reporter on a desk from before T-0158 shows no numbers of that machine.
   - T-0171: set `system.sysStaleMs` to 150000 in the live config first. At 30000 that machine shows as offline for half of each minute.
   - An older reporter works with the new desk: its next push while a viewer watches answers a Refresh.
   - A new reporter works with a desk from before T-0171. Use `--watch-push` there until the desk is updated.
4. Run the key-names probe on that machine, then turn `--accounts` on.

Way back: if you roll the desk back after that install, run the reporter with `--sys-every 0`.
The sys loop stops and the system numbers go back into `<machine>.json`.
<!-- Delta 2026-12-21 (T-0158 rework r1, final S2 + N6): eight files (repos.mjs, chainflow.js added); way back line. T-0425: ten (stage.mjs, connectors-contract.mjs). -->

Until step 3 the pane of that machine reads "no system numbers yet".

## What is sent

Ids, project folder names, model, title, the prompt text (masked), state and times. Emails and token-like strings are masked and home folders become `~`. Results, tool calls, files and token counts are never sent.
The `.sys` file holds numbers and labels only: the system sample (command names, never their arguments) and the usage rows above.
