# Security

## The local listener trusts the user header

The main listener reads the signed-in person from the `x-desk-user` request header and does not check a password. It is meant for the machine you work on.

- Bind it to `127.0.0.1` only (`host` in `config.json`, the default).
- Never expose it with a port forward, a reverse proxy or a tunnel.
- For access from outside, use the public listener (`public` in `config.json`). It ignores the header and requires sign-in. See [docs/public-access.md](docs/public-access.md).
- To make this listener ask for a sign-in too, set `signIn.enabled` to true. See the next part.

## Sign-in at both addresses

With `signIn.enabled` true, a person signs in with a passcode and an agent sends a token, at the local address too. The header is not read. Steps: [docs/sign-in.md](docs/sign-in.md).

What it stops:

- A program or a web page that calls the desk under a name it made up.
- A page on another port of this machine that makes your browser change something. A change must come from the desk's own page, as JSON.
- A view user who changes a record or reads a private page.

What it does not stop:

- Two public addresses under one host name share the cookie `desk_session`. The local cookie carries its port, so two local desks do not.
- A program that runs as the same user of this machine. It can read a token file, write a passcode or open the database.
- A stolen session cookie. The browser sends a cookie to every port of the same host. A thief still cannot start a handover, send a chat or send a prompt: each of these asks for the passcode again.
- Reading on the way. If the local address is reached over a network without https, the passcode travels in clear.
- A flood of sign-in tries. Each try costs the desk a slow hash, so many tries at once slow both addresses.

Good to know:

- Token hashes and sessions are files in the data folder, mode 0600. No passcode, token or cookie is written to a log.
- If the session file cannot be written, a sign-out can come back after a new start.
- Two desk servers on one data folder: the second learns of a sign-out when it next saves a session, not at once.
- A change of `owners`, `users` or `agents` needs a new start.
- A roll back to a build without the sign-in opens the local address again. Switch off first.

## The reset link for a forgotten passcode

Off unless `public.reset.command` is set. It is on the public sign-in page only. Steps: [docs/sign-in.md](docs/sign-in.md#forgot-passcode).

- The answer to an ask is the same for every name and goes out before the desk looks at the name. The token is 256 random bits; the disk keeps its sha256. It stands behind the # of the link, so no server log and no Referer has it.
- The address in the link comes from the config or from the file it names, never from a request.

What it does not stop:

- Who knows a name can have a link sent to its owner: one in 20 minutes for a name, up to 6 an hour for the whole desk. In those 20 minutes the owner gets no second link, but the one that came works for him. Links that could not be sent are counted apart, also 6 an hour.
- A flood of more than 300 asks and wrong links in an hour, from many addresses, stops every new ask for that hour. A link that was sent still works. `node src/passcode.mjs <name>` in the server shell stays the way out.
- The link is in the hands of the sender for 15 minutes. Whoever reads that channel in that time can use it.
- The passcode that a link sets is the one that also gates prompt sends, the chat and the handover.
- The start of the command costs the desk a few milliseconds, and it starts only for a name that may reset. A caller who times other requests at that moment may see it.
- Two desk processes on one data folder are not made safe against each other.
- When the link file cannot be written after a use, the used link is dead only until the desk starts again, so for 15 minutes at most.

## Pause and Play for the keepers

Off unless `keepers` is in the config. Only a signed-in owner reads the block or presses a button, from the desk's own page.
Each press needs the desk passcode, in the order of Settings, Modules: place, owner, origin, body, passcode (5 wrong = 15 minutes), act, log line.

- The request gives an id and pause or play. The flag path comes from the config only, never from a request or an answer.
- Pause opens the flag with O_EXCL and O_NOFOLLOW: it writes no file that is there, and follows no link.
- Play removes only a plain file with one link; a link, a folder or a hard link stays. A flag folder that is a link is refused.
- The config refuses the desk's tunnel, the CI runners and the SSH server as keepers; `phone: false` keeps a pause on this machine.
- Each press, also a refused one, is one log line with the id and the action only when they are known values.

What it does not stop:

- A stolen owner session alone cannot pause a keeper: each press needs the passcode. It cannot start or stop a process, and each press is in the log.
- A paused keeper may be the one that would say that it is paused. The page shows since when; `resumeHours` is the net.

## What a guest sees

A guest is a person at the public address who is not an owner, or a view user at either address. One rule decides it: `guestOf` in `src/guest-view.mjs`. Every JSON answer after the sign-in passes that file. A route that has no row there answers a guest 404. With the sign-in on, the sign-in is asked first, so an address that it does not know answers a view user 403.

- A project is open only when each row of `branches.repos` with its name says `"private": false`. No row, no `private` key or a ticket without a project means hidden.
- Folders, tokens, emails, names of hidden projects and keys of hidden tickets are taken out of the text.
- Taken out as a folder: all under the home folder, the desk's own folders, each folder that the config names, the usual roots of a machine (such as `/etc` and `/code`), `~name/` and drive letters (`C:\`).
- Taken out as a machine: the names that the config, the inbox and this machine know, `user@host`, a name with a port, an IP address, and a link to a private name (`.lan`, `.local`, `.internal`, `.ts.net`, `.arpa`, `.corp`, `.home`, or no dot).
- A hidden ticket, agent or CI run answers as one that is not there, and a change of it does not run. The same holds for a hidden ticket that a guest names in what he sends.
- A guest cannot claim files, and cannot make a ticket in, or move one to, a project that is not open.

What it does not stop:

- Ticket keys have gaps, so a guest can count the hidden tickets.
- A name of a project that is in no row of `branches.repos` is not known to the desk. It stays when somebody writes it in the text of an open ticket.
- Open goes by name. A folder in no row that has the name of an open project counts as open.
- The prompt of an open ticket is shown, with the commands in it.
- With `branches.ownersOnly` false, the Branches page shows a guest what that setting allows, not this rule.
- The names in `users` and `owners` are in the board answer.
- A folder under a root that is in no list stays (`/zzdata/x`), because tickets also name routes (`/api/flow`). So does the part of a folder name after a space, a relative folder and a Windows share.
- A machine name that nobody told the desk stays when it stands alone, or with a port of fewer than four digits. A branch name keeps a machine name in it.
- A known machine name is taken out as a word everywhere. If it is also a common word, that word goes too.
- A move can still tell a guest that some ticket holds the same file, or that the building places are full. It does not say which ticket.
- While the sign-in is off, a guest at the public address can still make a ticket in an open project or without one, change the words, the prompt, the priority and the project of an open ticket, and move it, but not to Done. An agent may later run that prompt. A text that he saves again is stored as he read it, with the hidden parts gone. Turn the sign-in on to stop this.

## The chat can type into a live Claude session

The chat panel is off by default, and sending from it is a second switch that starts off. With sending on, a prompt from the desk is typed into a Claude session in tmux on this machine. That session can change files, push, merge, delete and read secrets, with the rights of the user who runs it. Give access only to people you would let sit at that terminal.

- Any program on this machine can use the local listener under any name. So a send, a Stop and switching sending on each need that person's passcode there. Switching sending off needs only an owner's name, so it works at any time, and any program here can do it. A program can also read the chat, and can lock a person out of sending, Stop and switching on for `chat.lockMinutes` with wrong passcodes. In a lockout, press Escape in the terminal to stop a session.
- The public listener has no chat until `chat.publicOn` is true and, unless `chat.publicAccess` is "not_required", Cloudflare Access is on. Until then a signed-in person there is told only that the chat is at the local address.
- The line put before the prompt of a person who is not an owner is a request to the model, not a lock.
- A prompt with a mark that Claude Code puts into messages itself (such as a system reminder), or with a line that starts like the desk's own first line, is refused. This stops these marks only; a prompt can still claim anything in plain words.
- Text never goes into a command line. It goes to tmux by stdin, after control characters are removed, in one paste.
- Before a paste, and again before each key, the desk checks the pane, the process and the session file. If anything is not as expected, nothing is typed. In tmux 3.0a a key sent into a pane in copy mode ends the whole tmux server when no client is attached.
- A permission menu can open in the few milliseconds between the last check and the paste. The paste then meets the menu; Enter does not follow. A Stop in that moment is one Escape, which a menu reads as "deny".
- With the chat on, the desk sets its data folder to 0700 and its database files to 0600 at the start. If it cannot, the chat stays off. With the chat off it changes no mode. Prompts are stored as they were typed, not masked.
- The text of prompts and answers older than `chat.keepDays` is cleared at the start, at each send and once a day. Copies in backups, and remains in free space of the database file, are not removed.
- Sending and Stop work only after `e2e/chat-paste-proof.mjs --claude` has passed on this machine with this tmux version.
- Chat text is masked by pattern. A password printed alone in an answer matches no pattern and is shown.

## Secrets

- `config.json`, `.env`, `data/` and the SQLite files hold your data and must never be committed. `.gitignore` lists them and `npm run scan` flags them.
- The remote reporter masks emails and token-like strings before it sends a snapshot, but review what your agents print.

## Reporting a vulnerability

Open a private security advisory on the repository host. Do not post details in a public issue. Include the version, the steps to reproduce and the impact. We will acknowledge the report and agree a fix and a disclosure date with you.
