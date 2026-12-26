// HND-T76 (T-0247) [sev:critical] The third review of the start and of the proofs: nothing opened twice, nothing cut called whole.
// Lead's rulings of 25 Dec 13:10 (rework3.md): "a shell or script that is about to become claude counts as living doubt" ; "sums() refuses with
// transcript_cut" ; "a line with run and header that does not parse = null, doubt" ; "an id open more than once at verify = FAIL opened_twice" ;
// "a last check, asked directly before Enter" ; "the session file wins over the command line"
// §1 a shell or script that is about to become this conversation = unknown, nothing typed · §2 others, and the first shell of the own window, do not stop it
// §3 a Claude that comes up between the look and the Enter = no Enter · §4 the session file wins over the command line
// §5 a cut conversation has no sums, by name; the owner's word lets it through · §6 a message behind the damage = found, or doubt, never "not there"
// §7 a conversation that is open twice: both windows are named
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import * as verify from '../src/handover-verify.mjs';
import { openResume } from '../src/handover-resume.mjs';
import { resumeBox, row, RUN, say, tell, U } from './fixtures/handover/resume-box.mjs';
import { starter } from './fixtures/handover/resume-names.mjs';

const ID = U(1), C = '/opt/node/bin/claude', SCRIPT = '/home/x/.local/bin/claude';
const open = (t) => { const w = resumeBox(t); return { w, s: row(w.b, 'alder', 1) }; };

const ABOUT = {
  'a script with other flags first': () => ['bash', SCRIPT, '--remote-control', 'a', '--resume', ID],
  '-r id': () => ['/bin/bash', SCRIPT, '-r', ID],
  '--resume=id': () => ['bash', SCRIPT, `--resume=${ID}`],
  'sh -c': () => ['sh', '-c', `${SCRIPT} --remote-control a --resume ${ID}`],
  'a login shell with quotes': () => ['bash', '-lc', `'${C}' '--resume' '${ID}'; exec bash -l`],
  'a script with --continue in the same folder': () => ['bash', SCRIPT, '--continue'],
  'a script with -r and no id in the same folder': () => ['bash', SCRIPT, '--model', 'opus', '-r'],
  'a claude with -c and no file yet, in the same folder': () => [C, '-c'],
};
for (const [what, argv] of Object.entries(ABOUT)) test(`HND-T76 §1 ${what}: unknown, nothing typed`, async (t) => {
  const { w, s } = open(t); w.b.proc(1, argv(), { own: true, cwd: s.cwd }); assert.equal(await starter(w, s).probe(), 'unknown');
  const r = await tell(() => starter(w, s).act()); assert.equal(r.code, 'start_unknown', r.text); assert.match(r.text, /alder/); assert.equal(w.typed.length, 0); assert.equal(w.asked, 0);
});

const OTHER = {
  'a script for another conversation': (w, s) => w.b.proc(1, ['bash', SCRIPT, '--resume', U(9)], { own: true, cwd: s.cwd }),
  '--continue in another folder': (w) => w.b.proc(1, ['bash', SCRIPT, '--continue'], { own: true, cwd: w.b.home }),
  'a claude with -c in another folder': (w) => w.b.proc(1, [C, '-c'], { own: true, cwd: w.b.home }),
  'a shell that reads the transcript': (w, s) => w.b.proc(1, ['bash', '-c', `tail -f ${s.transcript.path}`], { own: true, cwd: s.cwd }),
};
for (const [what, other] of Object.entries(OTHER)) test(`HND-T76 §2 ${what}: started, once`, async (t) => {
  const { w, s } = open(t); other(w, s); assert.equal(await starter(w, s).probe(), 'not_done'); const r = await tell(() => starter(w, s).act()); assert.equal(r.code, 'fine', r.text); assert.equal(w.typed.length, 1);
});
test('HND-T76 §2 the window was begun with "sh -c" around this very conversation, and its Claude is gone: started, once', async (t) => {
  const w = resumeBox(t), first = w.b.proc(1, ['sh', '-c', `bash -lc '${C} --resume ${ID}; exec bash'`], { stat: 'Ss' }); w.b.proc(first.pid, ['bash'], { stat: 'S+' });
  const s = row(w.b, 'alder', 1, { pane: w.b.pane('alder', { root: first }) }); assert.equal(await starter(w, s).probe(), 'not_done');
  const r = await tell(() => starter(w, s).act()); assert.equal(r.code, 'fine', r.text); assert.equal(w.typed.length, 1);
});

// Keys that ask the last question where writer C's keys ask it: the text stands there, the Enter does not come yet.
function lastKeys(w, before, { clears = true } = {}) {
  const keys = w.keys(), shell = keys.shell, seen = { entered: 0, codes: [] };
  const hand = (p) => { const h = shell(p); const ask = async (o, go) => { before(); const code = await o.last(); seen.codes.push(code); if (code) return { sent: false, code }; seen.entered += 1; return go(); };
    return { ...h, type: (l, o) => ask(o, () => h.type(l)).then((r) => { if (!r.sent && !clears) w.line.set(p.pane, l); return r; }), enter: (l, o) => ask(o, () => { w.line.delete(p.pane); return h.type(l); }) }; };
  return { seen, start: (s) => openResume({ box: w.box, keys: { ...keys, shell: hand }, config: w.config, say, sleep: w.box.sleep }).start(s) };
}
test('HND-T76 §3 nobody comes between: the last look says go on', async (t) => {
  const { w, s } = open(t), k = lastKeys(w, () => {}); assert.equal((await tell(() => k.start(s).act())).code, 'fine'); assert.deepEqual(k.seen.codes, [null]); assert.equal(w.typed.length, 1);
});
test('HND-T76 §3 started by hand elsewhere in the gap: no Enter, and it counts as open', async (t) => {
  const { w, s } = open(t); let p; const k = lastKeys(w, () => { p = w.b.proc(1, [C, '--resume', ID], { own: true }); });
  const r = await tell(() => k.start(s).act()); assert.equal(r.code, 'fine', r.text); assert.deepEqual(r.v, { typed: false, pid: p.pid }); assert.equal(k.seen.entered, 0); assert.equal(w.live(ID).length, 1);
});
test('HND-T76 §3 the same, and our line still stands in the window: said, because an Enter there would open it twice', async (t) => {
  const { w, s } = open(t), k = lastKeys(w, () => w.b.proc(1, [C, '--resume', ID], { own: true }), { clears: false });
  assert.equal((await tell(() => k.start(s).act())).code, 'start_unknown'); assert.equal(k.seen.entered, 0);
});
test('HND-T76 §3 two of them in the gap = opened_twice ; one about to start = start_unknown', async (t) => {
  const { w, s } = open(t), k = lastKeys(w, () => { for (let i = 0; i < 2; i++) w.b.proc(1, [C, '--resume', ID], { own: true }); }); assert.equal((await tell(() => k.start(s).act())).code, 'opened_twice'); assert.equal(k.seen.entered, 0);
  const b = open(t), j = lastKeys(b.w, () => b.w.b.proc(1, ['bash', SCRIPT, '--model', 'opus', '--resume', ID], { own: true })); assert.equal((await tell(() => j.start(b.s).act())).code, 'start_unknown'); assert.equal(j.seen.entered, 0);
});
test('HND-T76 §3 the Enter for a line of a killed run asks the same', async (t) => {
  const { w, s } = open(t); w.line.set(s.pane, 'our own line'); const k = lastKeys(w, () => w.b.proc(1, [C, '--resume', ID], { own: true }));
  assert.equal((await tell(() => k.start(s).act({ own: true }))).code, 'start_unknown'); assert.deepEqual(k.seen, { entered: 0, codes: ['start_unknown'] });
});

test('HND-T76 §4 a copy (--fork-session) has another id in its file: this one is started', async (t) => {
  const { w, s } = open(t), p = w.b.proc(1, [C, '--resume', ID, '--fork-session'], { own: true }); w.b.sessionFile(p.pid, { sessionId: U(70), status: 'idle' });
  assert.equal(await starter(w, s).probe(), 'not_done'); const r = await tell(() => starter(w, s).act()); assert.equal(r.code, 'fine', r.text); assert.equal(w.typed.length, 1);
});
test('HND-T76 §4 a copy without a file yet, or with a file of somebody else: unknown', async (t) => {
  const { w, s } = open(t), p = w.b.proc(1, [C, '--resume', ID, '--fork-session'], { own: true }); assert.equal(await starter(w, s).probe(), 'unknown');
  w.leftover(p.pid, U(70)); assert.equal(await starter(w, s).probe(), 'unknown'); assert.equal((await tell(() => starter(w, s).act())).code, 'start_unknown'); assert.equal(w.typed.length, 0);
});

const cutBy = { 'shorter than the desk saw it': (x) => x.subarray(0, x.indexOf(10) + 1), 'cut in a line': (x) => Buffer.concat([x, Buffer.from('{"type":"assist')]), 'zero bytes at the end': (x) => Buffer.concat([x, Buffer.alloc(4096)]),
  'zero bytes, then a line end': (x) => Buffer.concat([x, Buffer.alloc(4096), Buffer.from('\n')]), empty: () => Buffer.alloc(0), 'only zero bytes': (x) => Buffer.alloc(x.length), 'its last line end gone': (x) => x.subarray(0, -1) };
for (const [what, cut] of Object.entries(cutBy)) test(`HND-T76 §5 ${what}: no sums, the session is named, and only the owner's word lets it through`, async (t) => {
  const { s } = open(t), file = s.transcript.path; writeFileSync(file, cut(readFileSync(file))); if (what === 'its last line end gone') s.transcript.bytes -= 1;
  await assert.rejects(verify.sums(s), (e) => e.code === 'transcript_cut' && e.session === 'alder' && /alder/.test(e.message) && Boolean(e.reason));
  const v = await verify.sums(s, { cutOk: true }); assert.equal(v.cut, true); assert.equal(v.bytes, readFileSync(file).length); assert.equal(await verify.prefix(s, v), true);
});
test('HND-T76 §5 whole, also when it grew after the look or has an old hole far from its end: sums, and no mark', async (t) => {
  const { w, s } = open(t); assert.equal('cut' in await verify.sums(s), false); appendFileSync(s.transcript.path, w.b.said('m')); assert.equal('cut' in await verify.sums(s, { cutOk: true }), false);
  writeFileSync(s.transcript.path, Buffer.concat([Buffer.alloc(100), Buffer.from(`\n${w.b.said('m', 'y'.repeat(70_000))}`)])); assert.ok((await verify.sums(s)).sha256);
  assert.equal(await verify.sums({ ...s, transcript: null }), null);
});

const HEAD = 'From the desk, x, P-900001:', MB = 1024 * 1024;
test('HND-T76 §6 a message behind the damage', async (t) => {
  const { w, s } = open(t), old = readFileSync(s.transcript.path), from = old.length, msg = Buffer.from(w.b.asked(`${HEAD}\nHANDOVER ${RUN}: resume.`)), other = Buffer.from(w.b.said('m', 'y'));
  const say1 = async (...parts) => { writeFileSync(s.transcript.path, Buffer.concat([old, ...parts])); return verify.told(s, HEAD, RUN, { from }); }, zero = (n) => Buffer.alloc(n), half = Buffer.from('{"type":"assist');
  assert.equal(await say1(other), false); assert.equal(await say1(msg), true);
  assert.equal(await say1(zero(100), msg), true, 'zero bytes before it'); assert.equal(await say1(zero(3 * MB + 7), msg), true, 'more zero bytes than a slice');
  assert.equal(await say1(half, msg), null, 'joined to half a line'); assert.equal(await say1(half, zero(9), msg), null); assert.equal(await say1(half, zero(2 * MB), msg), null, 'joined, and endless');
  assert.equal(await say1(msg.subarray(0, -9)), null, 'cut itself'); assert.equal(await say1(half, msg, msg), true, 'one of two is whole'); assert.equal(await say1(half, other), false, 'damage that does not name it');
  assert.equal(await say1(Buffer.from(w.b.said('m', 'y'.repeat(2 * MB)))), false, 'a long line without damage');
});
test('HND-T76 §6 the answer behind zero bytes is found; a damaged one is no answer', async (t) => {
  const { w, s } = open(t), from = readFileSync(s.transcript.path).length, back = w.b.said('m', `HANDOVER ${RUN} BACK alder`);
  appendFileSync(s.transcript.path, Buffer.concat([Buffer.from('{"half'), Buffer.from(back)])); assert.equal(await verify.marker(s, RUN, { from }), false);
  appendFileSync(s.transcript.path, Buffer.concat([Buffer.alloc(300), Buffer.from(back)])); assert.equal(await verify.marker(s, RUN, { from }), true);
});

test('HND-T76 §7 open twice: both windows by name', () => {
  const now = (...l) => ({ sessions: l.map(([name, sessionId]) => ({ name, sessionId })) });
  assert.deepEqual(verify.doubles(now(['alder', ID], ['birch', U(2)], ['hand', ID])), ['alder', 'hand']); assert.deepEqual(verify.doubles(now(['alder', ID], ['a', null], ['b', null])), []);
});
