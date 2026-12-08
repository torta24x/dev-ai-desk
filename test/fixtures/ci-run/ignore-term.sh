#!/bin/sh
# DCI-T11: ignores SIGTERM for a second (the ignore is inherited by `sleep 1`), then sleeps on. A forwarded SIGTERM
# does not stop it; only the wrapper's answer to a SECOND signal (SIGKILL to the group) does.
trap '' TERM
sleep 30 &
printf '%s\n%s\n' "$$" "$!" > "$1.tmp" && mv "$1.tmp" "$1"
echo ready
sleep 1
trap - TERM
sleep 30
