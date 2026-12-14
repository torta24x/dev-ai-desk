# Remote machines

The reporter shows agents running on another computer on your desk. The other machine pushes a short, masked snapshot over ssh every 30 seconds; the desk never dials out.

## Set up

1. On the desk machine, make sure the inbox folder exists (default `data/inbox`) and that ssh login with a key works from the other machine.
2. On the other machine, test once: `node src/mac-reporter.mjs --once --print --host YOUR_HOST --inbox /path/to/dev-ai-desk/data/inbox`
3. Keep it running. On macOS copy [the launchd example](../examples/launchd/dev-ai-desk-reporter.plist.example), replace the placeholders and load it with `launchctl load`.
4. If the other machine cannot reach the desk directly, keep an ssh tunnel up with [the tunnel example](../examples/tunnel/tunnel-keep.sh.example).

The values can also come from `DESK_REPORT_HOST`, `DESK_REPORT_INBOX` and `DESK_REPORT_MACHINE` (see [config.md](config.md)).

## What is sent

Ids, project folder names, model, title, the prompt text (masked), state and times. Emails and token-like strings are masked and home folders become `~`. Results, tool calls, files and token counts are never sent.
