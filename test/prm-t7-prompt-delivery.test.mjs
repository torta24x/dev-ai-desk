// PRM-T7 [sev:critical] Dev Desk T-0128: delivery: the owner's text never reaches tmux; one fixed line, draft-safe, pull fallback.
// Owner words (2026-12-13, verbatim): "deploy dev dash onto public URL ... We should be able to give prompt for this particular window from there."
// §1 a send stores the message, files a ticket (receivedVia "desk page", ownerWords = text) and audits "sent".
// §2 idle pane: two captures, then exactly one send-keys -l with the fixed line and one Enter; the owner text is in no exec argument.
// §3 busy, asking, draft and no-input-line screens: nothing typed, message stays queued, no audit row; echo-then-empty is idle; a second capture that is busy stops it.
// §4 one nudge per deliver(), oldest thread first; an empty queue costs zero exec calls; overlapping calls do not double-type.
// §5 a missing pane stays queued, then fails after queueMinutes ("pane_not_ready"); an agent's GET marks queued delivered ("read").
// §6 openPrompts refuses a bad target value or inputLine at open; paneState and typeLine in src/sessions.mjs.
// §7 no console call gets text, title or body.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../src/store.mjs';
import { promptDesk, loadPrompts, PROMPT_DEFAULTS, USERS } from './fixtures/prompt-desk.mjs';
import { fakeExec, SCREENS } from './fixtures/fake-pane.mjs';

let S = null;
try { S = await import('../src/sessions.mjs'); } catch { /* red until W1 */ }
const sess = () => { assert.ok(S, 'src/sessions.mjs loads'); assert.equal(typeof S.paneState, 'function', 'paneState exported'); assert.equal(typeof S.typeLine, 'function', 'typeLine exported'); return S; };
const PANE = 'desk-pane-1', PANE2 = 'desk-pane-2';
const lineFor = (id) => `Desk prompt ${id}: run "desk prompt ${id}", answer with "desk reply ${id}"`;
const NASTY = '!rm -rf x\n/exit #note';
const post = (me, text = NASTY, target = 'manager') => me('POST', '/api/prompts', { target, text });
const clock = () => { const c = { t: Date.UTC(2026, 11, 13, 9, 0, 0) }; c.now = () => c.t; c.adv = (ms) => { c.t += ms; }; return c; };
const states = async (me, id = 'P-0001') => (await me('GET', `/api/prompts/${id}`)).json.messages.map((m) => m.state);

test('PRM-T7 §1 a send stores the message queued, files a ticket from the owner words (receivedVia "desk page") and audits "sent" with no text', async (t) => {
  const d = await promptDesk(t); const me = await d.as('owner');
  const r = await post(me); assert.equal(r.status, 201);
  assert.equal(r.json.id, 'P-0001'); assert.equal(r.json.target, 'manager'); assert.equal(r.json.title, '!rm -rf x');
  assert.match(r.json.ticket, /^T-\d{4}$/);
  const tk = d.store.get(r.json.ticket); assert.equal(tk.receivedVia, 'desk page'); assert.equal(tk.ownerWords, NASTY); assert.equal(tk.createdBy, 'owner');
  const th = (await me('GET', '/api/prompts/P-0001')).json;
  assert.equal(th.messages.length, 1); assert.deepEqual([th.messages[0].n, th.messages[0].who, th.messages[0].role, th.messages[0].text, th.messages[0].state], [1, 'owner', 'owner', NASTY, 'queued']);
  const sent = d.audit().filter((a) => a.action === 'sent'); assert.equal(sent.length, 1);
  assert.equal(sent[0].who, 'owner'); assert.equal(sent[0].thread, 'P-0001'); assert.equal(sent[0].chars, NASTY.length); assert.equal(sent[0].delivered, 0);
  assert.ok(!JSON.stringify(d.audit()).includes('rm -rf'));
  assert.equal(d.exec.calls.length, 0, 'sending types nothing; only deliver() does');
});

test('PRM-T7 §1 the thread title is the first non-blank line, trimmed, at most 80 characters; ids count up with four digits', async (t) => {
  const d = await promptDesk(t); const me = await d.as('owner');
  assert.equal((await post(me, '\n\n   Hello world   \nmore')).json.title, 'Hello world');
  assert.equal((await post(me, 'w'.repeat(100))).json.title, 'w'.repeat(80));
  assert.equal((await post(me, 'third')).json.id, 'P-0003');
  const f = await me('POST', '/api/prompts/P-0001/messages', { text: 'more words' });
  assert.deepEqual([f.status, f.json.thread, f.json.n, f.json.role, f.json.state, f.json.who], [201, 'P-0001', 2, 'owner', 'queued', 'owner']);
  assert.equal((await me('GET', '/api/board')).json.tickets.length, 3, 'a follow-up files no ticket');
  assert.ok(d.audit().some((a) => a.action === 'followup' && a.thread === 'P-0001'));
});

test('PRM-T7 §2 an idle pane: two captures, then send-keys -l with the one fixed line and send-keys Enter; the owner text is in no exec argument', async (t) => {
  const d = await promptDesk(t); const me = await d.as('owner'); await post(me);
  await d.prompts.deliver();
  const calls = d.exec.calls;
  const sendIdx = calls.findIndex((c) => c.args[0] === 'send-keys');
  assert.ok(sendIdx >= 2, 'at least two calls (two captures) come before the first send-keys');
  const caps = calls.slice(0, sendIdx).filter((c) => c.args[0] === 'capture-pane');
  assert.ok(caps.length >= 2, `two captures before typing, got ${caps.length}`);
  for (const c of caps) { assert.equal(c.cmd, 'tmux'); assert.ok(['capture-pane', '-p', '-t', PANE].every((a) => c.args.includes(a)), c.args.join(' ')); }
  assert.deepEqual(d.exec.sent().map((c) => [c.cmd, c.args]), [['tmux', ['send-keys', '-t', PANE, '-l', lineFor('P-0001')]], ['tmux', ['send-keys', '-t', PANE, 'Enter']]]);
  assert.ok(!calls.some((c) => c.args.some((a) => /rm -rf|\/exit|#note|!rm/.test(a))), 'no owner text in any argument');
  assert.deepEqual(await states(me), ['delivered']);
  const row = d.audit().find((a) => a.action === 'delivered'); assert.ok(row); assert.equal(row.delivered, 1); assert.equal(row.thread, 'P-0001');
});

test('PRM-T7 §2 nothing but capture-pane and send-keys is ever run: no C-u, no Escape, no kill, respawn or restart', async (t) => {
  const d = await promptDesk(t); const me = await d.as('owner'); await post(me, 'one'); await post(me, 'two');
  await d.prompts.deliver(); await d.prompts.deliver();
  for (const c of d.exec.calls) { assert.equal(c.cmd, 'tmux'); assert.ok(['capture-pane', 'send-keys', 'display-message'].includes(c.args[0]), c.args.join(' ')); }
  assert.ok(!d.exec.calls.some((c) => c.args.some((a) => a === 'C-u' || a === 'Escape' || a === 'C-c')));
});

test('PRM-T7 §3 busy, asking, draft and a screen with no input line: nothing is typed, the message stays queued, no audit row is written', async (t) => {
  for (const name of ['busy', 'asking', 'draft', 'none']) {
    const d = await promptDesk(t, { screens: { [PANE]: SCREENS[name], [PANE2]: SCREENS.idle } }); const me = await d.as('owner'); await post(me, 'wait for me');
    const before = d.audit().length;
    await d.prompts.deliver();
    assert.deepEqual(d.exec.sent(), [], `${name}: no send-keys`); assert.deepEqual(await states(me), ['queued'], name);
    assert.equal(d.audit().length, before, `${name}: no audit row`);
  }
});

test('PRM-T7 §3 an old "> old echo" line above an empty bottom input line is an idle pane', async (t) => {
  const d = await promptDesk(t, { screens: { [PANE]: SCREENS.echoThenEmpty } }); const me = await d.as('owner'); await post(me, 'hello');
  await d.prompts.deliver(); assert.equal(d.exec.sent().length, 2); assert.deepEqual(await states(me), ['delivered']);
});

test('PRM-T7 §3 if the second capture shows the pane busy, nothing is typed and the message stays queued; a later idle pass delivers', async (t) => {
  const d = await promptDesk(t, { screens: { [PANE]: [SCREENS.idle, SCREENS.busy] } }); const me = await d.as('owner'); await post(me, 'hello');
  await d.prompts.deliver(); assert.deepEqual(d.exec.sent(), []); assert.deepEqual(await states(me), ['queued']);
  d.exec.screens[PANE] = SCREENS.idle; await d.prompts.deliver(); assert.equal(d.exec.sent().length, 2); assert.deepEqual(await states(me), ['delivered']);
});

test('PRM-T7 §4 two queued threads get one nudge per deliver(), the oldest first; two messages of one thread share one nudge', async (t) => {
  const d = await promptDesk(t); const me = await d.as('owner');
  await post(me, 'first thread'); await post(me, 'second thread', 'helper');
  await me('POST', '/api/prompts/P-0001/messages', { text: 'first thread again' });
  await d.prompts.deliver();
  assert.equal(d.exec.sent().filter((c) => c.args.includes('-l')).length, 1, 'one nudge');
  assert.deepEqual(d.exec.sent()[0].args, ['send-keys', '-t', PANE, '-l', lineFor('P-0001')]);
  assert.deepEqual(await states(me, 'P-0001'), ['delivered', 'delivered']); assert.deepEqual(await states(me, 'P-0002'), ['queued']);
  await d.prompts.deliver();
  assert.deepEqual(d.exec.sent().filter((c) => c.args.includes('-l')).map((c) => c.args[2]), [PANE, PANE2]);
  assert.deepEqual(await states(me, 'P-0002'), ['delivered']);
});

test('PRM-T7 §4 an empty queue costs zero exec calls, before and after the work is done', async (t) => {
  const d = await promptDesk(t); await d.prompts.deliver(); assert.equal(d.exec.calls.length, 0);
  const me = await d.as('owner'); await post(me, 'x'); await d.prompts.deliver(); const n = d.exec.calls.length; assert.ok(n > 0);
  await d.prompts.deliver(); await d.prompts.deliver(); assert.equal(d.exec.calls.length, n, 'nothing queued: nothing run');
});

test('PRM-T7 §4 a deliver() that starts while the previous one still runs returns at once and types nothing', async (t) => {
  const base = fakeExec({ [PANE]: SCREENS.idle, [PANE2]: SCREENS.idle });
  const slow = async (cmd, args) => { await new Promise((r) => setTimeout(r, 25)); return base(cmd, args); }; slow.calls = base.calls; slow.sent = base.sent;
  const d = await promptDesk(t, { exec: slow }); const me = await d.as('owner'); await post(me, 'one'); await post(me, 'two', 'helper');
  await Promise.all([d.prompts.deliver(), d.prompts.deliver(), d.prompts.deliver()]);
  assert.equal(base.sent().filter((c) => c.args.includes('-l')).length, 1, 'one nudge in all');
});

test('PRM-T7 §5 a missing pane keeps the message queued, then fails it after queueMinutes with audit "failed" reason pane_not_ready', async (t) => {
  const c = clock(); const d = await promptDesk(t, { now: c.now, screens: {} }); const me = await d.as('owner'); await post(me, 'hello');
  await d.prompts.deliver(); assert.deepEqual(await states(me), ['queued']); assert.deepEqual(d.exec.sent(), []);
  c.adv(59 * 60_000); await d.prompts.deliver(); assert.deepEqual(await states(me), ['queued'], 'still inside 60 minutes');
  c.adv(2 * 60_000); await d.prompts.deliver(); assert.deepEqual(await states(me), ['failed']);
  const row = d.audit().find((a) => a.action === 'failed'); assert.ok(row); assert.equal(row.reason, 'pane_not_ready'); assert.equal(row.thread, 'P-0001'); assert.deepEqual(d.exec.sent(), []);
});

test('PRM-T7 §5 queueMinutes comes from config; a busy pane that never frees also fails the message', async (t) => {
  const c = clock(); const d = await promptDesk(t, { now: c.now, prompt: { queueMinutes: 5 }, screens: { [PANE]: SCREENS.busy } }); const me = await d.as('owner'); await post(me, 'hello');
  c.adv(4 * 60_000); await d.prompts.deliver(); assert.deepEqual(await states(me), ['queued']);
  c.adv(2 * 60_000); await d.prompts.deliver(); assert.deepEqual(await states(me), ['failed']);
});

test('PRM-T7 §5 an agent reading the thread on the local listener marks its queued messages delivered with audit "read"; nothing is typed', async (t) => {
  const d = await promptDesk(t); const me = await d.as('owner'); const agent = await d.as('manager'); await post(me, 'read me');
  const got = await agent('GET', '/api/prompts/P-0001'); assert.equal(got.status, 200);
  assert.deepEqual(await states(me), ['delivered']);
  const row = d.audit().find((a) => a.action === 'read'); assert.ok(row); assert.equal(row.who, 'manager'); assert.equal(row.thread, 'P-0001');
  await d.prompts.deliver(); assert.deepEqual(d.exec.calls, [], 'nothing queued any more: zero exec calls');
});

test('PRM-T7 §5 an owner reading a thread does not mark anything delivered', async (t) => {
  const d = await promptDesk(t); const me = await d.as('owner'); await post(me, 'read me'); await me('GET', '/api/prompts/P-0001'); await me('GET', '/api/prompts');
  assert.deepEqual(await states(me), ['queued']);
});

test('PRM-T7 §6 openPrompts throws at open for a target value that is not a safe pane name, and for an inputLine that is not a RegExp source', async () => {
  const { openPrompts } = await loadPrompts();
  const open = (prompt) => { const dir = mkdtempSync(join(tmpdir(), 'desk-prm-')); const config = { users: USERS, owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {}, prompt: { ...PROMPT_DEFAULTS, ...prompt }, access: { enabled: false } };
    const file = join(dir, 'desk.sqlite'); const store = openStore(file, config);
    try { return openPrompts({ file, config, store, exec: fakeExec({}) }); } finally { /* the store closes with the process */ } };
  for (const target of ['bad value', 'a;b', '$(x)', '', '-lead', 'x'.repeat(65), 'a\nb', "q'q", '..é']) assert.throws(() => open({ targets: { manager: target } }), JSON.stringify(target));
  for (const inputLine of ['(', '[a-', '*x', '(?<n']) assert.throws(() => open({ inputLine }), inputLine);
  const ok = open({ targets: { manager: 'Desk_1.pane:2-x' } }); assert.equal(typeof ok.route, 'function'); assert.equal(typeof ok.deliver, 'function'); assert.equal(typeof ok.close, 'function'); ok.close();
});

test('PRM-T7 §6 paneState: idle, busy, draft, missing; asking counts as busy; unknown (no input line) counts as draft; echoes are not drafts', async () => {
  const { paneState } = sess(); const line = PROMPT_DEFAULTS.inputLine;
  const expect = { idle: 'idle', busy: 'busy', asking: 'busy', draft: 'draft', echoThenEmpty: 'idle', none: 'draft' };
  for (const [name, want] of Object.entries(expect)) { const ex = fakeExec({ [PANE]: SCREENS[name] }); assert.equal(await paneState(ex, PANE, line), want, name); }
  assert.equal(await paneState(fakeExec({}), PANE, line), 'missing', 'capture-pane exits non-zero');
  const ex = fakeExec({ [PANE]: SCREENS.idle }); await paneState(ex, PANE, line);
  assert.deepEqual(ex.calls.map((c) => [c.cmd, c.args]), [['tmux', ['capture-pane', '-p', '-e', '-t', PANE]]]);
});

test('PRM-T7 §6 paneState looks at the last 15 non-blank lines: an old busy hint above them is ignored', async () => {
  const { paneState } = sess(); const line = PROMPT_DEFAULTS.inputLine;
  assert.equal(await paneState(fakeExec({ [PANE]: SCREENS.oldBusy }), PANE, line), 'idle');
  assert.equal(await paneState(fakeExec({ [PANE]: SCREENS.idle + '\n\n\n\n' }), PANE, line), 'idle', 'trailing blank lines are not lines');
  const busyNear = ['out 1', '✻ Working... (esc to interrupt)', ...Array.from({ length: 8 }, (_, i) => `out ${i}`), '', '', SCREENS.idle].join('\n');
  assert.equal(await paneState(fakeExec({ [PANE]: busyNear }), PANE, line), 'busy', 'a hint within the last 15 non-blank lines');
});

test('PRM-T7 §6 typeLine runs exactly two send-keys calls; it refuses any line outside [A-Za-z0-9 :",.-]{1,200} before running anything', async () => {
  const { typeLine } = sess(); const ok = lineFor('P-0007');
  const ex = fakeExec({}); await typeLine(ex, PANE, ok);
  assert.deepEqual(ex.sent().map((c) => [c.cmd, c.args]), [['tmux', ['send-keys', '-t', PANE, '-l', ok]], ['tmux', ['send-keys', '-t', PANE, 'Enter']]]);
  ex.calls.forEach((c, i) => { if (c.args[0] === 'send-keys') assert.equal(ex.calls[i - 1]?.args[0], 'display-message', 'a look right before each key'); }); // Δ 2026-12-31 (T-0212)
  for (const bad of ['!rm -rf x', 'two\nlines', '/exit', '#note', '', 'x'.repeat(201), 'semi;colon', "it's", 'tab\there', 'back`tick', '$HOME', 'a|b', 'café']) {
    const e2 = fakeExec({}); await assert.rejects(async () => typeLine(e2, PANE, bad), JSON.stringify(bad)); assert.equal(e2.calls.length, 0, `${JSON.stringify(bad)}: nothing run`);
  }
  await typeLine(fakeExec({}), PANE, 'x'.repeat(200));
});

test('PRM-T7 §7 no console call gets the text, the title or the body of a prompt, through a send, a delivery, a failure and a read', async (t) => {
  const lines = []; for (const m of ['log', 'warn', 'error', 'info', 'debug']) t.mock.method(console, m, (...a) => lines.push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')));
  const c = clock(); const d = await promptDesk(t, { now: c.now, screens: { [PANE]: SCREENS.idle } }); const me = await d.as('owner'); const agent = await d.as('manager');
  await post(me, 'secret-delta title line\nsecret-epsilon body'); await post(me, 'secret-zeta never delivered', 'helper');
  await d.prompts.deliver(); await agent('GET', '/api/prompts/P-0001'); await agent('POST', '/api/prompts/P-0001/reply', { text: 'secret-eta reply' });
  c.adv(2 * 3_600_000); await d.prompts.deliver();
  await me('POST', '/api/prompts', { target: 'manager', text: 'x'.repeat(9000) });
  const text = lines.join('\n'); for (const w of ['secret-delta', 'secret-epsilon', 'secret-zeta', 'secret-eta']) assert.ok(!text.includes(w), `console holds no ${w}`);
});

// Δ T-0128 rework r1 (finding 2): a thread whose target left the config must not block the queue.
test('PRM-T7 §4 a queued thread whose target is gone from config is failed (target_gone) and the next thread still gets its nudge', async (t) => {
  const d = await promptDesk(t, { prompt: { targets: { manager: PANE, helper: PANE2 } } }); const me = await d.as('owner'); await post(me, 'old', 'helper'); await post(me, 'new', 'manager');
  delete d.config.prompt.targets.helper;
  await d.prompts.deliver();
  assert.deepEqual(await states(me, 'P-0001'), ['failed']); assert.deepEqual(await states(me, 'P-0002'), ['delivered']);
  const row = d.audit().find((a) => a.action === 'failed' && a.thread === 'P-0001'); assert.ok(row); assert.equal(row.reason, 'target_gone');
});

// Δ T-0128 rework r1 (finding 3): a failed thread insert leaves no ticket behind.
test('PRM-T7 §1 when the thread insert fails no ticket is filed', async (t) => {
  const d = await promptDesk(t); const me = await d.as('owner'); const before = d.store.list().length;
  const db = new DatabaseSync(d.file); db.exec("CREATE TRIGGER no_threads BEFORE INSERT ON prompt_threads BEGIN SELECT RAISE(ABORT, 'boom'); END"); db.close();
  const r = await post(me, 'hello'); assert.ok(r.status >= 400, `refused, got ${r.status}`);
  assert.equal(d.store.list().length, before, 'no orphan ticket');
});

test('PRM-T7 §1 when filing the ticket fails no thread is left behind', async (t) => {
  const d = await promptDesk(t); const me = await d.as('owner'); d.store.createTicket = () => { throw new Error('boom'); };
  const r = await post(me, 'hello'); assert.ok(r.status >= 400, `refused, got ${r.status}`);
  assert.deepEqual((await me('GET', '/api/prompts')).json.threads, [], 'no thread');
});
