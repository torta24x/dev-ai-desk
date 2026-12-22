# Remote machines

The reporter shows agents running on another computer on your desk. The other machine pushes a short, masked snapshot over ssh every 30 seconds; the desk never dials out.

## Set up

1. On the desk machine, make sure the inbox folder exists (default `data/inbox`) and that ssh login with a key works from the other machine.
2. On the other machine, test once: `node src/mac-reporter.mjs --once --print --host YOUR_HOST --inbox /path/to/dev-ai-desk/data/inbox`
   - `--print` prints one snapshot with the system block and sends nothing.
   - `--once` without `--print` sends one agents snapshot. With the sys loop on (the default), that `mac.json` has no system block and no `.sys` file is written.
   - `--print-sys` prints one system payload (the `.sys` content) and sends nothing.
3. Keep it running. On macOS copy [the launchd example](../examples/launchd/dev-ai-desk-reporter.plist.example), replace the placeholders and load it with `launchctl load`.
4. If the other machine cannot reach the desk directly, keep an ssh tunnel up with [the tunnel example](../examples/tunnel/tunnel-keep.sh.example).

Machine names `mac`, `qserver` and `reports` are reserved at the inbox door. Never run a reporter with `--machine reports`: it would overwrite the list of the Reports tab.

The values can also come from `DESK_REPORT_HOST`, `DESK_REPORT_INBOX` and `DESK_REPORT_MACHINE` (see [config.md](config.md)).

## Two loops

| Loop | Interval | Sends | ssh kill |
|---|---|---|---|
| Agents | `--every` (30 s) | `<inbox>/<machine>.json`, no system block while the sys loop is on | 120 s (none for `--once` and `--backfill`) |
| Sys | `--sys-every` (10 s, at least 5) | while nobody watches: a check with no payload; while watched: `<inbox>/<machine>.sys` | 20 s |

- The desk touches `<inbox>/watching` each time a viewer has the Machines tab open and in focus.
- The desk writes the watch window in seconds as the file's content (one number). The default is 30.
- The check reads that file's age on the desk's clock. Younger than the window, the reply holds the line `watching`.
  - An empty file, or text that is not a number, counts as 30.
- While watched, the sys loop sends `{ machine, at, system, usage }` every interval, until a reply has no `watching` line.
- The usage read runs beside the sys loop. A slow read never delays a push: each push carries the last rows read.
- The reporter writes `<machine>.sys.part`, then renames it, so the desk never reads half a file.
- `--sys-every 0` turns the sys loop off. The system block then goes back into `mac.json`, as before.
- Each loop has one ssh call open at a time. A call that is still open at its kill time is stopped; the next tick opens a new connection.
- The kill timer of a call stops when the call ends. Stopping the reporter ends both loops at once.
- `--inbox` and `--machine` values with characters other than `A-Z a-z 0-9 . _ / ~ -` go to the desk in single quotes.
  - A quoted value is used as text: a `~` in it does not become the home folder.
- All reporter ssh calls share one kept connection: `ControlMaster=auto`, `ControlPath=~/.ssh/dev-desk-%C`, `ControlPersist=120`, `ServerAliveInterval=10`, `ServerAliveCountMax=2`.

## Claude usage of this machine (`--accounts`)

- Default: none. With no `--accounts`, the reporter reads no credentials file and no keychain item; `usage` is `[]`.
- Form: `--accounts "Mac company=~/.claude,Mac personal=~/.claude-other"`. Each part is `label=config folder[=keychain item]`.
- For each account: the folder's `.credentials.json` when it exists, else one `security find-generic-password` read (5 s limit).
- The keychain item name is not proven yet. Run the key-names probe on the Mac first and put the name as the third part.
- Each account needs its own keychain item. Only the first account may use the default item.
  - A second account with no item, or with an item an earlier account uses, gets `not readable`. It never shows another account's numbers.
- Each account is asked at most once in 60 s. Any failure gives the row the note `not readable`.
- Only the account row leaves the machine: label, machine, 5-hour and week percent, reset times, time, note. Never a token, email or id.
- `--accounts` calls the usage host from the Mac while a viewer watches, also when the desk's `claudeUsage` switch is off.

## Roll-out order

1. Merge, then set the desk's `system` block in its live config.
2. Restart the desk when it is idle.
3. Only then install the new reporter on the Mac with `scripts/mac-reporter-update.sh` (eight files). A new reporter on an old desk shows no Mac numbers.
4. Run the key-names probe on the Mac, then turn `--accounts` on.

Way back: if you roll the desk back after the Mac install, run the reporter with `--sys-every 0`.
The sys loop stops and the system numbers go back into `mac.json`.
<!-- Delta 2026-12-21 (T-0158 rework r1, final S2 + N6): eight files (repos.mjs, chainflow.js added); way back line. -->

Until step 3 the Mac pane reads "Mac: no system numbers yet".

## What is sent

Ids, project folder names, model, title, the prompt text (masked), state and times. Emails and token-like strings are masked and home folders become `~`. Results, tool calls, files and token counts are never sent.
The `.sys` file holds numbers and labels only: the system sample (command names, never their arguments) and the usage rows above.
