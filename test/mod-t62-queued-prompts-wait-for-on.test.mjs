// MOD-T62 [sev:high] Dev Desk T-0425: what waits when Chat and prompts goes off stays in the store and goes out when it is on again.
// Owner words (2027-01-01, verbatim): "every link connects and disconnects"; the plan: "queued prompts stay in the db and go out after on"
// MOD-T62 s1 two prompts that wait behind a busy window: off, on, each is typed once and in order.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openModules } from './mod-kit.mjs';
import { SCREENS, fakeExec } from './fixtures/fake-pane.mjs';
import { WINDOW, chatBase, nap, sendPrompt, sessionsDef, until } from './fixtures/mod-chat-desk.mjs';
import chat from '../src/modules/chat/index.mjs';

test('MOD-T62 s1 off while they wait, then on: each once, the oldest first', async (t) => {
  const exec = fakeExec({ [WINDOW]: SCREENS.busy }), base = chatBase(t, { exec }), mods = openModules({ defs: [chat, sessionsDef()], base }); await mods.startAll(); t.after(() => mods.stopAll());
  await sendPrompt(mods, 'first'); await sendPrompt(mods, 'second'); await until('it looked', () => exec.captures().length > 1); assert.equal((await mods.disconnect('chat')).ok, true); exec.screens[WINDOW] = SCREENS.idle;
  await nap(300); assert.deepEqual(exec.sent(), []); assert.deepEqual(base.states(), ['queued', 'queued']); assert.deepEqual(base.sql('SELECT text FROM prompt_messages ORDER BY thread').map((r) => r.text), ['first', 'second']);
  assert.equal((await mods.connect('chat')).ok, true); await until('both went out', () => base.states().every((s) => s === 'delivered')); await nap(300);
  assert.deepEqual(exec.sent().filter((c) => c.args.includes('-l')).map((c) => /P-\d+/.exec(c.args.at(-1))[0]), ['P-0001', 'P-0002']); assert.equal(exec.sent().length, 4, 'two lines and two Enters');
});
