// HND-T7 (T-0247) [sev:critical] CARD.txt and resume-by-hand.sh say what the record says, and are safe to paste. (plan T46)
// Owner: "let us know exactly the process to follow to change the account"
// §1 each command, run in a real shell with stand-ins, gives the exact folder, id and flags · §2 the script is a list: not executable, stops at once
// §3 a session with no known conversation or hidden flags says so · §4 the card names the run, the counts, the problems with their fix · §5 the table reads back
// §6 a folder that looks like an address (pkg@1.2.3) is never changed without a word
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PLANTED, dryRun, sessionRow, snapshotOf, tempDir, uuid, cleanEnv } from './hnd-engine-box.mjs';
import { FILES, say } from '../src/handover-contract.mjs';

// Folder and flag texts that would do harm, or split, when quoted badly.
const ODD = ['plain', "it's here", 'two  spaces', '$(touch PWNED)', '`touch PWNED`', 'a;touch PWNED', 'a & touch PWNED', '"quoted" \\ back', '#hash', '~', '*', 'a\ntouch PWNED', '-n'];
function shell(t) { // a real sh with claude, tmux and systemd-run as stand-ins that write down folder and words
  const dir = tempDir(t, 'hnd-sh-'); const bin = join(dir, 'bin'); mkdirSync(bin); mkdirSync(join(dir, 'home')); const log = join(dir, 'log'); writeFileSync(join(bin, 'package.json'), '{"type":"module"}');
  for (const n of ['claude', 'tmux', 'systemd-run']) { writeFileSync(join(bin, n), `#!${process.execPath}\nimport { appendFileSync } from 'node:fs'; appendFileSync(${JSON.stringify(log)}, JSON.stringify([${JSON.stringify(n)}, process.cwd(), ...process.argv.slice(2)]) + '\\n');\n`); chmodSync(join(bin, n), 0o755); }
  return (line, cwd = join(dir, 'home')) => { writeFileSync(log, ''); const r = spawnSync('bash', ['--norc', '--noprofile', '-c', line], { cwd, env: { PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`, HOME: join(dir, 'home') }, input: '', encoding: 'utf8', timeout: 20_000 }); return { r, seen: readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) }; };
}
// The script as a reader sees it: one block for each session, line A, B and C.
const blocks = (text) => Object.fromEntries(text.split(/^# ---- /m).slice(1).map((b) => { const name = /: (.*?) {3}\(/.exec(b)[1]; const part = (x, y) => b.split(`\n# ${x}\n`)[1]?.split(y ? `\n# ${y}\n` : /\n$/)[0]; return [name, { text: b, A: part('A', 'B'), B: part('B', 'C'), C: part('C') }]; }));

test('HND-T7 §1 line B and line C give the recorded folder, id and flags, whatever the names hold', async (t) => {
  const top = tempDir(t, 'hnd-odd-'); const sessions = ODD.map((o, i) => { const cwd = join(top, o); mkdirSync(cwd, { recursive: true }); return sessionRow(`s${String(i).padStart(2, '0')}`, i + 1, { cwd, args: ['--permission-mode', 'auto', '--model', 'opus[1m]', '--add-dir', o] }); });
  sessions.push(sessionRow("na'me x", 40, { cwd: top })); const { folder } = await dryRun(t, tempDir(t), { snap: snapshotOf(sessions) }); const run = shell(t);
  const found = blocks(readFileSync(join(folder, FILES.resume), 'utf8')); assert.equal(Object.keys(found).length, sessions.length, 'each session once');
  for (const s of sessions) {
    const b = found[s.name]; const want = ['claude', s.cwd, '--resume', s.sessionId, ...s.args]; const typed = run(b.B); assert.equal(typed.r.status, 0, typed.r.stderr); assert.deepEqual(typed.seen, [want], `B of ${s.name}: ${b.B}`);
    const made = run(b.C).seen; assert.equal(made.length, 1, b.C); const [cmd, , ...w] = made[0]; assert.equal(cmd, 'systemd-run'); assert.deepEqual(w.slice(0, -1), ['--user', '--scope', 'tmux', 'new-session', '-d', '-s', s.name, '-c', s.cwd]);
    assert.equal(w.at(-1), 'exec bash -l', `C of ${s.name}: a plain shell, line B is typed in it`); // Δ 2026-12-25 (T-0247, rework 4): a Claude started with the window is hidden from tmux
    assert.deepEqual(run(b.A).seen.map((x) => [x[0], ...x.slice(2)]), [['tmux', 'attach', '-t', `=${s.name}`]]);
  }
  for (const d of [top, ...ODD.map((o) => join(top, o))]) assert.ok(!readdirSync(d).includes('PWNED'), d);
});
test('HND-T7 §2 the script is a list to read: mode 0600, good syntax, and run whole it starts nothing', async (t) => {
  const { folder, calls } = await dryRun(t, tempDir(t)); const file = join(folder, FILES.resume); execFileSync('sh', ['-n', file]);
  assert.equal(spawnSync(file).error?.code, 'EACCES', 'the engine or a person cannot start it as a program'); const w = shell(t)(`sh '${file}'`); assert.deepEqual(w.seen, []); assert.notEqual(w.r.status, 0);
  assert.ok(!calls.some((c) => c.join(' ').includes(FILES.resume)), 'the engine did not run it');
});
test('HND-T7 §3 unknown conversation = no command; hidden flags and a doubtful id are said', async (t) => {
  const evil = 'x\ntouch PWNED'; const snap = snapshotOf([sessionRow('doubt', 1, { why: 'stale_id' }), sessionRow('hidden', 2, { why: 'args_hidden', args: [] }), sessionRow('lost', 3, { sessionId: null, why: 'no_session', cwd: `/srv/x/${evil}`, branch: evil, sha: null, transcript: null })]);
  const { folder } = await dryRun(t, tempDir(t), { snap }); const text = readFileSync(join(folder, FILES.resume), 'utf8'); const b = blocks(text);
  assert.doesNotMatch(text, /\b(null|undefined|NaN)\b/); assert.doesNotMatch(b.lost.text.replace(/^#.*$/gm, '').slice(b.lost.text.indexOf('\n')), /\S/, 'only comments for a lost one'); assert.match(b.lost.text, /no_session/);
  assert.match(b.doubt.text, /CHECK FIRST/); assert.match(b.hidden.text, /flags/); assert.ok(b.hidden.B.includes(uuid(2)));
  const all = spawnSync('sh', ['-c', text.replace(/^echo .*exit 1$/m, '').split('\n').filter((l) => !/^(tmux|systemd-run|cd) /.test(l)).join('\n')], { cwd: tempDir(t), env: cleanEnv(), encoding: 'utf8' }); assert.equal(all.status, 0); assert.equal(all.stderr, '', 'no text of a name became a command');
  assert.doesNotMatch(readFileSync(join(folder, FILES.card), 'utf8'), /\b(undefined|NaN)\b/);
});
test('HND-T7 §4 the card holds the run, the two accounts, the counts and each problem with its fix', async (t) => {
  const checks = [{ ...say('no_client'), about: 'tmux' }, { ...say('load_high', { n: 33 }), about: 'load' }, { ...say('dialog_open', { names: ['one'] }), about: 'sessions' }, { ...say('ok'), about: 'proof' }];
  const { folder, run, e } = await dryRun(t, tempDir(t), { snap: snapshotOf([sessionRow('one', 1), sessionRow('two', 2), sessionRow('three', 3)]), checks }); const text = readFileSync(join(folder, FILES.card), 'utf8');
  for (const w of [run.id, 'alpha', 'beta', folder, FILES.resume, '3 Claude sessions', '1 other tmux session', '/login', 'cc-account']) assert.ok(text.includes(w), w); for (const c of checks.slice(0, 3)) assert.ok(text.includes(c.words) && text.includes(c.fix), c.code);
  assert.equal(e.card(run.id), text); assert.equal(e.card(), text);
  const cmd = text.split('\n').find((l) => / status$/.test(l)).trim(); assert.ok(cmd.includes(process.execPath) || cmd.startsWith(join(process.env.HOME, '.local/bin/handover')), 'the absolute node: a plain shell here has an old one'); const file = cmd.split(/\s+/).find((x) => x.endsWith('handover.mjs')); assert.ok(file && existsSync(file.replaceAll("'", '')), cmd);
});
test('HND-T7 §5 sessions.tsv and run.json hold the same record, one line for each session', async (t) => {
  const snap = snapshotOf([sessionRow('one', 1, { args: ['--add-dir', 'a\tb\nc'] }), sessionRow('two', 2, { cwd: '/srv/x/tab\there' })]); const { folder, run } = await dryRun(t, tempDir(t), { snap });
  const lines = readFileSync(join(folder, FILES.sessions), 'utf8').replace(/\n$/, '').split('\n'); assert.equal(lines.length, 3); const head = lines[0].split('\t'); const rows = lines.slice(1).map((l) => Object.fromEntries(l.split('\t').map((v, i) => [head[i], v]))); assert.ok(lines.every((l) => l.split('\t').length === head.length), 'a tab in a name moves no column');
  assert.deepEqual(rows.map((r) => [r.name, r.session_id]), [['one', uuid(1)], ['two', uuid(2)]]); assert.deepEqual(JSON.parse(rows[0].flags_json), snap.sessions[0].args);
  assert.ok(JSON.stringify(JSON.parse(readFileSync(join(folder, FILES.run), 'utf8'))).includes(run.id));
});
test('HND-T7 §6 a folder with an at sign keeps its real path; one with a real address gives no command, and says so', async (t) => {
  const cwd = '/srv/x/work/left-pad@1.2.3'; const { folder } = await dryRun(t, tempDir(t), { snap: snapshotOf([sessionRow('one', 1, { cwd })]) }); const b = blocks(readFileSync(join(folder, FILES.resume), 'utf8')).one;
  assert.ok(b.B?.includes(cwd), `pkg@1.2.3 is no address, so its command is given: ${b.text}`);
  const real = await dryRun(t, tempDir(t), { snap: snapshotOf([sessionRow('one', 1, { cwd: `/srv/x/${PLANTED.email}` })]) }); const r = blocks(readFileSync(join(real.folder, FILES.resume), 'utf8')).one; assert.equal(r.B, undefined, 'a hidden folder gives no command'); assert.match(r.text, /No command/);
});
