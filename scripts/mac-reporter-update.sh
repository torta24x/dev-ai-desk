#!/usr/bin/env bash
# Copies the eight reporter files from the desk box onto this machine and restarts the reporter job.
# Δ 2026-12-13 (T-0122): new; the reporter now imports system.mjs.
# Δ 2026-12-21 (T-0158): six files; the reporter loads claude-usage-read.mjs for --accounts. Step 3 still reads --print,
# which always carries the system block.
# Δ 2026-12-21 (T-0158 rework r1, final S2): eight files; collector.mjs imports ./repos.mjs and chain-flow.mjs imports
# ../public/chainflow.js. The list holds paths from the desk folder; the temp folder keeps the base names.
set -euo pipefail
usage="usage: mac-reporter-update.sh <ssh-host> <remote-dev-desk-dir> [launchd-label]"
if [ $# -lt 2 ]; then echo "$usage" >&2; exit 2; fi
host="$1"; dir="$2"; label="${3:-}"
[ -f src/mac-reporter.mjs ] || { echo "run inside the dev-desk folder" >&2; exit 2; }
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
files="src/mac-reporter.mjs src/collector.mjs src/flow-chain.mjs src/chain-flow.mjs src/system.mjs src/claude-usage-read.mjs src/repos.mjs public/chainflow.js"
echo "step 1: copy eight files from $host"
for f in $files; do scp -q "$host:$dir/$f" "$tmp/"; done
for f in $files; do
  b="$(basename "$f")"
  if [ ! -s "$tmp/$b" ]; then echo "missing or empty: $f" >&2; exit 1; fi
done
echo "step 2: keep the old files, move the new ones into ./src/ and ./public/"
mkdir -p "$tmp/old" public
for f in $files; do if [ -f "$f" ]; then cp "$f" "$tmp/old/"; fi; done
for f in $files; do cp "$tmp/$(basename "$f")" "$f"; done
echo "step 3: check the system numbers"
if ! node --no-warnings src/mac-reporter.mjs --print | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{const s=JSON.parse(d).system;if(!(s&&s.mem&&s.mem.total>0))process.exit(1);console.log("system ok")})'; then
  echo "check failed: putting the old files back" >&2
  for f in $files; do b="$(basename "$f")"; if [ -f "$tmp/old/$b" ]; then cp "$tmp/old/$b" "$f"; else rm -f "$f"; fi; done
  exit 1
fi
if [ -n "$label" ]; then
  echo "step 4: restart $label"
  launchctl kickstart -k "gui/$(id -u)/$label"
fi
echo "done"
