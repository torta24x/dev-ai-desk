# Handover spike: /exit and the session file

T-0247, questions S1 and S5. Seen on 2026-12-24 with Claude Code 2.1.329 and tmux 3.0a.
One throwaway session, model haiku, own tmux server, one client attached.
Screens: `test/fixtures/handover/spike-*.txt` (paths, host and session id replaced; shell start-up,
usage-limit, slash-command suggestion and unrelated earlier lines removed).

## S1: what /exit shows

| Case | Result | Seen |
|---|---|---|
| Nothing running | Exits at once, no menu, pane back at the shell | 1 |
| Background shell | Menu, one line `shell · <title>` | 2 |
| Background helper | The same menu, one line `subagent · <title>` | 1 |
| Both | The same menu, one line for each | 1 |
| Draft in the box | `/exit` joins the draft (`my draft/exit`), no menu, no exit; Enter not pressed | 2 |

Exact menu words:

```
  Background work is running
  The following will stop when you exit:
  shell · <title>
  subagent · <title>
  ❯ 1. Exit and stop tasks
    2. Move to background and exit
    3. Stay
  Enter to confirm · Esc to cancel
```

- The cursor starts on line 1 (4 of 4).
- `1` alone picks "Exit and stop tasks" at once, no Enter (2 of 2). Enter on line 1 also works (1 of 1).
- Esc closes the menu; the session and the shell go on (1 of 1).
- After the pick the `sleep` process was gone (2 of 2). A helper has no process of its own; it lives
  in the claude process and ended with it (2 of 2). The next start said it did not finish.
- The menu stays in the scrollback after the exit. Only trust it as open while claude is the pane command.
- Ctrl+U clears one draft line. A two-line draft took 3 presses. Press it until the box is empty,
  read the box, then type `/exit`. The cleared text is gone from the box, so save it first.

## S5: the session file, `~/.claude/sessions/<pid>.json`

| Moment | status | waitingFor |
|---|---|---|
| Folder trust question | no file yet | |
| Start, about the first 0.6 s (seen on the 3 resumes) | empty or missing | none |
| Idle | `idle` | none |
| Turn running | `busy` | none |
| Background shell only, turn over | `shell` | none |
| Exit menu open, shell only | `waiting` | `dialog open` |
| Helper running, turn over | `busy` | none |
| Exit menu open, helper running | `busy` (not `waiting`) | none |
| After the exit | file gone | |

- The file goes away at each exit (4 of 4), 0.6 to 0.8 s before the process ends.
- `--resume <id>` keeps the same id in the file; the pid, and so the file name, is new (3 of 3).
- The pane comes back to the shell each time (4 of 4), with the line `claude --resume <id>`.
- Two exits gave one empty read just before the file went away (0.1 s poll). Read again on empty.
- One resume went idle, busy for 0.1 s, then idle. Wait for a steady `idle`.

## What this means for the code

- Do not use `waiting` to find the exit menu: with a helper it never shows. Read the pane.
- Do not read `busy` as "a turn is running": a helper alone gives it too.
- Safe pick: the menu heading is on screen, line 1 reads "Exit and stop tasks", then press `1`.
- Gone means three things: no file, no process, the pane command is the shell.

## Not proven

- Menu words for other work (workflows, monitors, scheduled wake-ups) and in other versions.
- `waitingFor` for permission or question prompts.
- Children that detach themselves or ignore the stop signal; only a plain `sleep` was tried.
- Resume of a long session; this one was very short.
- `/exit` typed during a running turn; Ctrl+U with wrapped or pasted drafts.
- Resume under another sign-in (out of scope here).
