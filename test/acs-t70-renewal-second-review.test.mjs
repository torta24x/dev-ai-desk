// ACS-T70 [sev:critical] Dev Desk T-0431 part B: the points of the second security review of the renewal of a saved sign-in.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// §1 a program that ended with no proof of a normal exit, and left the pair as it was, may have used it up: every door says sign in again. A normal exit is an ordinary "unchanged", also for another opener and after a new start of the desk.
// §2 a kept copy of used-up tokens is refused, and keeps the word "used up" when it is put back all the same. §3 the word and a stop belong to the tokens: other tokens in the slot, and they no longer count.
// §4 another account in the copy: the saved pair may be used up too. §5 the page: no file for the notices, numbers are checked before they are saved; the file of the config is refused inside the folders of the sign-ins, as a link, and as anything but a file.
// §6 on without a program: the row of the module says so. §7 .current is written only when the name changes.
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, linkSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import claude from '../src/modules/claude/index.mjs';
import { cred, json, tokenIn } from './helpers/accounts-two-box.mjs';
import { ANTHROPIC, FAKE, HOUR, MIN, desk, hanging, need, renewBox, started, until } from './helpers/renew-box.mjs';
import { openModules } from './mod-kit.mjs';
import { command, sessions, system, world } from './fixtures/mod-claude-box.mjs';

const use = (acc, n) => acc.useVerified(n).then((r) => (r.verified ? 'live' : 'live, not confirmed'), (x) => x.code);
const killed = async (e) => { for (const p of e.programs()) process.kill(p, 'SIGKILL'); await e.noProgram(); };
const settle = async (acc) => (await acc.settleRenewals({ wait: 30_000 }))[0]?.code;
const run = async (e, acc, mode) => { e.plan(mode); const r = await acc.startRenewal('b'); assert.ok(started(r), `${mode}: ${r.code}`); return settle(acc); };
const row = (acc, n = 'b') => acc.list().find((r) => r.name === n).renew;

test('ACS-T70 §1 ended from outside: used up, by the opener that started it and by another one', async (t) => {
  for (const other of [false, true]) { const e = await renewBox(t), acc = e.renewer(); e.save('b', 'tok-b-slot', { expiresAt: Date.now() - HOUR }); await hanging(e, acc); await killed(e); assert.equal(await settle(other ? e.renewer() : acc), 'unchanged'); assert.equal(e.renewMeta('b').maybeUsed, true, String(other)); assert.equal(await use(acc, 'b'), 'used_up'); assert.equal((await acc.probeSlot('b')).code, 'used_up'); assert.equal(e.current(), 'a'); }
});
test('ACS-T70 §1 the desk and the program are both gone (a stop of the machine): used up', async (t) => {
  const e = await renewBox(t); e.plan('hang'); const d = desk(t, e, `tell({ start: await acc.startRenewal('b') }); setInterval(() => {}, 1e6); await new Promise(() => {});`); await d.saw('start'); await until('it ran', () => e.seen() !== null); d.child.kill('SIGKILL'); await d.end; await killed(e);
  const acc = e.renewer(); assert.equal(await settle(acc), 'unchanged'); assert.equal(e.renewMeta('b').maybeUsed, true); assert.equal(await use(acc, 'b'), 'used_up');
});
test('ACS-T70 §1 a normal exit is told apart, also by another opener and after a kill of the desk', async (t) => {
  const e = await renewBox(t), acc = e.renewer(); assert.equal(await run(e, acc, 'refuse'), 'unchanged'); assert.equal(e.renewMeta('b').maybeUsed, undefined); assert.equal(await use(acc, 'b'), 'live');
  const f = await renewBox(t); f.plan('refuse'); const d = desk(t, f, `tell({ start: await acc.startRenewal('b') }); while (acc.renewals()[0]?.pids.length) await new Promise((r) => setTimeout(r, 20)); await new Promise((r) => setTimeout(r, 200)); tell({ over: 1 }); setInterval(() => {}, 1e6); await new Promise(() => {});`); await d.saw('over'); d.child.kill('SIGKILL'); await d.end;
  const late = f.renewer(); assert.equal(await settle(late), 'unchanged'); assert.equal(f.renewMeta('b').maybeUsed, undefined); assert.equal(await use(late, 'b'), 'live'); assert.deepEqual(f.rfiles(), []);
});

test('ACS-T70 §2 a kept copy after a renewal that broke off', async (t) => {
  const e = await renewBox(t), acc = e.renewer(), h = acc.byHand('b'), kept = await h.keep(); await hanging(e, acc); await killed(e); await settle(acc);
  await assert.rejects(h.restore(kept), { code: 'used_up' }); assert.equal(e.renewMeta('b').maybeUsed, true); assert.equal(await h.restore(kept, { usedUp: true }), true); assert.equal(e.renewMeta('b').maybeUsed, true); assert.equal(await use(acc, 'b'), 'used_up');
  const f = await renewBox(t), g = f.renewer(), k = g.byHand('b'), old = await k.keep(); f.clock.t += MIN; assert.equal(await run(f, g, 'ok'), 'renewed'); await k.restore(old, { usedUp: true }); assert.equal(tokenIn(f.slot('b')), 'tok-b-slot'); assert.equal(await use(g, 'b'), 'used_up', 'renewed away');
  const i = await renewBox(t), j = i.renewer(), l = j.byHand('b'), good = await l.keep(); i.save('b', 'tok-b-other'); await l.restore(good); assert.equal(await use(j, 'b'), 'live', 'a copy that nothing used');
});

test('ACS-T70 §3 other tokens in the slot: the word and the stop no longer count', async (t) => {
  const e = await renewBox(t), acc = e.renewer(); e.plan('refuse'); for (const m of [0, 16, 31]) { e.clock.t += m * MIN; await run(e, acc, 'refuse'); } assert.equal(row(acc).state, 'stopped'); writeFileSync(e.slot('b'), cred('tok-b-fresh'), { mode: 0o600 }); // cc-account save: the slot alone
  assert.equal(row(acc).state, 'ready'); e.clock.t += MIN; assert.ok(started(await acc.startRenewal('b'))); await settle(acc);
  const f = await renewBox(t), g = f.renewer(); await hanging(f, g); await killed(f); await settle(g); assert.equal(await use(g, 'b'), 'used_up'); writeFileSync(f.slot('b'), cred('tok-b-fresh'), { mode: 0o600 }); assert.equal((await g.probeSlot('b')).verified, true); assert.equal(await use(g, 'b'), 'live'); await g.useVerified('a'); assert.equal(f.renewMeta('b').maybeUsed, undefined);
});

test('ACS-T70 §4 the copy came back as another account: used up, in the same write as the stop', async (t) => {
  const e = await renewBox(t), acc = e.renewer(); assert.equal(await run(e, acc, 'other'), 'other_account'); const m = e.renewMeta('b'); assert.equal(m.stopped, 'other_account'); assert.equal(m.maybeUsed, true); assert.equal(await use(acc, 'b'), 'used_up'); assert.equal(e.current(), 'a');
});

async function box(t, renew = {}) {
  const e = await renewBox(t), base = world(); for (const f of readdirSync(e.slots)) copyFileSync(join(e.slots, f), join(base.site.accountsDir, f)); copyFileSync(e.live, base.site.credentialsFile); const ago = new Date(Date.now() - 7_200_000); utimesSync(join(base.site.accountsDir, '.current'), ago, ago);
  base.config = { loginCommand: command(base.root), accounts: { only: ['a', 'b'], renew: { command: [process.execPath, FAKE, '--plan', e.planFile], ...renew } } }; const real = globalThis.fetch; globalThis.fetch = (u, o) => real(String(u).startsWith(ANTHROPIC) ? e.profile.url : u, o); t.after(() => { globalThis.fetch = real; });
  const m = openModules({ defs: [sessions({}), system({}), claude], base, want: { sessions: true, system: true, claude: true } }); t.after(() => m.stopAll()); return { e, base, m, status: () => m.list().find((x) => x.kind === 'claude').status };
}
test('ACS-T70 §5 the page: no file, and a number that is wrong is not saved', async (t) => {
  const { m } = await box(t); await m.startAll(); assert.equal(claude.fields.some((f) => /notice/i.test(f.key + f.configKey)), false); assert.deepEqual(await m.connect('claude', { values: { renewNotice: '/x' } }), { ok: false, code: 'bad_request', reason: 'values: no such field' });
  for (const [values, words] of [[{ renewHours: 0 }, 'Hours between two renewals: must be a number over 0'], [{ renewHours: '-2' }, 'Hours between two renewals: must be a number over 0'], [{ renewWarnDays: -1 }, 'Days to warn before a sign-in ends: must be a number, 0 or more']]) { assert.deepEqual(await m.connect('claude', { values }), { ok: false, code: 'bad_request', reason: words }); assert.equal(m.state('claude'), 'on'); }
  assert.equal((await m.connect('claude', { values: { renewHours: 6 } })).ok, true); assert.equal(m.list().find((x) => x.kind === 'claude').fields.find((f) => f.key === 'renewHours').value, 6);
});
test('ACS-T70 §5 the file for the notices, from the config: refused where a line would hurt, and the module goes on', async (t) => {
  const places = { 'the live sign-in': (b) => b.site.credentialsFile, 'a saved one': (b) => join(b.site.accountsDir, 'b.json'), 'a new name in the accounts folder': (b) => join(b.site.accountsDir, 'x.md'), 'a link': (b) => { const l = join(b.root, 'l.md'); writeFileSync(join(b.root, 'to.md'), ''); symlinkSync(join(b.root, 'to.md'), l); return l; }, 'a folder that links to the accounts': (b) => { symlinkSync(b.site.accountsDir, join(b.root, 'lf')); return join(b.root, 'lf', 'x.md'); },
    'a folder': (b) => { mkdirSync(join(b.root, 'd')); return join(b.root, 'd'); }, 'a second name of a saved one': (b) => { linkSync(join(b.site.accountsDir, 'b.json'), join(b.root, 'h.md')); return join(b.root, 'h.md'); } };
  for (const [what, of] of Object.entries(places)) { const b = await box(t, { enabled: true }); b.base.config.accounts.renew.noticeFile = of(b.base); await b.m.startAll(); assert.equal(b.m.state('claude'), 'on', what); assert.equal(b.status().ok, false, what); assert.match(b.status().why, /accounts\.renew\.noticeFile/, what); assert.ok(json(b.base.site.credentialsFile)); await b.m.stopAll(); }
  const { openNotice } = await import('../src/accounts-renew.mjs'), b = await box(t), good = join(b.base.root, 'notes.md'), dirs = [b.base.site.accountsDir, b.base.site.claudeDir]; const n = openNotice({ file: good, home: b.base.home, dirs }); assert.equal(n.bad, null); n.write('one'); n.write('two'); assert.equal(readFileSync(good, 'utf8'), 'one\ntwo\n'); assert.equal(statSync(good).mode & 0o777, 0o600);
  const late = join(b.base.root, 'late.md'), w = openNotice({ file: late, home: b.base.home, dirs }); symlinkSync(b.base.site.credentialsFile, late); const was = readFileSync(b.base.site.credentialsFile, 'utf8'); assert.throws(() => w.write('x')); assert.equal(readFileSync(b.base.site.credentialsFile, 'utf8'), was, 'looked at again at each line');
});

test('ACS-T70 §6 on without a program: the row says it', async (t) => {
  const b = await box(t); delete b.base.config.accounts.renew; await b.m.startAll(); assert.deepEqual(b.status(), { ok: true }); assert.equal((await b.m.connect('claude', { values: { renew: true } })).ok, true); const s = b.status(); assert.equal(s.ok, false); assert.match(s.why, /accounts\.renew\.command/); assert.ok(s.fix); assert.equal((await b.m.connect('claude', { values: { renew: false } })).ok, true); assert.deepEqual(b.status(), { ok: true });
});

test('ACS-T70 §7 .current is written only when the name changes', async (t) => {
  const e = await renewBox(t), at = () => statSync(join(e.slots, '.current')).mtimeMs, was = at(); await e.press('a', 'a/a/again', { useNow: true }); assert.equal(at(), was, 'sign in again on the live one'); await e.acc.use('a'); assert.equal(at(), was); await e.acc.markLive('a'); assert.equal(at(), was); await e.acc.use('b'); assert.notEqual(at(), was); assert.equal(e.current(), 'b'); assert.ok(existsSync(e.slot('b'))); assert.ok(need('renewOf'));
});
