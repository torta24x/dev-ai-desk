# Connectors

Settings > Connectors is the one place that says what this desk is connected to. Only an owner sees it.
Address: `/settings/connectors`, on this machine (also through an SSH tunnel) or over HTTPS.

A connector is one thing that you own: this repo, that server. A module is the part of the desk that works with such things, and you switch it on or off: [modules.md](modules.md).

| Kind | What it gives the desk | Live |
|---|---|---|
| Server | the live commit of a repo over SSH; a machine that may report | after a start |
| Repo | a project on the Branches page and a name for tickets | at once; Activity and the chat list after a start, see below |
| GitHub | the gh folder or the token that a repo is read with | after a start; a token at once |
| Claude account | the Claude folder and the folder of the saved accounts | after a start |
| Public URL (optional) | the address and the port of the public listener; not the port of the desk | after a start |
| Notify (optional) | a webhook that hears when a ticket waits for the owner | at once |

- No connector: the desk runs as before. Nothing is read but one file name, and nothing is written.
- `config.json` wins. A connector that names the same thing has the mark "from config.json" and changes nothing.
- `branches.enabled` false in `config.json` keeps Branches off, also with a Repo connector, until you press Connect at Repos on the page
  Settings, Modules. That choice wins over the file. An old copy of the example file has that line.
- "At once" for a repo means Branches and tickets. Has your `config.json` a list `repos` (the folders that Activity may read)?
  Then the folder of the connector joins that list after a start, and the page says "Start the desk again". With no such list nothing waits.
- A repo needs a folder. With a git URL only, the page says: clone it, then give the folder.
- The GitHub board sync keeps its own setting (`githubSync`). A connector does not switch it on.

## Add one

- Add opens one window with numbered steps: About, Fields, Secret (GitHub and Notify only), Passcode, Test.
- You type the desk passcode once. The window then saves the connector, sets its secret, connects its module when that one is off, and tests it.
- A step that fails says why. What is saved stays saved: a new try sends only the rest and never adds a second connector.
- Close before the passcode sends nothing. [Modules](modules.md#connect-step-by-step) says how long the page keeps the passcode.
- Connect on the page Settings, Modules opens the same window when the module has no connector yet.

## Each change asks for the desk passcode

- Edit, Set, Take out, Remove and Import ask for it each time; Add asks once for all its steps.
- Make the first one in a terminal, in the folder of the desk: `node src/passcode.mjs <name>`.
- Five wrong passcodes close the door for 15 minutes.
- While sign-in is off, a program on this machine can use your name and hold that lock shut.
- The desk keeps a list of changes: who, when, which connector and what. It never holds a value.

## Secrets

- A secret is a GitHub token or the address of a webhook. You type it on the page, nowhere else.
- The page shows "set", "not set" or "must be entered again". No answer of the desk holds the value or its length.
- At rest it is sealed (AES-256-GCM) in `connectors.json` in the data folder. The key is a file of its own:
  `~/.config/dev-desk/connector-keys/<desk>`, or the folder in `DESK_KEY_DIR`. It may not lie in the repo or the data folder.
- Key file gone: the desk starts, and each secret must be entered again.
- When the login or the gh folder of a GitHub connector changes, its token is taken out.

What the sealing guards: a copy of the data folder, pages, answers, logs, and the lists of processes that other users see.

What it does not guard:
- A program that runs as the same user. It can read the key file and the memory of the desk, and see the token in the environment of a gh call.
- A backup of the whole home folder. It holds the key and the sealed file together. Leave the key folder out of it.
- The saved Claude sign-ins. They are clear files with mode 0600, as before.

## GitHub token

- The desk uses the token only when gh has no sign-in of its own. Press Test after you set it: the desk learns it there.
- It goes to one gh call at a time, in the environment, and only in the folder of a repo of that GitHub connector.
- One call gets no token: `gh api rate_limit`, which runs in the home folder. So a desk with a token and no gh sign-in reads no older CI attempts.

## SSH

- The desk uses your `ssh` with host, port, user and key file as arguments. An alias of your SSH config works as the host.
- A key with a passphrase is not supported, and the agent of your session is not used.
- A new host is not trusted by itself. The page shows the one line to run in a terminal.

## Folders

- git and gh run inside a repo folder, and a repo can bring its own git settings. Give only folders that you trust.
- A Claude or gh folder that others can write in is not used ("unsafe_folder"). Fix: `chmod go-w <folder>`.
- On macOS, Claude Code can keep its sign-in in the keychain. Then the test says "no sign-in yet".

## HTTPS

- Over the public listener the page opens only when `public.secureCookie` is true and a proxy on this machine sends `x-forwarded-proto: https`.
- That proxy must set the header itself and drop the one that a visitor sends.

## Notify

- The address must be https and public. A literal address of this machine or its network is refused.
- A name that resolves to a private address is not stopped.
- One try for each message, 10 seconds, no second try. The message holds the key and the name of the ticket.

## In a terminal

```bash
desk connector list
desk connector add '{"kind":"repo","name":"my-app","path":"~/my-app"}'
desk connector test <id>
desk connector remove <id>
desk connector import desk-connectors.json --dry-run
desk connector import desk-connectors.json
```

- The passcode is asked hidden. When stdin is no terminal, its first line is the passcode.
- `desk connector set-secret` does not exist: it names the page.
- With sign-in on, an owner has no token for the command. Use the page.

## When connectors.json is broken

- The desk starts without connectors and says so in one line.
- The page has "Set it aside and start new". The old file stays beside the new one with `.bad-` in its name.
- When one connector in the file is wrong, only that one is not used.
