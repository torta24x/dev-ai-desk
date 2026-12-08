#!/bin/sh
# DCI-T11 cancel pin: on SIGTERM the leader exits at once, but leaves a background sleep that ignores SIGTERM
# (the ignore is inherited). The wrapper must SIGKILL the group once the leader exits, so nothing outlives it.
# $1 = a file that gets the shell's pid and the background sleep's pid.
trap '' TERM
sleep 30 &
printf '%s\n%s\n' "$$" "$!" > "$1.tmp" && mv "$1.tmp" "$1"
trap 'exit 0' TERM
echo ready
while :; do sleep 0.1; done
