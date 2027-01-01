// HND-T34 (T-0247) [sev:critical] the script that puts the HOLD guard into the crontab and cc-watchdog.
// check.md 2.2: "The HOLD guard is the first line of cc-watchdog, before any cc-account call." Plan F3: "installed once by the lead with the diff shown".
// Everything is made up: a temp HOME, and stand-ins for crontab, tmux, claude and cc-account that come first in PATH.
// §1 shows, changes nothing · §2 held: no line acts · §3 not held: all acts as before · §4 the guard comes before what acts · §5 a second --apply · §6 undo · §7 other lines stay
// §8 a crontab that cannot be read is never written · §9 a line added after --apply is not lost by undo · §10 the look of part 1 calls them held · §11 nothing else is called
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ROOT, modeOf, picture, tempDir } from './hnd-engine-box.mjs';
import { calmBox } from './fixtures/handover/box.mjs';
import { openSnapshot } from '../src/handover-snapshot.mjs';

const SCRIPT = join(ROOT, 'scripts', 'handover-holds-install.mjs');
// A fixed path to the real program would get past the stand-ins, so then nothing here is run at all.
const safe = () => {
  assert.ok(existsSync(SCRIPT), 'the script is not there');
  assert.doesNotMatch(readFileSync(SCRIPT, 'utf8'), /\/(?:usr\/)?(?:local\/)?bin\/(?:crontab|tmux)\b|\/home\/person|\/var\/spool/, 'a fixed path to the real crontab, tmux or home');
};
const WATCHDOG = `#!/usr/bin/env bash
# cc-watchdog, made up: a session that stopped is started again
set -uo pipefail
export PATH="$HOME/.local/bin:/usr/bin:/bin"
RESUME="\${CC_WATCHDOG_RESUME:-claude --continue}"
[ "\${CC_WATCHDOG_ROTATE:-0}" = "1" ] && cc-account next
tmux list-sessions -F '#{session_name}' | while read -r s; do
  tmux send-keys -t "=$s:" "$RESUME" Enter
done
`;
const START = `#!/usr/bin/env bash
export PATH="$HOME/.local/bin:/usr/bin:/bin"
tmux has-session -t llm-master 2>/dev/null || tmux new-session -d -s llm-master
tmux send-keys -t llm-master "claude --continue" Enter
`;
const STARTER = 'code/personal/my_llm/ops/start-qserver-sessions.sh';
const LINES = {
  note: '# Made up. An old line, off: 0 3 * * * tmux send-keys -t one x Enter',
  path: 'MAILTO=""',
  watch: '*/30 * * * * $HOME/.local/bin/cc-watchdog >/dev/null 2>&1',
  boot: `@reboot sleep 0 && $HOME/${STARTER} >/dev/null 2>&1 # my_llm-sessions`,
  other: "17 * * * * echo 'a \"b\" $HOME' >> $HOME/code/logs/other.log 2>&1 # Δ not mine",
  empty: '',
  score: "0 7 * * * tmux has-session -t career1208 2>/dev/null && tmux send-keys -t career1208:0.0 -l 'Daily scoring: score the new rows' && tmux send-keys -t career1208:0.0 Enter",
  last: '40 10 * * * $HOME/code/deadman.sh # last',
};
// The folder when the config names none: server, engine and installer all take it from config.example.json.
const RUNS = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8')).handover.runsDir.replace(/^~\//, '');
const MARK = { watch: 'cc-watchdog', boot: 'start-qserver', score: 'career1208', other: 'not mine', last: 'deadman' };
const ACTS = ['watch', 'boot', 'score'];
const CRON = Object.values(LINES).join('\n') + '\n';
const ROTATE = { CC_WATCHDOG_ROTATE: '1' };

function world(t, { cron = CRON } = {}) {
  const home = tempDir(t, 'hnd-hold-');
  const put = (p, text, mode = 0o755) => { const f = join(home, p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, text); chmodSync(f, mode); return f; };
  mkdirSync(join(home, 'code/logs'), { recursive: true });
  const log = put('calls.log', '', 0o600), tab = join(home, 'crontab.txt'), fail = join(home, 'crontab.fail');
  if (cron !== null) writeFileSync(tab, cron);
  for (const n of ['tmux', 'claude', 'cc-account', 'systemd-run']) {
    put(`.local/bin/${n}`, `#!/bin/bash\n{ printf '%s' ${n}; printf ' <%s>' "$@"; echo; } >> ${log}\n[ "$1" = list-sessions ] && echo one\nexit 0\n`);
  }
  put('.local/bin/crontab', `#!/bin/bash
if [ -e ${fail} ]; then echo 'crontab: made-up trouble' >&2; exit 1; fi
if [ "$1" = -l ]; then [ -e ${tab} ] || { echo 'no crontab for x' >&2; exit 1; }; cat ${tab}; exit 0; fi
printf 'crontab <%s>\\n' "$1" >> ${log}
if [ "$1" = -r ]; then rm ${tab}; exit 0; fi
if [ "$1" = - ] || [ $# = 0 ]; then cat > ${tab}.new; else cat "$1" > ${tab}.new; fi
mv ${tab}.new ${tab}
`);
  const dog = put('.local/bin/cc-watchdog', WATCHDOG), start = put(STARTER, START), bin = join(home, '.local', 'bin');
  const env = { HOME: home, PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`, LANG: 'C.UTF-8', USER: 'x', TMUX_TMPDIR: home, DESK_HOME: join(home, 'desk') };
  const sh = (cmd, more = {}) => spawnSync('/bin/sh', ['-c', cmd], { env: { ...env, PATH: `${bin}:/usr/bin:/bin`, ...more }, cwd: home, encoding: 'utf8', timeout: 60_000 });
  const run = (...a) => { safe(); return spawnSync(process.execPath, ['--no-warnings', SCRIPT, ...a], { env, cwd: home, encoding: 'utf8', timeout: 60_000 }); };
  const ok = (...a) => { const r = run(...a); assert.equal(r.status, 0, `${a}: ${r.stdout}${r.stderr}`); return r.stdout; };
  const calls = () => readFileSync(log, 'utf8').split('\n').filter(Boolean);
  const bytes = () => ({ cron: existsSync(tab) ? readFileSync(tab, 'utf8') : null, dog: readFileSync(dog, 'utf8'), start: readFileSync(start, 'utf8'), modes: [modeOf(dog), modeOf(start)] });
  // Does each line of the crontab once, as cron would, and says what was called.
  const doAll = (more) => {
    writeFileSync(log, ''); const by = {};
    for (const l of readFileSync(tab, 'utf8').split('\n')) {
      const m = /^(?:@\w+|(?:[\d*/,-]+\s+){5})\s*(.*)$/.exec(l); if (!m) continue;
      const before = calls().length; sh(m[1], more);
      by[Object.keys(MARK).find((k) => l.includes(MARK[k])) ?? l] = calls().slice(before);
    }
    return by;
  };
  const hold = () => { mkdirSync(join(home, RUNS), { recursive: true }); writeFileSync(join(home, RUNS, 'HOLD'), 'H-20261224-231500-a1b2\n',
    { mode: 0o600 }); };
  return { home, tab, fail, dog, start, log, sh, run, ok, calls, bytes, doAll, hold };
}

test('HND-T34 §1 with no flag it shows the change of each place and changes nothing', (t) => {
  const w = world(t); const before = picture(w.home); const out = w.ok(); assert.deepEqual(picture(w.home), before); assert.deepEqual(w.calls(), []);
  for (const x of ['HOLD', 'cc-watchdog', 'career1208', 'crontab', '--apply']) assert.ok(out.includes(x), `${x} is not shown`);
  assert.ok(out.split('\n').some((l) => /^\s*\d*\s*\+/.test(l) && l.includes('HOLD')), 'no line reads as added');
  w.run('--undo'); assert.deepEqual(picture(w.home), before, '--undo alone only shows');
  assert.notEqual(w.run('--aply').status, 0, 'a flag it does not know'); assert.deepEqual(picture(w.home), before);
});
test('HND-T34 §2 while HOLD is there, no line types, starts Claude or changes the account', (t) => {
  const w = world(t); const free = w.doAll(ROTATE); for (const k of ACTS) assert.ok(free[k].length, `the made-up line ${k} acts without the guard`);
  assert.ok(free.watch.some((c) => c.startsWith('cc-account')));
  w.ok('--apply'); w.hold(); const held = w.doAll(ROTATE); for (const k of ACTS) assert.deepEqual(held[k], [], k);
  writeFileSync(w.log, ''); w.sh(w.dog, ROTATE); assert.deepEqual(w.calls(), [], 'cc-watchdog called by hand');
  assert.ok(existsSync(join(w.home, 'code/logs/other.log')), 'a line that is not ours still runs');
});
test('HND-T34 §3 with no HOLD each line does exactly what it did before', (t) => {
  const w = world(t); const before = w.doAll(ROTATE); w.ok('--apply'); assert.deepEqual(w.doAll(ROTATE), before);
});
test('HND-T34 §4 the guard is the first line of cc-watchdog that does anything, and the scripts still parse', (t) => {
  const w = world(t); w.ok('--apply'); const b = w.bytes(); const code = b.dog.split('\n').filter((l) => l.trim() && !/^\s*#/.test(l));
  assert.ok(code[0].includes('HOLD'), code[0]); assert.ok(b.dog.startsWith('#!/usr/bin/env bash\n'), 'the first line stays the first'); assert.deepEqual(b.modes, ['755', '755']);
  for (const f of [w.dog, w.start]) assert.equal(spawnSync('/bin/bash', ['-n', f]).status, 0, f);
  const score = b.cron.split('\n').find((l) => l.includes('career1208'));
  assert.ok(score.indexOf('HOLD') > 0 && score.indexOf('HOLD') < score.indexOf('send-keys'), score); assert.match(score, /^0 7 \* \* \* /);
});
test('HND-T34 §5 a second --apply changes nothing, and undo after it still gives the old bytes', (t) => {
  const w = world(t); const old = w.bytes(); w.ok('--apply'); const once = w.bytes(); assert.notEqual(once.cron, old.cron); assert.notEqual(once.dog, old.dog);
  w.ok('--apply'); assert.deepEqual(w.bytes(), once); w.ok('--undo', '--apply'); assert.deepEqual(w.bytes(), old);
});
test('HND-T34 §6 undo gives bytes and rights back; twice, or with nothing applied, it does no harm; apply works after it', (t) => {
  const w = world(t); chmodSync(w.dog, 0o700); const old = w.bytes(); w.run('--undo', '--apply'); assert.deepEqual(w.bytes(), old, 'nothing was applied');
  w.ok('--apply'); const on = w.bytes(); w.ok('--undo', '--apply'); assert.deepEqual(w.bytes(), old); w.run('--undo', '--apply'); assert.deepEqual(w.bytes(), old, 'twice');
  w.ok('--apply'); assert.deepEqual(w.bytes(), on); w.ok('--undo', '--apply'); assert.deepEqual(w.bytes(), old);
});
test('HND-T34 §7 every other line stays, byte for byte and in its place', (t) => {
  const w = world(t); w.ok('--apply'); const now = w.bytes().cron; const mine = now.split('\n'); let at = -1;
  for (const k of ['note', 'path', 'other', 'last']) { const i = mine.indexOf(LINES[k], at + 1); assert.ok(i > at, `${k}: ${LINES[k]}`); at = i; }
  assert.ok(now.endsWith('\n'), 'cron drops a last line with no line end');
});
test('HND-T34 §8 a crontab that cannot be read is never written over, and nothing is left half done', (t) => {
  const w = world(t); const old = w.bytes(); writeFileSync(w.fail, ''); const r = w.run('--apply');
  assert.notEqual(r.status, 0, 'it says it could not'); assert.deepEqual(w.bytes(), old); assert.deepEqual(w.calls(), []);
  const none = world(t, { cron: null }); none.run('--apply'); assert.equal(none.bytes().cron ?? '', '', 'no crontab: none is made up');
});
test('HND-T34 §9 a line somebody adds after --apply is not lost by undo', (t) => {
  const w = world(t); const old = w.bytes(); w.ok('--apply'); const added = '5 5 * * * $HOME/code/new-job.sh # added later\n', note = '# a later note\n';
  writeFileSync(w.tab, w.bytes().cron + added); writeFileSync(w.dog, w.bytes().dog + note);
  const r = w.run('--undo', '--apply'); const b = w.bytes(); assert.ok(b.cron.includes(added), 'the later cron line is gone'); assert.ok(b.dog.includes(note), 'the later edit of cc-watchdog is gone');
  if (r.status === 0) { assert.equal(b.cron, old.cron + added); assert.equal(b.dog, old.dog + note); } else assert.match(r.stdout + r.stderr, /\w/, 'it says why it stopped');
});
test('HND-T34 §10 the look of part 1 names all three before, and none as not held after', async (t) => {
  const w = world(t); const c = await calmBox(); t.after(() => c.end());
  const loose = async () => { c.cron = w.bytes().cron.replaceAll('$HOME', w.home); const s = await openSnapshot({ box: c.box, config: c.config, scan: c.scan }).take();
    return s.typers.filter((x) => !x.held).map((x) => x.what).sort(); };
  assert.deepEqual([...new Set(await loose())], ['cc-watchdog', 'start-qserver-sessions.sh', 'tmux']); w.ok('--apply'); assert.deepEqual(await loose(), []);
});
test('HND-T34 §11 it calls crontab and nothing else that acts', (t) => {
  const w = world(t); w.ok(); w.ok('--apply'); w.ok('--undo', '--apply'); assert.ok(w.calls().length >= 2, 'the crontab was written twice');
  assert.deepEqual(w.calls().filter((c) => !c.startsWith('crontab ')), []); assert.ok(!w.calls().some((c) => c.includes('<-r>')), 'the crontab is never removed');
});
