// MOD-T41 [sev:critical] Dev Desk T-0425: after disconnect nothing of Claude sessions runs, writes or types.
// Owner words (2027-01-01, verbatim): "as of now the dev desk is ... in hard way connected to our Q server, our Mac, our login IDs ... anyone can start using it"
// §1 stop waits for the round in flight, then no row is written, while a clock of the same beat goes on for four beats · §2 a round that hangs is cut before the limit of a stop: no half part, state off
// §3 collect() cut in the middle of its rows: whole parts stay, no transaction is open, the settings of the connection are as before
// §4 a restart in flight: no new key into a pane that still has its Claude; a pane after /exit gets its Claude back first
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import def from '../src/modules/sessions/index.mjs';
import { collect } from '../src/collector.mjs';
import { openRestarter } from '../src/sessions.mjs';
import { desk, sid, until } from './helpers/mod-sessions-kit.mjs';

// A git that says that it was asked and waits for a file, deaf to the 3 s limit of the round: it holds a round where the test wants it.
function slowGit(t, d) {
  const bin = join(d.root, 'bin'), asked = join(d.root, 'asked'), go = join(d.root, 'go'); mkdirSync(bin); writeFileSync(join(bin, 'git'), `#!/bin/sh\ntrap '' TERM\necho x >> '${asked}'\nwhile [ ! -e '${go}' ]; do sleep 0.05; done\necho main\n`); chmodSync(join(bin, 'git'), 0o755);
  const was = process.env.PATH; process.env.PATH = `${bin}${delimiter}${was}`; t.after(() => { process.env.PATH = was; writeFileSync(go, ''); });
  return { asked: () => existsSync(asked), go: () => writeFileSync(go, '') };
}
test('MOD-T41 §1 stop waits for the round in flight; after it no row of the flow tables changes', async (t) => {
  const d = desk(t); d.session(1); const git = slowGit(t, d), m = d.modules([def]); assert.equal((await m.connect('sessions')).ok, true); await until('the round asks git', git.asked);
  let ended = false; const off = m.disconnect('sessions').then(() => { ended = true; }); await until('closed to requests', () => m.state('sessions') === 'off'); for (let i = 0; i < 20; i++) await new Promise(setImmediate);
  assert.equal(ended, false, 'the round still runs, so the stop is not over'); git.go(); await off; assert.equal(m.state('sessions'), 'off', m.list()[0].reason);
  assert.equal(d.agents(), 1, 'the round in flight came to its end'); const was = d.tables(); d.session(2); let beats = 0; const beat = setInterval(() => { beats++; }, 100); await until('four beats', () => beats >= 4); clearInterval(beat); assert.equal(d.tables(), was);
});
test('MOD-T41 §2 a round that hangs is cut: the stop ends in its time and nothing of that round is written', async (t) => {
  const d = desk(t); d.session(1); const git = slowGit(t, d), m = d.modules([def]); assert.equal((await m.connect('sessions')).ok, true); await until('the round asks git', git.asked);
  await m.disconnect('sessions'); assert.equal(m.state('sessions'), 'off', m.list()[0].reason); assert.equal(d.agents(), 0, 'cut before the rows'); d.flowDb.exec('BEGIN'); d.flowDb.exec('ROLLBACK');
});
test('MOD-T41 §3 collect() with a signal: cut between two parts, never inside one', async (t) => {
  const d = desk(t); for (let i = 1; i <= 450; i++) d.session(i); const cut = new AbortController(), auto = () => Object.values(d.flowDb.prepare('PRAGMA wal_autocheckpoint').get())[0]; d.flowDb.exec('PRAGMA journal_mode = WAL'); const before = auto();
  const round = (more) => collect({ db: d.flowDb, claudeProjectsDir: d.site.projectsDir, procRoot: join(d.root, 'no-proc'), runGit: async () => null, ...more });
  await assert.rejects(round({ signal: cut.signal, note: (name) => { if (name === 'collect store' && d.agents() > 0) cut.abort(); } }), /cut/);
  const n = d.agents(); assert.ok(n > 0 && n < 450, `${n} rows, whole parts only`); assert.equal(auto(), before); d.flowDb.exec('BEGIN'); d.flowDb.exec('ROLLBACK');
  await assert.rejects(round({ signal: AbortSignal.abort() }), /cut/); assert.equal(d.agents(), n); await round({}); assert.equal(d.agents(), 450, 'the next round makes it whole');
});

// Two panes with a Claude each, in memory: what is typed, and which process runs.
function panes() {
  const keys = [], list = [1, 2].map((n) => ({ id: `%${n}`, sh: 100 * n, pid: 100 * n + 1, run: true, text: n === 1 ? '' : 'esc to interrupt', typed: '', uuid: sid(n) })), by = (id) => list.find((p) => p.id === id); let onExit = () => {}, hold = false;
  const ok = (stdout = '') => ({ code: 0, stdout, stderr: '' });
  const exec = async (cmd, a) => {
    if (cmd === 'ps') return ok(list.flatMap((p) => [`${p.sh} 1 Ss -bash`, ...(p.run ? [`${p.pid} ${p.sh} Sl+ claude --resume ${p.uuid}`] : [])]).join('\n'));
    if (cmd === 'cat') { const p = list.find((x) => a[0] === `/proc/${x.pid}/cmdline`); return p ? ok(['claude', '--resume', p.uuid].join('\0') + '\0') : { code: 1, stdout: '', stderr: '' }; }
    if (cmd === 'readlink') return ok('/work\n'); if (cmd !== 'tmux') return { code: 1, stdout: '', stderr: '' };
    if (a[0] === 'list-panes') return ok(list.map((p) => [p.id, `s${p.sh}`, '0.0', p.sh, 'claude'].join('\t')).join('\n')); const p = by(a[a.indexOf('-t') + 1]);
    if (a[0] === 'display-message') return ok('0|0|0\n'); if (a[0] === 'capture-pane') return ok(p.text);
    if (a[0] === 'send-keys') { const k = a.slice(3); keys.push([p.id, k.at(-1)]); if (k[0] === '-l') p.typed += k[1]; else if (k[0] === 'C-u') p.typed = ''; else if (k[0] === 'Enter') { const line = p.typed; p.typed = ''; if (line === '/exit') { if (hold) onExit(p); else p.run = false; } else if (line.startsWith('claude ')) { p.run = true; p.pid += 10; } } return ok(); }
    return ok();
  };
  return { exec, keys, by, holdExit: (f) => { hold = true; onExit = f; } };
}
test('MOD-T41 §4 a restart in flight: the pane after /exit gets its Claude back, the busy one gets no more keys, and a later call is refused', async (t) => {
  const d = desk(t); d.session(1); d.session(2); const w = panes(); let out = null; w.holdExit((p) => { out = p; });
  const r = openRestarter({ exec: w.exec, projectsDir: d.site.projectsDir, pollMs: 5, busyWaitMs: 60_000, exitWaitMs: 60_000, startWaitMs: 60_000 });
  const run = r.restart({ force: true }); await until('/exit is typed in the first pane', () => out); await until('the second pane got Escape', () => w.keys.some(([p, k]) => p === '%2' && k === 'Escape'));
  let ended = false; const stop = r.stop().then(() => { ended = true; }); for (let i = 0; i < 20; i++) await new Promise(setImmediate); assert.equal(ended, false, 'a pane without its Claude holds the stop'); out.run = false; await stop;
  const rows = (await run).sessions; assert.equal(w.by('%1').run, true, 'its Claude is typed again'); assert.deepEqual(w.keys.filter(([p]) => p === '%2').map(([, k]) => k), ['Escape']); assert.equal(rows.find((x) => x.pane === '%2').why, 'sessions_off');
  const n = w.keys.length; await assert.rejects(r.restart({ force: true }), (e) => e.code === 'no_tmux' && /off/.test(e.message)); await assert.rejects(r.scan(), /off/); assert.equal(w.keys.length, n);
});
