# Changelog

## Unreleased

- The product has a name: Dev-orch. The page, the sign-in page and the start line show it on a desk with no `title` in its config; a desk with a title keeps it. The repo and the command `desk` keep their names.
- Modules (T-0425): each outside link of the desk is a module that connects and disconnects on the page Settings, Modules. A new install starts with none but System and
  reads nothing before you press Connect. A desk that has a `config.json` goes on as before. How to write one: `docs/modules.md`.
- The public-safe check takes the allowed folder names from the word file outside the repo: a line `folder: <name>`. No name stands in the program.
- Dry run of a handover (T-0247): the button starts its engine also when the desk itself was started in tmux at boot. Before, it ended with "the engine could not be started". It also sees the sessions when the language of the machine is no UTF-8.
- Steps of a ticket on the Activity page (T-0007): under each ticket's chain a row of steps (Brief to Deploy), done ones filled, the current one pulsing with its time, a blocked one
  red with the reason; also in the side panel of an agent. The step follows the board and what the agents ran (tests, a push, a pull request, CI checks). A guest does not get it.
  A "doing now" line no longer shows a bare code fence, and the context of a model is measured against 1,000,000 tokens.
- Close many tickets at once (T-0393): in the column Waiting on you an owner presses Select, ticks tickets (or all) and closes them with one press. Each ticket goes through
  the owner's Close by itself. A link `/board?close=T-0001,T-0002` ticks tickets; it closes nothing.
- What a view user sees (T-0269): Board, tickets, Activity and Reports, and only the projects that an owner ticked on the Accounts page. Nothing is ticked from the start.
- GitHub board like the desk (T-0406): every ticket has a card, also the ended ones (closed) and, with `githubSync.noRepo` "draft", those whose repo is not on GitHub.
  Cards show the repo and the agent. A new board opens as a Board. Each repo filter and each card of the desk links to GitHub.
- Branches, last 7 days (T-0397, D19): the desk can answer `GET /api/branches?window=today|7|30|all` with every branch that had a dated event in the window: pushed, committed, merged, closed, deleted or archived, also when its ref is gone (greyed, with its state and date). The desk keeps a ledger of the refs it has seen, so a deletion has a real date from now on; archive tags are read once a round. Today starts at midnight in the new `branches.dayZone` (default: the time zone of the desk). The answer without `window` is the same as before, byte for byte. At most 1,000 rows go out; a branch that exists only as an archive tag is counted apart (`archived`) and is cut first. The date of an archive tag is its first reading by the desk; tags that were there at the first good read keep their commit date. A guest gets no tag, no ledger fact and no private project.
- Roomy Board (T-0396): each card is its own box with the title (two lines), type, repo and priority, the ticket key, the agent and the age; a blocked or waiting card says so on a status line. A Card fields menu picks what a card shows, and Comfortable or Compact (today's look) sets the density; both are kept for each person. A card you drop, or that an agent moves, slides to its new column in under a quarter of a second, and the cards around it close up or make room; it stays faint until the desk answers. Nothing slides with reduced motion, in a hidden tab, or for more than 12 cards at once. A move the desk refuses leaves the card where it was. One Esc closes an open ticket, and no quick look opens on the ticket that is open, also in Compact.
- Shorter pauses (T-0237): the desk reads a ticket again only when it changed. Before, each answer of Branches, the Board and the graph read all tickets with
  their pictures. A stop of several waiting sign-ins no longer looks for processes more often than needed. The steps of the agents for
  Branches are read in portions, so nobody waits for all of them.
- Sonnet writes the tests, Haiku runs them at Advanced L1 and L2 (T-0390), as at Medium. Medium and L3 do not change. A chain that ran with the models of
  before is not marked as wrong.
- Addresses (T-0326): each tab, and each opened ticket, branch, agent, CI run and report, has an address of its own. A shared link opens the same view,
  and back and forward work. A guest sees no more than before.
- Margins (T-0327): the whole view has gutters at the left and right, taken from the frame of the page. A page adds none of its own.
- One clock (T-0328): Board, Activity and Machines are drawn together from one snapshot, at one rate. `/api/board` no longer sends pictures; `?pictures=1`
  sends them as before. A ticket opened on its own still has its pictures. A picture inside a field is cut out; the rest of that field stays.
- CI like GitHub (T-0329): the CI tab shows the local runs and the GitHub runs of a project in one list, with jobs, steps, durations and status icons, a Source column and a filter for Local or GitHub.
  GitHub reads are on by default. `ci.github` false, `ci.github.enabled` false or `ci.github.perHour` 0 turns them off: no call to GitHub. A missing key stays on.
- Chain levels (T-0330): Docs shows the chain flow levels (Medium, Advanced L1, L2, L3) as a graph with light animation: which model does which role. It is written for a newcomer.
- Prompts off (T-0331): the Prompts tab is off by default. `tabs.prompts` true brings it back. The commands and the delivery of prompts work as before.
- Reports as cards (T-0332): the Reports tab shows cards by default. A switch gives the list view.
- Threads off (T-0333): the Threads button and the Latest sessions table are off by default. `tabs.threads` true brings them back.
- Two accounts (T-0334): `accounts.only` lists the only account names the desk shows, signs in to and switches to. A bad list stops the start of the desk.
  "Sign in again" renews an account in place. A switch no longer brings back an older sign-in.
- Filters in their tab (T-0335): Board and Activity each have their own filter. Filter is no longer a tab at the top.
- Narrow side tabs (T-0336): Board, Activity, Branches and CI are edge tabs, half as big as before, with the name only and no counts.
- Branches circle (T-0392): every project says its name on the circle, and a thick ring says what each branch was pulled from.
- Test loop on the ticket (T-0391): a ticket can hold an expected sheet (`fields.expectedSheet`, 1 to 20 lines). Testers add one result row for each line in
  each round with `desk set T-n -` (`{"addRuns": [...]}`, a seen text, y or n, and a before-and-after picture for y). The desk keeps the verdict
  (`fields.testVerdict`): all lines y in one round is matched. The runs and the verdict cannot be typed. A round 4 or later with a mismatch is stuck: it counts as a blocker.
  Guests do not get the sheet, the runs, the verdict or their history. A ticket with no sheet is as before.
- Named agents (T-0389): each agent has a name: a letter, a number for its ticket, a role word and "agent", for example D2 Dev agent or R1 Review agent.
  The letters: W rewrite, P plan, C check, X context, D dev (build, rework), T test (write, run), R review (review, final). The number is kept
  for good, per ticket, in start order. The card, its hover, the lists, the agent panel, the mini dots and the Branches step lines say the name.
  A closed "Names" key follows "Shapes". Where a step has a part, the desk writes "part W2". Branches tags use the same letters.
- Close and Reopen for an answered junior issue (T-0393): an owner closes it from any open column in one step (Close issue in the panel, M on the board, drag, `desk close T-n`); the desk asks first and says if the pick was automatic or the fix is not live. Reopen puts it back in Inbox. Every other ticket keeps today's rules. New config key `closers` (people who are not owners), see `docs/config.md`.
- Board tile and ticket panel in six parts (T-0324): Needs you, Status, What, Result, Work, History, always in that order, most important first. A tile has three
  lines: number and title; state, who is next, blocker, running agents; branch and age. In the panel an empty part is not drawn, a long text is cut with
  a More button, and every other stored field is under History, Other fields. A picture that a ticket lists by its path shows under Result when
  `tickets.shots.roots` names its folder, for owners and users only. Off by default, see `docs/config.md`.
- Branches dial, outer ring (T-0297): one ring outside the rim says from where each branch was pulled: a dot for dev or main, a triangle with an arc for a feature,
  "?" when it is not known, hollow and dashed for a guess. The card and the name say it in words. The answer has a new key `origin` on each row.
- Branches, small points (T-0246): a window opened by its name shows its local proof and GitHub CI runs as lines that keys can open. A proof
  with no news for 20 minutes says so on its mark too, and Stages names the missing picture. A ticket number of another project no longer
  links. A branch cut from an open one owes only its own pictures while the other still owes the rest. Throwaway branches (`ci-try/`,
  `e2e-try/`) make no row; the key is `branches.hidePrefixes`, see `docs/config.md`.
- Docs: a home without files has no chip, and the four scan limits stand in one place (T-0246).
- A guest sees open projects only (T-0256). A guest is a person at the public address who is not an owner, or a view user at either address. The
  board, tickets, activity, flow and CI runs hold only projects with `"private": false` in `branches.repos`; numbers are sums of what the guest sees,
  and a dash stands for a number that is not told. Folders, commands, machine names and machine addresses are taken out. A ticket of another project
  answers as one that is not there. CI logs, Refresh of a machine, a claim of files, Trial usage and the account list are not for a guest. He cannot make a ticket in a project that is not open. Owners and agents get what they got before.
- A request with an address that cannot be read gets the answer 400 (T-0275). Before, one such request stopped the whole desk.
- The log line of a stop of the main thread says what stopped it (T-0245): when it began, the load, how long the desk has run, the
  steps in it with their times, and the rest as "unnamed". Log only; the words "scan running" are gone. See `docs/architecture.md`.
- Usage limits (T-0248): when a session stops at the usage limit, a card on Machines says which one, when the limit resets, and lets an owner
  switch the account and go on, on the public address. Not while an account handover is open. Off until `limits.on` is true, see `docs/config.md`.
- Account handover, from start to hand back (T-0247): the Handover tab and `node bin/handover.mjs` move every Claude session of this machine to
  another Claude account and back. Both say at each moment what happens, what it waits for and the one thing you do next. Start, Switch and
  continue, Abort, Back out, Hand back and "Park with what the desk knows" each need your desk passcode; 5 wrong ones close the door for
  15 minutes. Off until `handover.send` and `handover.park` are true; the first real run is described step by step in `docs/handover.md`.
- While a handover is open the Accounts page does not switch the account, sign in again to the live one or restart the sessions, at the
  local and at the public address; it names the run and says where to look (T-0247).
  The desk also types no queued prompt of the Prompts tab or the chat then: it stays Queued, says why, and is sent when the run has ended.
- Account handover, look only (T-0247, 1 of 4): a dry run in a shell shows what a change of the Claude account would meet. It lists each session
  with its conversation, branch and agents, says what is to fix first and how, and writes the steps to do by hand with your own session names.
  It sends nothing to a session and stops, starts and switches nothing. In the folder of the desk:
  `node bin/handover.mjs start --dry-run --from <account> --to <account> --flow-after <word>`. Keys: `docs/config.md`, `handover`.
- Handover tab (T-0247): the same dry run on the desk, with its result, its card and the runs before it. Off until `handover.enabled` is true,
  for owners only, at the local address only; see `docs/handover.md`.
- Sign-in at both addresses (T-0269): with `signIn.enabled` true the local and the public address ask for a name and a passcode, and an agent
  sends a token. An owner is an admin. Any other person is a view user: no change, no Accounts, Docs, Prompts, Chat or Handover.
  Off by default, and off is the desk as before. Steps, the check before you switch on and the way back: `docs/sign-in.md`.
  In use at once: passcodes are forced to the disk, and `desk-passcode` sets a broken passcode file aside instead of stopping.
- A Claude sign-in that waits when the desk ends no longer leaves its temporary folder behind: a stop removes it, and after a kill the next start does (T-0258).
- The board answer sends only the settings that a page reads (T-0194): title, building cap, names of users and owners, the from, to and
  shows of each move, and the dual view values. Access e-mails, the login command, file paths and every other key stay on the server.
  A new key is private until `src/board-config.mjs` names it; see `docs/config.md`.
- Docs tab, a clearer map (T-0251), in the look of a class diagram: it opens on one box for each folder, with its counts, and the strongest
  links between them. A click opens a folder. A box is one file and its rows are its headings; a line starts at the heading that holds the
  link. A click on a file lights the files it links with and lists its relations beside the map; when they do not all fit, the file moves
  to the middle, what links to it at its left and what it links to at its right. A double click opens the text, on a heading row at that
  heading. A right click offers Open, Copy path and Only this folder. The row at the foot filters by kind of file. Esc goes back one
  step at a time. Headings are masked as the text is (docs/config.md).
- Docs tab, Diagrams (T-0252): the way from a prompt to the handoff, the loops that run by themselves, and the harness with its guards, each
  drawn from a small definition in the folder of `docs.graphs.dir`. Each box is checked against its real file at each scan: a file that is
  gone, a proof line that is lost, a guard that is not wired, a loop that is late or a loop whose last log holds an error says so in words and counts as "to check". The chain comes from
  the skill file and the deploy steps from the Deploy tab, not from a copy. Off until the folder is set (docs/config.md).
- Docs tab, Flows (T-0251): the chain modes have the look of the System map: one box for each step with its rows, in the colour of its model.
- Branches page says "CI off" and why (T-0276): when the workflows of a project are disabled on GitHub, or its self-hosted runner is
  missing or offline, the GitHub CI cell says "CI off" with the reason and the day GitHub gives, in place of "no run"; the next step
  is "turn CI on", "connect a runner" or "start a runner", and the branch does not count as stuck. A local proof of the same commit
  is named beside it. New key `branches.repos[].ciOffNote` for a remark in brackets; two more GitHub calls per project in two
  minutes, only while a pull request is open. See `docs/config.md`.
- Branches page, the view "3D" is removed (T-0277): two views stay, Stages and Dial. A kept choice of it opens the Dial.
- A branch name says what the branch is for, on every page (T-0240): rest the pointer on it, or reach it with Tab, and a card shows its description,
  or "name or description missing". Ticket panel, CI list and run, deploy marker and its panel, sessions table, agent panel and chat title.
  Esc closes the card first, then the window under it. The rule is the one of the Branches page; see `docs/config.md`.
- Branches page, the circle reads from the rim to the centre (T-0235): feature branch, local proof, GitHub CI, merged, deployed. Each run of
  the local proof and each attempt on GitHub is its own mark, passed or failed; a press opens the run with its commit, times and what
  failed. Finished branches are one green line and are hidden; the switch "Done (48 h)" shows them. Hover on a branch says what it is
  for, or "name or description missing". The desk keeps the runs of each branch over a restart; see `docs/config.md`.
- Docs tab (T-0241): a map of the md files in the folders that the config names, and the chain flows as a UML diagram. Off until
  `docs.enabled` is true, for owners only, and only at the local address of the desk: the public address shows no tab. The map opens
  on one package for each home with its count and its most linked files; a click opens a package, a click on a file opens its text
  beside the map with what it points to and what points to it, a double click shows its neighbours with the arrows. A link to nothing
  is "missing", two possible targets are "ambiguous", a target out of the homes is "outside". Search finds a file in a closed package.
  Flows shows Medium, Advanced L1 to L3 and Fable with a lane for each model, read from the skill file; the level in force opens
  first and another level marks each step that differs from it. Each source is named with its line. Nothing is kept on disk; tokens,
  secrets and e-mail addresses are masked (docs/config.md).
- The desk can read the md files in the folders that the config names, their links, and the chain flows (T-0241, server). Off until
  `docs.enabled` is true, for owners only, and only at the local address of the desk. Nothing is kept on disk; tokens, secrets and
  e-mail addresses are masked as well as patterns can (docs/config.md).
- The desk keeps every run of a branch (T-0235, server): each local proof and each attempt on GitHub with its result, its commit and
  what failed, also over a restart; see `docs/config.md`. It also knows the description of a branch from its ticket.
- Branches page, before and after pictures count (T-0244): a picture that a branch commits as `docs/before-after/<branch>/<name>.png` (a slash in the name may be a dash), old left
  and new right, is a screenshot of a screen branch and the flowchart of a branch that changed no screen. Only the folder of the branch
  itself counts, whatever the time of its files, and the window shows these pictures first. A picture with `flowchart` or `old-vs-new`
  in its name is a flowchart only.
- A round of the collector reads and masks only the files that changed, writes only the rows that differ from the database, and works in
  short parts (T-0237, part 1 of 2). The desk had stopped for up to a second twice a minute.
- The desk no longer stops for up to a second twice a minute (T-0237). A round of the collector reads and masks only the files that changed,
  writes only the rows that differ from the database, and works in short parts. The Flow answer is built once per round and window for all
  pages; a change of a ticket or of the chain flow still shows in the very next answer.
- Branches page, every branch owes a picture (T-0236): also ci, docs, prune, `live/` and `integ/` ones. A branch that changed a screen
  owes a screenshot for each feature, as before. A branch that changed none owes a flowchart of the old and the new logic and a picture
  of the test result, and the page names the one that is missing. The file name says what a picture is; the names are in
  `docs/config.md`. A project can name more screen folders with `screens`. Merged branches, branches with no commits, dev and main owe none.
- Branches page follows the merge and the deploy (T-0223): a branch that is merged stands in its own group, "Merged, waiting for the
  deploy", with nothing to do. When the version on the server has it, the branch is all green ("in use since"), and it leaves the page
  24 hours after that; "Finished n" shows it again. A project with a dev branch ends at dev: main is not named any more, and
  `concludeAt` is no longer read. The time a branch turned complete is kept over a restart.
- Branches page, a third view "3D" beside Stages and Dial (T-0208): a rail yard, one level track for each branch. The carriage stands at
  the step the branch has reached; a shut gate with a lamp and a word says why it waits. The wheel scrolls the yard, Shift and the wheel
  go across, Ctrl and the wheel zoom; PageUp, PageDown, Home and End work too. Groups, folds, tags and filters are the same as in the
  other views. The page still opens on Stages. A small key
  under the tracks explains the shapes that are drawn. The solids are drawn with the Anatomy kit (MIT, `public/ANATOMY-LICENSE.txt`).
- "A reviewer asked for changes" is amber in all views, not red (T-0208): nothing failed, a person must act. Under "Needs action" such a
  branch now stands with the waiting ones, after the failed ones.
- The marker has the same sign as the sentence (T-0208): a failed local check is red in both places, with "fix, run again". CI tests that
  run or wait for a runner have the ring also when a reviewer approved before.
- Branches page, clearer still (T-0208): a passed CI run has a green check; what a person has to do stands at its own place with a word
  ("review", "run again", "push 5 commits"). The colours behind the branches are muted and never mean a state: each sector of the dial
  says its category in a word, and Stages has one neutral fill. The key line and the Finished button are on both views. Tags count the
  branches that are not finished, the same in both views. Steps have words, not letters; a base branch names its project.
- Branches page, easier to read (T-0208): it opens on Stages, with the branches in groups: Needs action, Being built, In use, Finished.
  Each branch has one sentence: where it is and what to do next. "Needs action" shows only the branches where a person must do the next
  step. Seldom used buttons are under More. In a window under 1500 px the categories are there too. The chat starts closed. The page keeps the view that you choose with Stages or Dial.
  A "Dial" that an older version saved without a choice does not count, so the page opens on Stages one time for everybody.
- Every window changes width and height by dragging (T-0218): the branch window and the chat, the drawers, the popups, the quick look,
  Deploy, CI, Prompts and Trial usage. The graph keeps at least 40% of the width. A side window dragged to its full height follows the
  screen again. Double-click on an edge, or Delete, puts one window back.
- Compact Machines tab (T-0171): with nothing moved, the machine cards stand side by side on the left, about half as high as
  before and a third less wide. Claude usage is on the right in full height, top token use is under the machines. "Reset layout" goes
  back to this. A layout that a person has made stays as it is. Each machine has a Refresh button ("waiting for Mac" until new
  numbers arrive, "no answer" after 45 s) and shows "updated N s ago". The Mac reporter runs as a launchd service: it sends every
  60 s over the one public ssh host and answers a Refresh at its next check, within 10 s. Set `system.sysStaleMs` to 150000
  in the live config before the Mac gets the new reporter (docs/remote-machines.md).
- Window sizes and movable cards (T-0218), part 1: on the Machines tab each card can be made wider or higher and dragged to any place.
  A card stays where it is put; it only pushes the ones it covers down. Kept for each person on the desk (docs/layout.md) and the same
  at every address. The round arrow in the header resets this page or all pages. Token use lists up to 30 rows in a larger card.
- Reports tab (T-0205): one row for each report page that a cron job refreshes, read from `<inbox>/reports.json` on each open.
  `GET /api/reports` answers seven fields for each row: id, name, what, url, schedule, lastPublished, share. Only http and https
  addresses become links. `reports` is now a reserved inbox name, so the file no longer shows as a machine.
- Chain flow levels (T-0206): the switch offers Medium, L1, L2 and L3 (words medium, advanced, advanced2, advanced3). L2 is L1 plus Fable on review, final and context; L3 is Fable on every role. The fable timer, its hours field and the API keys until, leftMs and hours are removed, POST fable is refused, and a leftover "fable" word becomes "advanced". Old fable hours stay readable in the history.
- The desk now uses `paths.chainFlowFile` (and the one under a custom `paths.claudeDir`) for the flow word, as the docs say (T-0206).
- The log scan no longer blocks the desk (T-0215): the session logs are read in their own thread, and the pages show the last kept
  numbers with their time, or "reading", until the scan ends. Other short stalls remain (T-0216).
- Shorter stalls while agents are collected (T-0216): who holds a ticket is looked up once per ticket in a round, not once per agent.
- The Board follows the running agents (T-0214), off until config `autoMove.mode` is "on" ("report" only lists what it would
  do). An active build, test, run or rework agent moves its ticket to Building; a merged branch moves it to Review, and to
  Waiting on owner when the proof is recorded. When a rule refuses, the card says why. It never closes a ticket, never moves
  one back, and leaves what others wrote or moved back. Board and Activity show one count of agents and tickets.
- Chat panel on the Branches page (T-0210), off until config `chat.enabled` is true: the session of a branch's ticket, live
  and masked, with a session picker, and a history of prompts sent from the desk. Sending starts switched off.
- Prompts tab: the default `prompt.inputLine` also reads the input line of newer Claude Code versions.
- Branches tab (T-0208), off until config `branches.enabled` is true: one row per branch of each configured project, with
  its stage from local to main, what is stuck and for how long, and the newest saved screenshot. The desk reads git and
  GitHub only while the page is watched and changes nothing. On the public address, people who are not owners see only
  projects marked `private: false`, and no screenshots, unless `branches.ownersOnly` is false. The deployed version can
  come from a folder, a log, or one file on another machine over ssh.
- Activity: the Summary part of the options bar is removed (T-0211). The graph, filters, agents, done tasks and usage stay.
- Branches dial (T-0208): the round dial, with a tag per project, replaces the wave list on the Branches tab. Each project has its own
  colour by its place in `branches.repos`, and each branch a tint by the sort of work: feature, fix, ci, docs, design or other.
- Completed branches (T-0208): each project has its last 10 merged branches, and the last 10 of each kind, with the merge date, deleted ones too.
- Points of each branch on the dial (T-0208): `trail` in the answer of `GET /api/branches`, for git and for agent steps; one more GitHub call for each project every 2 minutes.
- Where a branch is (T-0208): the dial has five rings, Build, Pull request, CI tests, Merged and In use. The line is solid to the place where the branch
  is and dashed after it; only a merged branch reaches the rim with a check sign. A run of commits, an agent round, the CI runs are one
  point each, with their list in the card. The wedge has the colour of the category. The page grid shows behind the dial.
- Stages view (T-0208): a switch Dial | Stages. Stages has one row for each branch with its sentence and five steps; a row opens on its nine stages,
  downward and lists the steps under each stage. The choice is kept in the browser.
- No finished look for a new branch (T-0208): a branch cut from a commit that was merged or went live later, with no commit after
  the cut in its reflog, says "no commits yet" and is not merged, completed or live. A merged branch that was moved forward to
  its base stays merged, with the date of the merge. Without a reflog nothing changes.
- Dial in a narrow area (T-0208): at each width that the windows beside it leave, the whole circle and every name are in view, until the
  reader zooms or moves it. The circle gets smaller first, then names take more lines, then the drawing goes down to 75%. Under
  600 px only the strong part of a name stands on the graph. The project band is no button any more.
- Branch graph (T-0208): an open branch shows its life as a git graph: cut, commits, pulls, pushes, pull request, CI, merge and deploy.
- Branches page without the internet (T-0208): the last good answers of GitHub, the remote and the dev server are kept for 24
  hours, also over a restart, so red and stuck branches stay marked. The page says from when they are.
- Branches screenshots (T-0208): each feature, fix and design branch needs one screenshot per ticket on it. The desk counts them
  and marks a branch that has too few. `GET /api/branches/shot` takes `n` to step through them. Only a PNG at least 1920 pixels wide
  counts and is shown; JPEG, WebP and smaller pictures are not served any more. The file date is compared with the start of
  the branch, not with its first commit.
- Chain flow "fable" (T-0172): a third, timed flow word. Every role runs on Fable, rewrite included, with no effort rule. The switch starts it for 1 to 24 hours (default 6); at the end the desk writes "advanced" back and logs it by "timer". The end sits in <chain-flow>-until (epoch seconds) and rides to the Mac in the outbox line "fable <until>".
- Public sign-in takes a person's email in the Name box: config key `emails` maps an email to a person name (T-0193).
- Machines tab (was System): QServer and Mac panes in btop style (load against its ceiling, per-core bars,
  disk, net, gpu, process group chips), a Pending strip, Claude usage and top token use slots. The page asks
  for numbers only while it is visible and focused, and shows "Paused" when it stops. One call at a time; a
  failed first call tries again after 10 s.

## 0.1.0 - first public cut

- Ticket board with a SQLite store, rules for moves between columns and an audit trail.
- Local and public listeners; the public one requires sign-in.
- Collector that reads Claude Code transcripts into an activity and flow view.
- Remote reporter that pushes a snapshot of another machine over ssh.
- Config file with defaults, environment overrides and a documented key list.
- Secret scan and a repeatable one-commit export for open-source releases.
