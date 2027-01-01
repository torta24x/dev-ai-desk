// ACS-T52 [sev:critical] Dev Desk T-0334: no accounts test can touch the real home folder.
// Owner words (2026-12-29, verbatim): "we would rather have just 2 accounts switching back and forth rather than creating new accounts every single time."
// §1 the Claude folders of the real home are blocked, by the text of the path. §2 a read, a write and a look in a blocked folder throw before
// anything is read, in this process and in a node child. §3 HOME is made up; fetch reaches this machine only.
// §4 each new test file has the wall as its first import and names no real place.
// §7 a user with no passwd entry (a container with a bare --user): the runs go on, said out loud, and the $HOME of the start counts as the real one.
// §8 the preload takes the DESK_* names of the shell out, says their names once, and leaves what a test sets afterwards.
// §6 a test file that imports nothing is stopped too, with the real HOME: the preload of each run shuts the sign-in files.
// §5 a DESK_* name of the shell stops a test and a desk that a test starts, before they read a thing; only a made-up desk may have such names.
import { block, blocked, guardEnv, REAL_HOME } from './helpers/no-real-home.mjs';
import { handOn, signInPath } from './helpers/sign-in-wall.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs, { copyFileSync, existsSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir, userInfo } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const HERE = import.meta.dirname; const TOUCHED = { code: 'REAL_HOME_TOUCHED' };
const folder = () => { const d = mkdtempSync(join(tmpdir(), 'acs-t52-')); process.on('exit', () => rmSync(d, { recursive: true, force: true })); return d; };

test('ACS-T52 §1 a path of the real Claude folders is blocked; a temp path is not', () => {
  for (const p of ['.claude', '.claude/x', '.claude-accounts/made-up.json', '.claude.json', '.claude-other/y', 'code/../.claude/x']) assert.equal(blocked(join(REAL_HOME, p)), true, p);
  assert.equal(blocked(`${REAL_HOME}/code/../.claude-accounts/x`), true); assert.equal(blocked(pathToFileURL(join(REAL_HOME, '.claude/x'))), true);
  for (const p of [tmpdir(), join(tmpdir(), '.claude-accounts/a.json'), join(HERE, 'x.mjs')]) assert.equal(blocked(p), false, p);
});

test('ACS-T52 §2 read, write, list, copy: refused before anything happens; the folder beside it works', async (t) => {
  const near = folder(); const dir = mkdtempSync(join(near, 'shut-')); const file = join(dir, 'x'); writeFileSync(file, 'made up'); const open = block(dir); t.after(open);
  for (const [what, f] of Object.entries({ read: () => readFileSync(file), write: () => writeFileSync(file, 'other'), list: () => readdirSync(dir), open: () => openSync(file, 'r'), there: () => existsSync(file),
    out: () => copyFileSync(file, join(near, 'y')), in: () => copyFileSync(join(near, 'y'), file), late: () => fs.readFile(file, () => {}), stream: () => fs.createReadStream(file) })) assert.throws(f, TOUCHED, what);
  await assert.rejects(readFile(file), TOUCHED); writeFileSync(join(near, 'z'), 'z'); assert.deepEqual(readdirSync(near).filter((n) => !n.startsWith('shut-')), ['z']);
});

test('ACS-T52 §2 a node child of a test has the same wall', () => {
  const say = `import fs from 'node:fs'; let c = 'read'; try { fs.readFileSync(${JSON.stringify(join(REAL_HOME, '.claude-made-up-by-a-test/none'))}); } catch (e) { c = e.code; } process.stdout.write(JSON.stringify([c, process.env.HOME]));`;
  assert.deepEqual(JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', say], { encoding: 'utf8' })), ['REAL_HOME_TOUCHED', process.env.HOME]);
});

test('ACS-T52 §3 HOME is not the home of this user account; nothing outside this machine is asked', async () => {
  let system = null; try { system = userInfo().homedir; } catch { /* no passwd entry: §7 */ } if (system) assert.equal(REAL_HOME, resolve(system), 'the home comes from the system, not from $HOME'); assert.ok(process.env.HOME); assert.notEqual(resolve(process.env.HOME), REAL_HOME); assert.equal(blocked(join(process.env.HOME, '.claude', 'x')), false);
  await assert.rejects(fetch('https://api.example/profile'), { code: 'OUTSIDE_TOUCHED' });
});

test('ACS-T52 §4 each new accounts test starts with the wall and names no real place', () => {
  // 2027-01-01 (T-0431 part B): ACS-T57 to T66 start and end sign-in renewals with a stand-in program; they are in the list, so the wall and the checks below hold for them too.
  const files = readdirSync(HERE).filter((f) => /^acs-(t4[6-9]|t5\d|t6[0-6]|p1[1-9])-.*\.test\.mjs$/.test(f));
  assert.deepEqual([46, 47, 48, 49, 50, 51, 52, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66].filter((n) => !files.some((f) => f.startsWith(`acs-t${n}-`))), []); assert.ok(files.some((f) => f.startsWith('acs-p11-')));
  for (const f of [...files.map((x) => join(HERE, x)), join(HERE, 'helpers/desk-two.mjs'), join(HERE, '../e2e/accounts-two-page.mjs')]) { const text = readFileSync(f, 'utf8'); if (/'src\/server\.mjs'\]/.test(text) && !f.includes('acs-t52')) assert.match(text, /guardEnv\(\{/, `${f}: a desk with an env of its own`); if (!f.includes('acs-t52')) assert.equal(/\.\.\.process\.env|\.\.\.E\b/.test(text), false, `${f}: the env of the shell is passed on`); }
  const at = '@'; for (const f of [...files, 'helpers/accounts-two-box.mjs', 'helpers/accounts-page-harness.mjs', 'helpers/renew-box.mjs', 'helpers/renew-run-world.mjs']) {
    const text = readFileSync(join(HERE, f), 'utf8'); const first = /^import .*$/m.exec(text)?.[0] ?? '';
    if (f !== 'helpers/accounts-page-harness.mjs') assert.match(first, /'\.\/(helpers\/)?no-real-home\.mjs';$/, f);
    if (!f.startsWith('acs-t52')) for (const bad of ['homedir(', 'userInfo(', '/home/', `~/.cla${'ude'}`]) assert.equal(text.includes(bad), false, `${f}: ${bad}`);
    assert.equal(new RegExp(`[\\w.*]${at}[\\w-]+\\.[a-z]`).test(text), false, `${f}: an address`);
  }
});

test('ACS-T52 §5 a DESK_* name of the shell stops a test process and a node child before their first line', () => {
  const near = folder(); const live = join(near, 'live'); const file = join(near, 'x.test.mjs'); writeFileSync(file, `import '${new URL('./helpers/no-real-home.mjs', import.meta.url).href}'; process.stdout.write('IT RAN');`);
  assert.deepEqual(Object.keys(process.env).filter((k) => /^DESK_/.test(k) && !/^DESK_(TEST|E2E)_/.test(k)), []); const base = { ...handOn(), PATH: process.env.PATH, HOME: join(near, 'home'), TMPDIR: near };
  const go = (env, args = [file]) => { const r = spawnSync(process.execPath, args, { env: { ...base, ...env }, encoding: 'utf8' }); return [r.status === 0, r.stdout, /DESK_ENV_LEAKED/.test(r.stderr)]; };
  for (const name of ['DESK_HOME', 'DESK_CONFIG', 'DESK_DB', 'DESK_PORT', 'DESK_URL']) assert.deepEqual(go({ [name]: live }), [false, '', true], name); assert.deepEqual(go({ DESK_TEST_TMP_X: '1' }), [true, 'IT RAN', false]);
  const child = ['--input-type=module', '-e', "process.stdout.write('IT RAN')"]; assert.deepEqual(go({ NODE_OPTIONS: process.env.NODE_OPTIONS, DESK_CONFIG: live }, child), [false, '', true], 'a child with the wall');
  assert.deepEqual(go(guardEnv({ ...base, DESK_HOME: join(near, 'desk'), DESK_PORT: '48999' }), child), [true, 'IT RAN', false], 'a made-up desk');
});
test('ACS-T52 §5 an env built for a desk is refused when a place in it is not of its own made-up folder', () => {
  const top = folder(); const good = { HOME: join(top, 'home'), DESK_HOME: join(top, 'desk'), DESK_CONFIG: join(top, 'desk', 'config.json'), DESK_DB: join(top, 'desk', 'desk.sqlite') }; assert.equal(guardEnv(good).DESK_HOME, good.DESK_HOME);
  for (const bad of [{ DESK_HOME: join(REAL_HOME, 'some-desk') }, { DESK_CONFIG: join(top, 'other', 'config.json') }, { DESK_DB: join(top, 'desk.sqlite') }, { DESK_HOME: undefined }, { HOME: undefined }, { HOME: REAL_HOME, DESK_HOME: join(REAL_HOME, '..', 'desk') }]) assert.throws(() => guardEnv({ ...good, ...bad }), { code: 'DESK_ENV_LEAKED' }, JSON.stringify(Object.keys(bad)));
});

test('ACS-T52 §3 started with the real HOME, a test gets a made-up one; one that it was given stays', () => {
  const say = `import '${new URL('./helpers/no-real-home.mjs', import.meta.url).href}'; process.stdout.write(process.env.HOME);`; const go = (HOME) => execFileSync(process.execPath, ['--input-type=module', '-e', say], { env: { ...handOn(), PATH: process.env.PATH, TMPDIR: tmpdir(), ...(HOME ? { HOME } : {}) }, encoding: 'utf8' });
  for (const home of [REAL_HOME, `${REAL_HOME}/`, null]) { const got = go(home); assert.notEqual(resolve(got), REAL_HOME, String(home)); assert.ok(got.startsWith(tmpdir()), 'made in the temp folder'); } const own = join(folder(), 'person'); assert.equal(go(own), own);
});
// The files of these paths do not exist: when the wall is missing, the answer is ENOENT, and still nothing is read.
const NOT_THERE = ['.claude-accounts/made-up-by-a-test.json', '.claude/.credentials.json.made-up-by-a-test', '.claude-other/.credentials.json.made-up-by-a-test'];
test('ACS-T52 §6 a test file with no import of the wall, started with the real HOME: each sign-in path is refused before a read, in it and in its child', () => {
  const near = folder(); const file = join(near, 'plain.mjs'); writeFileSync(file, `import { readFileSync } from 'node:fs'; import { execFileSync } from 'node:child_process'; import { join } from 'node:path';
const look = (p) => { try { readFileSync(join(process.env.HOME, p)); return 'read'; } catch (e) { return e.code; } }; const here = ${JSON.stringify(NOT_THERE)}.map(look);
if (process.argv[2]) process.stdout.write(JSON.stringify(here)); else process.stdout.write(JSON.stringify([here, JSON.parse(execFileSync(process.execPath, [process.argv[1], 'child'], { encoding: 'utf8' }))]));`);
  const out = execFileSync(process.execPath, ['--import', join(HERE, 'helpers/own-tmp.mjs'), file], { env: { PATH: process.env.PATH, HOME: REAL_HOME, TMPDIR: near }, encoding: 'utf8' }); const all = NOT_THERE.map(() => 'REAL_HOME_TOUCHED'); assert.deepEqual(JSON.parse(out), [all, all]);
});
test('ACS-T52 §6 what the preload shuts: the accounts folder and the sign-in files of each Claude folder; the flow word stays open', () => {
  for (const p of ['.claude-accounts', '.claude-accounts/a.json', '.claude-accounts/a.json.prev-1', '.claude/.credentials.json', '.claude-other/.credentials.json', '.claude-other/.claude.json', '.claude.json', 'x/../.claude/.credentials.json']) assert.equal(signInPath(join(REAL_HOME, p)), true, p);
  for (const p of ['.claude/hooks/chain-flow', '.claude/projects/x.jsonl', 'code/.credentials.json', '.gitconfig']) assert.equal(signInPath(join(REAL_HOME, p)), false, p); assert.equal(signInPath(join(tmpdir(), '.claude-accounts/a.json')), false);
  for (const script of ['test', 'test:file']) assert.match(JSON.parse(readFileSync(join(HERE, '../package.json'), 'utf8')).scripts[script], /--import \.\/test\/helpers\/own-tmp\.mjs/, script);
});

// userInfo() as it is for a user id with no passwd entry. The made-up "real" home is a temp folder.
const NOBODY = `import os from 'node:os'; import { syncBuiltinESMExports } from 'node:module'; os.userInfo = () => { throw Object.assign(new Error('A system error occurred: uv_os_get_passwd returned ENOENT'), { code: 'ERR_SYSTEM_ERROR' }); }; syncBuiltinESMExports();`;
const PRE = join(HERE, 'helpers/own-tmp.mjs');
test('ACS-T52 §7 a user with no passwd entry: the run goes on, says so once, and shuts the sign-in files of the $HOME it was started with', () => {
  const near = folder(); const home = join(near, 'person'); fs.mkdirSync(join(home, '.claude-accounts'), { recursive: true }); writeFileSync(join(home, '.claude-accounts', 'a.json'), 'made up'); const nobody = join(near, 'nobody.mjs'), file = join(near, 'plain.mjs'); writeFileSync(nobody, NOBODY);
  writeFileSync(file, `import { readFileSync } from 'node:fs'; import { spawnSync } from 'node:child_process'; const look = (p) => { try { return readFileSync(p, 'utf8'); } catch (e) { return e.code; } }; const shut = ${JSON.stringify(join(home, '.claude-accounts', 'a.json'))};
if (process.argv[2]) process.stdout.write(look(shut)); else { const c = spawnSync(process.execPath, [process.argv[1], 'child'], { encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '--import=${nobody} ' + process.env.NODE_OPTIONS, HOME: ${JSON.stringify(join(near, 'made-up'))} } }); process.stdout.write(JSON.stringify([look(shut), c.stdout, c.stderr])); }`);
  const go = (env) => spawnSync(process.execPath, ['--import', nobody, '--import', PRE, file], { env: { PATH: process.env.PATH, TMPDIR: near, ...env }, encoding: 'utf8' });
  const r = go({ HOME: home }); assert.equal(r.status, 0, r.stderr); assert.deepEqual(JSON.parse(r.stdout), ['REAL_HOME_TOUCHED', 'REAL_HOME_TOUCHED', ''], 'the child keeps the first home, not its made-up one, and does not say it again'); assert.equal(r.stderr.split('\n').filter((l) => /no passwd entry/.test(l)).length, 1, r.stderr); assert.match(r.stderr, /WARNING/);
  const none = go({}); assert.equal(none.status, 0, none.stderr); assert.match(none.stderr, /WARNING[^\n]*no home/);
});
test('ACS-T52 §8 started by the preload, a test sees no DESK_* name of the shell; the names are said once, never the values', () => {
  const near = folder(); const file = join(near, 'x.test.mjs'); const wall = new URL('./helpers/no-real-home.mjs', import.meta.url).href;
  writeFileSync(file, `import '${wall}'; import { fork } from 'node:child_process'; import { Worker, isMainThread } from 'node:worker_threads'; import { writeFileSync } from 'node:fs'; import { test } from 'node:test';
const names = () => Object.keys(process.env).filter((k) => k.startsWith('DESK_') && !k.startsWith('DESK_TEST_')).sort();
if (process.argv[2] === 'child') process.send(names()); else test('x', async () => { const mine = names(); const child = await new Promise((r) => fork(process.argv[1], ['child'], { env: { ...process.env, DESK_HOME: '${join(near, 'mine')}', MADE_UP_DESK: '1', HOME: '${join(near, 'person')}' } }).on('message', r)); process.env.DESK_PORT = '48999'; await new Promise((r) => setTimeout(r, 20)); writeFileSync('${join(near, 'said')}', JSON.stringify([mine, child, names(), process.env.DESK_E2E_KEEP ?? null])); });`);
  const live = { DESK_HOME: '/made/up/live-place', DESK_CONFIG: '/made/up/live-place/config.json', DESK_DB: '/made/up/live-place/board', DESK_PORT: '1', DESK_PIPELINE: '/made/up/live-place/p', DESK_E2E_KEEP: 'kept' };
  const second = join(near, 'y.test.mjs'); writeFileSync(second, `import '${wall}';`); // two files: two processes, one line
  const env = { ...handOn(), PATH: process.env.PATH, HOME: join(near, 'person'), TMPDIR: near, ...live }; const r = spawnSync(process.execPath, ['--test', '--import', PRE, file, second], { env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(JSON.parse(readFileSync(join(near, 'said'), 'utf8')), [['DESK_E2E_KEEP'], ['DESK_E2E_KEEP', 'DESK_HOME'], ['DESK_E2E_KEEP', 'DESK_PORT'], 'kept']); const all = r.stdout + r.stderr; assert.equal(all.includes('live-place'), false, 'no value is said');
  const lines = all.split('\n').filter((l) => /taken out of the env/.test(l)); assert.equal(lines.length, 1, all); for (const n of ['DESK_HOME', 'DESK_CONFIG', 'DESK_DB', 'DESK_PORT', 'DESK_PIPELINE']) assert.ok(lines[0].includes(n), n);
  assert.deepEqual(readdirSync(near).filter((n) => /^ddt-/.test(n) && !/-dskenv$/.test(n)), []); const again = spawnSync(process.execPath, ['--import', PRE, '-e', '0'], { env, encoding: 'utf8' }); assert.match(again.stderr, /taken out of the env/, 'a new run says it again'); assert.deepEqual(readdirSync(near).filter((n) => /^ddt-/.test(n)), [], 'and takes the sign of the run before away');
  const clean = spawnSync(process.execPath, ['--import', PRE, '-e', '0'], { env: { ...handOn(), PATH: process.env.PATH, HOME: join(near, 'person'), TMPDIR: near }, encoding: 'utf8' }); assert.equal(clean.stderr, '', 'nothing to take out, nothing said');
});

test('ACS-T52 §7 the env of a made-up desk hands the first home on, so its made-up HOME is not taken for the real one', () => {
  const top = folder(); const was = process.env.TEST_REAL_HOME; const env = () => guardEnv({ HOME: join(top, 'home'), DESK_HOME: join(top, 'desk') }).TEST_REAL_HOME; try { process.env.TEST_REAL_HOME = '/made/up/first'; assert.equal(env(), '/made/up/first'); delete process.env.TEST_REAL_HOME; assert.equal(env(), undefined); } finally { if (was === undefined) delete process.env.TEST_REAL_HOME; else process.env.TEST_REAL_HOME = was; }
});
