// HND-T78 (T-0247) [sev:critical] the review of part 2: findings 3, 7, 8, 9, 10, 11, 12 and the false alarms of 4; LAST REPLIES is out of the packet.
// Owner words (2026-12-24, verbatim): "starting everything back with a proper prompt and information"
// s1 an empty form is not a packet · s2 a secret is a value, not the word: the false alarms pass · s3 what must still be caught, with its part
// s4 the pause does not contradict the clock · s5 a proof that ran, at the resume · s6 commands work in any folder · s7 the marks of a row stay
// s8 undo asks the record of runs · s9 a second runs folder is refused · s10 no LAST REPLIES
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { checkPacket, deskPacket } from '../src/handover-packet.mjs';
import { openHandoverStore } from '../src/handover-store.mjs';
import { cliOf } from '../src/handover-cli.mjs';
import { ownerWord, pauseText, resumeText } from '../src/handover-words.mjs';
import { ROOT, sessionRow, tempDir } from './hnd-engine-box.mjs';

const RUN = 'H-20261224-231500-a1b2';
const FORM = { ticket: 'T-0247', branch: 'feature/made-up', sha: 'abc1234', done: 'the first part', doing: 'the second part' };
const paper = ({ status = {}, next = '1. run the tests', back = 'none' } = {}) => [`# HANDOVER PACKET ${RUN} one`, '## STATUS',
  ...Object.entries({ ...FORM, ...status }).map(([k, v]) => `${k}: ${v}`), '## NEXT', next, '## BACKGROUND', back, `## END ${RUN}`, ''].join('\n');
const check = (text) => checkPacket({ text, run: RUN, name: 'one', sentAt: 1, mtime: 2, snapshot: sessionRow('one', 1) });
const said = (r) => [r.code, r.names.join()];

test('HND-T78 s1 the form sent back with no words in it is refused, and the part is named', () => {
  const blank = Object.fromEntries(Object.keys(FORM).map((k) => [k, '']));
  assert.deepEqual(said(check(paper({ status: blank, next: '1. none' }))), ['packet_bad', 'STATUS,NEXT']);
  for (const v of ['', '-', 'none', 'n/a', '...', 'None.']) assert.deepEqual(said(check(paper({ status: { done: v, doing: v } }))), ['packet_bad', 'STATUS'], `done and doing "${v}"`);
  for (const v of ['-', '1. none', '1. -', '1.', '- n/a', '1. none\n2. -']) assert.deepEqual(said(check(paper({ next: v }))), ['packet_bad', 'NEXT'], `NEXT "${v}"`);
});
test('HND-T78 s1 one of done and doing is enough, also on the line below it', () => {
  for (const status of [{ done: '' }, { doing: 'none' }, { done: 'none', doing: '\n- fixing the red test' }, { done: 'nothing yet, just begun', doing: '' }]) assert.equal(check(paper({ status })).ok, true, JSON.stringify(status));
  const r = check(paper({ next: '1. wait for the next order' })); assert.deepEqual([r.ok, r.next], [true, ['wait for the next order']]);
});

const FINE = ['login token: expired, ask owner', 'password reset page: done', 'keys: idleQuietSec, idleCpuTicks', 'no secret: green', 'user@1000.service', // the five of the review
  'token: refreshed yesterday', 'password: none', 'secret: scan of the login', 'git push git@github.com:made/up.git', 'AG_LOCAL_STACK=1 AG_SESSION_KEY=x pnpm dev', 'TOKEN=$GH_TOKEN npm test',
  'key files: src/passcode.mjs:477, src/auth.mjs', 'token budget: desk1216 knows, see T-0247', 'secret scan at abc1234 was clean', 'cookie handling: test/chat-cookie.test.mjs is red',
  'the login is slow / the page is red', 'systemctl --user status desk-handover@one.service', 'password: [hidden]', 'npm exec @playwright/mcp@latest', 'DATABASE_URL=postgres://localhost:4917/zz_a'];
test('HND-T78 s2 a line that only speaks about a secret passes', () => {
  assert.deepEqual(FINE.map((l) => [l, ...said(check(paper({ back: `${l} | restart: no` })))]).filter(([, code]) => code !== 'ok'), []);
  assert.deepEqual(FINE.map((l) => [l, ...said(check(paper({ status: { doing: l } })))]).filter(([, code]) => code !== 'ok'), []);
});
const HEX = '9f3a61c2'.repeat(4), CAUGHT = ['the login is demo / MadeUpPass9!', 'login: demo / MadeUpPass9!', `cookie desk=${HEX}`, `cookie=${HEX}`, `Cookie: sid=${HEX}; path=/`, 'PASSWORD=plumtree77', 'password: plumtree', 'password = "plum tree 9x4k"',
  'PGPASSWORD=plumtree psql', 'token: q7Rk29xLmP04', `api key: ${HEX}`, 'passcode: 482913', `Authorization: Bearer ${HEX}`, 'postgres://demo:plumtree@made.up/db', 'made.up@example.com', 'password MadeUpPass9!',
  ['ghp', 'MadeUp0123456789abcdefMadeUp0123456789ab'].join('_'), ['sk', 'ant', 'made-up-0123456789'].join('-')];
test('HND-T78 s3 a value is refused, and its part is named', () => {
  assert.deepEqual(CAUGHT.map((l) => [l, ...said(check(paper({ back: l })))]).filter(([, ...r]) => r.join() !== 'packet_secret,BACKGROUND'), []);
  assert.deepEqual(said(check(paper({ status: { doing: CAUGHT[0] } }))), ['packet_secret', 'STATUS']);
  const key = `-----BEGIN ${'PRIVATE'} KEY-----\nplumtree\n-----END ${'PRIVATE'} KEY-----`; assert.equal(check(paper({ back: key })).code, 'packet_secret');
  assert.ok(!JSON.stringify(check(paper({ back: CAUGHT[0] }))).includes('MadeUp'), 'the answer does not say it again');
});

const BASE = { run: RUN, dir: `/made/up/handover/${RUN}`, name: 'one', startedBy: 'owner1', at: '2026-12-24T17:45:00.000Z', door: 'page', from: 'alpha', to: 'beta', flowAfter: 'advanced', flow: 'advanced', loadMax: 17 };
test('HND-T78 s4 the pause asks for the packet now; a running proof or push is noted, not stopped and not waited for', () => {
  const t = pauseText(BASE); assert.match(t, /^3\. Write \S+\/packets\/one\.md\. Write it now/m); assert.doesNotMatch(t, /let it finish first/i);
  const proof = t.split('\n').filter((l) => /proof or (?:a )?push/i.test(l)).join('\n'); for (const x of [/do not stop it/i, /do not wait for it/i, /BACKGROUND/, /still running, do not stop it/]) assert.match(proof, x);
  assert.match(t, /The desk waits/); assert.match(t, /done: or doing:/, 'what the check asks for is said'); assert.match(t, /wait for the next order/, 'and what to write when nothing is left');
});
test('HND-T78 s5 the resume says what to do with a row that was still running', () => { assert.match(resumeText(BASE), /"still running[^"]*"[^\n]*result/); });
test('HND-T78 s6 the command in the owner file works in any folder and with any node in PATH', (t) => {
  const desk = tempDir(t), config = join(desk, 'config.json'); writeFileSync(config, '{}'); // its own desk: never the one of the shell that runs the test
  const text = ownerWord({ ...BASE, cli: cliOf({ DESK_HOME: desk, DESK_CONFIG: config }) }), cmd = /^.*?: (.* status H-[\w-]+)$/m.exec(text)?.[1]; assert.ok(cmd, text); assert.doesNotMatch(text, /(?:^|\s)node bin\//);
  assert.ok(cmd.includes(process.execPath) && cmd.includes(join(ROOT, 'bin', 'handover.mjs')), cmd);
  const r = spawnSync('/bin/sh', ['-c', cmd], { cwd: tempDir(t), env: { PATH: '/nowhere', HOME: tempDir(t) }, encoding: 'utf8' }); assert.doesNotMatch(r.stderr, /command not found|\S: not found\b|No such file or directory|Cannot find module/, cmd); assert.ok(![126, 127].includes(r.status), `${r.status} ${r.stderr}`); assert.doesNotMatch(r.stderr, /no_desk/, 'it found the desk that the command names');
  assert.match(ownerWord({ ...BASE, cli: "DESK_HOME=/made/up '/n/node' '/d/handover.mjs'" }), /: DESK_HOME=\/made\/up '\/n\/node' '\/d\/handover\.mjs' status H-/, 'the command of the card, when it is given');
});
test('HND-T78 s7 a helper whose description speaks of a secret keeps its state and its mark', () => {
  const agents = [{ id: 'a2', description: 'secret: scan of the login', running: true }, { id: 'a3', description: 'password: plum tree', running: null }, { id: 'a4', description: 'token q7Rk29xLmP04 check', running: false }];
  const text = deskPacket({ session: sessionRow('one', 1, { agents, crons: [{ id: 'token', when: '1 2 * * *', durable: true }] }), run: RUN }), row = (id) => text.split('\n').find((l) => l.startsWith(`${id} | `));
  assert.match(row('a2'), /running when the desk looked \| restart: check$/); assert.match(row('a3'), /not known if it still ran \| restart: check$/); assert.match(row('a4'), /finished \| restart: no$/); assert.match(row('token'), /1 2 \* \* \* \| kept on disk \| restart: no$/);
  for (const x of ['plum tree', 'q7Rk29xLmP04']) assert.ok(!text.includes(x), x); assert.equal(check(text).ok, true, JSON.stringify(check(text)));
});
test('HND-T78 s10 LAST REPLIES is asked for nowhere', () => {
  for (const t of [pauseText(BASE), deskPacket({ session: sessionRow('one', 1), run: RUN })]) assert.doesNotMatch(t, /LAST REPLIES/);
});

// ---- the install script, in a made-up home: stand-ins for crontab and cc-watchdog
const SCRIPT = join(ROOT, 'scripts', 'handover-holds-install.mjs');
// The folder when the config names none: server, engine and installer all take it from config.example.json.
const RUNS = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8')).handover.runsDir.replace(/^~\//, '');
function world(t) {
  const home = tempDir(t, 'hnd-t78-'), tab = join(home, 'crontab.txt'), bin = join(home, '.local', 'bin'), desk = join(home, 'desk'), runs = join(home, RUNS); mkdirSync(bin, { recursive: true }); mkdirSync(desk);
  const put = (f, text) => { writeFileSync(f, text); chmodSync(f, 0o755); return f; };
  writeFileSync(tab, "0 7 * * * tmux send-keys -t one 'score' Enter\n"); const dog = put(join(bin, 'cc-watchdog'), '#!/usr/bin/env bash\ntmux send-keys -t one x Enter\n');
  put(join(bin, 'crontab'), `#!/bin/bash\nif [ "$1" = -l ]; then cat ${tab}; else cp "$1" ${tab}; fi\n`);
  const run = (args, env = {}) => { const r = spawnSync(process.execPath, ['--no-warnings', SCRIPT, ...args], { env: { HOME: home, PATH: `${bin}:/usr/bin:/bin`, DESK_HOME: desk, ...env }, cwd: home, encoding: 'utf8' }); return { ...r, said: r.stdout + r.stderr }; };
  const bytes = () => [readFileSync(tab, 'utf8'), readFileSync(dog, 'utf8')], ok = (args, env) => { const r = run(args, env); assert.equal(r.status, 0, r.said); return r.said; };
  return { home, desk, runs, run, ok, bytes, db: join(desk, 'desk.sqlite') };
}
const rowOf = (w, kind) => ({ id: RUN, kind, from: 'alpha', to: 'beta', flowAfter: 'advanced', startedBy: 'owner1', door: 'cli', dir: join(w.runs, RUN), contract: 1 });

test('HND-T78 s8 --undo --apply is refused while a real run is open, also before it holds; nothing is changed', (t) => {
  const w = world(t), old = w.bytes(); w.ok(['--apply']); const on = w.bytes(), store = openHandoverStore({ file: w.db }); t.after(() => store.end());
  store.createRun(rowOf(w, 'real')); assert.ok(!existsSync(join(w.runs, 'HOLD'))); let r = w.run(['--undo', '--apply']); assert.equal(r.status, 3, r.said); assert.ok(r.said.includes(RUN), r.said); assert.deepEqual(w.bytes(), on);
  r = w.run(['--undo', '--apply'], { DESK_HOME: w.home, DESK_DB: w.db }); assert.equal(r.status, 3, 'the board file by its own name'); assert.deepEqual(w.bytes(), on);
  store.close(RUN, 'ABORTED'); w.ok(['--undo', '--apply']); assert.deepEqual(w.bytes(), old);
});
test('HND-T78 s8 a dry run is not in the way; a record that cannot be read is; asking changes nothing in it', (t) => {
  const w = world(t), old = w.bytes(); w.ok(['--apply']); const on = w.bytes(); writeFileSync(w.db, 'this is no database, only words that fill some room'.repeat(20)); let r = w.run(['--undo', '--apply']); assert.equal(r.status, 3, r.said); assert.deepEqual(w.bytes(), on);
  writeFileSync(w.db, ''); const db = new DatabaseSync(w.db); db.exec('CREATE TABLE tickets (id TEXT)'); db.close(); const before = readFileSync(w.db); w.ok(['--undo', '--apply']); assert.deepEqual(w.bytes(), old); assert.deepEqual(readFileSync(w.db), before, 'a board with no runs yet stays as it is');
  w.ok(['--apply']); const store = openHandoverStore({ file: w.db }); store.createRun(rowOf(w, 'dry')); store.end(); w.ok(['--undo', '--apply']); assert.deepEqual(w.bytes(), old);
});
test('HND-T78 s8 no record of runs, but folders of runs: it asks for the right desk', (t) => {
  const w = world(t); w.ok(['--apply']); const on = w.bytes(); mkdirSync(join(w.runs, RUN), { recursive: true }); const r = w.run(['--undo', '--apply']); assert.equal(r.status, 3, r.said); assert.match(r.said, /DESK_HOME/); assert.deepEqual(w.bytes(), on);
});
test('HND-T78 s9 another --runs-dir is refused while a guard with the first folder stands, and the first is named', (t) => {
  const w = world(t), old = w.bytes(), other = join(w.home, 'elsewhere'); w.ok(['--apply']); const on = w.bytes();
  for (const more of [['--apply'], ['--undo', '--apply'], []]) { const r = w.run(['--runs-dir', other, ...more]); assert.equal(r.status, 3, `${more}: ${r.said}`); assert.ok(r.said.includes(w.runs), r.said); assert.deepEqual(w.bytes(), on); assert.ok(!existsSync(other)); }
  w.ok(['--undo', '--apply']); assert.deepEqual(w.bytes(), old); w.ok(['--runs-dir', other, '--apply']); assert.notDeepEqual(w.bytes(), old);
});
