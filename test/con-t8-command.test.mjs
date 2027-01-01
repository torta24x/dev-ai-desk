// CON-T8 [sev:high] Dev Desk T-0425: `desk connector list | add | test | remove | import` print JSON; `set-secret` does not exist.
// Owner words (lead, 1 Jan 2027, verbatim): "A secret is entered ONLY in the browser, on the Connectors page. Not in the chat, not in a file,
// not by a command: `desk connector set-secret` is dropped."
// §1 list, add, test, remove, import (dry and real) print JSON and exit 0; the passcode comes from the first line of stdin, never an argument
// §2 no passcode on stdin, or a wrong one: exit 1, a JSON refusal, nothing saved
// §3 `set-secret` with any arguments: exit 2, {error:"page_only"} with the page address, and not one request reaches the desk (a counting fake desk)
// §4 a secret in the JSON of `add`: refused by the desk (secret_here), exit 1, the value is not printed
// Red first: the command answers "unknown command" (no `connector` case in src/cli.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startConnectorDesk, PASS, marker } from './fixtures/connectors-desk.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const cli = (env, args, input = '') => new Promise((ok) => { const c = spawn(process.execPath, ['--no-warnings', join(ROOT, 'src/cli.mjs'), ...args], { env: { PATH: process.env.PATH, HOME: env.HOME ?? '/nonexistent-home', ...env } });
  let out = ''; c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d)); c.on('exit', (status) => { let json = null; try { json = JSON.parse(out); } catch { /* not JSON */ } ok({ status, out, json }); }); c.stdin.end(input); });
const asOwner = (d) => ({ HOME: d.home, DESK_URL: `http://127.0.0.1:${d.L}`, DESK_USER: 'owner1' });

test('CON-T8 §1: list, add, test, remove, import print JSON', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop()); const env = asOwner(d); const pass = `${PASS('owner1')}\n`;
  const l = await cli(env, ['connector', 'list']); assert.equal(l.status, 0, l.out); assert.deepEqual(l.json.connectors, []);
  const a = await cli(env, ['connector', 'add', JSON.stringify({ kind: 'github', name: 'someone', login: 'someone' })], pass); assert.equal(a.status, 0, a.out);
  const id = a.json.connectors[0].id; assert.match(id, /^c_[0-9a-f]{12}$/);
  const w = await cli(env, ['connector', 'test', id]); assert.equal(w.status, 0, w.out); assert.equal(w.json.test.ok, true);
  const file = join(d.home, 'desk-connectors.json'); writeFileSync(file, JSON.stringify({ version: 1, connectors: [{ kind: 'public', name: 'desk', url: 'https://desk.example.com' }] }));
  const dry = await cli(env, ['connector', 'import', file, '--dry-run']); assert.equal(dry.status, 0, dry.out); assert.equal(dry.json.dryRun, true); assert.deepEqual(dry.json.faults, []); assert.equal(dry.json.added.length, 1);
  assert.equal((await d.list()).json.connectors.length, 1, 'a dry run saved nothing');
  const real = await cli(env, ['connector', 'import', file], pass); assert.equal(real.status, 0, real.out); assert.equal(real.json.added.length, 1);
  const again = await cli(env, ['connector', 'import', file], pass); assert.equal(again.json.added.length, 0); assert.equal(again.json.same.length, 1, 'a second run: all "same"');
  assert.ok(!JSON.stringify(real.out).includes(PASS('owner1')), 'the passcode is never printed');
  const r = await cli(env, ['connector', 'remove', id], pass); assert.equal(r.status, 0, r.out); assert.ok(!r.json.connectors.some((c) => c.id === id));
});

test('CON-T8 §2: no passcode, or a wrong one: exit 1 and nothing saved', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop()); const env = asOwner(d); const body = JSON.stringify({ kind: 'github', name: 'someone', login: 'someone' });
  const none = await cli(env, ['connector', 'add', body], ''); assert.equal(none.status, 1, none.out); assert.ok(none.json?.error);
  const wrong = await cli(env, ['connector', 'add', body], 'not the made up words\n'); assert.equal(wrong.status, 1, wrong.out); assert.equal(wrong.json.error, 'bad_passcode');
  assert.equal(d.connectorFile(), null);
  const viaArg = await cli(env, ['connector', 'add', body, PASS('owner1')], ''); assert.equal(viaArg.status, 1, 'a passcode as an argument is not taken'); assert.equal(d.connectorFile(), null);
  const viaEnv = await cli({ ...env, DESK_PASSCODE: PASS('owner1'), PASSCODE: PASS('owner1') }, ['connector', 'add', body], ''); assert.equal(viaEnv.status, 1, 'a passcode in the environment is not taken'); assert.equal(d.connectorFile(), null);
});

test('CON-T8 §3: set-secret exits 2 with the page address and sends no request', async (t) => {
  let calls = 0; const fake = createServer((q, r) => { calls++; r.end('{}'); }); await new Promise((ok) => fake.listen(0, '127.0.0.1', ok)); t.after(() => fake.close());
  const env = { DESK_URL: `http://127.0.0.1:${fake.address().port}`, DESK_USER: 'owner1' }; const m = marker();
  for (const args of [['connector', 'set-secret'], ['connector', 'set-secret', 'c_000000000001', 'token', m], ['connector', 'set-secret', '--value', m, 'x']]) {
    const r = await cli(env, args, `${m}\n`); assert.equal(r.status, 2, `${args.join(' ')}: ${r.out}`);
    assert.equal(r.json.error, 'page_only'); assert.ok(r.json.message.includes(`${env.DESK_URL}/settings/connectors`), r.json.message); assert.ok(!r.out.includes(m), 'the value is not echoed');
  }
  assert.equal(calls, 0, 'not one request left the command');
});

test('CON-T8 §4: a secret in the JSON of add is refused and is not printed', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop()); const m = marker();
  const r = await cli(asOwner(d), ['connector', 'add', JSON.stringify({ kind: 'github', name: 'someone', login: 'someone', token: m })], `${PASS('owner1')}\n`);
  assert.equal(r.status, 1, r.out); assert.equal(r.json.error, 'secret_here'); assert.ok(!r.out.includes(m)); assert.equal(d.connectorFile(), null);
});
