#!/bin/sh
# DCI-T11: a command with a grandchild. $1 = a file that gets the shell's pid and the background sleep's pid,
# so the test can prove the whole process group is gone after the wrapper forwards SIGTERM.
sleep 30 &
printf '%s\n%s\n' "$$" "$!" > "$1.tmp" && mv "$1.tmp" "$1"
echo ready
wait
