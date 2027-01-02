# Install Dev-orch

Two ways. Both end with a running desk of your own and nothing connected yet.

- With an AI chat: copy the whole text of [INSTALL-PROMPT.md](../INSTALL-PROMPT.md) into any AI chat. It takes you through each step.
- By hand: follow this page.

Never give a password, a token, a passcode or a private key to an AI chat. No step needs one there. If you pasted one by mistake, make a new one at the service it belongs to, and delete the old one.

## What you need

| | Need | Without it |
|---|---|---|
| Node 22.13 or higher | yes | the desk does not start; get it from https://nodejs.org |
| git | yes | no copy of the code, no branches |
| gh, the GitHub program | optional | no pull requests and no CI |
| tmux | optional | no prompts to agents |
| claude, Claude Code | optional | no Accounts page |
| ssh | optional | no Server connector |

Dev-orch is made and tested on Linux. macOS is not fully tried. Windows is not tried: install WSL with Ubuntu, and do every step inside it.

## The steps

1. Get the code:

   ```bash
   cd ~
   git clone https://github.com/torta24x/dev-ai-desk.git
   cd dev-ai-desk
   ```

2. Run the installer. It looks at the machine, writes a small `config.json` and makes the data folder. It installs no program, and it reads no Claude folder and no repo.
   In a new desk it also writes `modules.json` in the data folder. That file says that the desk is new: no [module](modules.md) but System starts before you press Connect.

   ```bash
   node scripts/install.mjs
   ```

3. Start the desk and leave the window open:

   ```bash
   npm start
   ```

   One of its lines is `Dev-orch on http://127.0.0.1:4780`.

4. Open a second terminal in the same folder and make your desk passcode, 12 signs or more. Nothing shows while you type.

   ```bash
   node src/passcode.mjs owner
   ```

   One of its lines is `saved for owner`.

5. Open http://127.0.0.1:4780/settings/connectors in your browser. If "I am" shows at the top right, choose owner. It shows only on a desk with more than one person. You see zero connectors and a checklist. Add your first connection there. Tokens go into that page only.

## What the installer says

Each line starts with one word. You may run it as often as you like.

| Word | Means |
|---|---|
| OK | good |
| MISSING | an optional tool is not there; the line says what the desk then lacks |
| SKIP | it is there already and was not changed, for example your `config.json`. Such a desk is not new: it gets no `modules.json` and goes on as before |
| STOP | fix what the line names, then run it again |
| NEXT | what you do now; run these lines exactly as they are |

| Option | Use |
|---|---|
| `--port 4781` | another port. With a `config.json` that is there, the NEXT line then starts with `DESK_PORT=4781`; the file is not changed |
| `--owner someone` | your own name in place of owner |
| `--home /path/to/desk-home` | the config and the data in another folder. The NEXT lines then start with `DESK_HOME=`; each command of the desk needs it |

The installer does not read an `.env` file. If you have one with `DESK_PORT` or `DESK_HOME` in it, `npm start` follows that file.

You installed Claude Code later? Add `loginCommand` to `config.json` to get the Accounts page, see [config.md](config.md). For macOS use `["script", "-q", "/dev/null", "claude", "auth", "login"]` (not tried).

## The desk is on a server

The desk answers on the server itself only. Do not open its port to the network. Make a tunnel from your own computer and keep it open:

```bash
ssh -L 4780:127.0.0.1:4780 <user>@<server>
```

Then open http://127.0.0.1:4780 in the browser of your own computer. For an https address of your own, see [public-access.md](public-access.md).

## Connect many things at once

Write a file `desk-connectors.json`; [INSTALL-PROMPT.md](../INSTALL-PROMPT.md) has an example and the rules. Each secret in it is the text "set later". Then, with the desk running:

```bash
DESK_USER=owner node src/cli.mjs connector import desk-connectors.json --dry-run
DESK_USER=owner node src/cli.mjs connector import desk-connectors.json
```

The first line only checks: one of its lines must be `"faults": []`. The second one asks for your desk passcode and saves. Another port: put `DESK_URL=http://127.0.0.1:<port>` in front of both. Git leaves this file out.

## Let it start by itself

Linux with systemd, without administrator rights:

1. Copy [the service file](../examples/systemd/dev-ai-desk-user.service.example) to `~/.config/systemd/user/dev-ai-desk.service`.
2. Replace `/path/to/node` with what `command -v node` prints.
3. Stop the desk in its window with Ctrl+C. Then:

   ```bash
   systemctl --user daemon-reload
   systemctl --user enable --now dev-ai-desk
   systemctl --user status dev-ai-desk
   ```

4. It stops when you sign out. To keep it on a server: `loginctl enable-linger`. Some systems ask for administrator rights here.

To start it again after a change: `systemctl --user restart dev-ai-desk`. Its lines: `journalctl --user -u dev-ai-desk`.
For one service of the whole machine there is [another example](../examples/systemd/dev-ai-desk.service.example).

macOS (not tried): copy [the launchd example](../examples/launchd/dev-ai-desk.plist.example) to `~/Library/LaunchAgents/dev-ai-desk.plist`, replace the placeholders, and run `launchctl load ~/Library/LaunchAgents/dev-ai-desk.plist`.

## The button "Copy install prompt"

It copies the text of INSTALL-PROMPT.md, so that you can give it to somebody else. It is on the Connectors page and on the Docs page. Docs is off on a clean desk, so the one you see first is on the Connectors page.

## Update

Stop the desk, then:

```bash
git pull
npm start
```

Your `config.json` and the `data` folder are not in git. An update does not touch them.

## If it does not work

| What you see | Do this |
|---|---|
| `command not found` | The program is not there, or the terminal is older than the install. Open a new terminal. Still there: install it |
| `STOP port 4780 is in use` | Run the installer again with the `--port` that the line names |
| `EADDRINUSE` at the start | A desk runs already, or another program has the port. Run the installer: it says which |
| The browser cannot reach the page | The desk window must be open, and the number in the address must be the one the installer printed. On a server the tunnel must be open too |
| `desk_down` | The command does not find the desk: start it, or give the port with `DESK_URL` |
| `they differ, nothing saved` | The two passcodes were not the same. Run the line again |
