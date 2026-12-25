// HND-T38 [sev:critical] Dev Desk T-0247: the handover message in a real tmux on its own socket, with a stand-in for Claude.
// Owner words (verbatim): "goes on to starting everything back with a proper prompt and information"
// HND-T38 s1 the text arrives byte for byte, as one turn.
// HND-T38 s2 busy, waiting, a draft, copy mode: queued, and not one byte reaches the pane.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { hasTmux, nap, tmuxBox, until } from './fixtures/chat/tmux-box.mjs';
import { PATTERNS, load } from './fixtures/chat/pane-sim.mjs';

const skip = hasTmux ? false : 'tmux is not on this machine', opts = { skip, timeout: 240_000 };
async function rig(t, o = {}) {
  const box = tmuxBox(t); const c = await box.claude('one', o); const { openChatPane } = await load('src/chat-pane.mjs'); const { openTalk } = await load('src/handover-talk.mjs');
  const lockDir = join(box.dir, 'locks'); const config = { startedBy: 'owner1', lockDir };
  const pane = openChatPane({ exec: box.exec, execIn: box.execIn, ...PATTERNS, lockDir, sessionsDir: join(box.home, '.claude/sessions'), settleMs: 200 });
  const session = { name: 'one', pane: c.pane, claudePid: c.pid, procStart: c.session().procStart, sessionId: c.id, cwd: box.dir }; const talk = openTalk({ pane, config });
  return { box, c, say: (text, n = 900001) => talk.say({ session, text, n, startedBy: 'owner1' }) };
}

test('HND-T38 s1 byte for byte', opts, async (t) => {
  const { box, c, say } = await rig(t, { ctl: { replyMs: 60 } }); let n = 900001;
  const steps = Array.from({ length: 60 }, (_, i) => `${i + 1}. Step ${i} of the packet, <dir>/packets/one.md`).join('\n');
  const texts = ['HANDOVER H-20261224-231500-a1b2: pause for an account change.\n1. Finish the tool call that is running.\n   Let it finish first.', '; kill-server',
    '/exit', '!touch made-up', '-x "$(id)" `id` #{pane_id} %7 \;', 'नमस्ते \u{1f680}', steps];
  for (const [i, text] of texts.entries()) {
    await until('idle', () => c.session().status === 'idle' && !c.screen().includes('esc to interrupt')); await nap(100);
    const r = await say(text, n); assert.equal(r.state, 'sent', `${text.slice(0, 20)}: ${r.why}`); await until('one turn', () => c.did('submit').length === i + 1);
    assert.equal(c.did('submit').at(-1).text, `From the desk, owner1, P-${n}:\n${text}`); n++;
  }
  await nap(150); assert.equal(c.did('submit').length, texts.length, 'one turn each'); assert.ok(box.alive()); assert.equal(box.raw('list-buffers'), '', 'no text stays in tmux');
});
test('HND-T38 s2 not one byte', opts, async (t) => {
  for (const [why, ctl] of [['busy', { mode: 'busy' }], ['waiting', { mode: 'menu' }], ['draft', { draft: 'half a thought' }], ['copy_mode', null]]) {
    const { box, c, say } = await rig(t, ctl ? { ctl } : {}); if (!ctl) box.raw('copy-mode', '-t', c.pane); box.clear(); const before = c.bytes().length;
    const r = await say('MUST-NOT-ARRIVE'); assert.deepEqual([r.state, r.why], ['queued', why]); await nap(100);
    assert.deepEqual(box.keys(), [], `${why}: no key`); assert.equal(c.bytes().length, before, `${why}: zero bytes`); assert.equal(c.did('submit').length, 0, why); assert.ok(box.alive(), why);
  }
});
