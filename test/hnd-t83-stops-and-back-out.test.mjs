// HND-T83 [sev:critical] Dev Desk T-0247: the final review at task level, engine part (rework4.md 1, 2, 3, 4, 5, 10, 11). HND-T81 has the whole matrix of
// machine stops; here each ruling stands once, with the words that the owner reads.
// Lead's rulings: "one session that cannot answer never keeps the others from starting. HOLD goes in every end." · "the engine makes a missing window itself"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeWorld, TWO, THREE } from './fixtures/handover/world-box.mjs';
import { cameBack, closed, ready, told, waits } from './fixtures/handover/world-checks.mjs';
import { say } from '../src/handover-contract.mjs';

const FAST = { sessions: TWO, config: { pollSec: 20, idleQuietSec: 40, markerMin: 3 } }, NUL = Buffer.alloc(400);
const actions = (v, name) => v.progress.find((p) => p.name === name).actions, reopened = (w) => w.keeperUp();

// ---- 1 backing out
test('HND-T83 s1 back out while no session can answer: all of them start, and one order takes them as they are', async (t) => {
  const w = await makeWorld(t, { ...FAST, sessions: THREE, limit: true }); ready(w, await w.start({ fromAtLimit: true })); const v = await w.backOut(); waits(v, 'marker_missing'); assert.ok(w.allUp(), `every one was started: ${told(v)}`); assert.equal(w.opens.length, 3);
  for (const n of ['oak', 'ash', 'elm']) assert.deepEqual(actions(v, n), ['send_again', 'accept'], n); assert.ok(v.actions.includes('accept_all') && v.actions.includes('continue_as_live')); assert.match(v.waiting.fix, /It is fine/); assert.match(v.waiting.fix, /continue --as-live/);
  const end = await w.order((e, who) => e.acceptAll(null, who)); assert.equal(end.run.state, 'BACKED_OUT', told(end)); assert.equal(w.hold(), false); assert.equal(w.liveAccount(), 'amber'); assert.ok(end.progress.every((p) => p.state === 'accepted'));
});
test('HND-T83 s1 back out: one that cannot start is named, the others work; it cannot be accepted, and close ends the run', async (t) => {
  const w = await makeWorld(t, FAST); ready(w, await w.start()); w.noStart.add('oak'); const v = await w.backOut(); assert.ok(w.up('elm'), told(v)); assert.equal(v.waiting.owner, true); assert.deepEqual(v.waiting.names, ['oak']);
  assert.deepEqual(actions(v, 'oak'), []); await assert.rejects(w.session({ name: 'oak', action: 'accept' }), (e) => e.code === 'not_now'); assert.ok(v.actions.includes('close') && !v.actions.includes('back_out'), told(v));
  const end = await w.order((e, who) => e.close(null, who)); assert.equal(end.run.state, 'ABORTED', told(end)); assert.ok(end.checks.some((c) => c.code === 'closed_by_order')); assert.equal(w.hold(), false); assert.deepEqual(end.options.notBack.map((x) => x.name), ['oak']); assert.match(end.options.notBack[0].lines.at(-1), /^cd .* && claude --resume/); assert.equal(end.options.endLive.slot, 'amber'); assert.ok(end.checks.some((c) => c.code === 'not_back' && /oak/.test(c.words)));
});
test('HND-T83 s1 back out, and the old account does not work any more: the live one takes over', async (t) => {
  const w = await makeWorld(t, FAST); ready(w, await w.start()); w.dead.add('amber'); const v = await w.backOut(); assert.equal(v.waiting?.owner, true, told(v)); assert.ok(v.actions.includes('continue_as_live')); w.login('coral');
  // These keep the old sign-in in memory (nobody knows if a real Claude reads the file again): the words say what to do then.
  const still = await w.continue({ asLive: true }); assert.equal(still.waiting?.code, 'marker_missing', told(still)); assert.match(still.waiting.fix, /type \/exit in it/); for (const s of w.sessions.values()) { s.box = '/exit'; w.hand(s.name, 'Enter'); }
  const end = await w.continue(); assert.equal(end.run.state, 'BACKED_OUT', told(end)); assert.ok(w.allUp()); assert.ok(end.progress.every((p) => p.marker)); assert.deepEqual(w.bad, []); assert.equal(w.liveAccount(), 'coral'); assert.equal(w.hold(), false); assert.deepEqual(w.lost(), []);
});

// ---- 2, 3 windows after a stop of the machine
test('HND-T83 s2 no tmux: the exact line is said; then every window is made, and the run ends', async (t) => {
  const w = await makeWorld(t, { ...FAST, config: { ...FAST.config, tmuxStart: 'tmux new-session -d -s made-up-boot', keeperStart: 'tmux attach -t made-up-boot' } }); ready(w, await w.start()); w.machineStop();
  const v = await w.continue(); waits(v, 'no_tmux_server'); assert.match(v.waiting.fix, /tmux new-session -d -s made-up-boot/); assert.ok(v.card.lines.join('\n').includes('tmux new-session -d -s made-up-boot')); assert.deepEqual(w.bad, [], 'no server was begun by the engine'); assert.equal(w.typeInShell('tmux new-session -d -s made-up-boot'), true);
  const c = await w.continue(); waits(c, 'no_client'); assert.match(c.waiting.fix, /tmux attach -t made-up-boot/); w.typeInShell('tmux attach -t made-up-boot');
  const end = await w.continue(); cameBack(w, end, { account: 'beryl' }); closed(w, end, { flow: 'advanced3', account: 'beryl' });
});
test('HND-T83 s2 a session of that name with something in it is not touched, and the line for it is given', async (t) => {
  const w = await makeWorld(t, FAST); ready(w, await w.start()); w.machineStop(); reopened(w); w.typeInShell(`tmux new-session -d -s oak -c ${w.home}`); w.sessions.get('oak').line = 'vim notes';
  const v = await w.continue(); assert.equal(v.waiting.code, 'pilot_failed', told(v)); const p = v.progress.find((x) => x.name === 'oak'); assert.equal(p.code, 'window_taken'); assert.match(v.waiting.fix, /tmux attach -t =oak/); assert.match(v.waiting.fix, /claude --resume 0{7}1-/, 'the line stands in the sentence too'); assert.equal(w.sessions.get('oak').line, 'vim notes'); assert.equal(w.opens.length, 0);
  w.sessions.get('oak').line = ''; const end = await w.continue(); cameBack(w, end, { account: 'beryl' }); closed(w, end, { flow: 'advanced3', account: 'beryl' });
});
test('HND-T83 s2 the papers: line C opens a plain shell, and the card says what stays off and how to see that it is on again', async (t) => {
  const w = await makeWorld(t, FAST); const v = await w.start(), sh = readFileSync(join(v.run.dir, 'resume-by-hand.sh'), 'utf8'), card = readFileSync(join(v.run.dir, 'CARD.txt'), 'utf8');
  const c = sh.split('\n# C\n').slice(1).map((x) => x.split('\n')[0]); assert.equal(c.length, 2); for (const l of c) { assert.match(l, /'exec bash -l'$/); assert.doesNotMatch(l, /claude/); }
  assert.match(card, /cc-watchdog/); assert.match(card, /start at boot/); assert.ok(card.includes(`ls ${w.runsDir}/HOLD`)); assert.match(card, /doctor/);
});
test('HND-T83 s2 a stop between the message and its answer: started again and told again, once for each start', async (t) => {
  const w = await makeWorld(t, FAST); ready(w, await w.start()); w.onTold = (m) => { if (m.kind === 'resume' && !w.stops) { w.power = true; w.child.kill('SIGKILL'); } };
  await w.continue(); assert.equal(w.stops, 1); reopened(w); const end = await w.continue(); assert.equal(end.run.state, 'CLOSED', told(end)); assert.ok(w.allUp()); assert.deepEqual(w.bad, []); assert.ok(end.progress.every((p) => p.marker && p.prefix));
});

// ---- 4 abort
test('HND-T83 s4 abort after a stop while pausing: the ended ones are started again, and it does not say that none was ended', async (t) => {
  const w = await makeWorld(t, FAST); w.mute.add('elm pause'); waits(await w.start(), 'packet_missing'); w.machineStop(); reopened(w); const end = await w.abort(); assert.equal(end.run.state, 'ABORTED', told(end)); assert.ok(w.allUp(), told(end)); assert.equal(w.hold(), false);
  assert.deepEqual([...end.options.startedAgain].sort(), ['elm', 'oak']); assert.deepEqual(end.options.notBack, []); assert.equal(w.liveAccount(), 'amber'); assert.deepEqual(w.told.filter((m) => m.kind === 'cancel').map((m) => m.name).sort(), ['elm', 'oak']); assert.deepEqual(w.bad, []);
});
test('HND-T83 s4 one that does not come back is named with its line, and the run ends all the same', async (t) => {
  const w = await makeWorld(t, FAST); w.mute.add('elm pause'); await w.start(); w.machineStop(); reopened(w); w.noStart.add('elm'); const end = await w.abort(); assert.equal(end.run.state, 'ABORTED', told(end)); assert.equal(w.hold(), false); assert.ok(w.up('oak'));
  assert.deepEqual(end.options.notBack.map((x) => x.name), ['elm']); assert.match(end.options.notBack[0].lines.at(-1), /claude --resume/); assert.ok(end.checks.some((c) => c.code === 'not_back' && /elm/.test(c.words))); assert.ok(!end.checks.some((c) => c.code === 'cancel_not_delivered'), 'nobody waits for one that is not there');
});
test('HND-T83 s4 Continue after a stop while pausing goes on: who is gone counts as ended', async (t) => {
  const w = await makeWorld(t, FAST); w.mute.add('elm pause'); await w.start(); w.machineStop(); reopened(w); ready(w, await w.continue()); const end = await w.continue(); assert.equal(end.run.state, 'CLOSED', told(end)); assert.ok(w.allUp()); assert.deepEqual(end.progress.map((p) => [p.name, p.packet]), [['elm', 'desk'], ['oak', 'own']]);
});

test('HND-T83 s4 one that was never ended and is gone with the machine while it goes back out: started and told like the others', async (t) => {
  const w = await makeWorld(t, FAST); w.refuseExit.add('elm'); await w.start(); w.hand('elm', 'Esc'); w.power = true; w.dieAt = 'line oak start done #1'; await w.backOut(); assert.equal(w.stops, 1); reopened(w);
  const end = await w.continue(); assert.equal(end.run.state, 'BACKED_OUT', told(end)); assert.ok(w.allUp()); assert.deepEqual(end.options.notBack, []); assert.deepEqual(w.told.filter((m) => m.kind === 'resume' && m.pid === w.sessions.get(m.name).main.pid).map((m) => m.name).sort(), ['elm', 'oak']);
});
test('HND-T83 s4 a stop before it looked: tmux is asked for with its line, and then it says what it does not know', async (t) => {
  const w = await makeWorld(t, { ...FAST, config: { ...FAST.config, tmuxStart: 'tmux new-session -d -s made-up-boot' } }); w.power = true; w.dieAt = 'state PREFLIGHT #1'; await w.start(); assert.equal(w.stops, 1); const v = await w.continue(); waits(v, 'no_tmux'); assert.match(v.waiting.fix, /tmux new-session -d -s made-up-boot/); w.typeInShell('tmux new-session -d -s made-up-boot'); w.keeperUp();
  const end = await w.continue(); assert.equal(end.run.state, 'ABORTED', told(end)); assert.ok(end.checks.some((c) => c.code === 'stopped_before_look')); assert.equal(w.hold(), false); assert.deepEqual(w.bad, []);
});

// ---- 5 the live file is empty after the stop
for (const both of [false, true]) test(`HND-T83 s5 the live file holds only zero bytes after the switch${both ? ', and both accounts are dead' : ''}`, async (t) => {
  const w = await makeWorld(t, FAST); ready(w, await w.start()); w.dieAt = 'line swap done #1'; w.onRestart = () => { writeFileSync(w.live, NUL); if (both) { w.dead.add('amber'); w.dead.add('beryl'); } w.onRestart = null; };
  const v = await w.continue(); assert.equal(w.crashes, 1); if (!both) { cameBack(w, v, { account: 'beryl' }); closed(w, v, { flow: 'advanced3', account: 'beryl' }); return; }
  assert.equal(v.waiting?.owner, true, told(v)); assert.ok(v.actions.includes('continue_as_live')); assert.equal(w.opens.length, 0); w.login('coral'); const end = await w.continue({ asLive: true }); cameBack(w, end, { account: 'coral' }); assert.equal(end.run.state, 'CLOSED', told(end)); assert.equal(w.hold(), false);
});
test('HND-T83 s5 the new account dies while the sessions come back: the live one takes over', async (t) => {
  const w = await makeWorld(t, { ...FAST, sessions: THREE }); ready(w, await w.start()); let n = 0; w.onStart = () => { if (++n === 2) w.dead.add(w.liveToken()); }; const v = await w.continue(); assert.equal(v.waiting?.owner, true, told(v)); assert.ok(v.actions.includes('continue_as_live'), told(v)); w.login('coral');
  const end = await w.continue({ asLive: true }); assert.equal(end.run.state, 'CLOSED', told(end)); assert.ok(w.allUp()); assert.deepEqual(w.lost(), []); assert.equal(end.options.asLive, true);
});

// ---- 10, 11
test('HND-T83 s10 a stray is named with its tmux session and window; an unfinished sign-in as that', async (t) => {
  const w = await makeWorld(t, FAST); ready(w, await w.start()); w.typeInShell(`tmux new-session -d -s birch -c ${w.home}`); const birch = w.extra.at(-1), p = w.b.proc(birch.shell.pid, ['/opt/node/bin/claude', '--model', 'opus'], { cwd: w.home, stat: 'Sl+' }), q = w.b.proc(1, ['/opt/node/bin/claude', 'auth', 'login'], { own: true });
  const v = await w.continue(); waits(v, 'stray_claude'); assert.match(v.waiting.words, new RegExp(`${p.pid} in tmux session birch, window 0`)); assert.match(v.waiting.words, new RegExp(`${q.pid}, an unfinished sign-in \\(claude auth login\\)`));
});
test('HND-T83 s11 a run of another version is closed by an order, with the lines of who is not open', async (t) => {
  const w = await makeWorld(t, FAST); ready(w, await w.start()); const { DatabaseSync } = await import('node:sqlite'), db = new DatabaseSync(w.file); db.prepare('UPDATE handover_runs SET contract = 0 WHERE id = ?').run(w.runId); db.close();
  const v = await w.view(); assert.deepEqual(v.actions, ['close']); const n = w.units.length, end = await w.order((e, who) => e.close(null, who)); assert.equal(end.run.state, 'ABORTED'); assert.equal(w.hold(), false); assert.equal(w.units.length, n, 'no engine was started'); assert.deepEqual(end.options.notBack.map((x) => x.name).sort(), ['elm', 'oak']); assert.ok(end.checks.some((c) => c.code === 'closed_by_order'));
});
test('HND-T83 s11 sent but never answered: send again looks first; it is there = said, not there = sent once more', async (t) => {
  const w = await makeWorld(t, FAST); w.mute.add('oak resume'); ready(w, await w.start()); const v = await w.continue(); assert.equal(v.waiting.code, 'pilot_failed', told(v)); assert.ok(actions(v, 'oak').includes('send_again'));
  const a = await w.session({ name: 'oak', action: 'send_again' }); assert.equal(a.progress.find((p) => p.name === 'oak').code, 'message_arrived', told(a)); assert.equal(w.count('resume'), 1, 'not sent again'); assert.match(a.waiting.words, /did not answer/);
  const f = join(w.b.folderOf(w.sessions.get('oak').cwd), `${w.sessions.get('oak').id}.jsonl`); writeFileSync(f, readFileSync(f, 'utf8').split('\n').filter((l) => !/From the desk[^\n]*P-\d+/.test(l) || /PACKET WRITTEN/.test(l)).join('\n')); w.mute.clear(); w.told.splice(w.told.findIndex((m) => m.name === 'oak' && m.kind === 'resume'), 1);
  const end = await w.session({ name: 'oak', action: 'send_again' }); cameBack(w, end, { account: 'beryl' }); closed(w, end, { flow: 'advanced3', account: 'beryl' });
});
test('HND-T83 s12 every new code has words and a fix without a hole', () => { for (const c of ['no_tmux_server', 'no_client', 'window_taken', 'window_failed', 'message_arrived', 'not_back', 'closed_by_order', 'engine_changed', 'pilot_failed']) { const s = say(c, { names: ['oak'] }); assert.doesNotMatch(`${s.words} ${s.fix}`, /unknown|undefined|\{/, `${c}: ${s.words} ${s.fix}`); } });

// ---- rework5: what an end says, and the names in it (HND-T85 has the six cases of the second final)
test('HND-T83 s13 the lines of one that is not open: a window only when none is there; a second Claude of the same tmux session; look first where it is not known', async (t) => {
  const w = await makeWorld(t, FAST); await w.start(); const { notOpen } = await import('../src/handover-window.mjs'), box = { ...w.b.box, exec: w.exec }, list = (await w.view()).sessions, oak = list.find((s) => s.name === 'oak'), of = async (...s) => (await notOpen(box, s, '/runs/one')).map((x) => x.lines);
  const START = /^cd .* && claude --resume 0{7}1-/, [there] = await of(oak); assert.equal(there.length, 2); assert.equal(there[0], 'tmux attach -t =oak'); assert.match(there[1], START);
  const [a, b] = await of({ ...oak, name: 'fir:0' }, { ...oak, name: 'fir:1' }); assert.equal(a.length, 3); assert.match(a[0], /^systemd-run --user --scope tmux new-session -d -s fir /); assert.match(b[0], /^tmux new-window -t '?=fir:'? /); assert.equal(b[1], 'tmux attach -t =fir');
  assert.deepEqual(await of({ ...oak, sessionId: null }), [['less /runs/one/resume-by-hand.sh']]);
  const p = w.b.proc(1, ['/opt/node/bin/claude', '--continue'], { cwd: oak.cwd, stat: 'Sl+' }); const [x] = await notOpen(box, [oak], '/runs/one'); assert.equal(x.unsure, true); assert.ok(x.lines.every((l) => !/--resume/.test(l)), 'it may be open there: no line that opens it twice');
  writeFileSync(join(w.b.sessionsDir, `${p.pid}.json`), JSON.stringify({ pid: p.pid, procStart: String(p.start), sessionId: '99999999-0000-4000-8000-000000000000' })); assert.equal((await notOpen(box, [oak], '/runs/one'))[0].unsure, false, 'its own file says that it has another one');
});
test('HND-T83 s13 one of ours that was started by hand is named as ours', async (t) => {
  const w = await makeWorld(t, FAST); ready(w, await w.start()); const s = w.sessions.get('oak'); w.typeInWindow('oak', `cd '${s.cwd}' && claude --resume ${s.id}`); assert.ok(w.up('oak')); const v = await w.continue(); waits(v, 'stray_claude'); assert.match(v.waiting.words, /our session oak, started by hand in tmux session oak, window 0/);
});
test('HND-T83 s13 a slot that the desk named itself is shown with the masked address, and no file has it', async (t) => {
  const w = await makeWorld(t, FAST), slot = 'before-desk-20261225101010123-0a0b0c0d'; w.putSlot('beryl', 1, { slot }); const f = join(w.slots, `${slot}.meta`); writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, 'utf8')), email: 'b***@orchard.example' }), { mode: 0o600 });
  const v = await w.start({ to: slot }); ready(w, v); const text = [v.waiting.words, v.waiting.fix, ...v.card.lines].join('\n'); assert.ok(text.includes(`${slot} (b*** at orchard.example)`), text); assert.deepEqual(Object.keys(v.options.names), [slot]); assert.equal(v.run.to, slot);
  for (const n of ['run.json', 'CARD.txt', 'log.txt']) assert.ok(!/orchard/.test(readFileSync(join(v.run.dir, n), 'utf8')), n);
});
test('HND-T83 s13 what this machine has not set is said by the dry run and by doctor, each with its price', async (t) => {
  const { setupChecks } = await import('../src/handover-setup.mjs'), all = ['proofLock', 'tmuxStart', 'keeperStart', 'windowOptions', 'typerFiles']; assert.deepEqual(setupChecks({ windowOptions: {}, typerFiles: [] }).map((c) => /handover\.(\w+)/.exec(c.words)[1]), all);
  assert.deepEqual(setupChecks({ proofLock: '/a', tmuxStart: 'b', keeperStart: 'c', windowOptions: { '@d': 'e' }, typerFiles: ['f'] }), []); const w = await makeWorld(t, FAST), e = await w.engine(); try { const d = (await e.doctor()).filter((c) => c.code === 'not_set'); assert.ok(d.length >= 3 && d.every((c) => c.level === 'WARN'));
    const v = await e.run(e.begin({ from: 'amber', to: 'beryl', flowAfter: 'advanced3', startedBy: 'owner', door: 'cli', dryRun: true }).id); assert.equal(v.checks.filter((c) => c.code === 'not_set').length, d.length); } finally { e.end(); }
});
test('HND-T83 s14 the first one ends again after each start: after two starts another goes first, all others answer, and only that one is asked for', async (t) => {
  const w = await makeWorld(t, { ...FAST, sessions: THREE }); ready(w, await w.start()); let sick = null; w.onTold = (m) => { if (m.kind === 'resume' && m.name === (sick ??= m.name)) w.later(1500, () => { if (w.up(m.name)) w.die(m.name); }); };
  const v = await w.continue(); waits(v, 'not_started'); assert.deepEqual(v.waiting.names, [sick]); assert.equal(w.opens.filter((o) => o.name === sick).length, 2); for (const p of v.progress.filter((x) => x.name !== sick)) assert.equal(p.state, 'back', `${p.name}: ${told(v)}`);
  sick = 'nobody'; const end = await w.continue(); assert.equal(end.run.state, 'CLOSED', told(end)); assert.ok(w.allUp()); assert.deepEqual(w.faults(), []);
});
