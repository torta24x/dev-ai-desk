#!/bin/sh
# DCI-T11: ignores SIGTERM for good (the ignore is inherited by both sleeps). A forwarded SIGTERM does not stop it;
# only the wrapper's answer to a SECOND signal (SIGKILL to the group) does. No timed un-ignore: under load a first
# signal could land after it and the test would race.
trap '' TERM
sleep 30 &
printf '%s\n%s\n' "$$" "$!" > "$1.tmp" && mv "$1.tmp" "$1"
echo ready
sleep 30
