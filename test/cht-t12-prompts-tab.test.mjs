// CHT-T12 [sev:high] Dev Desk T-0210: the Prompts tab stays as it was beside the chat, and can deliver at last.
// Owner words (2026-12-16, Q4 b): "local only ... with passcode ... Access later by config"
// CHT-T12 s1 a chat prompt is not in its list, is a plain 404 by its id, for reading, answering and adding.
// CHT-T12 s2 its delivery never types, delivers or fails a chat prompt, also an old one, and the P-n numbers are shared.
// CHT-T12 s3 the shipped input line reads the box of 2.1.329 and the old box as idle, a draft in both as a draft.
// CHT-T12 s4 its own delivery types nothing into a pane in copy mode or one that cannot be asked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startText } from './helpers/start-text.mjs'; // 2027-01-01 (T-0425): the start lies in server.mjs and in the modules
import { readFileSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { openPrompts } from '../src/prompts.mjs';
import { paneState } from '../src/sessions.mjs';
import { openPasscodes } from '../src/auth.mjs';
import { join } from 'node:path';
import { PASS, promptDesk } from './fixtures/prompt-desk.mjs';
import { SCREENS, fakeExec } from './fixtures/fake-pane.mjs';
import { RULE, SCREEN, load } from './fixtures/chat/pane-sim.mjs';
import { ID } from './fixtures/chat/rows.mjs';

const example = () => JSON.parse(readFileSync(new URL('../config.example.json', import.meta.url), 'utf8'));
const put = (log, n = 1, text = 'CHAT-TEXT') => log.open({ who: 'owner', nonce: `nonce-nonce-nonce-${n}`, text, repo: 'r', branch: 'b', row: '1'.repeat(16), session: ID(1), name: 'one', private: false });
async function both(t, opts = {}) { const d = await promptDesk(t, opts); t.after(() => rmSync(d.dir, { recursive: true, force: true })); const { openChatLog } = await load('src/chat-log.mjs'); const log = openChatLog({ file: d.file, ...(opts.now ? { now: opts.now } : {}) }); t.after(() => log.close()); return { ...d, log }; }
const sql = (file, q) => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare(q).all().map((r) => ({ ...r })); } finally { db.close(); } };

test('CHT-T12 s1 the tab does not know chat prompts', async (t) => {
  const d = await both(t); const chat = put(d.log); const own = await d.as('owner'); const agent = await d.as('manager'); const made = await own('POST', '/api/prompts', { target: 'manager', text: 'tab text' }); assert.equal(made.status, 201); assert.notEqual(made.json.id, chat.id); const list = await own('GET', '/api/prompts'); assert.deepEqual(list.json.threads.map((x) => x.id), [made.json.id]); assert.ok(!list.text.includes('CHAT-TEXT'));
  const gone = await own('GET', '/api/prompts/P-9999'); for (const [who, method, path, body] of [[own, 'GET', '', null], [agent, 'GET', '', null], [own, 'POST', '/messages', { text: 'x' }], [agent, 'POST', '/reply', { text: 'x' }]]) { const r = await who(method, `/api/prompts/${chat.id}${path}`, body); assert.equal(r.status, 404, `${method} ${path}`); if (method === 'GET') assert.deepEqual(r.json, gone.json); } assert.equal(d.log.waiting()[0].state, 'queued', 'and reading it changed nothing');
});
test('CHT-T12 s2 its delivery passes chat prompts by', async (t) => {
  let at = Date.now(); const d = await both(t, { now: () => at }); const c = put(d.log); await d.prompts.deliver(); assert.deepEqual(d.exec.sent(), [], 'zero send-keys'); at += 3 * 3600_000; await d.prompts.deliver(); assert.deepEqual(d.exec.calls, []); assert.equal(d.log.waiting().find((x) => x.id === c.id).state, 'queued', 'not failed by its 60 minutes'); assert.deepEqual([...new Set(sql(d.file, 'SELECT state FROM prompt_messages').map((r) => r.state))], ['chat'], 'never the word "queued": an older desk would nudge or fail it');
  const w = await both(t); const q = put(w.log); { const db = new DatabaseSync(w.file); db.prepare("UPDATE prompt_messages SET state = 'queued' WHERE thread = ?").run(q.id); db.close(); } await w.prompts.deliver(); assert.deepEqual(w.exec.sent(), [], 'not even one that says "queued"'); await (await w.as('owner'))('POST', '/api/prompts', { target: 'manager', text: 'tab text' }); await w.prompts.deliver(); assert.equal(w.exec.sent().length, 2, 'and it does not block the tab behind it');
  const own = await d.as('owner'); const m = await own('POST', '/api/prompts', { target: 'manager', text: 'tab text' }); assert.equal(m.json.id, 'P-0002', 'one counter'); assert.equal(put(d.log, 2).id, 'P-0003'); await d.prompts.deliver(); assert.equal(d.exec.sent().length, 2); assert.match(d.exec.sent()[0].args.at(-1), /^Desk prompt P-0002: /, 'the chat prompt in front does not block the tab');
});
test('CHT-T12 s3 the shipped pattern', async () => {
  const line = example().prompt.inputLine; const see = (s) => paneState(fakeExec({ p: Array.isArray(s) ? s.join('\n') : s }), 'p', line); for (const [name, s, want] of [['new idle', SCREEN.idle, 'idle'], ['new draft', SCREEN.draft, 'draft'], ['old idle', SCREENS.idle, 'idle'], ['old draft', SCREENS.draft, 'draft'], ['busy', SCREEN.busyHint, 'busy'], ['asking', SCREEN.asking, 'busy'], ['no box', SCREENS.none, 'draft'], ['a menu row', ['Pick', '\u276f 1. Yes', '  2. No'], 'draft']]) assert.equal(await see(s), want, name);
  const frame = new RegExp(example().chat.inputFrame); for (const l of [RULE, `  ${RULE}`, '\u2500'.repeat(10)]) assert.match(l, frame); for (const l of ['', '---------------', '\u2500\u2500\u2500', 'text \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 text', '\u276f ']) assert.doesNotMatch(l, frame, JSON.stringify(l));
});
test('CHT-T12 s4 copy mode stops the tab too', async (t) => {
  const { paneTakesKeys } = await load('src/chat-pane.mjs'); const d = await promptDesk(t); t.after(() => rmSync(d.dir, { recursive: true, force: true })); const own = await d.as('owner'); await own('POST', '/api/prompts', { target: 'manager', text: 'x' });
  const run = async (answer) => { const exec = fakeExec({ 'desk-pane-1': SCREENS.idle }); const inner = async (cmd, args) => (args[0] === 'display-message' ? answer : exec(cmd, args)); const p = openPrompts({ file: d.file, config: d.config, store: d.store, exec: inner, passcodes: openPasscodes(join(d.dir, 'passcodes.json')), takesKeys: (pane) => paneTakesKeys(inner, pane) }); await p.deliver(); p.close(); return exec.sent().length; };
  for (const a of [{ code: 0, stdout: '0|1|0\n' }, { code: 0, stdout: '1|0|0' }, { code: 0, stdout: '0|0|1' }, { code: 1, stdout: '0|0|0' }, { code: 0, stdout: '' }, undefined]) assert.equal(await run(a), 0, JSON.stringify(a)); assert.equal(await run({ code: 0, stdout: '0|0|0\n' }), 2, 'and a pane that takes keys gets its line'); assert.equal(PASS('owner').length > 11, true);
  assert.ok(/openPrompts\(\{[^\n]*takesKeys/.test(startText()), 'the server passes the check');
});
