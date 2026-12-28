// HND-T82 [sev:critical] Dev Desk T-0247: the desk itself during a handover: it types no prompt into a session, and it starts when the accounts folder cannot be read.
// Owner words (2026-12-24, verbatim): "this may happen multiple times on and off between accounts, so to be able to manage that well"
// HND-T82 s1 while the hold is there no key goes to a pane; the prompt stays queued, says why, and its time does not run out. After it, it is sent once.
// HND-T82 s2 a hold that comes between the look and the typing still stops it. s3 the real desk asks the HOLD file, also with the Handover tab off.
// HND-T82 s4 the page shows why. s5 an accounts folder that cannot be read: the desk starts, says so in its log and on the page, and goes on by itself once it is right.
// HND-T82 s6 the new orders of a run reach the engine, after the passcode only; what an abort started again, and the line for what is not open, reach the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openPasscodes } from '../src/auth.mjs';
import { handoverRoute } from '../src/handover-api.mjs';
import { openPrompts } from '../src/prompts.mjs';
import { mountPrompt } from '../public/prompt.js';
import { openStore } from '../src/store.mjs';
import { makeDocument } from './fake-dom.mjs';
import { fakeExec, SCREENS } from './fixtures/fake-pane.mjs';
import { PROMPT_DEFAULTS } from './fixtures/prompt-desk.mjs';
import { desk, PASS } from './hnd-desk-box.mjs';
import { until } from './hnd-engine-box.mjs';

const RUN = 'H-20261224-230000-abcd', MIN = 60_000, HELD = /account handover/i;
function sender(t, { exec = fakeExec({ 'desk-pane-1': SCREENS.idle }), takesKeys = null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'desk-hnd82-')), file = join(dir, 'desk.sqlite'), config = { users: ['owner'], owners: ['owner'], agents: [], maxBuilding: 8, similarAt: 0.5, models: {}, prompt: PROMPT_DEFAULTS };
  const store = openStore(file, config), passcodes = openPasscodes(join(dir, 'passcodes.json')); passcodes.set('owner', PASS); const w = { run: null, at: Date.UTC(2026, 11, 25, 9), exec };
  const p = openPrompts({ file, config, store, exec, passcodes, takesKeys: takesKeys && (() => takesKeys(w)), now: () => w.at, held: () => w.run }); t.after(() => { p.close(); store.close(); });
  const ask = async (method, path, body = null) => (await p.route({ method, path, who: 'owner', publicMode: false, body })).body;
  return Object.assign(w, { deliver: p.deliver, send: () => ask('POST', '/api/prompts', { target: 'manager', text: 'made-up words', passcode: PASS }), message: async () => (await ask('GET', '/api/prompts/P-0001')).messages[0] });
}

test('HND-T82 s1 the prompt waits for the end of the handover, however long, and is then sent once', async (t) => {
  const w = sender(t); await w.send(); w.run = RUN;
  for (let i = 0; i < 4; i++) { w.at += 50 * MIN; await w.deliver(); } // far over queueMinutes
  assert.equal(w.exec.calls.length, 0, 'not one look or key'); const m = await w.message(); assert.equal(m.state, 'queued'); assert.match(m.why, HELD); assert.match(m.why, /sent when/i);
  w.run = 'unknown'; await w.deliver(); assert.equal(w.exec.calls.length, 0, 'a hold that names no run holds too');
  w.run = null; w.at += 5000; await w.deliver(); assert.equal(w.exec.sent().length, 2, 'one line and Enter'); const after = await w.message(); assert.equal(after.state, 'delivered'); assert.ok(!('why' in after));
  await w.deliver(); assert.equal(w.exec.sent().length, 2);
});
test('HND-T82 s1 after the handover the usual time counts again', async (t) => {
  const exec = fakeExec({ 'desk-pane-1': SCREENS.busy }), w = sender(t, { exec }); await w.send(); w.run = RUN; w.at += 200 * MIN; await w.deliver(); w.run = null;
  w.at += 59 * MIN; await w.deliver(); assert.equal((await w.message()).state, 'queued'); w.at += 2 * MIN; await w.deliver(); assert.equal((await w.message()).state, 'failed');
});
test('HND-T82 s2 the hold is asked again right before the first key', async (t) => {
  const w = sender(t, { takesKeys: (x) => { x.run = RUN; return true; } }); await w.send(); await w.deliver(); assert.equal(w.exec.sent().length, 0); assert.equal((await w.message()).state, 'queued');
});

const PANE = 'one', typed = (d) => d.box.calls().filter((c) => c.cmd === 'tmux' && c.args[0] === 'send-keys');
test('HND-T82 s3 the real desk: no key while the HOLD file is there, with the Handover tab off', async (t) => {
  const d = await desk(t, false, { more: { rest: { prompt: { enabled: true, deliverMs: 200, targets: { manager: PANE }, inputLine: PROMPT_DEFAULTS.inputLine } } } }); d.hold(`${RUN}\n`);
  const [, post] = d.doors[0]; const r = await post('/api/prompts', { target: 'manager', text: 'made-up words', passcode: PASS }); assert.equal(r.status, 201, JSON.stringify(r));
  await new Promise((ok) => setTimeout(ok, 1500)); assert.equal(typed(d).length, 0); const m = (await d.get('/api/prompts/P-0001')).messages[0]; assert.equal(m.state, 'queued'); assert.match(m.why, HELD);
  const looks = () => d.box.calls().filter((c) => c.cmd === 'tmux' && c.args[0] === 'capture-pane').length; const before = looks(); d.free(); await until('the sender looks at the pane again', async () => looks() > before, 10_000);
});

test('HND-T82 s4 the page says why a prompt waits', async () => {
  const document = makeDocument(), root = document.createElement('main'), tab = document.createElement('button'), why = 'An account handover is open.'; document.body.append(root, tab);
  const thread = { id: 'P-0001', target: 'manager', title: 'made-up', messages: [{ n: 1, at: '2026-12-25T09:00:00.000Z', who: 'owner', role: 'owner', text: 'made-up', state: 'queued', why }] };
  const page = mountPrompt({ document, root, tab, count: null, schedule: () => () => {}, api: async (m, path) => (path === '/api/prompts' ? { on: true, targets: ['manager'], limits: {}, threads: [thread] } : thread) }); await page.ready; await page.show();
  root.querySelectorAll('button').find((b) => b.dataset.thread === 'P-0001').click(); await new Promise((ok) => setTimeout(ok, 20)); assert.ok(root.textContent.includes(why), root.textContent);
});

test('HND-T82 s5 the accounts folder cannot be read: the desk starts, says so, and goes on once it is right', async (t) => {
  let slots; const d = await desk(t, true, { before: (box) => { slots = join(box.home, '.claude-accounts'); renameSync(slots, `${slots}.away`); writeFileSync(slots, 'no folder'); } });
  assert.match(d.said(), /accounts folder cannot be read/i); assert.ok(d.said().includes(slots));
  for (const get of [d.get, d.getOut]) for (const path of ['/api/accounts', '/api/accounts/live']) { const r = await get(path); assert.deepEqual([r.status, r.error], [409, 'accounts_unreadable'], path); assert.match(r.message, /accounts folder/); assert.match(r.reason, /open this page again/i); }
  assert.equal((await d.get('/api/board')).status, 200, 'the rest works');
  renameSync(slots, `${slots}.wrong`); renameSync(`${slots}.away`, slots); const r = await d.get('/api/accounts'); assert.equal(r.status, 200, 'no restart is needed');
});

test('HND-T82 s6 accept all and close reach the engine, and the page learns what is not open', async () => {
  const did = [], run = { id: RUN, kind: 'real', state: 'ABORTED', closedAt: null }, options = { startedAgain: ['crane'], notBack: [{ name: 'quay', lines: ['tmux attach -t =quay', 'claude --resume made-up'], unsure: false, secret: 'x' }], endLive: { slot: 'harbour', verified: true, code: null, secret: 'x' }, names: { 'before-desk-1': 'a*** at orchard.example', bad: { x: 1 }, worse: ['some.person', 'example.org'].join('@') } };
  const handover = { history: () => [run], view: () => ({ run, cli: '/made/up/node /made/up/bin/handover.mjs', options }), card: () => null, choices: async () => null, acceptAll: async (id, by) => { did.push(['acceptAll', id, by]); return run; }, close: async (id, by) => { did.push(['close', id, by]); return run; } };
  const door = { pass: (who, code) => { if (code !== PASS) throw Object.assign(new Error('no'), { code: 'bad_passcode' }); } };
  const ask = (method, path, body) => handoverRoute({ method, path, who: 'owner', isOwner: true, headers: {}, sameOrigin: () => true, handover, door, readBody: async () => body });
  for (const word of ['accept-all', 'close']) await assert.rejects(ask('POST', `/api/handover/${RUN}/${word}`, { passcode: 'wrong' })); assert.deepEqual(did, []);
  for (const word of ['accept-all', 'close']) assert.equal((await ask('POST', `/api/handover/${RUN}/${word}`, { passcode: PASS })).status, 202);
  assert.deepEqual(did, [['acceptAll', RUN, { by: 'owner', door: 'page' }], ['close', RUN, { by: 'owner', door: 'page' }]]);
  const { last } = (await ask('GET', '/api/handover')).body; assert.deepEqual(last.options.startedAgain, ['crane']); assert.deepEqual(last.options.notBack, [{ name: 'quay', lines: ['tmux attach -t =quay', 'claude --resume made-up'], unsure: false }]); assert.deepEqual(last.options.endLive, { slot: 'harbour', verified: true, code: null }); assert.deepEqual(last.options.names, { 'before-desk-1': 'a*** at orchard.example', worse: '[hidden]' }); assert.equal(last.cli, '/made/up/node /made/up/bin/handover.mjs');
});
