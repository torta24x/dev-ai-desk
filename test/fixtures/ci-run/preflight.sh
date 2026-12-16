#!/bin/sh
# DCI-T12: the shape of scripts/preflight.mjs: `  → <id padded to 20> ` while the gate runs, then
# `PASS|FAIL|SKIP (reason)  <n>s`. The file name makes the wrapper guess kind preflight.
echo '  preflight: fake'
printf '  → install              '; sleep 0.2; echo 'PASS  0.2s'
printf '  → lint                 '; sleep 0.3; echo 'FAIL  0.3s'
printf '  → e2e                  '; echo 'SKIP (--only)  0.0s'
echo 'PREFLIGHT: FAIL'
exit 1
