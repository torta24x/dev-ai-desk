#!/bin/sh
# DCI-T11 cancel pin: on SIGTERM the leader exits at once, but leaves a background sleep that ignores SIGTERM
# (the ignore is inherited). The wrapper must SIGKILL the group once the leader exits, so nothing outlives it.
# $1 = a file that gets the shell's pid and the background sleep's pid. It is written only AFTER the exit trap is
# set: the test signals as soon as the file appears, and a SIGTERM landing while TERM was still ignored left the
# leader looping for ever (the 5.3 s flake of the 58a5d51 proof run).
trap '' TERM
sleep 30 &
bg=$!
trap 'exit 0' TERM
printf '%s\n%s\n' "$$" "$bg" > "$1.tmp" && mv "$1.tmp" "$1"
echo ready
while :; do sleep 0.1; done
