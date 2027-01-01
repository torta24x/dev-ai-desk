// MOD-T65 [sev:critical] Dev Desk T-0425: while a handover run holds the accounts, the module types nothing and is neither switched on nor off.
// Owner words (2026-12-24, verbatim): "this may happen multiple times on and off between accounts, so to be able to manage that well"
// MOD-T65 s1 as today: a prompt is taken, waits, says why, and goes out once when the hold ends. s2 connect and disconnect answer "held".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openModules } from './mod-kit.mjs';
import { chatBase, nap, sendPrompt, sessionsDef, until } from './fixtures/mod-chat-desk.mjs';
import chat from '../src/modules/chat/index.mjs';

test('MOD-T65 s1 s2 a hold', async (t) => {
  let run = 'H-20270101-120000-abcd'; const base = chatBase(t, { held: () => run }), mods = openModules({ defs: [chat, sessionsDef()], base }); await mods.startAll(); t.after(() => mods.stopAll());
  const sent = await sendPrompt(mods); assert.equal(sent.status, 201); assert.match(sent.body.messages[0].why, /handover/); await nap(300); assert.deepEqual(base.exec.calls, [], 'not one look at the window'); assert.deepEqual(base.states(), ['queued']);
  assert.equal((await mods.disconnect('chat')).code, 'held'); assert.equal(mods.state('chat'), 'on'); run = null; await until('it goes out', () => base.states()[0] === 'delivered'); assert.equal(base.exec.count(/send-keys/), 2);
  assert.equal((await mods.disconnect('chat')).ok, true); run = 'unknown'; assert.equal((await mods.connect('chat')).code, 'held'); run = null;
});
