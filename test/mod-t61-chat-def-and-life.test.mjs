// MOD-T61 [sev:high] Dev Desk T-0425: Chat and prompts as a module: its def, its Test, its life, and nothing left after a stop.
// Owner words (2027-01-01, verbatim): "every link connects and disconnects"
// MOD-T61 s1 defineModule takes the def; its routes say pass. s2 legacy on a config without the blocks, with them off, with them on.
// MOD-T61 s3 Test: good, tmux missing, a bad key of each block; it makes no file. s4 on, off, on again: no timer (the daily purge of the chat log too), worker or child is left.
// MOD-T61 s5 the part holds only the names of PARTS. s6 a bad chat key: the module fails with the name of the key and keeps nothing open. s7 what the page gives: config.json wins.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { PARTS, claimOf, defineModule } from '../src/modules/contract.mjs';
import { fakeExec, leftAfter, nothingLeft, openModules } from './mod-kit.mjs';
import { EXAMPLE, WINDOW, chatBase, reposDef, sessionsDef } from './fixtures/mod-chat-desk.mjs';
import chat from '../src/modules/chat/index.mjs';

const desk = (base, more = {}) => openModules({ defs: [chat, sessionsDef(), reposDef()], base, ...more }), row = (mods) => mods.list().find((r) => r.kind === 'chat');
const boardWords = (part) => [part.prompts.on(false), part.chat?.board(false).on ?? false];

test('MOD-T61 s1 the def', () => {
  const def = defineModule(chat); assert.deepEqual([def.kind, def.needs, def.uses, def.data, def.tabs.map((t) => t.id), def.jobs.map((j) => j.name)], ['chat', ['sessions'], ['repos'], [], ['promptTab'], ['deliver']]);
  for (const [m, p] of [['GET', '/api/prompts'], ['POST', '/api/prompts'], ['GET', '/api/prompts/P-0001'], ['POST', '/api/prompts/P-0001/messages'], ['GET', '/api/chat'], ['GET', '/api/chat/rows'], ['POST', '/api/chat/send']]) assert.deepEqual(claimOf([def], m, p), { kind: 'chat', off: null }, `${m} ${p}`);
  for (const p of ['/api/promptsx', '/api/chatter', '/api/chainflow', '/x/api/chat']) assert.equal(claimOf([def], 'GET', p), null, p);
});
test('MOD-T61 s2 legacy: the prompts run on every desk, as before', () => {
  const ex = EXAMPLE(); assert.deepEqual(chat.legacy({}, ex), { on: true, values: { prompts: undefined, window: undefined, chat: undefined } });
  assert.deepEqual(chat.legacy({ prompt: { enabled: false }, chat: { enabled: false } }, ex), { on: true, values: { prompts: false, window: undefined, chat: false } });
  assert.deepEqual(chat.legacy({ prompt: { enabled: true, targets: { manager: 'made-up' } }, chat: { enabled: true } }, ex), { on: true, values: { prompts: true, window: 'made-up', chat: true } });
});
test('MOD-T61 s3 Test', async (t) => {
  const base = chatBase(t, { chat: {} }), files = () => readdirSync(base.root, { recursive: true }).sort(), before = files(), on = { prompts: true, chat: true }; const ask = (config = {}, values = on, exec = base.exec) => chat.test(values, { ...base, exec, config: { ...base.config, ...config } });
  assert.deepEqual(await ask(), { ok: true }); const none = await ask({}, on, fakeExec([[/tmux/, { code: 127 }]])); assert.equal(none.ok, false); assert.match(none.why, /tmux/); assert.match(none.fix, /tmux/);
  for (const [config, key] of [[{ prompt: { targets: { manager: 'a;b' } } }, /targets/], [{ prompt: { inputLine: '(' } }, /inputLine/], [{ chat: { maxRows: 1 } }, /chat\.maxRows/]]) { const r = await ask(config); assert.equal(r.ok, false); assert.match(r.why, key); assert.ok(r.fix); }
  assert.equal((await ask({ prompt: {} }, { prompts: true, window: 'not a window' })).ok, false, 'what the page gives is looked at too'); assert.deepEqual(files(), before, 'it makes and changes no file');
});
test('MOD-T61 s4 s5 on, off and on again, and nothing is left', async (t) => {
  const base = chatBase(t, { chat: {} }); const left = await leftAfter(async () => {
    const mods = desk(base); await mods.startAll(); assert.deepEqual(Object.keys(mods.part('chat')).sort(), [...PARTS.chat].sort()); assert.deepEqual(boardWords(mods.part('chat')), [true, true]); assert.deepEqual(row(mods).status, { ok: true, note: 'prompts on, chat on' });
    const old = mods.part('chat'); assert.equal((await mods.disconnect('chat')).ok, true); assert.equal(mods.state('chat'), 'off', row(mods).reason); assert.deepEqual([mods.parts().prompts, mods.parts().chat], [null, null]); assert.deepEqual(boardWords(old), [false, false], 'a part that somebody still holds says off');
    await assert.rejects(old.prompts.route({ method: 'GET', path: '/api/prompts', who: 'owner1' }), (e) => e.code === 'prompt_off'); await assert.rejects(old.chat.route({ method: 'GET', path: '/api/chat/audit', query: new URLSearchParams(), who: 'owner1' }), (e) => e.code === 'chat_off');
    assert.equal((await mods.connect('chat')).ok, true); assert.deepEqual(boardWords(mods.part('chat')), [true, true]); await mods.stopAll(); assert.equal(mods.state('chat'), 'off', row(mods).reason);
  });
  assert.equal(nothingLeft(left), null);
});
test('MOD-T61 s6 a bad chat key', async (t) => {
  const base = chatBase(t, { chat: { maxRows: 1 } }); let mods; const left = await leftAfter(async () => { mods = desk(base); await mods.startAll(); }); assert.equal(mods.state('chat'), 'failed'); assert.match(row(mods).reason, /chat\.maxRows/); assert.equal(nothingLeft(left), null); assert.equal(mods.parts().prompts, null);
});
test('MOD-T61 s7 the words of the page go under those of config.json', async (t) => {
  const own = chatBase(t), mods = desk(own, { values: { chat: { prompts: false, window: 'of-the-page' } } }); await mods.startAll(); t.after(() => mods.stopAll()); assert.equal(mods.part('chat').prompts.on(false), true, 'the file says on');
  const page = chatBase(t); page.config = { ...page.config, prompt: { deliverMs: 20 } }; const other = desk(page, { values: { chat: { prompts: true, window: WINDOW } } }); await other.startAll(); t.after(() => other.stopAll()); assert.equal(other.part('chat').prompts.on(false), true); assert.equal(other.part('chat').prompts.on(true), false, 'never open to the outside by this field');
  const { sendPrompt, until } = await import('./fixtures/mod-chat-desk.mjs'); await sendPrompt(other); await until('typed into the window of the page', () => page.exec.count(/send-keys/) === 2); for (const c of page.exec.calls.filter((x) => /send-keys/.test(x.line))) assert.ok(c.args.includes(WINDOW));
});
