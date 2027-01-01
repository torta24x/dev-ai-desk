// MOD-T60 [sev:critical] Dev Desk T-0425: after a disconnect of Chat and prompts not one more key goes into a tmux window.
// Owner words (2027-01-01, verbatim): "every link connects and disconnects"; the plan: "After disconnect answers, no key reaches a pane."
// MOD-T60 s1 idle: the timer is gone. s2 a deliver that looks at the window when the module goes off types nothing.
// MOD-T60 s3 tmux answers later than the stop may take: nothing afterwards, neither the line nor its Enter.
// MOD-T60 s4 a line that is half typed gets its Enter before the disconnect answers. s5 a key that tmux still holds: the row says it did not stop clean.
// MOD-T60 s6 a real tmux on a socket of its own: a prompt, a chat send and a chat Stop, each cut in flight.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openModules } from './mod-kit.mjs';
import { KEYS, PASS, ROW, chatBase, door, nap, promptExec, reposDef, sendPrompt, sessionsDef, until } from './fixtures/mod-chat-desk.mjs';
import { hasTmux, tmuxBox } from './fixtures/chat/tmux-box.mjs';
import chat from '../src/modules/chat/index.mjs';

process.env.TMUX_TMPDIR = mkdtempSync(join(tmpdir(), 'no-tmux-')); // a call without a socket of its own finds no server at all
const ROUNDS = 300; // ms: 15 times the deliver interval of these tests (20 ms)
async function up(t, o = {}) { const base = chatBase(t, o), mods = openModules({ defs: [chat, sessionsDef(), reposDef()], base }); await mods.startAll(); assert.equal(mods.state('chat'), 'on', JSON.stringify(mods.list())); t.after(() => mods.stopAll()); return { base, mods, exec: base.exec }; }
const later = async (exec, from, why) => { await nap(ROUNDS); assert.deepEqual(exec.calls.slice(from).filter((c) => KEYS.test(c.line)).map((c) => c.line), [], why); };

test('MOD-T60 s1 a prompt that waits is not typed once the module is off', async (t) => {
  const exec = promptExec(), { base, mods } = await up(t, { exec }); await sendPrompt(mods); await until('it was typed while on', () => exec.count(/send-keys/) === 2);
  assert.equal((await mods.disconnect('chat')).ok, true); base.sql("INSERT INTO prompt_messages SELECT thread, 9, at, who, role, text, 'queued' FROM prompt_messages"); const from = exec.calls.length;
  await later(exec, from, 'off'); assert.equal(exec.calls.length, from, 'and not one look at the window');
});
test('MOD-T60 s2 off while it looks at the window: the disconnect waits, nothing is typed', async (t) => {
  const d = door(); let at = 0; const exec = promptExec({ capture: () => { at++; return d.p; } }), { base, mods } = await up(t, { exec }); await sendPrompt(mods); await until('a look in flight', () => at);
  let answered = false; const off = mods.disconnect('chat').then((r) => { answered = true; return r; }); await nap(50); assert.equal(answered, false, 'it waits for the work in flight'); d.open(); assert.equal((await off).ok, true); assert.equal(mods.state('chat'), 'off');
  await later(exec, 0, 'not one key at all'); assert.deepEqual(base.states(), ['queued']);
});
test('MOD-T60 s3 tmux answers after the stop has ended: no line, and no Enter behind a line', async (t) => {
  await t.test('held at the look at the screen', async (t) => {
    const d = door(); let at = 0; const exec = promptExec({ capture: () => { at++; return d.p; } }), { base, mods } = await up(t, { exec }); await sendPrompt(mods); await until('a look in flight', () => at);
    await mods.disconnect('chat'); d.open(); await later(exec, 0, 'the look ended after the disconnect'); assert.deepEqual(base.states(), ['queued']);
  });
  await t.test('held between the line and its Enter', async (t) => {
    const d = door(); const exec = promptExec({ look: () => (exec.count(/send-keys/) ? d.p : null) }), { base, mods } = await up(t, { exec }); await sendPrompt(mods); await until('the line is typed', () => exec.count(/send-keys/) === 1); await until('the look before Enter', () => /display-message/.test(exec.calls.at(-1).line));
    await mods.disconnect('chat'); const from = exec.calls.length; d.open(); await later(exec, from, 'no Enter afterwards'); assert.equal(exec.count(/send-keys/), 1); assert.deepEqual(base.states(), ['queued']);
  });
});
test('MOD-T60 s4 a line that is half typed is ended before the disconnect answers', async (t) => {
  const d = door(); const exec = promptExec({ look: () => (exec.count(/send-keys/) ? d.p : null) }), { base, mods } = await up(t, { exec }); await sendPrompt(mods); await until('the line is typed', () => exec.count(/send-keys/) === 1);
  const off = mods.disconnect('chat'); await nap(50); d.open(); await off; assert.equal(exec.count(/send-keys.* Enter$/), 1); assert.equal(mods.state('chat'), 'off'); assert.deepEqual(base.states(), ['delivered']); await later(exec, exec.calls.length, 'off');
});
test('MOD-T60 s5 a key that tmux itself still holds cannot be taken back: the row says so', async (t) => {
  const d = door(), exec = promptExec(), slow = async (cmd, args) => { const r = await exec(cmd, args); if (args[0] === 'send-keys') await d.p; return r; }; const { mods } = await up(t, { exec: slow }); await sendPrompt(mods); await until('the key is under way', () => exec.count(/send-keys/) === 1);
  await mods.disconnect('chat'); assert.equal(mods.state('chat'), 'failed'); assert.match(mods.list().find((r) => r.kind === 'chat').reason, /did not stop clean: .*tmux/); d.open(); await nap(ROUNDS); assert.equal(exec.count(/send-keys/), 1, 'no Enter behind it');
});

// One real window with the stand-in for Claude in front. hold(re): each tmux call that fits waits at a door before it reaches tmux.
async function real(t, { ctl = {}, ...o } = {}) {
  const box = tmuxBox(t), c = await box.claude('one', { ctl }); const base = chatBase(t, { exec: box.exec, execIn: box.execIn, prompt: { targets: { manager: 'one' } }, chat: { sendOn: true }, site: { projectsDir: join(box.home, '.claude/projects'), sessionsDir: join(box.home, '.claude/sessions') }, ...o }); base.proof(hasTmux);
  base.flowDb.prepare("INSERT INTO flow_agent (id, session, kind, ticket, state, cwd, started, last) VALUES ('a1',?,'lead','T-0001','ended',?,?,?)").run(c.id, join(base.root, 'open'), Date.now() - 5000, Date.now() - 1000);
  const mods = openModules({ defs: [chat, sessionsDef(), reposDef()], base }); await mods.startAll(); t.after(() => mods.stopAll()); assert.ok(mods.part('chat')?.chat, JSON.stringify(mods.list()));
  const hold = (fits) => { const d = door(); let hit = false; box.hooks.push(async (a) => { if (fits(a)) { hit = true; await d.p; } }); return { ...d, seen: () => until('the call that is held', () => hit) }; };
  const quiet = async (why) => { box.clear(); const n = c.bytes().length; await until('no send is under way any more', () => readdirSync(join(base.root, 'locks')).length === 0); await nap(ROUNDS); assert.deepEqual(box.keys().map((k) => k.args), [], `${why}: no key call`); assert.equal(c.bytes().length, n, `${why}: not one byte in the window`); assert.ok(box.alive(), 'the server is there'); };
  return { box, c, base, mods, hold, quiet };
}
const skip = hasTmux ? false : 'tmux is not on this machine';
test('MOD-T60 s6 a real tmux: a prompt is typed while on, and not after', { skip }, async (t) => {
  const x = await real(t); await sendPrompt(x.mods); await until('typed while on', () => x.c.did('submit').length === 1); await until('idle again', () => x.c.session().status === 'idle');
  const h = x.hold((a) => a[0] === 'capture-pane'); await sendPrompt(x.mods, 'the second'); await h.seen(); await x.mods.disconnect('chat'); h.open(); await x.quiet('a prompt'); assert.equal(x.c.did('submit').length, 1); assert.equal(x.base.states().at(-1), 'queued');
});
async function chatUp(t, o) {
  const x = await real(t, { prompt: { enabled: false }, ...o }); const api = x.mods.part('chat').chat; const ask = (method, path, body = {}, q = '') => api.route({ method, path, query: new URLSearchParams(q), who: 'owner1', headers: { 'content-type': 'application/json' }, readBody: async () => ({ passcode: PASS('owner1'), ...body }) });
  await api.ready; assert.equal((await ask('POST', '/api/chat/switch', { send: 'on' })).status, 200); const list = await ask('GET', '/api/chat/sessions', {}, `row=${ROW}`), session = list.body.sessions[0]?.ref; assert.ok(session, JSON.stringify(list.body)); return { ...x, ask, session, send: (text = 'hello') => ask('POST', '/api/chat/send', { row: ROW, session, text, nonce: `made-up-nonce-${text}` }) };
}
const kept = (x) => x.base.sql('SELECT state FROM chat_meta ORDER BY at, rowid').map((r) => r.state);
test('MOD-T60 s6 a real tmux: a chat send that looks at the window is not pasted after', { skip }, async (t) => {
  const x = await chatUp(t), h = x.hold((a) => a[0] === 'capture-pane'); await x.send(); await h.seen(); await x.mods.disconnect('chat'); h.open(); await x.quiet('a chat send'); assert.equal(x.c.did('submit').length, 0); assert.deepEqual(kept(x), ['queued']);
});
test('MOD-T60 s6 a real tmux: a chat send that is pasted gets no Enter after', { skip }, async (t) => {
  const x = await chatUp(t); let pasted = false; x.box.hooks.push(async (a) => { if (a[0] === 'paste-buffer') pasted = true; }); const h = x.hold((a) => pasted && a[0] === 'capture-pane'); await x.send(); await h.seen(); await x.mods.disconnect('chat'); h.open(); await x.quiet('the Enter of a chat send'); assert.equal(x.c.did('submit').length, 0); assert.deepEqual(kept(x), ['sending'], 'on record; the next start says not confirmed and never types it again');
  // 2027-01-01 (T-0425): the old run had not ended in its time, so Connect waits for that; then the row may be connected again.
  await until('the old run has ended', async () => (await x.mods.connect('chat')).ok); assert.deepEqual(kept(x), ['not_confirmed']);
});
test('MOD-T60 s6 a real tmux: a Stop that looks at the window presses no Escape after', { skip }, async (t) => {
  const x = await chatUp(t, { ctl: { mode: 'busy' } }), h = x.hold((a) => a[0] === 'capture-pane'); const stop = x.ask('POST', '/api/chat/stop', { row: ROW, session: x.session }).then(() => 'pressed', (e) => e.code); await h.seen(); await x.mods.disconnect('chat'); h.open(); assert.equal(await stop, 'chat_off'); await x.quiet('a chat Stop'); assert.equal(x.c.did('escape').length, 0);
});
