CI fixture tree for T-0112 (Dev Desk CI tab). Owner: test T-0112 W0. Everyone reads it, nobody else edits it.
Built from REAL files, trimmed and scrubbed: the replay report replay-20261207-232458 of worktree scan-results
(its JSON written compact with step commands cut to 120 characters, its job logs cut to the first and last 2 lines
of each section, lines to 200 characters; every `──` / `══` marker line kept, the red vitest section keeps its last
45 lines), and dev-nightly logs. Host name, user home, GitHub org and
e-mails were replaced with fakes (fake-host, /home/ciuser, example-org, someone@example.com).
Size cap 400 KB on disk (du -sb, directories included).
Rules: NO .js / .mjs / .cjs file anywhere in here (npm test would run it). Tests copy this tree to a mkdtemp
folder before anything that appends, renames or changes mtime; the tree itself is read-only.

roots/a/testing/reports/ci/  (replay source, root a)
  replay-20261207-232458  RED, the real run. sha 066220ca..., branch fix/2026-12-05-scan-results.
                          test shard 4/4 failed: vitest step exit 1 with real vitest error lines (FAIL, AssertionError),
                          then upload-artifact skip and a teardown step (if: always()) that ran ok. fold job `test` red.
                          nuke-proof skipped with its `if:` reason. e2e-cad-dispatch green with a ::warning:: line.
                          e2e-shard-*.log: `── 1/5 ... ──` lines that are NOT replay markers; the line
                          `{"ok":true,...}── ok    start the API  exit 0 · 6.4s` has its closing marker mid-line (real).
                          Job `log` fields are the real relative paths (never to be used).
  replay-20261206-101500  GREEN, edited copy of the red run (shard 4/4 and `test` pass). sha 8af75d21..., branch dev.
                          replay-home/green/<sha>.json and tried/<sha>.json exist: both stamp chips on.
  replay-20261205-140000  INTERRUPTED: checks green, test shard 1/4 interrupted (vitest exit 130, ELIFECYCLE line),
                          upload-artifact skipped "was interrupted", teardown ran. No later jobs.
  replay-20261208-091500  RUNNING: result null, endedAt null. checks green; test shard 1/4 result null with steps 0..9 in
                          the JSON, its log ends inside `── run   vitest ...` with no closing line (synthetic running step).
                          replay-home/last.json names this report and lock holds pid 422093, alive in proc/.
                          sha 6f5fa18e... = the sha of nightly dev-nightly-20261208-0100 and of record replay-20261208-091458-50010.
  replay-20261204-200000  DEAD: result null, not in last.json. checks result null with steps 0..3 flushed and `pnpm lint`
                          open in checks.log; test-shard-1-4.log exists with no job in the JSON (synthetic running job,
                          named from its `══ job test shard 1/4 ·` line). Must show cancelled "runner died, no verdict".
roots/b/testing/reports/ci/  (replay source, root b)
  replay-20261207-232458  SAME stamp as the red run in root a: id gets `-2` (root order). Job checks red:
                          step 1 setup-node exit 1 with TWO marker lines (`── ok` then `── RED`), step 3 a REFUSED step
                          (skipped text + exit 2, one `── RED   deploy hook  (...)` line, no `── run`), step 4 skipped
                          "a previous step failed", step 5 teardown (if: always()) ran ok. Job `log` field is
                          "../../../../etc/passwd" (must be ignored: the log path is computed from the job name).
replay-home/                 lock (pid 422093), last.json ({json, pid}; json starts with the literal __FIXTURE_ROOT__,
                             which a test replaces with its temp copy path), green/<sha>.json, tried/<sha>.json (x2).
proc/<pid>/stat              fake /proc. starttime (field 22, the 20th value after the LAST `)`):
                             422093 node 555000111 (replay lock pid, alive) | 31337 comm `a b) c` (line reads
                             `31337 (a b) c) S ...`) 987654321 | 50001 700000001 | 50003 700000999 (pidStart differs from
                             its record) | 50010 700000010. 50002 is absent (dead).
nightly/                     dev-nightly logs (nightly source)
  dev-nightly-20261104-0100  REAL, passed ("already replay-green").
  dev-nightly-20261208-0100  REAL, failed (`replay exit 2`, "test-agent dispatch failed"). sha 6f5fa18e...
  dev-nightly-20261203-0100  edited, failed: `replay exit 1`, done line present.
  dev-nightly-20261208-0830  edited, QUEUED: last line "waiting (try 2/24)", no done line (queued only if mtime < 6 min).
  dev-nightly-20261202-0100  edited, NO DONE line (stops inside step 3): running if mtime < 15 min, else cancelled.
  dev-nightly-20261201-0100  edited, `== fetch from gh failed — stopping (..)` last line: run failed.
  dev-nightly-20261129-0100  edited, `== another dev-nightly run holds the lock — exiting (..)`: cancelled, one skipped step.
  dev-nightly-20261128-2350  edited, across midnight: step 3 at 23:50:04, step 4 at 00:40:10, done 00:40:15; passed.
  weekly-correct.log         not a dev-nightly file name: never listed.
runs/                        record source (what ci-run writes; schema v1)
  prepush-20261208-091500-50100   valid, prepush, failed: links:check RED with tail lines, PRE-PUSH: RED; steps with
                                  logFrom/logTo; starter agent with session, agent and ticket T-0112.
  preflight-20261208-093000-50200 valid, preflight, failed: PASS/FAIL/SKIP (no docker) lines, report table, ADVISORY.
  gate-20261208-110000-50001      valid, running, pid 50001 alive with matching pidStart: stays running.
  gate-20261208-110500-50002      valid, running, pid 50002 gone: served cancelled "runner died, no verdict".
  gate-20261208-111000-50003      valid, queued, pid 50003 alive but pidStart differs: served cancelled.
  replay-20261208-091458-50010    valid, kind replay, running, sha 6f5fa18e..., startedAt 2 s before the running replay
                                  report: merge rule 3.4 (one row, report's jobs, this record's starter and command).
  gate-20261208-120000-50020      valid, passed. log.txt holds ONE PLANTED FAKE line per redaction rule of plan 7:
                                  API_KEY=planted-fake-123 (rule 1), Authorization: Bearer ... (1 and 3),
                                  https://planted-user:planted-pass@... (2), bare Bearer (3), JWT eyJ...eyJ... (4),
                                  ghp_ + 30 x twice, sk-..., AKIA... (5), an OPENSSH PRIVATE KEY block (6);
                                  plus ANSI colour, a bell byte, a tab, multi-byte text (café — ✓ 日本語). Two generic steps.
                                  The over-300-KB no-newline line is NOT stored: tests write it at run time.
  gate-20261208-120500-50021      valid, kind other, failed. name `<img src=x onerror=1>`, branch
                                  `"><img src=x onerror=window.__y=1>`, log `<script>window.__x=1</script>` (XSS: text only).
  invalid-bad-json, invalid-schema-2, Invalid_Id (id fails ID_RE), invalid-id-not-folder (id differs from folder),
  invalid-log-slash, invalid-log-dotdot, invalid-log-nul, invalid-state, invalid-kind, invalid-job-key:
                                  each breaks exactly one rule of plan 3.1 and must be skipped and counted.
  no-run-json/, not-a-run-folder.txt   not runs at all (not counted as skipped).
A symlink inside a run folder (DCI-T8) and the 2 MB run.json are made by the tests in their temp copy, not stored.
