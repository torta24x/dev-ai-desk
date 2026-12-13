#!/bin/sh
# L1: the command exits at once, but leaves a background child that keeps the wrapper's stdout pipe open (a dev
# server left behind). $1 = a file that gets the shell's pid and that child's pid.
sleep 30 &
printf '%s\n%s\n' "$$" "$!" > "$1.tmp" && mv "$1.tmp" "$1"
echo hi
exit 0
