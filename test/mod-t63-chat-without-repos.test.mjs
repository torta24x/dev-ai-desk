// MOD-T63 [sev:high] Dev Desk T-0425: the chat hangs on Repos and branches, the prompts do not.
// Owner words (2027-01-01, verbatim): "every link connects and disconnects"
// MOD-T63 s1 repos off: the prompts go on, the chat is null and the row says for what it waits. s2 repos on: the registry starts the module again and the chat is there.
// MOD-T63 s3 the reader of Branches is opened again: the chat asks the one of now. s4 chat off in the config: null with repos on too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openModules } from './mod-kit.mjs';
import { ROW, chatBase, reposDef, sendPrompt, sessionsDef, until, view } from './fixtures/mod-chat-desk.mjs';
import chat from '../src/modules/chat/index.mjs';

const note = (mods) => mods.list().find((r) => r.kind === 'chat').status.note;
test('MOD-T63 s1 s2 repos off and on', async (t) => {
  const base = chatBase(t, { chat: {} }), mods = openModules({ defs: [chat, sessionsDef(), reposDef()], base, want: { repos: false } }); await mods.startAll(); t.after(() => mods.stopAll());
  assert.equal(mods.part('chat').chat, null); assert.match(note(mods), /waits for Repos/); await sendPrompt(mods); await until('a prompt goes out', () => base.states()[0] === 'delivered');
  assert.deepEqual((await mods.connect('repos')).again, ['chat']); assert.equal(mods.part('chat').chat.board(false).on, true); assert.deepEqual((await mods.disconnect('repos')).again, ['chat']); assert.equal(mods.part('chat').chat, null); assert.equal(mods.part('chat').prompts.on(false), true);
});
test('MOD-T63 s3 a reader that was opened again', async (t) => {
  let key = 'T-0001', there = true; const reader = (k) => ({ enabled: true, view: () => view(k), watch: async () => view(k), shotSource: () => null }); const repos = { ...reposDef(), start: async () => ({ stop: async () => {}, status: () => ({ ok: true }), part: { branchesHold: { now: () => ({ branches: there ? reader(key) : null }) }, reopen: async () => {} } }) };
  const base = chatBase(t, { chat: {} }), mods = openModules({ defs: [chat, sessionsDef(), repos], base }); await mods.startAll(); t.after(() => mods.stopAll()); const api = mods.part('chat').chat; const ticket = async () => (await api.route({ method: 'GET', path: '/api/chat/sessions', query: new URLSearchParams(`row=${ROW}`), who: 'owner1' })).body.row.ticket;
  assert.equal(await ticket(), 'T-0001'); key = 'T-0002'; assert.equal(await ticket(), 'T-0002'); there = false; assert.equal(api.board(false).on, false); await assert.rejects(ticket(), (e) => e.code === 'chat_off');
});
test('MOD-T63 s4 chat off in the config', async (t) => {
  const base = chatBase(t, { chat: { enabled: false } }), mods = openModules({ defs: [chat, sessionsDef(), reposDef()], base }); await mods.startAll(); t.after(() => mods.stopAll()); assert.equal(mods.part('chat').chat, null); assert.match(note(mods), /chat off/);
});
