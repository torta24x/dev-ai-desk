// HND-T79 [sev:critical] Dev Desk T-0247: the engine's share of the reviews of parts 2 and 3 (rework2.md 4, rework3.md 2, 4, 5).
// Lead's ruling: "a refused packet gets ONE automatic message with the part names, new number, through the journal; then packetMin starts again; the second refusal is the owner's"
// HND-T79 s1 notes without a part: one message names the part, the new notes are taken, the run goes on by itself
// HND-T79 s2 still wrong after it: no second message, the owner is asked after packetMin; a crash around the message never sends it twice
// HND-T79 s3 a secret in the notes: the message names the part and does not repeat the secret
// HND-T79 s4 notes that are only being written are not refused
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync, utimesSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { CODES, say } from '../src/handover-contract.mjs';
import { ownerCard } from '../src/handover-orders.mjs';
import { makeWorld, TWO } from './fixtures/handover/world-box.mjs';
import { cameBack, clean, closed, packetOf, ready, told, waits } from './fixtures/handover/world-checks.mjs';

const FAST = { sessions: TWO, config: { pollSec: 20, idleQuietSec: 40 } };
const MARK = ['sk', 'ant', 'oat01', 'MadeUpSecretOfThePacketTest0123456789'].join('-');
// Every file of the run folders and of the store (also its side files) that holds the secret.
const holds = (w) => { const has = (f) => readFileSync(f, 'latin1').includes(MARK); return [...readdirSync(w.runsDir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && has(join(e.parentPath, e.name))).map((e) => relative(w.runsDir, join(e.parentPath, e.name))),
  ...readdirSync(dirname(w.file)).filter((f) => f.startsWith(basename(w.file)) && has(join(dirname(w.file), f)))]; };
// oak writes notes that spoil() has changed; on the automatic message it writes them as mend() says.
async function world(t, spoil, mend = (x) => x) {
  const w = await makeWorld(t, FAST); const path = (m) => join(w.runsDir, m.run, 'packets', 'oak.md'); let good = null;
  const put = (p, text) => { writeFileSync(p, text); utimesSync(p, w.clock() / 1000, w.clock() / 1000); };
  w.onTold = (m) => { if (m.name !== 'oak') return;
    if (m.kind === 'pause') w.later(4001, () => { good = readFileSync(path(m), 'utf8'); put(path(m), spoil(good)); });
    if (m.kind === 'other') w.later(500, () => put(path(m), mend(good))); };
  w.asks = () => w.told.filter((m) => m.name === 'oak' && m.kind === 'other'); return w;
}
const noNext = (x) => x.replace(/## NEXT\n.*\n/, '');

test('HND-T79 s1 one message, and it goes on', async (t) => {
  const w = await world(t, noNext); const v = await w.start(); ready(w, v); assert.equal(w.asks().length, 1); const m = w.asks()[0].text;
  assert.match(m, /is not complete/); assert.match(m, /Parts to write again: NEXT \(1 to 3 lines\)\./); assert.ok(m.includes(join(v.run.dir, 'packets', 'oak.md'))); assert.match(m, /only once/); assert.match(packetOf(v, 'oak'), /## NEXT\n1\. count the pears of oak/);
  const numbers = w.pressed.filter((p) => p.paste && p.name === 'oak').map((p) => /P-(\d+):/.exec(p.keys)[1]); assert.equal(new Set(numbers).size, 2, 'a number of its own'); assert.equal(w.told.filter((x) => x.name === 'elm' && x.kind === 'other').length, 0); clean(w);
});
test('HND-T79 s2 wrong again: the owner', async (t) => {
  const w = await world(t, noNext, noNext); const v = await w.start(); waits(v, 'packet_bad'); assert.deepEqual(v.waiting.names, ['oak']); assert.equal(w.asks().length, 1); assert.equal(w.exits.length, 0);
  assert.ok(Date.parse(v.waiting.at) - w.asks()[0].at >= w.config.packetMin * 60_000 - 1000, 'packetMin begins again with the message'); assert.ok(v.progress.find((p) => p.name === 'oak').actions.includes('snapshot_only'));
  const again = await w.continue(); waits(again, 'packet_bad'); assert.equal(w.asks().length, 1, 'never a second one'); clean(w);
});
for (const [what, arm] of [['after the intent', (w) => { w.dieAt = 'intent rewrite'; }], ['after it was sent', (w) => { const was = w.onTold; w.onTold = (m) => { was(m); if (m.kind === 'other') w.child.kill('SIGKILL'); }; }]]) test(`HND-T79 s2 killed ${what}: once`, async (t) => {
  const w = await world(t, noNext); arm(w); const v = await w.start(); assert.equal(w.crashes, 1); ready(w, v); assert.equal(w.asks().length, 1, told(v)); clean(w);
});
test('HND-T79 s3 a secret', async (t) => {
  const w = await world(t, (x) => x.replace('doing: nothing', `doing: ${MARK}`)); const v = await w.start(); ready(w, v); assert.equal(w.asks().length, 1); const m = w.asks()[0].text; assert.match(m, /may hold a secret/); assert.match(m, /STATUS/); assert.ok(!m.includes(MARK)); assert.ok(!JSON.stringify(v).includes(MARK));
  assert.deepEqual(holds(w), [], 'the notes were written again, so it stands nowhere: folder, log, prompts, store'); assert.ok(!w.log.join('\n').includes(MARK), 'nor in what the service prints');
});
test('HND-T79 s3 a secret that stays in the notes stands only there', async (t) => {
  const bad = (x) => x.replace('doing: nothing', `doing: ${MARK}`), w = await world(t, bad, bad); const v = await w.start(); waits(v, 'packet_secret'); assert.deepEqual(holds(w), [join(v.run.id, 'packets', 'oak.md')]);
  const end = await w.session({ name: 'oak', action: 'snapshot_only' }); ready(w, end); assert.deepEqual(holds(w), [], 'the desk writes its own notes over it'); assert.ok(!w.log.join('\n').includes(MARK));
});
test('HND-T79 s4 still being written', async (t) => {
  const w = await makeWorld(t, FAST); let n = 0; const path = (m) => join(w.runsDir, m.run, 'packets', 'oak.md');
  w.onTold = (m) => { if (m.name === 'oak' && m.kind === 'pause') w.later(4001, () => { const all = readFileSync(path(m), 'utf8'), lines = all.split('\n'); const step = () => { n++; const part = n < 6 ? lines.slice(0, 3 + n).join('\n') : all; writeFileSync(path(m), part); utimesSync(path(m), w.clock() / 1000, w.clock() / 1000); if (n < 6) w.later(15_000, step); }; step(); }); };
  const v = await w.start(); ready(w, v); assert.equal(n, 6); assert.equal(w.told.filter((m) => m.kind === 'other').length, 0); clean(w);
});

// HND-T79 s5 a window that hides Claude from tmux (sh -c around it) is named by the dry run and refused before anything is held or told
test('HND-T79 s5 window_shape', async (t) => {
  const w = await makeWorld(t, FAST); const v = w.sessions.get('oak'), file = join(w.b.procDir, String(v.main.pid), 'stat'), raw = readFileSync(file, 'utf8'), f = raw.slice(raw.lastIndexOf(')') + 2).split(' ');
  f[2] = String(v.shell.pid); writeFileSync(file, `${raw.slice(0, raw.lastIndexOf(')') + 2)}${f.join(' ')}`); // it does not lead its own process group
  for (const dryRun of [true, false]) {
    const r = await w.start({ dryRun }), c = r.checks.filter((x) => x.code === 'window_shape'); assert.equal(c.length, 1, told(r)); assert.match(c[0].words, /oak/); assert.doesNotMatch(c[0].words, /elm/); assert.match(c[0].fix, /plain shell/); assert.equal(r.run.result, 'FAIL');
    assert.ok(!r.checks.some((x) => x.about === 'sessions' && x.level === 'PASS'), 'not called fine beside it'); assert.equal(r.run.state, dryRun ? 'CLOSED' : 'ABORTED'); assert.equal(w.hold(), false); assert.equal(w.pressed.length, 0); assert.equal(w.told.length, 0);
  }
});

// HND-T79 s6 a conversation that is cut at its end when all are parked: nothing is saved over or switched, the owner is asked; on his word it comes back as it is
test('HND-T79 s6 transcript_cut', async (t) => {
  const w = await makeWorld(t, FAST); w.onExit = (n) => { const p = w.sessions.get(n), path = join(w.b.folderOf(p.cwd), `${p.id}.jsonl`); writeFileSync(path, readFileSync(path, 'utf8').slice(0, -20)); };
  const v = await w.start(); waits(v, 'transcript_cut'); assert.equal(v.run.state, 'PARKED', told(v)); assert.deepEqual([...v.waiting.names].sort(), ['elm', 'oak'], 'both are named at once'); assert.ok(w.noneUp() && w.hold()); assert.equal(w.liveAccount(), 'amber'); assert.match(v.waiting.fix, /go on/);
  ready(w, await w.continue()); const end = await w.continue(); cameBack(w, end, { account: 'beryl' }); closed(w, end, { flow: 'advanced3', account: 'beryl' });
  const c = end.checks.find((x) => x.code === 'transcript_cut'); assert.equal(c?.level, 'WARN', 'the record of the closed run says it'); assert.match(c.words, /oak/); assert.match(c.words, /elm/); assert.equal(JSON.parse(readFileSync(join(end.run.dir, 'sums', 'oak.json'), 'utf8')).cut, true);
});
// HND-T79 s7 the same conversation open in two windows at the end: both are named, the run is not closed; one of them closed, it ends
test('HND-T79 s7 opened twice', async (t) => {
  const w = await makeWorld(t, FAST); ready(w, await w.start()); const { b } = w, oak = w.sessions.get('oak'); let main = null;
  w.onTold = (m) => { if (m.kind !== 'resume' || m.name !== 'elm') return; w.later(1000, () => {
    const pane = b.pane('twin', { cwd: oak.cwd }); main = b.proc(pane.pid, ['/opt/node/bin/claude', '--resume', oak.id], { cwd: oak.cwd, stat: 'Sl+' }); pane.cmd = 'claude';
    const key = `twin:@9.${pane.id}`; w.sessions.set('twin', { ...oak, name: 'twin', pane, shell: b.procs.get(pane.pid), main, key, kids: [], box: '', line: '' });
    writeFileSync(join(b.sessionsDir, `${main.pid}.json`), JSON.stringify({ pid: main.pid, procStart: String(main.start), sessionId: oak.id, cwd: oak.cwd, status: 'idle', tmux: key })); }); };
  const v = await w.continue(); waits(v, 'opened_twice'); assert.equal(v.run.state, 'VERIFYING', told(v)); assert.deepEqual([...v.waiting.names].sort(), ['oak', 'twin']); assert.ok(w.hold());
  w.sessions.delete('twin'); b.procs.delete(main.pid); rmSync(join(b.procDir, String(main.pid)), { recursive: true }); rmSync(join(b.sessionsDir, `${main.pid}.json`));
  closed(w, await w.continue(), { flow: 'advanced3', account: 'beryl' });
});
// HND-T79 s8 a helper that begins after the last look: the exit question is not answered, the session stays, the owner is told
test('HND-T79 s8 work_started', async (t) => {
  const w = await makeWorld(t, FAST); const oak = w.sessions.get('oak'); w.onExec = (cmd, a) => { if (cmd === 'tmux' && a[0] === 'send-keys' && a.includes('/exit') && a.includes(oak.pane.id)) oak.helper = 'resting'; };
  const v = await w.start(); assert.equal(v.run.state, 'PARK_STUCK', told(v)); assert.equal(v.waiting.code, 'work_started'); assert.deepEqual(v.waiting.names, ['oak']); assert.deepEqual(w.picks, []); assert.ok(w.up('oak') && w.up('elm'));
});
// HND-T79 s9 the pause message reaches a session whose turn is over while a helper still rests under it
test('HND-T79 s9 the pause goes in beside a helper', async (t) => {
  const w = await makeWorld(t, { ...FAST, sessions: [{ ...TWO[0], helper: 'resting' }, TWO[1]] }); const oak = w.sessions.get('oak'), log = join(w.b.folderOf(oak.cwd), oak.id, 'subagents', 'agent-a1111111111111111.jsonl');
  w.onTold = (m) => { if (m.kind === 'pause' && m.name === 'oak') appendFileSync(log, `${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] } })}\n`); }; // it stops its helper, as the message says
  const v = await w.start(); ready(w, v); assert.equal(w.told.filter((m) => m.kind === 'pause' && m.name === 'oak').length, 1, told(v)); assert.equal(v.progress.find((p) => p.name === 'oak').packet, 'own'); assert.deepEqual(w.picks, []); clean(w);
});

// HND-T79 s10 one of our conversations is also open outside tmux at the end: named with its process, the run is not closed
test('HND-T79 s10 opened twice, outside tmux', async (t) => {
  const w = await makeWorld(t, FAST); ready(w, await w.start()); const { b } = w, oak = w.sessions.get('oak'); let p = null;
  w.onTold = (m) => { if (m.kind === 'resume' && m.name === 'elm') w.later(1000, () => { p = b.proc(1, ['/opt/node/bin/claude', '--resume', oak.id], { own: true, stat: 'S' }); }); };
  const v = await w.continue(); waits(v, 'opened_twice'); assert.deepEqual(v.waiting.names, [`oak (process ${p.pid}, outside its window)`]); assert.ok(w.hold());
  b.procs.delete(p.pid); rmSync(join(b.procDir, String(p.pid)), { recursive: true }); closed(w, await w.continue(), { flow: 'advanced3', account: 'beryl' });
});
// HND-T79 s11 a Claude that ps shows under the name of its version is seen by the look, as the park sees it
test('HND-T79 s11 a Claude under another name', async (t) => {
  const w = await makeWorld(t, FAST), p = w.b.proc(1, ['2.1.400', '-p', 'sweep'], { own: true }); symlinkSync('/home/made-up/.local/share/claude/versions/2.1.400', join(w.b.procDir, String(p.pid), 'exe'));
  const r = await w.start({ dryRun: true }), c = r.checks.find((x) => x.code === 'stray_claude'); assert.ok(c, told(r)); assert.match(c.words, new RegExp(String(p.pid)));
});
// HND-T79 s12 a helper that its session stopped has ended, for the look too: nobody is told to start it again
test('HND-T79 s12 a stopped helper has ended', async (t) => {
  const w = await makeWorld(t, { ...FAST, sessions: [{ ...TWO[0], helper: 'resting' }, TWO[1]] }); const oak = w.sessions.get('oak'), log = join(w.b.folderOf(oak.cwd), oak.id, 'subagents', 'agent-a1111111111111111.jsonl');
  const before = await w.start({ dryRun: true }); assert.notEqual(before.sessions.find((s) => s.name === 'oak').agents[0].running, false);
  appendFileSync(log, `${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] } })}\n`);
  const r = await w.start({ dryRun: true }); assert.equal(r.sessions.find((s) => s.name === 'oak').agents[0].running, false);
});
// HND-T79 s13 every command that a text of the engine gives has whole paths
test('HND-T79 s13 whole paths', () => {
  const bin = join(import.meta.dirname, '..', 'bin', 'handover.mjs'); let n = 0;
  const texts = Object.keys(CODES).flatMap((c) => { const s = say(c); return [s.words, s.fix]; }); for (const c of ['owner_continue', 'to_dead', 'no_way_back', 'pane_draft']) texts.push(...ownerCard({ row: { from: 'a', to: 'b' }, f: { waiting: { ...say(c), names: [], owner: true } }, sessions: [], checks: [] }).lines);
  for (const x of texts) { assert.doesNotMatch(x, /\{cli\}|\bnode bin\//, x); for (const m of x.matchAll(/(\S+) (\S*handover\.mjs)/g)) { n++; assert.deepEqual([m[1], m[2]], [process.execPath, bin], x); } } assert.ok(n >= 20, String(n));
});
test('HND-T79 s13 the command names the places of this engine, not those of the process that asks', () => {
  const lines = ownerCard({ row: { from: 'a', to: 'b' }, f: { waiting: { ...say('to_dead', { cli: 'DESK_HOME=/made/up node handover' }), names: [], owner: true } }, sessions: [], checks: [], cli: 'DESK_HOME=/made/up node handover' }).lines.join('\n'); assert.match(lines, /or run: DESK_HOME=\/made\/up node handover continue/); assert.doesNotMatch(lines, /bin\/handover\.mjs/);
});
