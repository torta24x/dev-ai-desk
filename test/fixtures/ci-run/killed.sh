#!/bin/sh
# N3: the command's pid (twice, the shape pidsFrom reads), then exec into sleep so that pid IS the whole command.
# The test SIGKILLs it from outside (as the OOM killer would); the wrapper itself gets no signal.
printf '%s\n%s\n' "$$" "$$" > "$1.tmp" && mv "$1.tmp" "$1"
echo ready
exec sleep 30
