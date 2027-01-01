#!/usr/bin/env bash
# Copies the ten reporter files from the desk box onto this machine and restarts the reporter job.
# Δ 2026-12-13 (T-0122): new; the reporter now imports system.mjs.
# Δ 2026-12-21 (T-0158): six files; the reporter loads claude-usage-read.mjs for --accounts. Step 3 still reads --print,
# which always carries the system block.
# Δ 2026-12-21 (T-0158 rework r1, final S2): eight files; collector.mjs imports ./repos.mjs and chain-flow.mjs imports
# ../public/chainflow.js. The list holds paths from the desk folder; the temp folder keeps the base names.
# Δ 2026-12-21 (T-0171, owner: "use public ip only for qserver information transmission ... lets say 1 min"): a last step
# prints the plist rule and the address the ssh host resolves to. The host must be the public address; no address here.
# 2027-01-01 (T-0425): ten files; collector.mjs imports stage.mjs and connectors-contract.mjs. FLW-T58 f reads the list from the imports.
# 2027-01-01 (T-0425): the reporter names no host, inbox or machine any more. Those that stood in the old file go once into
# data/reporter.json, which the new one reads, so the old start line goes on. No such name is written in this file.
# This script does not copy itself: take its new version first (README, System tab).
set -euo pipefail
usage="usage: mac-reporter-update.sh <ssh-host> <remote-dev-desk-dir> [launchd-label]"
if [ $# -lt 2 ]; then echo "$usage" >&2; exit 2; fi
host="$1"; dir="$2"; label="${3:-}"
[ -f src/mac-reporter.mjs ] || { echo "run inside the dev-desk folder" >&2; exit 2; }
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
files="src/mac-reporter.mjs src/collector.mjs src/flow-chain.mjs src/chain-flow.mjs src/system.mjs src/claude-usage-read.mjs src/repos.mjs public/chainflow.js src/stage.mjs src/connectors-contract.mjs"
echo "step 1: copy ten files from $host"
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
saved="data/reporter.json"
if [ ! -f "$saved" ]; then
  old() { sed -n "s/.*opt('$1', '\([^']*\)').*/\1/p" "$tmp/old/mac-reporter.mjs" | sed -n 1p; }
  mkdir -p data
  node -e 'const [file, ...v] = process.argv.slice(1), o = {}; ["machine", "host", "inbox"].forEach((k, i) => { if (v[i]) o[k] = v[i]; }); if (Object.keys(o).length) require("node:fs").writeFileSync(file, JSON.stringify(o, null, 1) + "\n")' "$saved" "$(old machine)" "$(old host)" "$(old inbox)"
  if [ -f "$saved" ]; then echo "the names of the old reporter are kept in $saved"; fi
fi
if [ -n "$label" ]; then
  echo "step 4: restart $label"
  launchctl kickstart -k "gui/$(id -u)/$label"
fi
# Δ 2026-12-21 (T-0171 review r1, finding 7 + security 2): step 5 asks ssh -G for the host the REPORTER uses (the --host of
# the launchd plist of [launchd-label] when it has one, else the one in data/reporter.json), not the copy host $1, and
# warns when it resolves into 10/8, 172.16/12 or 192.168/16. No address is written in this file.
echo "step 5: check the plist and the host"
echo "plist: --every 60, or no --every"
rhost="$(node -p 'try { JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")).host ?? "" } catch { "" }' "$saved")"
plist="$HOME/Library/LaunchAgents/$label.plist"
if [ -n "$label" ] && [ -f "$plist" ]; then
  ph="$(tr -d ' \t\n' < "$plist" | sed -n 's#.*<string>--host</string><string>\([^<]*\)</string>.*#\1#p; s#.*<key>DESK_REPORT_HOST</key><string>\([^<]*\)</string>.*#\1#p' | sed -n 1p)"
  if [ -n "$ph" ]; then rhost="$ph"; fi
fi
if [ -z "$rhost" ]; then
  echo "WARNING: the reporter has no host: put --host and --inbox in its start line (docs/remote-machines.md)" >&2
  echo "done"; exit 0
fi
hn="$(ssh -G "$rhost" 2>/dev/null | awk 'tolower($1) == "hostname" { print $2; exit }' || true)"
echo "reporter host $rhost resolves to: ${hn:-not found} (must be the public address)"
case "$hn" in
  10.*|192.168.*|172.1[6-9].*|172.2[0-9].*|172.3[01].*)
    echo "WARNING: $rhost resolves to a private LAN address; point the ssh alias at the public address" >&2 ;;
esac
echo "done"
