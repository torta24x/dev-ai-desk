#!/usr/bin/env bash
# Copies the five reporter files from the desk box onto this machine and restarts the reporter job.
# Δ 2026-12-13 (T-0122): new; the reporter now imports system.mjs.
set -euo pipefail
usage="usage: mac-reporter-update.sh <ssh-host> <remote-dev-desk-dir> [launchd-label]"
if [ $# -lt 2 ]; then echo "$usage" >&2; exit 2; fi
host="$1"; dir="$2"; label="${3:-}"
[ -f src/mac-reporter.mjs ] || { echo "run inside the dev-desk folder" >&2; exit 2; }
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
files="mac-reporter collector flow-chain chain-flow system"
echo "step 1: copy five files from $host"
for f in $files; do scp -q "$host:$dir/src/$f.mjs" "$tmp/"; done
for f in $files; do
  if [ ! -s "$tmp/$f.mjs" ]; then echo "missing or empty: $f.mjs" >&2; exit 1; fi
done
echo "step 2: keep the old files, move the new ones into ./src/"
mkdir -p "$tmp/old"
for f in $files; do if [ -f "src/$f.mjs" ]; then cp "src/$f.mjs" "$tmp/old/"; fi; done
for f in $files; do cp "$tmp/$f.mjs" "src/$f.mjs"; done
echo "step 3: check the system numbers"
if ! node --no-warnings src/mac-reporter.mjs --print | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{const s=JSON.parse(d).system;if(!(s&&s.mem&&s.mem.total>0))process.exit(1);console.log("system ok")})'; then
  echo "check failed: putting the old files back" >&2
  for f in $files; do if [ -f "$tmp/old/$f.mjs" ]; then cp "$tmp/old/$f.mjs" "src/$f.mjs"; else rm -f "src/$f.mjs"; fi; done
  exit 1
fi
if [ -n "$label" ]; then
  echo "step 4: restart $label"
  launchctl kickstart -k "gui/$(id -u)/$label"
fi
echo "done"
