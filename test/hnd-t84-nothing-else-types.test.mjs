// HND-T84 [sev:critical] Dev Desk T-0247: while a handover holds the sessions nothing else of the desk types into them, and the list of what can is true.
// Owner words (2026-12-24, verbatim): "this may happen multiple times on and off between accounts, so to be able to manage that well"
// HND-T84 s1 the chat: a prompt is taken and kept, no key goes out, its time does not run out, and after the hold it is sent once.
// HND-T84 s2 a hold that comes after the looks at the pane, right before the first byte, still stops it. s3 Stop presses no Escape, also when the hold comes while it looks.
// HND-T84 s4 the route and the page say why. s5 docs/handover.md lists every file that can type into tmux, start or end a program, with its rule, and no other.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SCREEN } from './fixtures/chat/pane-sim.mjs';
import { PASS, chatDesk } from './fixtures/chat/chat-desk.mjs';
import { sendDesk } from './fixtures/chat/send-desk.mjs';

const RUN = 'H-20261224-230000-abcd', MIN = 60_000, none = (keys, why) => assert.deepEqual(keys, [], `${why}: not one key`);
const working = (w) => { w.file.status = 'busy'; w.screen = SCREEN.busyHint; };

test('HND-T84 s1 the prompt waits for the end of the handover, however long, and is then sent once', async (t) => {
  const x = await sendDesk(t); x.world.held = RUN; const a = await x.put(), b = await x.put({ text: 'the second one' }); assert.equal(a.state, 'queued');
  for (let i = 0; i < 4; i++) { x.later(9 * MIN); await x.round(); } none(x.sim.calls, 'held, and not one look at the window'); for (const p of [a, b]) { assert.equal(x.stateOf(p.id), 'queued'); assert.equal(x.send.whyOf(p.id), 'handover_open'); }
  x.world.held = 'unknown'; await x.round(); none(x.keys(), 'a hold that names no run');
  x.world.held = null; for (let i = 0; i < 12; i++) { x.later(5000); await x.round(); } assert.equal(x.sim.pastes(), 2, `each once: ${x.stateOf(a.id)}, ${x.stateOf(b.id)}`); assert.notEqual(x.stateOf(a.id), 'queued'); assert.notEqual(x.stateOf(b.id), 'queued');
});
test('HND-T84 s1 after the handover the usual time counts again, and a cancel works while it holds', async (t) => {
  const x = await sendDesk(t); x.w.file.status = 'busy'; x.world.held = RUN; const a = await x.put(), b = await x.put(); x.send.cancel({ who: 'owner1', id: b.id }); assert.equal(x.stateOf(b.id), 'cancelled');
  x.later(30 * MIN); await x.round(); x.world.held = null; x.later(9 * MIN); await x.round(); assert.equal(x.stateOf(a.id), 'queued'); x.later(2 * MIN); await x.round(); assert.equal(x.stateOf(a.id), 'failed'); none(x.keys(), 'busy to its end');
});
test('HND-T84 s2 the hold comes between the look and the first byte', async (t) => {
  const x = await sendDesk(t); x.sim.on('sleep', 1, () => { x.world.held = RUN; }); const a = await x.put(); await x.settle(); assert.equal(x.sim.calls.filter((c) => c.args[0] === 'load-buffer').length, 0); none(x.keys(), 'held on the way');
  assert.equal(x.stateOf(a.id), 'queued', 'kept, not lost'); x.world.held = null; await x.round(3); assert.equal(x.sim.pastes(), 1);
});
test('HND-T84 s3 Stop presses nothing', async (t) => {
  const x = await sendDesk(t); working(x.w); const stop = () => x.send.stop({ who: 'owner1', session: x.session, askPasscode: false });
  x.world.held = RUN; await assert.rejects(stop(), (e) => e.code === 'handover_open' && /handover/i.test(e.message)); none(x.keys(), 'held');
  x.world.held = null; x.sim.on('sleep', 1, () => { x.world.held = RUN; }); await assert.rejects(stop(), (e) => e.code === 'handover_open'); none(x.keys(), 'held while it looks');
  x.world.held = null; assert.equal((await stop()).stopped, true, 'and it can be pressed again at once');
});
test('HND-T84 s4 the route tells why, and the page has the words', async (t) => {
  let run = RUN; const x = await chatDesk(t, { held: () => run }); const sent = await x.call('local', 'owner1', 'POST', '/api/chat/send', x.body()); assert.equal(sent.status, 202, sent.text); await x.tick(); none(x.sim.keys(), 'held');
  const rows = (await x.call('local', 'owner1', 'GET', `/api/chat/rows?row=${x.row}&session=${x.ref}`)).json; assert.deepEqual([rows.sends[0].state, rows.sends[0].why], ['queued', 'handover_open']);
  working(x.sim.w); const stop = await x.call('local', 'owner1', 'POST', '/api/chat/stop', { row: x.row, session: x.ref, passcode: PASS('owner1') }); assert.deepEqual([stop.status, stop.json.error], [409, 'handover_open']); run = null;
  const js = readFileSync(new URL('../public/chat.js', import.meta.url), 'utf8'); for (const name of ['WHY', 'ERRORS']) assert.match(new RegExp(`const ${name} = \\{[\\s\\S]*?\\};`).exec(js)[0], /handover_open: '[^']*handover[^']*'/, `${name} in the page`);
});

// What can reach a session: a word of tmux that types, opens or ends something; a signal; a program that is started with a command from outside.
const ROOT = new URL('..', import.meta.url).pathname, CAN = /\b(?:send-keys|paste-buffer|respawn-(?:pane|window)|split-window|new-window|new-session|kill-(?:pane|window|session|server)|run-shell|pipe-pane)\b|\btypeLine\(|\bopenChatPane\(|\.kill\(|\bpkill\b|\bkillall\b|\bspawn(?:Sync)?\(\s*(?:cmd|command|opts|[a-z]+\.command|['"`](?:claude|tmux|bash|sh)\b)|--resume\b.*\$\{/;
const code = (text) => text.split('\n').filter((l) => !/^\s*(?:\/\/|#|\*|\/\*)/.test(l)).map((l) => l.replace(/\s\/\/ .*$/, '')).join('\n');
const walk = (dir) => readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : /\.(?:mjs|js|sh|py)$/.test(e.name) ? [`${dir}/${e.name}`] : []));
const listed = () => { const part = /## What can type into a session\n([\s\S]*?)(?=\n## )/.exec(readFileSync(join(ROOT, 'docs/handover.md'), 'utf8'))?.[1] ?? ''; return part.split('\n').map((l) => /^\| `([^`]+)` \| ([^|]+) \| ([^|]+) \| ([^|]+) \|$/.exec(l)).filter(Boolean).map(([, file, does, rule, why]) => ({ file, does, rule: rule.trim(), why: why.trim() })); };
test('HND-T84 s5 the list in docs/handover.md is true', () => {
  const can = ['src', 'bin', 'scripts', 'manager'].flatMap(walk).filter((f) => CAN.test(code(readFileSync(join(ROOT, f), 'utf8')))).sort(), rows = listed();
  assert.ok(can.includes('src/sessions.mjs') && can.includes('src/chat-pane.mjs'), 'the search finds the ones we know'); assert.deepEqual(rows.map((r) => r.file).sort(), can, 'a file that can reach a session must be in the list, and no other');
  for (const r of rows) { assert.ok(['asks', 'the run itself', 'no need'].includes(r.rule), `${r.file}: ${r.rule}`); assert.ok(r.why.length > 15, `${r.file}: a reason`); if (r.rule === 'asks') assert.match(code(readFileSync(join(ROOT, r.file), 'utf8')), /(?<!\.)\bheld\b/, `${r.file} says that it asks`); }
});
