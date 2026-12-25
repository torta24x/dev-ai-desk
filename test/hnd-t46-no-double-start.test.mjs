// HND-T46 (T-0247) [sev:critical] One conversation is never open twice: a living claude with that id stops the start. (plan T35, check T48)
// §1 a living claude, by its command line or by its session file, in tmux or not = typed nothing · §2 a leftover file of a dead process does not count
// §3 other programs and other conversations do not count · §4 processes that cannot be read = typed nothing
// §5 the pane is not a free shell = typed nothing
// §6 two claudes hold it already = said, nothing typed · §7 two calls at the same moment = one start
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumeBox, row, tell, U } from './fixtures/handover/resume-box.mjs';
import { opener, starter } from './fixtures/handover/resume-names.mjs';

const C = '/opt/node/bin/claude'; const ID = U(1);
const LIVING = {
  '--resume id in its own pane': (w, s) => w.b.proc(s.panePid, [C, '--resume', ID]),
  '--resume=id outside tmux': (w) => w.b.proc(1, [C, `--resume=${ID}`], { own: true }),
  '-r id': (w) => w.b.proc(1, ['claude', '-r', ID], { own: true }),
  '--session-id id, run by node': (w) => w.b.proc(1, ['node', '/opt/node/lib/claude', '--session-id', ID], { own: true }),
  'its command line, with a helper of its own below it': (w) => { const p = w.b.proc(1, [C, '--resume', ID], { own: true }); w.b.proc(p.pid, [C, '--resume', ID]); },
  'its session file only': (w) => { const p = w.b.proc(1, [C, '--model', 'opus'], { own: true }); w.b.sessionFile(p.pid, { sessionId: ID, status: 'idle' }); },
  'its session file, begun with another id': (w) => { const p = w.b.proc(1, [C, '--resume', U(50)], { own: true }); w.b.sessionFile(p.pid, { sessionId: ID, status: 'busy' }); },
};
for (const [what, live] of Object.entries(LIVING)) {
  test(`HND-T46 §1 alive by ${what}: done, nothing typed`, async (t) => {
    const w = resumeBox(t); const s = row(w.b, 'alder', 1); live(w, s); assert.equal(await starter(w, s).probe(), 'done');
    assert.equal((await tell(() => starter(w, s).act())).code, 'fine'); assert.equal(w.typed.length, 0);
  });
}
test('HND-T46 §1 a stopped (Ctrl+Z) claude still holds its conversation: nothing typed', async (t) => {
  const w = resumeBox(t); const s = row(w.b, 'alder', 1); w.b.proc(s.panePid, [C, '--resume', ID], { stat: 'T' });
  assert.ok(['done', 'unknown'].includes(await starter(w, s).probe())); await tell(() => starter(w, s).act()); assert.equal(w.typed.length, 0);
});
const STALE = {
  'of a dead process': (w) => w.leftover(7999999, ID),
  'whose pid is another program now': (w) => { const p = w.b.proc(1, ['sleep', '60'], { own: true }); w.leftover(p.pid, ID); },
  'whose pid is another claude now': (w) => { const p = w.b.proc(1, [C, '--resume', U(60)], { own: true }); w.leftover(p.pid, ID); },
  'that names another pid inside': (w) => { const p = w.b.proc(1, [C, '--resume', U(60)], { own: true }); w.leftover(p.pid, ID, { pid: 7999998, procStart: String(p.start) }); },
};
for (const [what, left] of Object.entries(STALE)) {
  test(`HND-T46 §2 a leftover session file ${what}: started, once`, async (t) => {
    const w = resumeBox(t); const s = row(w.b, 'alder', 1); left(w); assert.equal(await starter(w, s).probe(), 'not_done');
    assert.equal((await tell(() => starter(w, s).act())).code, 'fine'); assert.equal(w.typed.length, 1); assert.equal(w.live(ID).length, 1);
  });
}
test('HND-T46 §3 a grep for the id, a tail of its transcript and claudes of others do not count', async (t) => {
  const w = resumeBox(t); const s = row(w.b, 'alder', 1); w.b.proc(1, ['grep', '--resume', ID], { own: true }); w.b.proc(1, ['tail', '-f', s.transcript.path], { own: true });
  w.b.claude('birch', { id: U(2) });
  assert.equal(await starter(w, s).probe(), 'not_done'); assert.equal((await tell(() => starter(w, s).act())).code, 'fine'); assert.equal(w.typed.length, 1);
});
test('HND-T46 §4 the processes cannot be read: unknown, nothing typed', async (t) => {
  const w = resumeBox(t); const s = row(w.b, 'alder', 1); w.b.proc(1, [C, '--resume', ID], { own: true }); w.b.failCmd = (cmd) => cmd === 'ps'; w.box.procDir = `${w.b.top}/none`;
  assert.equal(await starter(w, s).probe(), 'unknown'); assert.notEqual((await tell(() => starter(w, s).act())).code, 'fine'); assert.equal(w.typed.length, 0);
});
const BLOCKED = { 'text on the shell line': (w, s) => w.line.set(s.pane, 'rm -r x'), 'copy mode': (w, s) => w.mode.add(s.pane), 'an editor in front': (w, s) => w.front.set(s.pane, 'vim'),
  'another claude in front': (w, s) => { w.b.proc(s.panePid, [C, '--resume', U(61)]); w.front.set(s.pane, 'claude'); } };
for (const [what, block] of Object.entries(BLOCKED)) {
  test(`HND-T46 §5 ${what}: nothing typed, not called started, named`, async (t) => {
    const w = resumeBox(t); const s = row(w.b, 'alder', 1); block(w, s); const p = await starter(w, s).probe(); assert.notEqual(p, 'done');
    const r = await tell(() => starter(w, s).act()); assert.notEqual(r.code, 'fine'); assert.match(r.text, /alder/); assert.equal(w.typed.length, 0); assert.equal(w.live(ID).length, 0);
    assert.equal(w.asked, 0, 'the keys were not even asked');
    if (what.startsWith('text')) { assert.equal(p, 'unknown'); assert.equal(r.code, 'start_unknown'); assert.equal(w.line.get(s.pane), 'rm -r x', 'the text stays'); }
  });
}
test('HND-T46 §6 two claudes hold the conversation already: never called fine, named, nothing typed', async (t) => {
  const w = resumeBox(t); const s = row(w.b, 'alder', 1); for (let i = 0; i < 2; i++) w.b.proc(1, [C, '--resume', ID], { own: true });
  assert.equal(await starter(w, s).probe(), 'unknown'); const r = await tell(() => starter(w, s).act()); assert.notEqual(r.code, 'fine'); assert.match(r.text, /alder/);
  assert.equal(w.typed.length, 0);
});
test('HND-T46 §7 two calls at the same moment: one start', async (t) => {
  const w = Object.assign(resumeBox(t), { startAfterSec: 5 }); const s = row(w.b, 'alder', 1); const o = opener(w);
  const got = await Promise.all([tell(() => o.start(s).act()), tell(() => o.start(s).act())]);
  assert.deepEqual(got.map((x) => x.code), ['fine', 'fine']); assert.equal(w.typed.length, 1); assert.equal(w.live(ID).length, 1);
});
