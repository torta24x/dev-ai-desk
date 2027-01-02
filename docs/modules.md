# Modules

A module is one outside link of the desk: your repos, a CI, a server, Claude Code, a chat, a tunnel.
Each one stands alone. You connect it and you disconnect it on the page Settings, Modules (`/settings/modules`). The board, the tickets and the sign-in are no
modules: they always run.

## What you see on the page

A row reads from the left: name, state, buttons (Test, Connect or Disconnect, Open list), then the reason and the fix.

| State | Words and meaning | Its tab and its addresses |
|---|---|---|
| `off` | "not connected": nobody asked for it, or it waits for another module | the tab is away, the addresses give a quiet "off" answer |
| `starting` | "connecting": Connect was pressed; it takes at most 90 seconds | closed, like off |
| `on` | "connected": it works. "fails": its own check fails, and the row says why | open |
| `failed` | "fails": it did not start, or did not stop clean. The row gives the reason and the fix | closed, like off |

- "must be entered again": the module is on, but a secret of one of its connectors cannot be read any more. Set it on the Connectors page.
- "connects at the next start" and "disconnects at the next start": your choice is kept and waits for a start of the desk.

- The words come from the desk. Test shows its result after the buttons and does not change the words.
- Connect starts a module at once. Disconnect stops it at once: its timers, its programs and its tab go.
- Some rows say "takes effect at the next start". Then start the desk again.
- Disconnect keeps the data. "Delete data" is a button of its own, only there while the module is off.
- A module may need another one. The page says "connect X first", or names the ones that must stop too.
- While a handover runs, no module can be connected or disconnected.
- A module that did not stop clean cannot be connected before its old run has ended. The row says so.
- One module that fails never stops the desk or a module that does not need it.

## Connect, step by step

Connect opens one window. It shows only the steps that the module needs, and the title counts them ("Step 2 of 4").

| Step | What you do |
|---|---|
| About | read what it is and what it needs. When a module that it needs is off, the window says "Connect X first" and ends here |
| Fields | type the values. A value of `config.json` is shown in About and cannot be typed here |
| Secret | type the token or the address, or leave the box empty |
| Passcode | type your desk passcode once. Nothing is sent before you press Connect here |
| Test | it runs by itself and says "Connected", "Saved. Takes effect at the next start", or why it fails and how to fix it |

- A module with no field and no secret has two steps: Passcode and Test.
- Server, Repos, GitHub, Claude, Public address and Notify work with connectors. With none there, the window adds the first one too.
  "Connect without one" takes the module alone, for a desk that has these things in `config.json`.
- A failed step keeps what you typed. "Back to fields" and "Test again" send only what is still to do.
- Close stops after the call that runs now. What was saved stays, and the row shows it.
- One passcode serves the whole window. The page forgets it when the work ends well, at Close, when you leave the page or go to
  another tab of the browser, after a refused passcode, when the desk does not answer, and after 5 minutes with no key and no press.
  A secret that was typed and not sent goes too, but not when you only go to another tab.
- Save, Set, Take out, Disconnect and Delete data keep a small window of their own, with the passcode each time.

## Where a setting comes from

| What | First | Then | Then |
|---|---|---|---|
| on or off | the page (Connect, Disconnect) | `config.json` | the default: off. Only System is on |
| a field | `config.json`; the row then says "from config.json" | the page | the fallback of the field |
| a secret | the page only | | |

- The page keeps its part in `modules.json` in the data folder (mode 0600). Do not write in it by hand. It never holds a secret.
- No `modules.json`: the desk does what `config.json` says, as before there were modules.
- A new install has a `modules.json` with `"fresh": true`. Then each module but System waits for a click, and the desk reads nothing before it.
- Secrets are sealed in the store of [Connectors](connectors.md#secrets). The page shows "set" or "not set", never the value.

## The fields of each module

The name in the code, its fields on the page, and where `config.json` holds the same value. A field with "page only" has no key there.

| Module | On or off in `config.json` | Field | Key in `config.json` |
|---|---|---|---|
| `repos` | `branches.enabled` | refreshMs, stuckMs, windowDays, mergedHours, doneHours, preflightDir, replayHome | `branches.` and the same name |
| `github` | on, when the desk reads GitHub | none; its rows are [connectors](connectors.md) | |
| `github-sync` | `githubSync.enabled` | mode, board, repos, notRepos, newAfter, noRepo, user, pollSeconds, perHour | `githubSync.` and the same name |
| `ci` | `ci.enabled` | runsDir, replayRoots, replayHome, nightlyDir, project, days, limit, loadLimit, publicLogs | `ci.` and the same name |
| `ci` | | github, perHour | `ci.github.enabled`, `ci.github.perHour` |
| `server` | on, when there is a Server connector | none; its rows are connectors | |
| `deploy` | `pipelineGraphFile` is there | graphFile, stateFile | `pipelineGraphFile`, `pipelineFile` |
| `sessions` | always on | activityDir | `activityDir` |
| `sessions` | | flowDir, credentialsFile, refreshMs | `flow.projectsDir`, `flow.credentialsFile`, `flow.refreshMs` |
| `claude` | `loginCommand`, `system.claudeUsage` or `limits.on` | claudeDir, accountsDir, usage, limits | `paths.claudeDir`, `paths.accountsDir`, `system.claudeUsage`, `limits.on` |
| `claude` | | renew, renewHours, renewWarnDays | `accounts.renew.enabled`, `accounts.renew.everyHours`, `accounts.renew.warnDays` |
| `chat` | always on | prompts, window, chat | `prompt.enabled`, `prompt.targets` (the first one), `chat.enabled` |
| `handover` | `handover.enabled` | none | |
| `machines` | `inbox.tokenHashes` has a machine | perMinute, address | `inbox.perMinute`, `public.url` |
| `docs` | `docs.enabled` | edit, refreshMs, maxFiles, maxFileBytes | `docs.` and the same name |
| `docs` | | graphs | `docs.graphs.dir` |
| `docs` | | folders | page only |
| `reports` | always on | none | |
| `notify` | always on; it sends only with a Notify connector | none; its rows are connectors | |
| `public` | `public` is there | url, port, host, secureCookie, sessionHours | `public.` and the same name |
| `signin` | a setting, never disconnected | enabled | `signIn.enabled` |
| `usage` | the file of `usage.envFile` is there | envFile, refreshMinutes | `usage.envFile`, `usage.refreshMinutes` |
| `mytime` | `myTime.enabled` | person, relayLog, warnFile, expect, tickMs, readBytes | `myTime.` and the same name |
| `system` | always on | name, refreshMs, loadLimit, machines | `system.` and the same name |

"Always on" is the rule for a desk that had a `config.json` before modules. On a new desk only `system` is on.
`handover` needs `sessions` and `claude`; `chat` needs `sessions`. The Claude folder is a field of `claude` alone; `sessions`, `chat` and `mytime` read the same one.
The fields of `public` and `signin` are set in `config.json` only. So is `branches.gh`, for it names a program, and so are the other keys of `accounts.renew`: its `command` names one too.

What each key does: [config.md](config.md).

## Write one

A module is one folder, `src/modules/<kind>/`, with an `index.mjs` that gives one object. `src/modules/contract.mjs` checks it and says what is
wrong. This is a whole module. It counts minutes, and answers at `/api/m/mytime/` while it is on:

```js
import { defineModule } from '../contract.mjs';

let minutes = 0;
export default defineModule({
  kind: 'mytime', label: 'Minute counter', about: 'Counts the minutes since you pressed Connect.',
  fields: [{ key: 'startAt', label: 'First number', type: 'number', fallback: 0, configKey: 'counter.startAt' }],
  legacy: (config) => ({ on: config.counter?.enabled === true, values: { startAt: config.counter?.startAt } }),
  test: async (values) => (Number.isInteger(values.startAt ?? 0) ? { ok: true }
    : { ok: false, why: 'The first number is no whole number', fix: 'Type a number such as 0' }),
  async start(ctx) {
    minutes = ctx.values.startAt ?? 0;
    ctx.every('count', 60_000, () => { minutes += 1; });
    return { stop: async () => { minutes = 0; }, status: () => ({ ok: true, note: `${minutes} minutes` }), part: null };
  },
  jobs: [{ name: 'count', everyMs: 60_000 }],
  handle: () => ({ status: 200, body: { minutes } }),
});
```

The example borrows the kind `mytime`. For a link of your own, first add its name to `KINDS` in `src/modules/contract.mjs`.

| Key | What it is |
|---|---|
| `kind`, `label`, `about` | the name in the code, the name on the page, one line of text; `about` may be left out |
| `needs` | kinds that must be on before this one starts |
| `uses` | kinds that it asks when they are there. `ctx.part(kind)` gives `null` when one is off. The desk starts your module again when one of them goes on or off |
| `fields` | the settings. `type` is one of `text`, `path`, `host`, `port`, `user`, `url`, `number`, `bool`, `list`, `choice`. `configKey` is its place in `config.json`. `check(value)` may be left out: it gives the words of a refusal, or `null`, before the value is saved |
| `secrets` | `{ key, label }`. A person types the value on the page. Your module reads it with `ctx.secret(key)` |
| `legacy(config)` | what an old `config.json` says: `{ on, values }`. It reads no file |
| `test(values, ctx)` | the button Test: `{ ok: true }`, or `{ ok: false, why, fix }`. It changes nothing and ends in 10 seconds |
| `start(ctx)` | starts the work and gives `{ stop, status, part, busy }`. An error here makes the state `failed`, with its text as the reason |
| `busy()` | may be left out: the words for a work that a stop would cut, or `null`. While it says words, the page does not stop this module |
| `jobs` | the timers by name, for the page |
| `tabs` | a tab of its own: `{ id, view, label, script }`. The script is `public/mod-<kind>.js`, with `export function mountTab({ document, root, api })` that gives `{ show(), hide() }`. Its address is `/m/<view>` |
| `handle(req)` | answers the addresses under `/api/m/<kind>/`. It gets `{ method, path, query, who, isOwner, body }` and gives `{ status, body }` |
| `data` | the files that it writes in the data folder. "Delete data" removes these and no others |

## Rules for a module

- No `setInterval` of your own. Use `ctx.every(name, ms, fn)`: the desk ends it at Disconnect.
- Give each program or worker that lives on to `ctx.child(process)`. Give each other thing to end to `ctx.onStop(fn)`.
- `stop()` waits for the work in hand and ends in 5 seconds. After it, nothing of the module runs, writes or types.
- Ask for another module inside `start()` only. Do not keep it after `stop()`.
- Import `../contract.mjs` and files of `src/`. Never import `src/server.mjs` or the folder of another module.
- Put no secret into a value, a log line, an argument, an answer or an error.
- Write no machine name, person, address or folder of your own into the code. They are fields.

## Test it

Take `openModules`, `fakeCtx`, `fakeExec`, `leftAfter` and `nothingLeft` from `test/mod-kit.mjs`. Hold these six things:

1. `defineModule` takes the object.
2. `legacy` is right for a config without the block, with it off, and with it on.
3. `test` says yes to a good value, and no with a reason and a fix to a bad one.
4. Start, stop and start again leave no timer, worker or program: `nothingLeft(await leftAfter(...))` is `null`.
5. `part` has only names that `PARTS` in the contract lists for this kind.
6. What the module is for works, seen from outside.

`test/mod-t103-the-example-runs.test.mjs` does this with the example above.
