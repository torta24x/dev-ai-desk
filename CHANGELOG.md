# Changelog

## Unreleased

- Public sign-in takes a person's email in the Name box: config key `emails` maps an email to a person name (T-0193).

## 0.1.0 - first public cut

- Ticket board with a SQLite store, rules for moves between columns and an audit trail.
- Local and public listeners; the public one requires sign-in.
- Collector that reads Claude Code transcripts into an activity and flow view.
- Remote reporter that pushes a snapshot of another machine over ssh.
- Config file with defaults, environment overrides and a documented key list.
- Secret scan and a repeatable one-commit export for open-source releases.
