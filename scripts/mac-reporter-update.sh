#!/usr/bin/env bash
# Copies the five reporter files from the desk box onto this machine and restarts the reporter job.
# Δ 2026-12-13 (T-0122): new; the reporter now imports system.mjs.
set -euo pipefail
usage="usage: mac-reporter-update.sh <ssh-host> <remote-dev-desk-dir> [launchd-label]"
if [ $# -lt 2 ]; then echo "$usage" >&2; exit 2; fi
host="$1"; dir="$2"; label="${3:-}"
tmp="$(mktemp -d)"
echo "step 1: copy five files from $host"
scp -q "$host:$dir/src/{mac-reporter,collector,flow-chain,chain-flow,system}.mjs" "$tmp/"
for f in mac-reporter collector flow-chain chain-flow system; do
  if [ ! -s "$tmp/$f.mjs" ]; then echo "missing or empty: $f.mjs" >&2; exit 1; fi
done
echo "step 2: move into ./src/"
mkdir -p src
for f in mac-reporter collector flow-chain chain-flow system; do mv "$tmp/$f.mjs" "src/$f.mjs"; done
echo "step 3: check the system numbers"
node --no-warnings src/mac-reporter.mjs --print | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{const s=JSON.parse(d).system;if(!(s&&s.mem&&s.mem.total>0))process.exit(1);console.log("system ok")})'
if [ -n "$label" ]; then
  echo "step 4: restart $label"
  launchctl kickstart -k "gui/$(id -u)/$label"
fi
echo "done"
