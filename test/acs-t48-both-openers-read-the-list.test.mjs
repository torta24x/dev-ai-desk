// ACS-T48 [sev:high] Dev Desk T-0334: the desk and the handover process both read accounts.only from the config.
// Owner words (2026-12-29, verbatim): "we would rather have just 2 accounts switching back and forth rather than creating new accounts every single time."
// §1 the desk as it is started: two rows on the local and on the public listener. §2 a bad list stops the start before a folder or a listener.
// §3 the handover process shows the listed names. §4 a list that is made bad while a run is open: only a new start is refused; the run can be read, done and closed.
import { guardEnv } from './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openPasscodes } from '../src/auth.mjs';
import { answers, configure, freePort, madeUpHome, start } from './helpers/desk-two.mjs';
import { ASK, cliBox } from './hnd-engine-box.mjs';

const NAMES = ['a', 'b', 'old', 'before-desk-x']; const CODE = 'made up words for this desk';

test('ACS-T48 §1 the desk as a process: exactly the two names, on both listeners; the hidden door is shut', async (t) => {
  const h = madeUpHome(t, NAMES); const port = await freePort(); await configure(h, { accounts: { only: ['a', 'b'] }, public: { port, host: '127.0.0.1' } }); openPasscodes(join(h.deskHome, 'passcodes.json')).set('owner1', CODE);
  const d = start(t, h); const here = `http://127.0.0.1:${h.port}`, out = `http://127.0.0.1:${port}`; const me = { 'x-desk-user': 'owner1', 'content-type': 'application/json' }; await answers(d, `${here}/api/board`, me); await answers(d, `${out}/login`);
  const names = async (base, headers) => { const r = await fetch(`${base}/api/accounts`, { headers }); assert.equal(r.status, 200, d.said.slice(-300)); return (await r.json()).map((x) => x.name); };
  assert.deepEqual(await names(here, me), ['a', 'b']); const use = await fetch(`${here}/api/accounts/old/use`, { method: 'POST', headers: me, body: '{}' }); assert.deepEqual([use.status, (await use.json()).error], [409, 'not_listed']);
  const cookie = (await fetch(`${out}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: 'owner1', passcode: CODE }) })).headers.get('set-cookie').split(';')[0]; assert.deepEqual(await names(out, { cookie }), ['a', 'b']);
  assert.deepEqual(readdirSync(h.slots).filter((f) => f.endsWith('.json')).sort(), ['a.json', 'b.json', 'before-desk-x.json', 'old.json']);
});

test('ACS-T48 §2 a bad list stops the start: the words name the key, no board is made, nobody listens', async (t) => {
  const h = madeUpHome(t, NAMES); for (const only of [[], ['a', 'a'], 'a']) {
    await configure(h, { accounts: { only } }); const d = start(t, h); const over = await Promise.race([d.end, new Promise((r) => setTimeout(r, 30_000, null).unref())]); d.child.kill('SIGKILL');
    assert.notEqual(over, null, `the desk started: ${d.said.slice(-200)}`); assert.notEqual(over.status, 0); assert.match(d.said, /config key accounts\.only must /); assert.deepEqual(readdirSync(h.deskHome), ['config.json'], JSON.stringify(only));
  }
});

// The shell of a handover over a made-up home: programs are stand-ins, nobody is signed in.
function shell(t) {
  const b = cliBox(t); Object.assign(b.env, guardEnv({ ...b.env, TMPDIR: b.top })); rmSync(join(b.home, '.claude', '.credentials.json')); for (const [f, text] of [['old.json', readFileSync(join(b.slots, 'beta.json'))], ['old.meta', '{"ids":["u:made-up"]}']]) writeFileSync(join(b.slots, f), text);
  const file = join(b.deskHome, 'config.json'), plain = JSON.parse(readFileSync(file, 'utf8')); return { ...b, only: (accounts) => writeFileSync(file, JSON.stringify({ ...plain, ...(accounts === undefined ? {} : { accounts }) })) };
}
const open = async (t, b) => { const x = await (await import('../src/handover-run.mjs')).openFromEnv({ env: b.env, onLine: () => {} }); t.after(() => { try { x.end(); } catch { /* ended by the test */ } }); return x; };
test('ACS-T48 §3 the handover process offers the listed names; with no list all', async (t) => {
  const b = shell(t); b.only({ only: ['alpha', 'beta'] }); assert.deepEqual((await (await open(t, b)).choices()).slots, ['alpha', 'beta']); b.only(undefined); assert.deepEqual((await (await open(t, b)).choices()).slots, ['alpha', 'beta', 'old']);
});

test('ACS-T48 §4 a list made bad while a run is open: a new start is refused, the open run is read, done and closed', async (t) => {
  const b = shell(t); b.only({ only: ['alpha', 'beta'] }); const first = await open(t, b); const run = first.begin(ASK); first.end();
  b.only({ only: [] }); const x = await open(t, b); assert.equal(x.view(run.id).run.id, run.id); assert.equal(x.history().length, 1); assert.throws(() => x.begin(ASK), (e) => e.code === 'bad_config' && /accounts\.only/.test(e.message)); assert.equal(x.history().length, 1, 'no second run');
  assert.deepEqual((await x.choices()).slots, ['alpha', 'beta', 'old'], 'with a bad list no name is hidden'); const v = await x.run(run.id); assert.notEqual(v.run.closedAt, null); assert.equal(v.checks.some((c) => c.code === 'no_account'), false, 'the accounts are open, not a null store');
  for (const f of ['continue', 'abort', 'backOut', 'back', 'close']) assert.equal(await Promise.resolve().then(() => x[f](null, { by: 'owner1', door: 'cli' })).then(() => null, (e) => e.code) === 'bad_config', false, f);
  const said = await b.cli('start', '--from', 'alpha', '--to', 'beta', '--flow-after', 'advanced3', '--dry-run'); assert.notEqual(said.code, 0); assert.match(said.out + said.err, /accounts\.only/); assert.equal((await b.cli('status')).code, 0);
});
