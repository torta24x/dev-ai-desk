# Configuration

The server reads `config.json`. `node scripts/install.mjs` writes a small one to start; `config.example.json` holds every key with its default. File order: `DESK_CONFIG`, else `DESK_HOME/config.json`, else `config.json` next to the code. Defaults for the keys marked with a default below are filled in when the key is absent.

Which outside links are on can also be chosen on the page Settings, Modules. That choice lies in `modules.json` in the data folder and wins over the `enabled` keys here; a value that stands here wins over the one of the page. See [modules.md](modules.md).

## Top level

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| host | string | 127.0.0.1 | Address of the local listener. Keep it on loopback. | "127.0.0.1" |
| allowedHosts | string[] | [] | Extra Host header values the local listener accepts. | ["desk.local"] |
| port | integer 1-65535 | 4780 | Port of the local listener. | 4780 |
| users | string[] | [] | Names that may appear as the signed-in person. | ["owner", "manager"] |
| owners | string[] | [] | Users who may approve and move tickets freely. | ["owner"] |
| closers | string[] | [] | People who are not owners and may close and reopen an answered junior issue. Nothing else. Never an agent. | ["lead"] |
| decisions | object | {"hosts": ["claude.ai"]} | The pages where an owner decides; its two keys follow. | see config.example.json |
| decisions.pagesFile | string | none | Full path of the register of decision pages, a JSON list of { url, title, open, tickets, answered, archived, archivedAt }. The desk only reads it. A ticket that waits on an owner then shows a link to its page. | "/path/to/pages.json" |
| decisions.hosts | string[] | ["claude.ai"] | Hosts a decision page may stand on, 1 to 20, small letters, compared whole. | ["claude.ai"] |
| emails | object | {} | Sign-in email to person name; keys lower-case; value a user that is not an agent. | {"owner@example.com": "owner"} |
| maxBuilding | integer | 8 | Most tickets allowed in the building column at once. | 8 |
| similarAt | number 0-1 | 0.25 | Similarity above which a new ticket is flagged as a likely duplicate. | 0.25 |
| chainFlow | string or null | null | Starting flow word (medium, advanced, advanced2 or advanced3); null = none chosen. fable cannot be pinned. | "medium" |
| chainFlowFile | string | see paths.chainFlowFile | Legacy key. File holding the flow word. Wins over paths.chainFlowFile. | "/path/to/chain-flow" |
| loginCommand | string[] | claude auth login wrapper | Command the accounts page runs to sign an account in. | ["script", "-qfc", "claude auth login", "/dev/null"] |
| models | object | see example | Model names per role (manager, build, light). | {"build": "opus-5.5 medium"} |
| agents | string[] | ["manager"] | Agent names a ticket can be handed to. | ["manager"] |
| transitions | object[] | see example | Move rules: from, to, label, shows, prompt. Prompt text may use {key} {agent} {branch} {prompt} {pauseLine} {pauseDir} {pauseFile}. | see config.example.json |
| repos | string[] or null | null | Repo folders the activity view may read; null = all. `~/` is allowed. A Repo connector adds its folder to a list, after a start. | ["/path/to/repo"] |
| activityDir | string | ~/.claude/projects | Folder of Claude Code transcripts. Legacy; paths.claudeDir is the base. | "/path/to/projects" |
| activity | object | see example | The reader of the session logs; its key is below. | {"workerMaxMb": 1536} |
| activity.workerMaxMb | integer | 1536 | Heap limit in MB of the thread that reads the session logs. Minimum 512: a lower value counts as 512. Over the limit the whole desk can stop (V8 aborts the process), not only the thread: keep it well over the heap one full read needs (about 370 MB on 2026-12-22). | 1536 |
| pauseDir | string | data/pause | Set by the server at start (not read from the file). Where pause notes are saved. | "data/pause" |
| title | string | "Dev-orch" | Name shown on the sign-in page and the header. | "My Desk" |
| tagline | string | "Tickets, agents and activity." | One line under the title. | "Tickets, agents and activity." |
| clock | object | see example | The one refresh clock of the page; its key is below. | {"rateMs": 10000} |
| clock.rateMs | integer | 10000 | How often an open page asks for new numbers, in ms. From 2000 to 60000; any other value counts as 10000. A hidden tab does not ask. | 10000 |
| dual | object | see example | Dual view tuning: focused, refreshMs, animateMs. focused no longer sets a width: one card fills the page and its neighbours are side tabs. refreshMs no longer sets how often the Activity card asks: clock.rateMs does, for the whole page. | {"focused": 0.9} |
| tabs | object | none = both off | Two tabs that are off unless the word here is true; see [tabs](#tabs). | {"prompts": true} |
| tabs.prompts | boolean | false | true = the Prompts tab. It also needs prompt.enabled. | true |
| tabs.threads | boolean | false | true = the Threads button in the header. | true |
| pipelineNames | object | none | Words to show in place of the made-up ones in the texts of the deploy graph: `{ "Old name": "Shop" }`. | see left |
| pipelineFile | string | the data folder/pipeline-state.json | The state file of the deploy graph, written by scripts/pipeline-state.mjs. DESK_PIPELINE wins. | "~/release/pipeline-state.json" |
| pipelineGraphFile | string | none: no Deploy tab | JSON file with the deploy graphs, { "graphs": [...] }. A path that is not absolute starts at the folder of the program. | "examples/pipeline/graph.example.json" |
| timeZone | string | the zone of the machine | The zone for the times of the Trial usage tab, and for the days of Branches when branches.dayZone is absent. | "Europe/Berlin" |
| locale | string | the language of the browser | The language that the Trial usage tab writes a date in. | "de-DE" |

## What the board answer sends

`GET /api/board` sends eight keys of this file, to every signed-in person, on the local and the public listener alike:

| Key | What goes out |
|---|---|
| title, maxBuilding | the value |
| owners, users | the names |
| transitions | of each row only from, to and shows |
| clock | only rateMs |
| dual | only focused, refreshMs and animateMs |
| tabs | only prompts and threads; no key is sent when the file has none |

- Every other key stays on the server; to show a new key on a page, add it to `src/board-config.mjs`.
- A value of the wrong type is left out.
- title, every row's shows, and the names in users and owners reach every signed-in person, guests on the public listener too: put no private text, path or address in them.

## tabs

Both are off without a key (default false for each; the example file has no `tabs` key, which means both off). One word switches one on: set it to true and start the desk again.
Only the page reads them; no route, table or timer changes.

Threads off (tabs.threads):

- The "Latest sessions" table (15 rows) and the Threads count in the header are shown nowhere else.
- Tokens by repo and by model are on Machines. Open asks are in the Needs you part of each ticket.

Prompts off (tabs.prompts):

- `desk prompts`, `desk prompt`, `desk reply`, the delivery of a waiting prompt and the chat on Branches work as before.
- A reply to a thread that was not sent from the Branches chat is read with `desk prompt P-n` only.
- With the tab on, it has no address of its own: the address shows `/`.

## flow

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| flow.refreshMs | integer | 30000 | How often the flow view reloads. | 30000 |
| flow.chainSince | date string | none | Earliest day the chain view counts. | "2026-12-04" |
| flow.moduleSince | ISO time | none | Earliest time the module view counts. | "2026-12-05T09:00:00Z" |
| flow.finalReviews | string[] | [] | Names of the final review steps shown at the end of a chain. | ["code-review"] |
| flow.colours | object | {} | Model name fragments per colour. | {"green": ["opus"]} |
| flow.contextWindow | integer | 200000 | Token window used for the context bar. | 200000 |
| flow.windows | object | 1000000 for opus, sonnet, haiku and fable | Token window of a model, by a word in its name. A `windows` of your own replaces the whole list. | {"opus": 1000000} |
| flow.steps | string[] | see example | The steps of a ticket, drawn under its chain on the Activity page. 1 to 14 names, 24 characters each. A ticket can have a list of its own in `fields.steps`; `fields.step` and `fields.stepAt` say where it is. | ["Brief", "Build", "Ship"] |
| flow.activeMs | integer | 90000 | A session counts as active if it wrote in this many ms. | 90000 |
| flow.projectsDir | string | paths.claudeDir/projects | Transcript folder for the collector. | "/path/to/projects" |
| flow.credentialsFile | string | per account | Credentials file the usage tab reads. | "/path/to/credentials.json" |
| flow.inboxDir | string | data/inbox | Folder where remote snapshots land. | "/path/to/inbox" |
| flow.localMachine | object | { "id": "local", "label": "This machine" } | Id (a-z, 0-9, dash, 1-40 chars) and label of this machine in the graph. | {"id": "laptop", "label": "Laptop"} |
| flow.oldNames | object | none | Only for a desk that is older than these ids: the names that its stored rows carry. `local` = this machine, `reporter` = the machine that pushes over ssh. Rows with the `local` name count as this machine; the inbox door refuses both. | {"local": "box", "reporter": "laptop"} |
| flow.machines | object[] | [] | The other machines that report to this desk, { id, label }, in the order of the page. The first one is also the machine whose chain flow word is read. No label: the id with a capital. | [{"id": "laptop", "label": "Laptop"}] |
| flow.ownerPrompts.dir | string | null | Folder with the day files (YYYY-MM-DD.md) that a hook of another machine writes: the messages a person typed there. Absolute path. The Activity page then shows "+ n later" beside the first prompt of a ticket. null, or no folder: off. Needs a restart. | "/path/to/day-files" |
| flow.ownerPrompts.days | integer | 60 | How many days of these files are read. Needs a restart. | 60 |
| flow.ownerPrompts.person | string | first of `owners` | The one owner whose messages they are. Nobody else sees them or their count; a name that is not in `owners` turns the part off. Needs a restart. | "owner" |
| flow.modelExceptions | object[] | [] | Tickets allowed to use other models: flow (medium, advanced, advanced2 or advanced3; fable only for old history), role, tickets, models. | [{"flow": "medium", "role": "build", "tickets": ["T-0001"], "models": ["sonnet"]}] |

## public

Set `public` to open the second listener. See [public-access.md](public-access.md).

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| public.port | integer | none (required) | Port of the public listener. Not the port of the desk. In use, or the same: the start says so in one line and only the local desk runs. | 4781 |
| public.host | string | 0.0.0.0 | Address it binds to. | "127.0.0.1" |
| public.secureCookie | boolean | false | Mark the session cookie Secure. Set it behind https. | true |
| public.sessionHours | number | server default | Sign-in lifetime in hours. | 12 |
| public.reset.command | string | none (off) | The program that sends a reset link of "Forgot passcode?" to the person. An absolute path; it gets no argument. Needs an address too: `public.reset.urlFile` or `public.url`. | "/opt/desk/send-reset" |
| public.reset.urlFile | string | none | An absolute path of a text file with one line: the public https address, for example `https://desk.example`. Read at each send. It wins over `public.url`. | "/opt/desk/public-url.txt" |

### The reset command

"Forgot passcode?" stands on the public sign-in page only when `public.reset.command` is set and the public listener opens.
The address of the link comes from `public.reset.urlFile` or `public.url`, never from a request. It is `https://` and a host, with no path and no slash at the end.
A wrong key gives one line at the start, `sign-in reset is off: <key>`. The desk reads the keys at its start.

The desk starts the command without a shell, one at a time, with only `PATH` and `HOME` in its environment. It gets one JSON line on stdin:

```json
{"v":1,"kind":"link","name":"ann","link":"https://desk.example/login#reset=...","expires":"2027-01-01T10:15:00.000Z","minutes":15}
{"v":1,"kind":"changed","name":"ann","at":"2027-01-01T10:03:00.000Z"}
```

- `link`: send this link to that person, on a way that only this person reads.
- `changed`: a link was used. Tell the person that the passcode is another one now.
- End with code 0 when it is sent. Any other code, or more than 10 seconds, and the link is no good any more. `reset_audit` says why: `command_exit_4`, `command_timeout` or `command_missing`.
- Write the link into no log and into no argument of another program.

A sample, `/opt/desk/send-reset` (mode 700). It sends mail with a `sendmail` that is set up already:

```sh
#!/bin/sh
words=$(cat)
field() { printf '%s' "$words" | python3 -c 'import json,sys; print(json.load(sys.stdin).get(sys.argv[1], ""))' "$1"; }
case "$(field name)" in
  ann) to="the address of ann" ;;
  *) exit 1 ;;
esac
{ printf 'To: %s\nSubject: Desk passcode\n\n' "$to"
  if [ "$(field kind)" = link ]; then printf 'Set a new passcode, good for 15 minutes:\n'; field link; else echo 'Your desk passcode was changed.'; fi
} | sendmail -t
```

## inbox

The inbox door (T-0143): `POST /api/inbox/<machine>` on the public listener, for a machine the desk cannot reach. See [ag-reporter-install.md](ag-reporter-install.md).

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| inbox.tokenHashes | object | {} (door off, 404) | Per machine, the sha256 hex of its bearer token. Never the token. Two machine names of older releases are reserved: the start stops and says which one; local, github and the id of this machine are left out with one line. | {"ag-server": "<64 hex>"} |
| inbox.perMinute | integer | 6 | Sends per machine per minute; more get 429. | 6 |

## usage

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| usage.envFile | string | none | Env file handed to the usage helper. DESK_USAGE_ENV wins. Off when neither is set. | "/path/to/usage.env" |

## ci

The CI tab (off by default). Keys sit under `ci` in config.json.

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| enabled | boolean | false | Turns on the CI tab and every /api/ci route. | true |
| publicLogs | boolean | false | false keeps log text and downloads off the public listener. | false |
| runsDir | string | the data folder/ci-runs | Folder of runs recorded by ci-run (without --dir and CI_RUNS_DIR, ci-run reads this key too). | "/path/to/ci-runs" |
| replayRoots | string[] | [] | Folders (globs allowed) holding CI replay reports. | ["/path/to/reports/ci"] |
| replayHome | string | null (not read) | Cache folder of replay clones. | "/path/to/ci-replay" |
| nightlyDir | string | null (not read) | Folder of nightly run logs. | "/path/to/nightly/logs" |
| days | integer | 14 | How many days of runs the list shows. | 14 |
| limit | integer | 200 | Most runs of each source (local, GitHub) the list returns. | 200 |
| project | string | none | The project name of a replay that ran in a worktree (none: the name of its folder), and of a nightly run. | "shop" |
| loadLimit | number | 18 | Load average shown as the machine's limit. | 18 |
| listMs | integer | 10000 | How often the run list reloads. | 10000 |
| runMs | integer | 5000 | How often an open run reloads. | 5000 |
| tailMs | integer | 2000 | How often a live log tail reloads. | 2000 |
| tailBytes | integer | 262144 | Most log bytes one tail read returns. | 262144 |
| downloadMaxBytes | integer | 209715200 | Largest log a download serves. | 209715200 |

### GitHub runs: ci.github

The CI tab also shows the GitHub Actions runs of each project in `branches.repos` that has `github`.
It uses the `gh` login of the Branches tab and only reads. With the Branches tab off there are no GitHub runs.
An open CI tab reads GitHub; the Branches reader is separate.

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| github.enabled | boolean | true | false turns the GitHub runs off: no call. Local runs stay. The word "false" counts as false. ci.github false does the same. | false |
| github.perHour | number | 300 | Most calls in any 60 minutes, for all projects and all kinds. 0 or less = off: no call. | 200 |
| github.everyMs | number | 120000 | How often the run list is read while somebody looks. | 120000 |
| github.slowMs | number | 300000 | The same when the reads are slowed. | 300000 |
| github.jobsMs | number | 30000 | How often the jobs of an open live run are read. Slowed: two times this. | 30000 |
| github.logs | number | 8 | Job logs kept in memory, each until 10 minutes after the last read. | 8 |
| github.logBytes | number | 8388608 | Largest job log the desk reads. A larger one opens on GitHub. | 8388608 |

| Reads | When | List every | Jobs of a live run every |
|---|---|---|---|
| normal | 2000 or more calls left on the login | 2 minutes | 30 seconds |
| slowed | 1000 to 1999 left, or over 240 calls used this hour | 5 minutes | 60 seconds |
| paused | under 1000 left, the number not known, or 300 used this hour | not read | not read |

| Call | How often | In the limit of 300 an hour |
|---|---|---|
| Run list of a project | each round: 120 an hour for four projects | yes |
| Older pages of the list | first time, one page for each project in a round, at most 5 pages | yes |
| Jobs of a run | when the run is opened; an ended run once | yes |
| An older attempt of a run | when it is opened, once | yes |
| Log of a job | when an owner opens a step on the local address, at most 30 an hour | yes |
| `gh api rate_limit` | at most once in 5 minutes; it costs nothing | no |

Job, attempt and log calls together stop at 170 an hour, so the list always has 130.
Each load of the CI tab page by an owner asks GitHub once; the list is then read again by the rounds above while somebody looks. A guest starts no call.
Off switch: `ci.github` set to false, `github.enabled` false (or the word "false"), or `github.perHour` 0 or less = no call to GitHub, ever. A missing key stays on.
The list rows are kept in `ci-github.json` in the data folder, with the times of the calls of the last hour, so a restart does not start a new hour. Jobs and logs are only in memory.

## system

The Machines tab (view name `system`) and monitor page. Keys sit under `system` in config.json.
Nothing is sampled while no one watches: the page asks only while it is visible and focused, and the desk
samples on that ask when its last sample is older than refreshMs (age counted from the sample start).

Watch window: max(30, ceil(2 * refreshMs / 1000) + 5) seconds (30 at refreshMs 10000). A viewer call keeps the
watch open for this long. The desk writes the window, one integer line, into the file <inbox>/watching. The other machine
reads it from there (30 when the file is empty or not a number). It sends its numbers every 60 s; only with `--watch-push`
does it also send them at each check while the file is younger.

Refresh (2026-12-21, T-0171): POST /api/system/refresh with { "machine": name }. This machine samples at once; an inbox
machine gets the file <inbox>/refresh-<machine> (one integer line, ms), and that machine sends its numbers on its next check.

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| refreshMs | integer | 30000 | How often the page asks while it is watched, and how old a sample may be before the next ask samples again. Minimum 2000. | 10000 |
| topN | integer | 10 | Busiest processes kept per sample. | 10 |
| procN | integer 1-25 | 25 | Process rows the monitor page shows. | 15 |
| staleMs | integer | 90000 | A machine whose report file is older than this is offline. | 90000 |
| sysStaleMs | integer | 150000 | A machine whose numbers file (machine.sys) is older than this is offline; its account rows show "as of". Never under the watch window. The bare "waiting for numbers" row ends by min(sysStaleMs, 30000). | 150000 |
| refreshWaitMs | integer | 45000 | How long a Refresh ask on an inbox machine shows "waiting"; after it, "no answer" until max(sysStaleMs, refreshWaitMs + 60000). Minimum 15000. | 45000 |
| name | string or null | null | Label of this machine; null = the host name. Also the label of this desk's Claude account row; null = "Desk". | "Build box" |
| loadLimit | number | ci.loadLimit, else 18 | Load ceiling of this machine; a load over it shows red. Other machines use their core count. | 18 |
| machines | list of names or null | null | Inbox machines shown next to this one; unset = every inbox machine. | ["laptop"] |
| claudeUsage | boolean | false | Turns on the Claude account usage and Top token use panels (GET /api/system/usage). | true |
| usageMs | integer | 60000 | Most often the desk asks the usage address, per account. Minimum 30000. | 60000 |
| usageLimitPct | number | 91 | Usage percent over which an account shows red. | 91 |
| usageUrl | string | none | Address the account usage is read from. Only https on host api.anthropic.com; any other = no call, "not readable". | "https://api.anthropic.com/api/oauth/usage" |
| relayMeterFile | string or null | null | File with the 7-day Mac share lines; null = no Mac share line. | "data/relay-meter.jsonl" |

## keepers

Pause and Play for the keepers (T-0432). A keeper is a program outside the desk that does no work while its flag file is there.
The Machines tab shows one row for each keeper, with its state and one button, to an owner only. No key = off: no block on the page,
`GET /api/keepers` says `{ "off": true }` and `POST /api/keepers/switch` answers 404.

- Pause makes the flag file (mode 600) with one line: who, when, and until when. A flag that is there already is not written again.
- Play removes the flag, when it is a plain file with one link. A link or a folder stays, and the answer is 409 `bad_flag`.
- The desk makes no folder. The flag names a file, never a program; the page never shows the path.
- Each press, a refused one too, is one line in `keepers-log.jsonl` in the data folder (mode 600).
- A flag that was made by hand (empty, or other text) is paused too. Play removes it too.

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| keepers.rows | list of 1 to 20 rows | none (off) | The keepers, in the order of the page. | see the keys below |
| keepers.rows[].id | text | required | The name in the code and in the log: a-z, 0-9 and -, 31 at most, a letter first. Each id once. | "watcher" |
| keepers.rows[].label | text, 1 to 40 characters | required | The name on the page. Say there what else the flag stops. | "Watcher (also stops cards)" |
| keepers.rows[].flag | path | required | The flag file: an absolute path or `~/...`, no `..`. Two rows may not share one flag. | "~/watcher/stopped" |
| keepers.rows[].resumeHours | number over 0, or null | required | A pause from the page ends after this many hours (a program outside the desk removes the flag). null = no end. | 24 |
| keepers.protect | list of absolute folder paths | [] | Folders that no keeper flag may be in. The real path of each flag (links followed) is compared. | ["/srv/door"] |
| keepers.rows[].phone | boolean | true | false = Pause works at the local door only; Play works at both. Use it for the watchers that keep the machine safe. | false |

- A bad value, or a key that is not in the table, stops the start. So does a row that names the desk's tunnel, a CI runner or the SSH server
  (id, label and flag are read with a-z and 0-9 only, so marks between the words do not help), or a flag in a folder of `keepers.protect`.
- Pause and Play go the way of Settings, Modules: the place (the public door only through https of this machine's proxy, with
  `public.secureCookie`), a signed-in owner, the desk's own page, the body `{ id, state, passcode }`, then the desk passcode at each press.
  5 wrong passcodes close the door for 15 minutes. The count is shared with Settings, Modules (`module-tries.log`).
- `GET /api/keepers` gives id, label, state, since and canSwitch only, on both doors.
  canSwitch is false only for a running keeper with `"phone": false` at the public door: the page then shows
  "Only on the machine itself" in place of Pause. The same check refuses such a press (403 `phone_off`).

## branches

The Branches tab (off by default). Keys sit under `branches` in config.json.
The desk only reads: no fetch, no checkout, no write to a project. It reads nothing while no one watches the page.
A leading ~ in a folder expands to the home folder.

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| enabled | boolean | false | Turns on the tab, its routes and the reader. | true |
| ownersOnly | boolean | true | On the public address: true = people who are not owners see only projects with `private` false and no screenshots; false = every signed-in person sees all projects and screenshots, but not the agent steps: those are for owners only. Sign-in is needed in both cases. Only the value false turns it off. | true |
| refreshMs | integer | 60000 | Least time between two reads. Minimum 30000. | 60000 |
| stuckMs | integer | 7200000 | A branch that waits longer than this at one stage is stuck. | 7200000 |
| windowDays | number | 7 | Open branches that did not move for this many days are hidden behind a count. Shapes the answer without `window` only; `?window=` has its own rule (see dayZone). | 7 |
| mergedHours | number | 24 | A complete branch stays in sight this many hours after it turned complete. Shapes the answer without `window` only. | 24 |
| doneHours | number | 48 | The page gets every branch that turned complete in this many hours, at most 200 for each project, for the Done switch on the dial. Stages still uses mergedHours. Shapes the answer without `window` only. | 48 |
| dayZone | string | timeZone, else the zone of the machine | The time zone whose midnight starts the Today window of Branches (D19, T-0397). A name that is not a time zone falls back to the default. 7 days and 30 days are rolling. | "Europe/Berlin" |
| helperPrefixes | string[] | ["backup/", "ci-try/", "e2e-try/", "tmp/"] | Branches whose name starts so only mark a commit of another branch, so they do not end its line when its tickets are counted. [] = none; the names of hidePrefixes always count here too. | ["backup/"] |
| hidePrefixes | string[] | ["ci-try/", "e2e-try/"] | Branches whose name starts so make no row and no count, before and after their merge. A proof of the same commit still counts for the real branch. The start is compared as written, with case; an entry without "/" hides every name that begins so. A value that is no text is left out. [] = none. dev, main, master, develop and the project's own base branches are never hidden. | ["ci-try/"] |
| gh | string | "gh" | GitHub command: a name on PATH or a full path. | "gh" |
| replayHome | string | null (not read) | Folder with the green/ and tried/ replay stamps (Local CI column). | "/path/to/ci-replay" |
| preflightDir | string or null | null | Folder with local proof results, one file per commit (Local CI column); null = not read. | "/path/to/preflight" |
| replayRoots | string[] | the list of `ci.replayRoots` | Folders with replay reports (`replay-<8 digits>-<6 digits>.json`), for the local proof runs. A `*` stands for one whole folder name. | ["/path/to/reports"] |
| shots.roots | string[] | [] | Folders whose worktrees may show a screenshot; [] = screenshots off. | ["/path/to/worktrees"] |
| shots.dirs | string[] | [".playwright-mcp", ".cache"] | Folders searched inside a worktree. Relative, no "..", never test-results. | [".playwright-mcp"] |
| shots.maxBytes | integer | 4194304 | Largest screenshot served. Never over 16777216. | 4194304 |
| repos | object[] | [] | The projects; keys below. The page shows the most active first. The place in this list sets the project's colour (8 colours, then again from the first), so add a new project at the end. | see below |

`preflightDir` holds files named `<sha8>-stages.log`; sha8 is the first 8 characters of a commit of the branch. Only
lines `A<n> start HH:MM:SS` and `A<n> rc=<number> HH:MM:SS` count, and at most 64 KB of a file is read. An rc other than 0
is a failed proof. It is read only for a project with `proof` true. When a replay stamp and a proof file exist for the
same commit, the newer file decides.

### The runs of a branch

Each row has `runs`: every local proof run and every GitHub CI attempt, oldest first. The row has the last 12 of each kind and
says how many are older. `GET /api/branches/events` has up to 60 of each kind. `GET /api/branches/run?id=<row id>&key=<run key>` gives one run.

Local proof runs come from these files only, for a project with `proof` true:

| File | Folder | What it proves |
|---|---|---|
| `<sha8>-a3.log` | preflightDir | Gates, and Unit tests when vitest ran |
| `<sha8>-a4.log` | preflightDir | Changed tests; never needed for a green run |
| `replay-<date>-<time>.json` | replayRoots | each test shard and e2e shard; a green report with a stamp proves all |
| `<sha40>.json` | replayHome/green | all |

- Results of one commit that follow each other in 30 minutes are one run. A second result of the same part starts the next run.
- A run is green only when Gates, Unit tests and every e2e shard are green. A later run may take a green part from an earlier one; the answer says from which.
- A run with a red part of its own is always red. A run with a part that has no result is partial.
- A run with a stopped or unread part of its own is never green, also when all needed parts are.
- A preflight that passed but did not run some gates counts as passed. The part says "3 gates did not run".
- A file without a verdict is running. It is stopped when it says so, when its process is gone, or after 3 hours without a change.
- An ended run is kept in `branches-state.json` (`runlog`). A log that is replaced or deleted later does not change it.
- A log is known by its verdict and its seconds, not by the time of the file. Lines after the verdict make no new run.
- Of the logs in preflightDir only the newest 5000 count. Behind a `*` in replayRoots no link is followed.
- The desk reads at most 40 new files in one round. Until all are read, it shows only the kept runs.

GitHub: one `gh run list` for each workflow name in `ci` every 2 minutes, at most two names at a time; more names take turns.
Older attempts of a run are read once each, at most 6 in 2 minutes. The names of the red jobs are read when an owner opens the run.

| Call | How often | In the limit of 120 an hour |
|---|---|---|
| Older attempt of a run | at most 6 in 2 minutes for all projects | yes |
| Names of red jobs | on a click of an owner, at most 6 in a minute | yes |
| `gh run list` | each name every 2 minutes: 30 calls an hour for one name, 60 for two | no |
| `gh api rate_limit` | at most once in 10 minutes, only when a call of the first two rows is due; it costs nothing | no |

Calls of the first two rows stop when the login has under 1000 REST calls left, or when that is not known.
An attempt that GitHub answers three times with "not there" (404) is not asked again. A timeout or a broken answer does not count.

The kept runs are cut when they are over 1,000,000 characters: first branches that are not shown, then the parts of the oldest proof runs, then the oldest runs.

### What a branch is about

Each row has `about`: `text` (at most 300 characters, or null) and `missing` (`name`, `description`, `both` or null).
The text comes from the board, the first of these that has one:

1. The entry of this branch in `branchDescriptions` of any ticket: a map from branch name to text.
2. `branchDescription` of the ticket whose `branch` field is this branch.
3. `branchDescription` of a ticket that the branch name names, when that ticket has no `branchDescriptions`.

A name under 50 characters counts as missing. A complete branch owes nothing.
A base branch takes no text of a ticket and owes nothing, because each project has one of that name. Base = main, master, dev, develop, trunk, HEAD, and the `dev` and `main` of each project below.

A ticket with a `repo` speaks only for branches of that project. `T-0150` of one project says nothing of `work/t150-play` of another one.

- The last part of the name counts, letters and figures only: `My App`, `my-app` and `someone/My_App` are the same project.
- A project here goes by its `name`, the name in `github` and its folder.
- A ticket with no `repo`, or a place that does not know the project of a branch, is matched by the branch name only.

The other pages show the same text on a card when the pointer rests on a branch name, or when the keyboard reaches it: ticket panel, CI list and run, deploy marker and its panel, sessions table, agent panel and chat title.
There is no key for it. The rule is in one file, `public/branch-about.js`; the server and the pages use it. The texts come from the tickets the page has already. The pages mask a folder and a token in it for all, an email for a guest.

- CI, the sessions table and the agent panel know the project of a branch. The ticket panel and the deploy marker do not.
- A session whose folder is gone goes by the name of that folder, so its branch can have no text.
- A list does not know "complete". There a branch owes nothing when each ticket of the branch is done or a duplicate.
- So the words "name or description missing" can differ from the Branches page in two cases:
  a complete branch with no ticket; a done ticket whose branch is still open.
- In a ticket's branch field, a name with no slash that is not a base branch has no card.
- A card that came by the keyboard closes when the page draws that place again and the focus goes. A card under the pointer stays.

The dial tints a branch by the sort of work. The desk looks for a whole word in the ticket's category, then in the branch
name without its date, then in the ticket's name. The first text with a hit decides; in one text the order is as below.

| Kind | Words |
|---|---|
| fix | bug, bugs, fix, fixes, hotfix, hotfixes, bugfix, bugfixes, defect, defects, regression; errors, only in the branch name |
| ci | ci, test, tests, testing, flaky, flake, flakes, shard, shards, gate, gates, preflight, e2e, retro, hooks |
| docs | docs, documentation, prune, lean, cleanup, chore; note, only in the branch name |
| design | design, ui, screens, look, icons, theme |

With no hit, dev and main and branches that start with `live/` or `integ/` are other. A branch with a ticket, or one that
starts with `feature/`, `feat/` or `work/`, is a feature. All else is other.

Keys of one project in `repos`:

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| name | string | required | Project name on the page; letters, digits, dot, dash, underscore, space (1-40). | "alpha" |
| dir | string | required | Checkout folder. | "/path/to/alpha" |
| remote | string or null | null | Git remote name; null = no Pushed stage. | "origin" |
| github | string or null | null | owner/name on GitHub; null = no PR, GitHub CI and Review stages. | "someone/alpha" |
| ghDir | string or null | null | The gh folder that holds the sign-in for this project (GH_CONFIG_DIR). null = the usual sign-in. The limit count still reads the usual one. | "~/.config/gh-other" |
| dev | string or null | null | Local ref of the integration branch. | "origin/dev" |
| main | string or null | null | Local ref of the release branch. | "origin/main" |
| ci | string[] | [] | Workflow names that count for GitHub CI. Other checks are ignored. | ["test"] |
| screens | string[] | [] | Path starts inside the project that also count as a screen change, up to 20 of 100 characters; relative, no "..". | ["src/terminal/"] |
| proof | boolean | false | Reads replayHome and preflightDir for this project (Local CI stage). | true |
| ciOffNote | string or null | null | A remark of up to 80 characters that the page adds in brackets when the CI of this project is off, for what GitHub cannot say (why it is off). See "CI off" below. | "hosted runners disabled" |
| deploy | object | {"kind": "none"} | Where the deployed commit is read; see the kinds below. | {"kind": "head", "dir": "/path/to/live", "from": "main"} |
| concludeAt | - | - | No longer read (T-0223): a project ends at dev when it has one, else main. | - |
| private | boolean | true | false = people who are not owners also see this project on the public address. No effect when ownersOnly is false. | false |

CI off (T-0276). While a project has an open pull request, the desk asks GitHub every two minutes for the state of the workflows
named in `ci`, and for the runners of the repository when their number can change the answer (two calls at most). The GitHub CI
cell then says "CI off" in place of "no run" when no run can start:

| GitHub says | The note of the cell | Next step |
|---|---|---|
| every named workflow is disabled | CI off: test disabled by hand since 3 Jan (or: disabled for inactivity) | turn CI on |
| the workflow runs on a self-hosted runner and the repository has none | CI off: no runner | connect a runner |
| it has runners with the labels, none online | CI off: runner offline (or: 1 of 4 runners offline; a runner is never named) | start a runner |
| every named workflow is disabled, the repository has no runner, and `ciOffNote` is set | CI off: no runner (the remark) | connect a runner |

The day is the one GitHub gives for the workflow; `ciOffNote` follows in brackets. A local proof of the same commit is named too
("local check passed" or "failed"). A run that failed, runs or waits is shown as before; a cancelled or skipped one keeps its words
and the reason follows. Such a branch does not count as stuck. Nothing is called off when the answer cannot be read, when one of
the named workflows is not in GitHub's list, or when a run of a named workflow went on or ended in the last 24 hours (a runner of
an organisation is not in the list of the repository). The last answer is kept for 24 hours, also over a restart; an answer older
than four minutes says when it was read. The labels come from the `runs-on` lines of the workflow file in the project folder; an
expression there means any runner will do. The runners can be listed only by a login that may administer the repository; without
that, only a disabled workflow is told.

Kinds of `deploy`. `from` is the branch that is deployed, "dev" or "main".

| Kind | Keys | The deployed commit is |
|---|---|---|
| none | - | not known; the project has no Deployed stage |
| head | dir, from | the commit checked out in the folder dir |
| log | dir, pattern, from | in the newest file of dir: the first line that matches pattern, group 1 |
| ssh | host, path, everyMs, from, fallback | the text of one file on another machine, exactly 40 hex characters |

The ssh kind runs one command, `ssh <host> cat <path>`, with no password prompt and a 20 second limit. It needs a key
that already works for that host. host is an ssh alias or host name (letters, digits, dot, dash, underscore; it starts
with a letter or digit). path is absolute, with no "..". Any other value is refused at start. everyMs is the least time
between two asks (default 300000, minimum 60000), and only while the page is watched. When the ask fails, the last good
value stays with its time, else `fallback` (a log or head block) is read. Example:

```json
"deploy": { "kind": "ssh", "host": "dev-server", "path": "/srv/app/deployed-commit", "everyMs": 120000, "from": "dev",
  "fallback": { "kind": "log", "dir": "/path/to/logs", "pattern": "^serving: ([0-9a-f]{40})$" } }
```

A branch is merged when it is in dev, or in main for a project without dev. It is complete when that merge is also in the
deployed commit; with no `deploy` source, merged is complete. Until then it waits in the list, however long that takes.
A branch turns complete when the desk first reads its merge in the deployed commit. That time is kept over a restart; one that
was deployed before the desk looked takes its merge date. After `mergedHours` it leaves the list. An old answer of the server
and the `fallback` keep a complete branch complete, but never make one complete. Finished: all still in sight, the last 10, and the last 10 of each kind.
(That is the answer without `window`.) `GET /api/branches?window=1|2|3|7|14|30|all` (`today` still answers for an old page; a number is the last n x 24 hours) (D19, T-0397) sends every branch with a dated event in the window: its last push,
commit, merge, closing, deletion or archive tag, whichever is newest; `when` says which, and `gone` marks a branch whose ref is gone (`deleted` or `archived`). A date
is never a read time. A branch that has no date is only in `all`. At most 1,000 rows go out; rows that exist only as an archive tag are cut first. `counts.window` is `{ total, more, archived, done }`: `total` and `more` leave the archived-only rows out, `archived` counts them before the cut, `done` counts the finished rows that are not archived-only, before the cut (T-0402). Deletions
and new archive tags have a real date from the day the desk first read the project (its ledger in branches-state.json); before that a tag dates by its commit.
The desk never fetches: a merge without a pull request from another machine shows only after the checkout's next fetch.

The graph of one branch (`GET /api/branches/events?id=<row id>`) is read when the branch is opened: commits and merges from
git, pushes and rebases from the reflogs of this machine, pull request and CI runs from GitHub. `whole` false = the list was cut
or a source was not read. The time of a deploy is when the desk first saw the commit live.

Where a branch is, on the dial and in the Stages view, comes from its nine stages by one set of rules (`public/branch-progress.js`):

- Five steps: Build (Local, Local CI), Pull request (Pushed, PR), CI tests (GitHub CI, Review), Merged (dev, or main in a project without dev), In use (Deployed).
- A branch stands at the last milestone it reached without a gap. A stage the project does not have is not counted.
- Finished shows the last ten merged or closed branches of all projects together; a project or category shows its share of them.
- Only a merged branch is done. A branch that is live before its merge says "in use, not merged" and keeps its place; In use shows a point on the dashed part.
- A stage that could not be read counts as not reached and shows "?". A closed pull request ends the line there.
- One point stands for a run of commits (with the pulls before them), for an agent round (until work follows a run, review or final step) and for all CI runs. At most 5 points of each kind stand in Build; the oldest fold into the first.

The points on the dial (`trail` of a row) follow the same rules as the graph. They come from the commits, refs and reflog files the
desk reads anyway, and one `gh run list` for each workflow name every 2 minutes while the page is watched or the auto-move looks. That call
gives the last 100 runs of the workflow, and the graph of one branch asks for the last 40 of that branch, so the graph can show older runs than
the dial. Times are in seconds. Reflogs
exist only on the machine that did the work: a branch pushed from another machine shows its commits, pull request and CI
here, but no push or rebase, and its cut has no time. A completed branch has at most its cut, pull request, last CI run, merge and deploy.

When GitHub, the remote or the ssh machine cannot be read, the page uses the last good answer for up to 24 hours and says
from when it is. These answers are in `branches-state.json` in the data folder (PR titles, CI states, branch names and
commits; at most 1 MB for each source of a project), so a restart does not lose them. If the first read after a start
fails, the desk tries again after 30 seconds, then after 60, while the page is watched.

Screenshots: the page sends only a row id and a number (0 = the newest, up to 19). A screenshot is a PNG at least 1920
pixels wide and 500 high, between 4 KB and `shots.maxBytes`, saved in `shots.dirs` of the branch's worktree since the
branch began. The start is the first line of the branch's reflog or its first own commit, the earlier one. A file name
counts once. The desk refuses links, other files, and worktrees outside `shots.roots`, for every viewer. Names with
words such as mutant, red, fail, error, diff, actual, expected, retry or trace do not count; a flowchart may have such a word.

Before and after pictures (T-0244): the desk also reads `docs/before-after/<branch>/` of the worktree, for example
`docs/before-after/feature/2026-01-31-loan-rule/due-date.png` for the branch `feature/2026-01-31-loan-rule`. One picture shows both: the old one
left, the new one right. The folder has the whole branch name, with its slashes or with a dash for each slash
(`docs/before-after/feature-2026-01-31-loan-rule/`). With both folders there, both count, and a file name counts once. Commit the picture on the branch.

- Only the files right in the folder of the branch itself count. Folders of other branches in the same worktree do not.
- Branches `a/b/c` and `a/b-c` share the dash folder `a-b-c`. When a branch is named exactly `a-b-c`, that folder is its own and the others do not take it.
- The time of these files does not matter, because a checkout makes all files new. Type, size and links are checked as above.
- On a branch that owes screenshots each counts as one. `due-date-close.png` beside `due-date.png` is the same picture, close, and does not count again.
- A picture with `flowchart` or `old-vs-new` in its name is a flowchart only. It is never a screenshot, on no branch.
- On a branch that changed no screen, each such picture is the flowchart. With `result` in its name it is the result picture, and only that.
- A picture of a test run (`test-results`, `tests-pass`) is not a screenshot here either. A result name with a word such as red does not count; other names there may have such a word.
- The window shows these pictures first, the newest in front. Pictures with the same time are in the order of their names.

Every branch owes pictures (T-0236), also a ci, docs, prune, `live/` or `integ/` one. Only merged branches, branches with no
commits, dev and main owe none. What a branch owes comes from the files that its own commits changed:

| The branch | Owes |
|---|---|
| changed a screen, with or without other files | one screenshot for each ticket on it that is itself a feature, a fix or design work, at least 1 and at most 20 |
| changed no screen | 2 pictures: a flowchart of the old and the new logic, and a picture of the test result |
| lists no changed file (empty commits, or merges only) | by its kind: feature, fix and design as the first line, all other kinds as the second; the other full set will do too |

A screen change is a changed file that ends in .tsx, .jsx, .css, .scss, .html, .svg, .vue or .svelte, a .js or .mjs file in a
folder `public`, or a path that begins with an entry of the project's `screens`. A path with a part `__tests__`, `test`,
`tests`, `e2e`, `docs`, `examples` or `dist`, a part that starts with a dot, or a name with `.test.` or `.spec.` is never a
screen. A plain .ts file is not one either. A file that was changed and changed back counts as changed.

The file name says what a picture is. Upper case is the same as lower case, and a word ends at a dash, `_`, a dot or the end of the name:

| Picture | Name | Example |
|---|---|---|
| flowchart | has the word `flowchart` or `old-vs-new` | `<ticket>-<slug>-flowchart-old-vs-new.png` |
| result | has the word `result` or `results`, or `tests-pass`, or ends in `-tests` | `<ticket>-<slug>-test-results.png` |
| screenshot | all other names | `<ticket>-<slug>.png` |

Example: a branch for T-0101 changes `src/rule.mjs` only. Save `t0101-loan-rule-flowchart-old-vs-new.png` and
`t0101-loan-rule-test-results.png`, both 1920 pixels wide, in `.playwright-mcp` of its worktree after the branch is made.

- The words that do not count hold for a result picture: `t0101-result-red-green.png` is not counted, because of "red".
- On a branch that owes screenshots, a result picture counts as one, so `search-results.png` is good there. A picture of a test run (`test-results`, `tests-pass`, `-tests` at the end) and a flowchart do not.
- A name with both words is a flowchart. A flowchart or a result picture is found also when more than 20 newer screenshots are there.

Tickets come from the branch name, from the `branch` field of a ticket, and from numbers such as T-0101 in the subjects of the
branch's own commits. Own commits end where another branch begins: a merge commit does not count, and neither do the commits
of a branch that was merged in or that this branch is cut from. The place of the cut is
read from the branch's own reflog, so it holds also when the branch below got new commits. It counts only while another branch still
owes the commits under it: when the branch below was deleted or set back, or the commits were made on no branch, this branch owes them all.
One limit: the cut is known only from a reflog on this machine. A branch that is only on GitHub, has no reflog, or was made again here from its
remote copy ends only where another branch ends now: then older commits of the branch below can count for this one too, and it
can say "missing" although it is complete.

The dial has one more ring outside the rim (T-0297). It says from where each branch was pulled. Nothing inside the rim changes.
- The ring is the base, `dev` or `main` (each project has its own word). A branch cut from the base has a dot on the ring.
- A branch cut from a feature has a triangle on the ring and an arc outside it to its parent. Without a spoke for the parent there is no arc.
- A branch whose origin is not known has a "?" and the ring is cut there. It is never drawn as "from dev".
- Hollow signs and dashed arcs are a guess ("Probably pulled from"). The desk guesses when a branch has no reflog on this machine.
- A server of an older version sends no `origin`: then the page draws no ring, no legend entry and no card line.
- On a small dial the arcs show only for the branch under the pointer. The window still says "cut from dev" in a case the dial calls not known.

A number in a branch name or in a commit subject links no ticket whose `repo` is another project of `branches.repos`. A `repo` that is
empty or names no project here still links, and so does a ticket whose `branch` field holds the branch name.

The changed files are read with one git call for each project, only when
a branch moved, and no path is sent to the page or kept.

| State | When |
|---|---|
| ok | it has as many as it owes |
| missing | it has fewer; the page names the flowchart or the result picture that is not there |
| none_needed | it owes none: merged, dev or main, or no commits |
| unknown | git did not say which files changed, no worktree on this machine, a worktree outside `shots.roots`, screenshots off, not counted yet, or a folder too large to search |

The desk counts while the page is watched and keeps a count for 5 minutes.

## tickets

The pictures that a ticket lists by their full path, for the Result section of its panel. Off by default.

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| shots.roots | string[] | [] | Folders whose pictures a ticket may show; [] = off, the panel shows file names. A leading ~ expands to the home folder. | ["/path/to/pictures"] |
| shots.maxBytes | integer | 4194304 | Largest picture served. Never over 16777216. | 4194304 |

- Any 1920 PNG under a root can be shown by a ticket to owners and users. Choose a root with that in mind.
- A guest or view user gets no picture and no file name of one.
- The page sends a ticket number and a picture number (0 to 59), never a path. A picture is a PNG at least 1920 pixels wide and 500 high.
  A link that leads out of the roots, a file with a second hard link and any other file are refused, all with the same answer.
- Restart the desk after a change.

## autoMove

The Board follows the running agents (off by default). Keys sit under `autoMove` in config.json. After each collection the
desk moves a ticket from Inbox or Ready to Building when an agent whose name or description begins with build, test, run or
rework and the ticket key is active. A ticket in Building goes to Review when the pull request of its own branch is merged
into the project's base branch, then to Waiting on owner when its proof is recorded. Every move passes the board's rules.

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| mode | "off", "report" or "on" | "off" | off = nothing runs; report = writes nothing, an owner reads the list at `GET /api/auto-move` on the local address; on = moves tickets and marks refusals. | "report" |
| user | string | "auto" | Name in the history. It must be in `users` and in `agents`, else the mode is off. | "auto" |
| since | ISO time or null | null | Merges before this time are not acted on; null = the first time the mode was on. | "2026-12-22T12:00:00Z" |
| maxPerRound | integer | 20 | Most tickets written to after one collection; the rest wait for the next. | 20 |
| budgetMs | integer | 2000 | Longest time one round may take before the rest waits. | 2000 |
| mergeLookMs | integer | 600000 | Least time between two reads of merged pull requests when no one watches the Branches tab. | 600000 |
| repeatAt | number 0.3-1 | 0.6 | A ticket whose name and owner words are this much like another ticket's is not started; its card names the other one. Tickets marked duplicate, and two tickets where one names the other in `related`, `replaces` or "Related to", do not count. When the owner words are nearly the same (0.9), only the names are compared. | 0.6 |
| skipRepos | string[] | [] | Agents whose session folder is in one of these repos start nothing, because the repo has its own ticket numbers. | ["other-repo"] |

Empty fields are filled first: agent and model from the running agent, the longest prompt of the agents named "plan" and the
ticket key, the branch from the worktree the agent's prompt names. That is a worktree of a project in `branches.repos`, beside
its main checkout. The path must follow Folder, Worktree, Working folder or Work in; the first such path counts. A path does not
count when a word such as read-only, reference, compare, copy, never, "do not", leave, avoid, see, base or from stands before it
in the same sentence or in the line that opens its list, or when read-only, "do not edit", "not yours" or the like follows it. "Do not commit" after it is fine. The branch of
the session's own folder is never used, nor are the dev and main branches and those that start with `live/` or `integ/`.
A ticket without a branch waits in Ready and its card says "Needs a branch".

Merges are seen only with `branches.enabled` true and a project with `github` and `dev` or `main`. A ticket's repo must be the
project's name; case, spaces, dashes and underscores do not count. After anyone but the auto-move moved
a ticket back (Paused to Ready counts too), the desk leaves it there until somebody moves it forward again, or until new
work starts on it: an agent named build, test, run or rework and the key, started after that move, with a name that was not on
the ticket before, and not a helper of an agent that was.

`mode` and `skipRepos` are read again from the config file before each round, so "off" works within one round and needs no
restart. The other keys need a restart. A missing or broken file, or a value a key does not take (`repeatAt` outside 0.3 to 1,
`skipRepos` not a list of names), turns the mode off and logs one line.

Report mode writes nothing to the board, but it can still start a read of the Branches tab's sources (git, GitHub), at most
once per `mergeLookMs`. Until the mode was on once, it lists merges since the desk started; the answer gives that time as
`previewFrom`. A copied prompt is masked; when something was hidden, the ticket's `promptFrom.hidden` is true and the history
says "text hidden". The mask works by pattern and can miss a secret.

## paths

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| paths.claudeDir | string | ~/.claude | Claude Code data folder. A leading ~ expands to the home folder. | "~/.claude" |
| paths.accountsDir | string | the default Claude folder with -accounts behind its name | Folder of extra signed-in accounts. | "~/my-accounts" |
| paths.chainFlowFile | string | claudeDir/hooks/chain-flow | File holding the flow word. The legacy chainFlowFile wins when set. | "~/.claude/hooks/chain-flow" |

## accounts

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| accounts.only | string[] | none = all names | The only account names this desk shows, signs in to and switches to. Hides the others, changes no file. | ["work", "home"] |
| accounts.renew.enabled | boolean | false | Keeps each saved sign-in that is not live renewed. Off = no timer, no program, no folder. | true |
| accounts.renew.command | string[] | ["claude"] | The program that renews, and its first arguments. The desk adds its own. No shell reads it. Must begin with an absolute path when the renewal is on. | ["/opt/claude/bin/claude"] |
| accounts.renew.model | string | "haiku" | The model that gives the one short answer. | "haiku" |
| accounts.renew.everyHours | number over 0 | 4 | Hours between two renewals of one account. It is also renewed when its short part has ended. | 4 |
| accounts.renew.timeoutSec | number over 0 | 120 | After this time the desk ends a program that hangs. Must be less than `handover.strayWaitMin`. | 120 |
| accounts.renew.afterSwitchMin | number | 30 | An account that was live a moment ago rests this long first. | 30 |
| accounts.renew.warnDays | number | 10 | From this many days before the end of a sign-in, one line goes to `noticeFile`. | 10 |
| accounts.renew.noticeFile | string or null | null | A file that gets one line for each finding: a sign-in that ends soon, one that could not be renewed 3 times, one of another account. null = no line. It must be a plain file, no link, outside the Claude folder and the accounts folder; else the row of the Claude module says so and no line is written. | "~/notes/desk.md" |
| accounts.renew.rereads | string[] | [] | Versions of Claude Code whose long sessions read the live sign-in again after a switch. Such a session does not hold up a renewal. List only a version that you tried. | ["1.2.3"] |

- Each name: letters, digits, `-` and `_`, 40 at most, once. A bad list stops the start of the desk with `bad_config`.
- An account handover that is already open can still end with a bad list; only a new one is refused.
- A bad value under `accounts.renew`, or a key that is not in the table, stops the start too.
- With the renewal on, `accounts.renew.command` must begin with the absolute path of the program itself. If not, the desk starts, says so in one line, and the renewal is off.
  Find it with `readlink -f "$(command -v claude)"`. If that answer is a small script, take the program that the script starts: the script can need your real home folder, and a renewal has an empty one.
  After an update of Claude Code, look whether the path is still right.
- See "Only these accounts" and "The life of a saved sign-in" in [sign-in.md](sign-in.md).

## prompt

The Prompts tab (off by default). Keys sit under `prompt` in config.json.

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| prompt.enabled | boolean | false | Turns on the Prompts tab and every /api/prompts route on the local listener. | true |
| prompt.publicOn | boolean | false | Also opens it on the public listener. Needs prompt.enabled and access.enabled. | false |
| prompt.targets | object | {"manager": "master"} | Name to tmux target. The pane gets one fixed line, never the text. | {"manager": "master"} |
| prompt.maxChars | integer | 8000 | Longest owner prompt. | 8000 |
| prompt.maxReplyChars | integer | 20000 | Longest agent reply. | 20000 |
| prompt.perMinute | integer | 6 | Sends per person per minute; wrong passcodes count. | 6 |
| prompt.deliverMs | integer | 5000 | How often queued prompts are offered to the pane. | 5000 |
| prompt.queueMinutes | integer | 60 | A prompt not delivered in this time fails. | 60 |
| prompt.pollMs | integer | 10000 | How often the open tab reloads. | 10000 |
| prompt.inputLine | regex string | see example | Matches an empty input line of the pane. | see config.example.json |

Every owner send carries the sender's passcode (set on the Accounts page).

## chat

The chat panel on the Branches page (off by default; it needs `branches.enabled`). Keys sit under `chat` in config.json.
It starts closed, as a strip with the word "Chat"; a closed panel asks the server nothing. The browser keeps it open or closed.
The panel shows the Claude session that works on a branch: what was typed, the answers and one line per tool. Tool output,
thinking text and folders are never sent to the page, and keys, passwords, emails and tokens are masked by pattern for
every viewer. After a word such as token or password only the value is hidden; when the value cannot be told apart, the
rest of the line is hidden. In a table, the cells under a heading such as Password are hidden.

The mask is a help, not a lock. It does not catch:

- a password that stands alone, or in a sentence without such a word next to it ("sign in as bob, then x");
- a plain word as the password in "Login: bob / x", or as the second cell of a heading row;
- a value on the line after its word, unless that line ends with `=\` or `:\`, and a plain word after "token" or "PIN" with only a space between;
- a second word after a quoted value, and flags it does not know;
- a table column with another heading, such as Login or Value;
- names, phone numbers, amounts, customer data, and project words in the text.

Text longer than 20,000 characters is cut. A person can load 30 older pages in a minute.

A transcript is read while someone looks at it. With sending on it is also read without a viewer: up to
`chat.confirmSeconds` after a prompt is sent, then up to 30 minutes for the answer.

A session belongs to a branch by its ticket, its folder or its git branch, or through a helper it started in the last 7
days: the ticket in the helper's description, or its folder. When none runs, the last ones can be read. Owners can also
pick any other running session of this machine; other people never see those.

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| chat.enabled | boolean | false | Turns on the panel and every /api/chat route on the local listener. | true |
| chat.sendOn | boolean | false | Reserved. The first start always writes "off"; an owner turns sending on in the page. | false |
| chat.publicOn | boolean | false | Also opens the chat on the public listener. | false |
| chat.publicAccess | "required" or "not_required" | "required" | "required" = the public side also needs access.enabled true. | "required" |
| chat.pollMs | integer | 1500 | How often the open panel asks for new rows. | 1500 |
| chat.firstBytes | integer | 1048576 | Bytes read at the end of a transcript for the first view, and the step for reading further back. | 1048576 |
| chat.maxBytes | integer | 4194304 | Most bytes read for one view. | 4194304 |
| chat.maxRows | integer | 400 | Rows kept in memory per session, for 60 seconds after the last look. | 400 |
| chat.keepDays | integer | 90 | Text of prompts and answers sent from the desk is deleted after this many days, by a daily clean-up; the rows stay. | 90 |
| chat.denyFolders | string[] | [] | A session whose folder is one of these, or under one, is never shown to anyone. Full paths. | ["/path/to/private"] |
| chat.maxChars | integer | 8000 | Longest prompt of an owner. | 8000 |
| chat.maxCharsOthers | integer | 2000 | Longest prompt of anyone else. | 2000 |
| chat.perMinute | integer | 6 | Prompts per person per minute. | 6 |
| chat.perDayOthers | integer | 60 | Prompts in 24 hours for a person who is not an owner. | 60 |
| chat.passcodeTries | integer | 5 | Wrong passcodes before sending is locked for that person. | 5 |
| chat.lockMinutes | integer | 15 | How long that lock lasts. | 15 |
| chat.maxQueued | integer | 5 | Prompts that may wait for one session. | 5 |
| chat.queueMinutes | integer | 10 | A prompt that could not be typed in this time fails. | 10 |
| chat.confirmSeconds | integer | 30 | A sent prompt that is not in the transcript after this time is "Not confirmed". | 30 |
| chat.deliverMs | integer | 2000 | How often waiting prompts are tried. | 2000 |
| chat.settleMs | integer | 400 | Pause between the two looks at the pane before a prompt is typed. | 400 |
| chat.lockDir | string | ~/.cache/dev-desk/chat-locks | Folder of the pane locks. Every desk on this machine must use the same one, so two desks never type into one pane. | "/path/to/chat-locks" |
| chat.inputFrame | regex string | see example | Matches the line above and below the input line of the pane. | see config.example.json |
| chat.othersLine | string | see example | Line put before the prompt of a person who is not an owner. A request to the model, not a lock. | see config.example.json |

On the public address a person who is not an owner sees a session only when it is public: its own folder, and the folder
of each helper it started in the last 7 days, is in a project with `private` false. An unknown folder is not public. History holds only prompts sent from the desk; what was typed in a terminal is in the live chat, not in history.
A prompt to a session that was not public when it was sent is in history for owners only, on both addresses.

The desk's database holds the text of each sent prompt as it was typed, without masking, for `chat.keepDays` days: it is
what the session gets. Answers are stored masked, and everything shown in the page is masked. Protect the data folder.

## githubSync

The two-way sync of the tickets with one GitHub board (off by default). Named repos and every repo made after `newAfter` take part. Title, state, key and acceptance go out; a public repo never gets an issue. A repo that turns public later loses the acceptance text of its issues and gets nothing more. GitHub never closes a ticket: Done there waits for the owner. Tickets that ended go out too, closed. A card also has the repo and the agent (fields `Desk repo` and `Agent`); a new board opens as a Board with the columns of the desk. On the Board of the desk, each repo filter and each card has a link to GitHub.

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| githubSync.enabled | boolean | false | Turns the sync on. Needs a restart. | true |
| githubSync.mode | string | none | `read` only looks and counts; `write` keeps both sides in step. | "read" |
| githubSync.board | string | none | The title of the board. Each account gets its own, private, when its first ticket goes out: a personal board does not show its owner the private issues of another account. | "Dev-orch" |
| githubSync.accounts | object[] | none | `{ login, dir }`. `dir` = the gh folder that holds the sign-in of that account; none = the usual one. | [{ "login": "ann" }, { "login": "bob", "dir": "~/.config/gh-bob" }] |
| githubSync.repos | string[] | none | The repos that take part from the start. | ["ann/one"] |
| githubSync.notRepos | string[] | [] | Repos that never take part, also when they are new or named above. Put each public repo here: no ticket goes out and no issue of a stranger comes in. | ["ann/open"] |
| githubSync.noRepo | string | "skip" | A ticket whose repo is on none of the accounts: `skip` leaves it out, `draft` gives it a draft card (a card without an issue) on the board of the first account. None is made while an account cannot be read or the board is public. | "draft" |
| githubSync.newAfter | date | none | A repo or an issue made after this moment joins by itself; a fork does not. | "2026-12-31T00:00:00Z" |
| githubSync.user | string | "manager" | The agent user that a move from GitHub acts as. | "manager" |
| githubSync.pollSeconds | integer | 60 | The rest between two rounds. 30 to 3600. | 60 |
| githubSync.perHour | integer | 400 | Most writes to GitHub in an hour. 1 to 480. | 400 |

## docs

The Docs tab (off by default): a map of the MD files of the folders named here, the chain flows, and diagrams that are checked against real files. Keys sit under `docs`.
It is for owners, at the local address only. The public address never shows it, whatever this block says.
The local address counts only when `host` is a loopback address: 127.0.0.1, ::1 or localhost. With any other `host` the tab and its routes are closed there too.

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| docs.enabled | boolean | false | Turns on the tab, its routes and its reader. Needs a restart. | true |
| docs.edit | boolean | false | Owners may change MD files on the Docs page and save them where they are (local address only). A line with a hidden part cannot be changed there. A change in a repo also goes on a local docs work branch; nothing is pushed. | true |
| docs.refreshMs | integer | 60000 | Least time between two scans. 10000 to 3600000. No look at the tab = no scan. | 60000 |
| docs.maxFileBytes | integer | 262144 | Most bytes of one file shown in the panel. The links of a longer file are still read. 4096 to 4194304. | 262144 |
| docs.maxFiles | integer | 3000 | Most files on the map; the rest is counted as left out. 100 to 20000. | 3000 |
| docs.skipFolders | string[] | see example | Folder names that are never entered. No slash. | ["node_modules", ".git"] |
| docs.skipFiles | string[] | ["*.bak*"] | File name patterns that are left out. No slash. | ["*.bak*"] |
| docs.homes | object[] | [] | The folders on the map; keys below. [] = "no homes configured". | see below |
| docs.flows.skill | string or null | null | The skill file with the table of roles and models. null = "no source configured". | "~/skills/chain/SKILL.md" |
| docs.flows.guard | string or null | null | The guard script with the order rules. | "~/hooks/guard.py" |
| docs.flows.rules | string or null | null | The rules file that names the level in force. | "~/rules/main.md" |
| docs.homes, id "atlas" | object | none | A home with this id also gives the Atlas view (D23): ATLAS.md on top, team-*.md on the third level, all other files between. An owner can rename a team there (D24): that writes names.json and the first heading of its file, in this folder. | { "id": "atlas", "label": "Atlas", "kind": "rule", "root": "~/.claude/atlas", "include": ["*.md"] } |
| docs.graphs.dir | string or null | null | The folder of the diagram definitions, one JSON file for each diagram; see below. null = no diagrams. | "~/desk/docs-graphs" |
| docs.graphs.crontab | string | "crontab" | The command that lists the timed jobs, run as `<command> -l`: the word crontab or a full path, without arguments. Used only when a diagram has a `cron` proof. | "/usr/bin/crontab" |

Each entry of `docs.homes`:

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| id | string | none (required) | a-z, 0-9 and dash, 1 to 40, used once. File ids are made from it, so do not change it. | "rules" |
| label | string | none (required) | Name on the map, 1 to 40 characters. | "Rules" |
| kind | string | none (required) | rule, memory, skill, kit or repo. `[[name]]` links are read in a memory home only. | "rule" |
| root | string | none (required) | Full or ~ path of the folder. A folder that is missing or is a link is drawn as "folder not found". | "~/rules" |
| repos | boolean | false | true = one home for each project of `branches.repos`, named after it; id, label and root are then not used, and root must be left out. | true |
| include | string[] | none (required) | Patterns below the root: `*` inside one folder level, `**` at any depth. | ["*.md", "docs/**/*.md"] |
| groups | object[] | [] | How many folder levels make one group below a folder: under, depth (0 to 8). One level when no entry fits. Under "" with depth 0 = the whole home is one group. | [{"under": "docs", "depth": 2}] |
| archive | string[] | [] | Folders whose groups start folded. | ["docs/old"] |
| copies | boolean | false | true = files here are copies: a skill name in another home never points to them. | true |

### Diagrams: docs.graphs

The desk draws the diagrams that stand in this folder and checks each box against the file it names, at each scan of the docs.
A made-up example that you can copy: `examples/docs-graphs/sample.json`. The file name without `.json` is the `id`
(a-z, 0-9 and dash, first a letter). At most 12 files of 64 KB. A definition that is wrong fails alone and shows its code; a file name that is no id shows `bad_name`.

| Key | What it does |
|---|---|
| version, id, order, title | 1, the file name, the place in the list, the name (40 characters) |
| kind | process, loops or harness. In a process a line to an earlier box is a line back. |
| files | name -> a full or ~ path, `{ path, label }`, or `{ repo, ref, path, label }` = the file on a branch, read with git |
| boxes | id, title, kind, file, read, state, rows, `again: true` for a loop that starts itself again (60 boxes, 20 rows each) |
| rows | id, text (60 characters), file, read, state. Without `file` a row uses the file of its box. |
| edges | from, fromRow, to, toRow, label (14 characters), back, file, read (120 lines) |
| place | bands, in each the columns, in each the boxes from top to bottom; each box stands there once |
| heads | the names above the columns |
| notes | `{ file, text, model, empty }`: the text shows while the file exists; `{word}` = the one word in it, or `empty` when the file is empty |
| use, over, drop | `chain` and `deployment` take steps and lines from the chain flows and the Deploy tab; over changes a taken box, drop leaves one out |

| read | It proves | It shows |
|---|---|---|
| none | the file exists | nothing |
| line | a line holds this text | the number of the line |
| list, under | the lines `A0.`, `A1.` ... below this heading of an .md file | one row for each |
| cron, flag, say | an active line of the timed jobs holds this mark | the schedule only |
| last, starts, ends, trouble, within | the newest log, a file or in a folder; trouble = words that mean errors; within = hours | its time, "ran with errors", "late" when it is older than `within` |
| hook, in, off | these settings files run this hook | wired, "only <label>", off or not wired |
| env, in, holds, say | these env files hold this key with this value | how many of them |

- state: planned, session, elsewhere or off, for what this machine cannot prove. A planned box is not checked.
- These count as "to check": "file is gone", "proof line not found", "could not be read", "ran with errors", "late", "not in the cron table", "not wired", "no log" with `within`, and each step that is not found in its source. "only <label>" does not count.
- A state does not hide "ran with errors" or "late".
- A note with `model`: while its file exists, the steps on that model show "fable, now <word>".
- `within`: give a loop its period and some spare time: 26 for each day, 1 for each minute.
- The time of a last run is the time of its log; it is no proof of success. "ran with errors" finds only the listed words.
- Use `trouble` only for logs with one file for each run, never for a log that grows.
- Commands: `crontab -l` and git reads, never through a shell, 2 seconds together in one scan. What is left is "could not be read".
- A file on a branch is as fresh as the last fetch on this machine.
- No path, job command, setting or value leaves the desk: a file shows as its last two path parts. Texts are masked as below.

A bad value stops the start; the message names the key, never the value.
The text of a file is shown with tokens, secret columns, email addresses and the name of the home folder masked. Nothing is kept on disk.
The masking is best effort: it knows the usual shapes of a secret, and one of another shape is shown. Do not name a folder here that holds secrets.
Headings (H2 and H3) go with the map of all files, not only with one file. They are taken from the masked text of the whole file.
A label is a heading or a line of at most five words with a secret word in it: password, login, token, secret,
API key, Wi-Fi code, "Super admin", "Test user". "pass" and "pin" count alone, before a sign or a value, not as a verb ("Tests pass").
Each heading under a label heading is shown as "[hidden]", up to a heading of the same level or above. The same goes for a heading
in the six lines after a label line, and for each heading past `docs.maxFileBytes`. Harmless headings are hidden by this too.
The map of all files is stricter than the view of one file: a heading or a purpose with such a word anywhere in it is hidden there,
and so is each heading of a page whose file name, folder or `title:` is a label (`wifi-password.md`).
Not caught: a value in a heading with no such label near it, also as the text of a link, and a label in a word or language that is not in the list.
The view of one file still shows a value that stands before its label in a heading, and the headings of a page that only its name or title marks.
An underlined heading (=== or ---) is no row on the map.
A flow file over 512 KB is not read.
A link that leaves its home is counted and never read. This is tested at the scan and again each time a file is opened.

Known limit: the local listener trusts the `x-desk-user` header, as for the chat. Any program on this server that names an
owner in that header can read the masked files. This is why the routes are closed when `host` is not a loopback address, and
for a request with a header of a tunnel or proxy (cf-connecting-ip, cf-ray, x-forwarded-for, x-forwarded-host, x-real-ip, via,
forwarded). A proxy that adds none of these is not seen: do not point one at the local port.

## handover

The Handover tab and the `handover` command (off by default): they move every Claude session of this machine to another Claude account and
back. How it goes, step by step, is in `docs/handover.md`. The keys below sit under `handover`; a `~` at the start of a path is the home
folder. Until `send` and `park` are both true only the dry run works.

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| enabled | boolean | false | Turns on the tab and its routes. The command works without it. Needs a restart. | true |
| runsDir | string | see example | Folder that gets one folder for each run. Keep it outside git. | "~/desk/handover" |
| beatSec | integer | 10 | Seconds between two signs of life of a run. | 10 |
| beatStaleSec | integer | 60 | Seconds without a sign of life after which a run counts as stopped. | 60 |
| loadMax | number | 18 | 1-minute load of the machine from which a check says "wait". | 18 |
| parkLast | string[] | [] | Session names that come last in the steps by hand. | ["lead"] |
| proofLock | string or null | null | Lock file of a long local test run; a run that holds it is named. null = a real run is refused, and a dry run cannot see a local test run. | "~/proof.lock" |
| typerFiles | string[] | [] | Scripts, beside the crontab, that are searched for commands that type into tmux or start Claude. Empty = only the crontab is searched, so such a script is not seen. | ["~/bin/watchdog"] |
| sumRoots | string[] | see example | Files and folders whose checksums are kept, to compare after a handover. | ["~/.claude/skills"] |
| historyMax | integer | 50 | Most runs shown in the history. | 50 |
| send | boolean | false | A real run may type its messages into the sessions. Only with `park`. | true |
| park | boolean | false | A real run may end the sessions, switch the account and start them again. Only with `send`. | true |
| pollSec | number | 5 | Seconds between two looks while a run waits. | 5 |
| pauseDeliverMin | number | 60 | Minutes to wait until the pause message can go into a session that is at work. | 60 |
| packetMin | number | 20 | Minutes that a session has to write its notes. | 20 |
| idleQuietSec | number | 120 | Seconds between the two looks that show whether a session is at rest. | 120 |
| idleCpuTicks | number | 200 | Work of the programs of a session between those looks, in clock ticks, above which it is busy. | 200 |
| idleWaitMin | number | 60 | Minutes to wait until a session is at rest. A running local proof or push is waited for without a limit. | 60 |
| busyCommands | string[] | see example | Programs that always count as work, whatever they use. | ["vitest", "git push"] |
| exitWaitSec | number | 60 | Seconds that Claude has to end after `/exit`. It is never forced. | 60 |
| exitPollMs | number | 500 | Milliseconds between two looks at a session that ends. | 500 |
| settleMs | number | 400 | Milliseconds after a key before the screen is read. | 400 |
| zeroGapSec | number | 10 | Seconds between the two looks that show that no Claude is left. | 10 |
| strayWaitMin | number | 3 | Minutes to wait for a Claude that is none of the sessions to end by itself. | 3 |
| liveMinLeftMin | number | 30 | Minutes that the live sign-in must still be good for at the start. | 30 |
| startWaitSec | number | 60 | Seconds that Claude has to come up again. | 60 |
| markerMin | number | 10 | Minutes that a session has to answer the resume message. | 10 |
| batchSize | integer | 3 | Sessions that are started at once after the trial one. | 3 |
| loadWaitMin | number | 30 | Minutes to wait for the load to fall under `loadMax` before it asks you. | 30 |
| pilot | string or null | null | Name of the session that is started first, as the trial. null = the one with the fewest helpers. | "docs" |
| tmuxStart | string or null | null | The line that starts tmux on this machine as its start at boot does. The run never starts a tmux server itself; it shows you this line. null = a general one. | "~/desk/start.sh" |
| keeperStart | string or null | null | The line that attaches one client to tmux. Without a client no key is sent. null = a general one. | "~/desk/keep.sh" |
| windowOptions | object | {} | tmux options for a session that the run had to make again after a stop of the machine. `{cwd}` is the folder of the session. | {"@folder": "{cwd}"} |

The run takes three more values from other blocks. Do not set them under `handover`: the other block always wins.

| Value | Type | Taken from | What it is for | Example |
|---|---|---|---|---|
| inputLine | regex string | `prompt.inputLine` | To see whether the input line of a session is empty. | see config.example.json |
| inputFrame | regex string | `chat.inputFrame` | To find the input line on the screen. | see config.example.json |
| lockDir | string | `chat.lockDir` | The locks shared with the chat, so that two programs never type into one session at the same time. | see `chat.lockDir` |

The routes answer an owner, on a loopback address, for a request without a header of a tunnel or proxy (the list is under `docs`).
Another person gets 403; the public listener, another address and a relayed request get 404. The limit named under `docs` holds here too: any program on this server that
names an owner in the `x-desk-user` header can read a run and start a dry run. It cannot start or steer a real run: each order needs that
owner's desk passcode in the body (`node src/passcode.mjs <name>`, in the folder of the running desk, sets one). 5 wrong ones close the door for 15 minutes, for the page and the shell
together; their times are kept in `handover-tries.log` in the data folder of the desk, never the passcode.

While a run is open, the Accounts routes that switch the account, sign in again to the live one or restart the sessions answer 409
`handover_open`, on the local and on the public listener. This holds with `enabled` false too: a shell can start a run. While it is there, queued prompts wait as well.

## access

Cloudflare Access in front of the public listener (off by default). Keys sit under `access`.

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| access.enabled | boolean | false | Each public request needs a valid Access token from the local tunnel. | false |
| access.teamDomain | string or null | null | Access team domain. | "team.example" |
| access.aud | string or null | null | Access application audience tag. | "aud-tag" |
| access.emails | object | {} | Access email to desk user. | {"me@example.test": "owner"} |

## signIn

Off by default. On: both addresses ask everybody to sign in, and an agent sends a token. Steps, kinds and the way back: [sign-in.md](sign-in.md).

| Key | Type | Default | Meaning | Example |
|---|---|---|---|---|
| signIn | object | none = off | Sign-in at both addresses, with the kinds admin, view and agent. | {"enabled": false} |
| signIn.enabled | boolean | false | Exactly true = on. Off: the local address believes the name in the header, as before. A change needs a new start. The start says `sign-in: on` or `sign-in: off`, and warns of a key in other letters (`signin`) or a value that is no plain true or false. | false |

- `node bin/desk-signin.mjs check` says whether the board is ready: names without a passcode, names in two lists. Run it before you switch on.
- `node bin/desk-signin.mjs token <agent>` makes the token of an agent. The token goes to its own file, only a hash to the board folder.

## limits

The usage-limit process (T-0248, off by default): the Limits card in the Machines tab and the /api/limits routes.
Keys sit under `limits`. Off = src/limits.mjs is not loaded, GET /api/limits answers { "off": true }, each POST is 404.
Switch and Resume need the public listener and a signed-in owner. The local listener answers them 403.
While an account handover is open, Switch and Resume (also a dry run) answer 409 handover_open and change nothing. A refused Switch shows its own code, message and reason.
A stop record must exist before limits.on: add the skill watch cron line or run one skill save. With no record the Switch button stays disabled.

| Key | Type | Default | What it does | Example |
|---|---|---|---|---|
| limits.on | boolean | false | Turns on the card and the routes. Only exactly true counts. Needs a restart. | true |
| limits.dir | string or null | null (= ~/.claude/limit-stops) | Folder of the stop records, one JSON file per stop. ~ allowed. | "~/.claude/limit-stops" |
| limits.scanMs | integer | 30000 | Least time between two live scans of the panes. Floor 30000. No look at the card = no scan. | 30000 |

## myTime

The owner's own time: how long he worked today for each group of repos, and the day's limits. Off by default. The long form is in [my-time.md](my-time.md).

| Key | What it does |
|---|---|
| myTime.enabled | true turns it on. Off = no tab, no reader, no file. |
| myTime.person | Whose time it is (default: the first owner). Nobody else sees it. |
| myTime.relayLog | File that the tmux hook of scripts/time-relay-install.mjs writes. Without it, messages in a tmux window are not counted. |
| myTime.warnFile | File that gets one line at each warning. Empty = none. |
| myTime.expect | Names of other machines that should report, for "no data yet". |
| myTime.tickMs, myTime.readBytes | How often it reads, and how many bytes at most each time. |

## Reports that run

Delta 2026-12-31 (T-0412). The Reports tab can show pause, play, run now and archive for each report. Three files sit in the inbox folder (the folder of reports.json). Each file has one writer.

| File | Written by | Holds |
|---|---|---|
| reports.json | People, never by code | reports: id, name, what, url, schedule, lastPublished, share, cron, build, publish, timeoutMin. |
| reports-switch.json | The desk (POST /api/reports/switch, owners only) | For each id: paused, archived, runNow (ms or null), since (ms of the last play or restore). |
| reports-runs.json | The runner only | For each id: since, lastRun (end of the last run), lastResult (ok or failed), note (one line), version, running, ranNow. |

| Key in reports.json | Meaning |
|---|---|
| cron | Five fields, local time. No cron, a bad cron, or a dot in the id = a link only. |
| build | One shell command line, or null. A build that does not end with 0 fails the run. |
| publish | The words for Claude, or null. Claude must write a new version to a result file. |
| timeoutMin | 1 to 120. Default 30. Applies to the build and the publish window. |

Run the runner once: `node scripts/report-runner.mjs --inbox <dir> [--work <dir>]`. It makes one pass and exits 0.

| Option | Meaning |
|---|---|
| --inbox | The inbox folder. Required. |
| --work | Folder for logs, locks and result files. Default: report-runs beside the inbox folder. Use a folder that Claude already trusts. |

| Env | Meaning |
|---|---|
| REPORT_CLAUDE | The start line of Claude, used as it is (flags too). Default: claude. Set by the lead only. Under cron it must be a full path. |

- The lead adds one cron line that starts the runner each minute, with no end date.
- Do not put flock round that line: a 30 minute report would hold up Run now of the others. The runner has its own lock for each id.
- A paused report gives no run. Play does not run the time that passed while it was paused.

## env

Environment variables override or locate things. Put them in `.env` (see `.env.example`).

| Name | What it does |
|---|---|
| DESK_HOME | Folder with config.json and data/. |
| DESK_CONFIG | Full path of the config file. |
| DESK_DB | Path of the SQLite file. |
| DESK_PORT | Port of the local listener; overrides port. |
| DESK_URL | Base URL for the command line and reporter. |
| DESK_USER | Signed-in name used by the command line. |
| DESK_TOKEN_FILE | File with the token of one agent, for the command line. Sent only to an address of this machine. |
| DESK_TOKEN_DIR | Folder with one token file for each agent (default ~/.config/dev-desk/tokens). |
| DESK_SIGNIN | off = start once without the sign-in although signIn.enabled is true. Any other word changes nothing; the start warns of it. |
| DESK_USAGE_ENV | Env file for the usage helper; overrides usage.envFile. |
| DESK_PIPELINE | State file of the deploy graph (default: pipelineFile, else pipeline-state.json in the data folder). |
| DESK_KEY_DIR | Folder of the key that seals the secrets of the connectors (default ~/.config/dev-desk/connector-keys). Never inside the program or the data folder. |
| DESK_REPORT_HOST | Host the remote reporter pushes to. |
| DESK_REPORT_INBOX | Inbox folder on that host. |
| DESK_REPORT_MACHINE | Machine name that a reporter sends, the ssh one and the HTTPS one. `--machine` wins. The ssh reporter then looks in `data/reporter.json` of its own folder: `{ "machine", "host", "inbox" }`. |
| DESK_E2E_HOST | Host the browser tests drive. |
| DESK_E2E_DIR | Folder for browser test output. |
| DESK_OSS_DENY | File of private regexes for the secret scan. |
| DESK_OSS_DIR | Output folder of the open-source export. |
