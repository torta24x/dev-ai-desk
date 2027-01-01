# Sign-in

One switch makes both addresses ask who you are. Off is the default: the desk then works as before.

- Key: `signIn.enabled` in `config.json`. Only the value `true` switches it on.
- On: a person signs in with a name and a passcode. An agent sends a token.
- On: the header `x-desk-user` and `?user=` are not read any more.

## Who may do what

| Kind | Who | Sees | Changes |
|---|---|---|---|
| admin | a name in `owners` | everything | everything, as before |
| view | a name in `users` that is no owner and no agent | Board, tickets, Activity and Reports, of ticked projects only | nothing |
| agent | a name in `agents`, with a token | board, tickets, flow, its prompts | tickets, prompt replies |

- A view user gets no Machines, Branches, CI, Deploy, Accounts, Docs, Prompts, Chat, Handover or usage page.
- He sees no project until an owner ticks it: Accounts, **What view users see**. The ticks and who made them are in `view-projects.json` in the data folder.
- The page hides what a view user cannot use. The server refuses it in any case.
- A view user's window sizes stay in that browser.
- A token never counts as a person. A token under an owner's name is void.
- A route without a rule is refused. A new route needs a row in `src/signin-roles.mjs`.

## Before you switch on

Do these while the switch is off. Nothing changes for anybody yet.

Run each command in the folder of the running desk. Give it the `DESK_HOME` and `DESK_CONFIG` of the desk's start line, when that line has them.
Without them the command reads and writes another board. Example: `DESK_HOME=~/desk DESK_CONFIG=~/desk/config.json node src/passcode.mjs <name>`.

1. Give each owner a passcode: `node src/passcode.mjs <name>`. 12 characters or more. It prints the file it wrote: look that it is the desk's own.
2. Make a token for each agent name that a job or the `desk` command uses: `node bin/desk-signin.mjs token <agent>`.
3. Run `node bin/desk-signin.mjs check`. It prints counts and names only, never a passcode or a token.
4. Fix what it names until it ends with exit code 0.
5. Deploy the build once with the switch off. A roll back then still knows the switch.
6. A deploy check must accept: the board with a name = 200 while off, `/api/health` = 200 while on.
7. Find each job that calls the desk with a name of its own (the header `x-desk-user`). Once on, it gets 401.
   Give it an agent name and a token, and let it send `authorization: Bearer <token>` as `src/cli.mjs` does. A job cannot use a person's name.

What `check` must say:

| Line | Good |
|---|---|
| owners with a passcode | all of them |
| agents with a token, token files that match | all of them |
| names in both agents and owners | none |
| void names in agent-tokens.json, names that share a token | none |
| people who differ by case only | none |
| session file readable | yes |
| view users | 0, see the limit below |

The two view-user lines only tell. They do not change the exit code.

## Switch on

1. Set `"signIn": { "enabled": true }` in `config.json`.
2. Start the desk again. Its log says `sign-in: on`. A `WARNING:` line there names a key or a `DESK_SIGNIN` that switches nothing.
3. Open the local address. The sign-in page comes up. Sign in over the same path that you use each day.
4. Run `desk board` as an agent. It must answer.
5. `GET /api/health` on the local address answers `{ "ok": true }` with no sign-in. Use it in a deploy check.
6. Make one change at the public address, for example move a ticket. If the answer is `bad_origin`, the tunnel rewrites the Host:
   put the address that the browser shows in `public.origins`, and start again. Reads work without it, so only a change shows this.

A change of `owners`, `users` or `agents` in `config.json` needs a new start of the desk.

## On the Modules page

The row **Sign-in** of Settings, Modules shows the switch. It is a setting, so it has no Disconnect.

- On or off is the value of `signIn.enabled` in `config.json`, as the desk read it at its start. The page cannot switch it.
- The row says what is wrong: no owner has a passcode, the value has quotes, the key has other letters, or `DESK_SIGNIN=off`.
- On a new install the public address waits for this switch. See [public-access.md](public-access.md).

## The two addresses

| | Local | Public |
|---|---|---|
| Cookie | `desk_local_<port>` | `desk_session` |
| Session | 7 days | `public.sessionHours` |
| Wrong passcode | the answer waits 1 second, no lock | 5 wrong tries lock that visitor for 15 minutes |
| Token of an agent | yes, from this machine only | no |

- A session of one address is not good at the other.
- The local address never refuses a right passcode. So a helper program cannot lock you out.
- A new passcode ends the sessions of that person.
- A browser keeps one cookie box for a host name, whatever the port. The local cookie carries the port of its desk, so two desks on one machine each keep their own sign-in.
  Two public addresses under one host name share `desk_session`: a sign-in at one signs you out at the other. Give each its own host name.

## The Claude accounts of the machine

This part is about the Accounts page: which Claude account the sessions use. It has nothing to do with who may open the desk.

### Only these accounts

- Set `accounts.only` in `config.json` to the names you use, for example `["work", "home"]`, and start the desk again.
- The desk then shows, signs in to and switches to these names only. There is no field for a new name.
- The other saved sign-ins stay on the disk. **Hidden n** shows their names to an owner. Add a name to the list to use it again.
- A switch still keeps the live sign-in of before. When no saved account has it, it goes to a hidden `before-desk-...` name.
- A name in the list with no sign-in shows **Not signed in**. Press **Sign in again** on its row.
- The list is for the desk only. The `cc-account` command and `bin/limit.mjs` still see all names.

### Sign in again

- Press **Sign in again** on the row, open the link, sign in to that same account, paste the code, press **Save account**.
- On the live account the new sign-in is live at once. On another row, **Use now** decides. It is off: the sign-in is only saved.
  Tick it to switch this machine to that account at once.
- Each row says when its sign-in ends, for example "Sign-in ends 28 January 2027". The desk reads the date from the saved file; it renews nothing.
  With 10 days or less it also says how many days are left. Sign in again before that day: about once a month for each account.
- "Sign in again before a handover" on a row: the short part of that saved sign-in is over, so the machine cannot switch to it now.
- The old sign-in goes to the history of that name. A switch on the desk does not bring it back.
- An older sign-in can still come back in three ways. The newer one is then in the history of that name:
  - A Claude session that ran during the renewal writes its own sign-in back. Press **Restart sessions** after a renewal of the live account.
  - A handover starts while a renewed sign-in is saved but not live yet. Put it live first (**Use**), then start the handover.
  - `cc-account` switches: it does not know which of the two is newer.
- To repair it, press **Sign in again** once more.
- One page has one waiting sign-in: a new press ends the one before.
- "Saved ..., not live": the desk could not tell whose the live sign-in is, or a handover is open. The box says what to do.

## If you cannot get in

| What you see | Do this |
|---|---|
| "No admin passcode is set" on the sign-in page | `node src/passcode.mjs <name>` in the server shell, in the folder of the running desk, with its `DESK_HOME` and `DESK_CONFIG`. No new start is needed. |
| Passcode lost | **Forgot passcode?** on the public sign-in page, when this desk has it (next part). Else the same command. It sets a new one. |
| "the passcode file cannot be read" (503) | The same command. It sets a broken file aside and writes a new one; an entry that is no passcode it writes new. |
| You set a passcode and it does not work | Read the `written:` line of the command. Another file than the desk's = `DESK_HOME` was missing. |
| A change at the public address says `bad_origin` | Name the address in `public.origins`, see "Switch on", step 6. |
| `desk` says "no valid token" | `node bin/desk-signin.mjs token <agent>` |
| Anything else | Go back, see below. |

## Forgot passcode

The public sign-in page can send a reset link. It works with `signIn.enabled` on and off. The local address has no reset: use the command there.

1. Press **Forgot passcode?**, give your name or email, press **Send reset link**. The page says the same for every name.
2. Open the link that reaches you. To open it uses nothing up, so a preview does no harm.
3. Give the new passcode two times, 12 characters or more. Then sign in with it.

- A link is good for 15 minutes and for one use. One use ends every link of that person.
- The new passcode ends the sessions of that person and the lock of the address that you are at.
- Only a person who has a passcode already gets a link. An agent never does. With the Access gate on, only for the person that Access knows.
- One link for a name in 20 minutes; the link of before stays good. Each hour: 3 asks for an address, 6 links for the whole desk. Over that the page says the same and nothing is sent.
- A link that could not be sent does not count for the name. After 6 of them in an hour the desk waits.
- Each ask, link, refusal and use is a row of the table `reset_audit` in the board database: time, name, address, result. Never the link or a passcode. Rows older than 90 days go at the next ask.
- The last link could not be sent? An owner sees it, with the time, in Settings, Modules, on the row **Public address**. The reason is in `reset_audit`.

An owner switches it on with `public.reset.command`, see [config.md](config.md#the-reset-command).

## Go back

Each of these switches the sign-in off. Sessions and tokens stay on the disk and are not used while it is off.

- Set `signIn.enabled` to `false`, or take the key out. Start again.
- Start once with `DESK_SIGNIN=off`. The log says "sign-in is OFF by DESK_SIGNIN". Never put this in a service file. Only the word `off` counts.
- Before you roll back to a build that is older than the sign-in: switch off first. Old code does not know the key and opens the local address.

## Limits

- A project is open for a view user when an owner ticked it, or when its row of `branches.repos` says `"private": false` (T-0256). With neither his board is empty.
- More limits are in [SECURITY.md](../SECURITY.md), "Sign-in at both addresses".
