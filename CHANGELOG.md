# Changelog

## Unreleased

- Activity: the Summary part of the options bar is removed (T-0211). The graph, filters, agents, done tasks and usage stay.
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
