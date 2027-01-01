// FGT-T4 [sev:critical] Dev Desk T-0437: the command that sends the link is run with no shell, no argument and no secret but stdin.
// Owner words (verbatim): "Forgot the password , please add forgot password option on the page and enable that I will reset and login"
// §1 spawn(command, [], { shell: false, timeout: 10000, killSignal: SIGKILL, stdio: pipe ignore ignore, env: PATH and HOME only }); the link is in no argument, no env, no option
// §2 stdin = the one JSON line of contract C6, and a newline
// §3 exit 0 = sent; exit 1 = command_exit; killed = command_timeout; no such file or no right = command_missing; each refusal kills the link; a command that closes stdin early does not crash the desk
// §4 one job at a time; after a use the "changed" note is sent; a failed note = note_failed and the reset stays done
// §5 the real spawn, once: a command in a folder with a space and a semicolon in its name
// Mutants: the link in argv or env; shell: true; the link left alive; no stdin error listener.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BAD_LINK, BOTH, COMMAND, MIN, NEW_PASS, PASS, SITE, T0, TOKEN_SHAPE, flush, resetDesk } from './fixtures/reset-desk.mjs';

const reasonOf = (d) => d.rows().filter((r) => r.action === 'refused').map((r) => r.reason);

for (const on of BOTH) {
  const way = on ? 'sign-in on' : 'sign-in off';
  test(`FGT-T4 s1 ${way}: no shell, no argument, a small env, no link outside stdin`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const { job, token } = await d.send('owner1');
    assert.equal(job.file, COMMAND); assert.deepEqual(job.argv, []); assert.ok(!job.options.shell, 'no shell');
    assert.equal(job.options.timeout, 10_000); assert.equal(job.options.killSignal, 'SIGKILL'); assert.deepEqual(job.options.stdio, ['pipe', 'ignore', 'ignore']);
    assert.deepEqual(Object.keys(job.options.env).sort(), ['HOME', 'PATH']); assert.equal(job.options.env.PATH, process.env.PATH); assert.equal(job.options.env.HOME, process.env.HOME);
    assert.match(token, TOKEN_SHAPE); assert.ok(!JSON.stringify([job.file, job.argv, job.options]).includes(token), 'the token is in no argument, env or option');
  });
  test(`FGT-T4 s2 ${way}: stdin is the one JSON line`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const { job, token } = await d.send('owner1@example.test');
    const line = { v: 1, kind: 'link', name: 'owner1', link: `${SITE}/login#reset=${token}`, expires: new Date(T0 + 15 * MIN).toISOString(), minutes: 15 };
    assert.equal(job.stdin, `${JSON.stringify(line)}\n`); assert.ok(job.child.stdin, 'stdin there'); await job.written;
  });
  test(`FGT-T4 s3 ${way}: each way the command ends, and what it does to the link`, async (t) => {
    const ways = [['exit 0', (j) => j.exit(0), null, true], ['exit 1', (j) => j.exit(1), 'command_exit_1', false], ['killed at 10 s', (j) => j.kill9(), 'command_timeout', false],
      ['no such file', (j) => j.fail('ENOENT'), 'command_missing', false], ['no right', (j) => j.fail('EACCES'), 'command_missing', false]];
    for (const [name, end, reason, alive] of ways) {
      const d = await resetDesk(t, { signInOn: on }); const r = await d.ask('owner1'); const job = await d.spawn.until(1); await job.written; const token = job.token;
      end(job); await d.reset.idle(); assert.equal(r.status, 200, name);
      assert.deepEqual(reasonOf(d), reason ? [reason] : [], name); assert.equal(d.rows().filter((x) => x.action === 'sent').length, reason ? 0 : 1, name);
      assert.equal(d.liveLinks('owner1'), alive ? 1 : 0, `${name}: the link is ${alive ? 'alive' : 'dead'}`);
      const used = await d.use(token); assert.equal(used.status, alive ? 200 : 401, name); if (!alive) assert.deepEqual(used.json, BAD_LINK);
    }
  });
  test(`FGT-T4 s3b ${way}: a command that closes stdin early does not stop the desk`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); await d.ask('owner1'); const job = await d.spawn.until(1);
    assert.doesNotThrow(() => job.epipe(), 'an error on stdin has a listener'); job.exit(1); await d.reset.idle();
    assert.equal((await d.call('public', 'GET', '/login')).status, 200); assert.deepEqual(reasonOf(d), ['command_exit_1']);
    const again = await d.send('viewer1', { ip: '198.51.100.9' }); assert.equal(again.r.status, 200, 'the next ask works');
  });
  test(`FGT-T4 s4 ${way}: the second job starts after the first ended`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); await d.ask('owner1', { ip: '198.51.100.1' }); await d.ask('viewer1', { ip: '198.51.100.2' }); await flush(5);
    assert.equal(d.spawn.jobs.length, 1, 'one command runs'); const first = d.spawn.jobs[0]; await first.written; assert.equal(JSON.parse(first.stdin).name, 'owner1');
    first.exit(0); const second = await d.spawn.until(2); await second.written; assert.equal(JSON.parse(second.stdin).name, 'viewer1'); assert.equal(first.ended, true); second.exit(0); await d.reset.idle();
  });
  test(`FGT-T4 s4b ${way}: a failed send does not start the 20 minutes; failed sends have a cap of 6 an hour for the desk`, async (t) => { // S4
    const d = await resetDesk(t, { signInOn: on }); let n = 0;
    for (let i = 0; i < 6; i++) { const { job } = await d.send('owner1', { ip: `198.51.100.${++n}`, exit: 1 }); assert.ok(job, `failed send ${i + 1} started a command: the name is not held`); }
    assert.equal(d.spawn.jobs.length, 6); await d.asked('owner1', { ip: `198.51.100.${++n}` }); assert.equal(d.spawn.jobs.length, 6, 'the 7th send of an hour is not tried');
    assert.ok(d.rows().some((r) => r.action === 'refused' && r.reason === 'limit_failed'), 'the row says limit_failed'); assert.equal(d.liveLinks(), 0);
    d.tick(61 * MIN); const ok = await d.send('owner1', { ip: `198.51.100.${++n}` }); assert.equal(JSON.parse(ok.job.stdin).name, 'owner1', 'open again after an hour');
  });
  test(`FGT-T4 s4c ${way}: the owner sees the last failed send on the row of the public address`, async (t) => {
    const def = (await import('../src/modules/public/index.mjs')).default; const d = await resetDesk(t, { signInOn: on }); const c = { ...d.config, public: { ...d.config.public, port: 4990 } };
    const look = async (config = c) => (await def.start({ config, fresh: false, dbFile: d.files.db, site: { timeZone: 'UTC' } })).status();
    assert.equal((await look()).ok, true); await d.send('owner1', { ip: '198.51.100.1' }); assert.equal((await look()).ok, true, 'a sent link is no fault');
    d.tick(21 * MIN); await d.send('owner1', { ip: '198.51.100.2', exit: 1 }); const at = new Date(d.clock.t).toISOString(); const s = await look(); assert.equal(s.ok, false);
    assert.match(s.why, new RegExp(`^the last reset link could not be sent, .*${at.slice(11, 16)}$`)); assert.ok(!JSON.stringify(s).includes('owner1'), 'no name on the row');
    await d.asked('zz nobody', { ip: '198.51.100.3' }); assert.equal((await look()).ok, false, 'an unknown name changes nothing');
    assert.equal((await look({ ...c, public: { port: 4990 } })).ok, true, 'no reset block, no line'); d.tick(MIN); await d.send('owner1', { ip: '198.51.100.4' }); assert.equal((await look()).ok, true, 'a send that worked clears it');
  });
  test(`FGT-T4 s5 ${way}: after a use the changed note is sent; a failed note leaves the reset done`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const { token } = await d.send('owner1'); d.tick(3 * MIN);
    const r = await d.use(token); assert.equal(r.status, 200);
    const note = await d.spawn.until(2); await note.written; assert.equal(note.stdin, `${JSON.stringify({ v: 1, kind: 'changed', name: 'owner1', at: new Date(T0 + 3 * MIN).toISOString() })}\n`);
    assert.deepEqual(note.argv, []); assert.ok(!note.stdin.includes(token) && !note.stdin.includes(NEW_PASS));
    note.exit(1); await d.reset.idle(); assert.deepEqual(reasonOf(d), ['note_failed']);
    assert.equal(d.rows().filter((x) => x.action === 'used').length, 1, 'the use stays a use'); assert.equal(d.liveLinks('owner1'), 0);
    assert.equal(d.passcodes.check('owner1', NEW_PASS), true); assert.equal(d.passcodes.check('owner1', PASS('owner1')), false);
  });
}

test('FGT-T4 s6 the real spawn: a command in a folder with a space and a semicolon in its name gets the line on stdin', async (t) => {
  const { mkdtempSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { rmSync } = await import('node:fs');
  const base = mkdtempSync(join(tmpdir(), 'fgt-real-')); t.after(() => rmSync(base, { recursive: true, force: true }));
  const folder = join(base, 'a b;c'); mkdirSync(folder); const command = join(folder, 'fake-reset-command.mjs');
  copyFileSync(join(import.meta.dirname, 'fixtures', 'fake-reset-command.mjs'), command); chmodSync(command, 0o700);
  const d = await resetDesk(t, { spawn: null, block: { command } }); const r = await d.ask('owner1'); assert.equal(r.status, 200);
  await flush(); await d.reset.idle();
  const file = join(folder, 'stdin.txt'); assert.ok(existsSync(file), 'the command ran and wrote what it read'); const text = readFileSync(file, 'utf8');
  assert.equal(text.split('\n').length, 2, 'one line and a newline'); const line = JSON.parse(text);
  assert.deepEqual([line.v, line.kind, line.name, line.minutes], [1, 'link', 'owner1', 15]); assert.match(line.link, new RegExp(`^${SITE}/login#reset=[A-Za-z0-9_-]{43}$`));
  assert.equal(d.rows().filter((x) => x.action === 'sent').length, 1, 'exit 0 = sent'); assert.equal(d.liveLinks('owner1'), 1);
});
