// HND-T25 (T-0247) [sev:critical] what the first review found in the engine, the journal and the papers.
// Owner: "carefully and structure it well"; brief, acceptance 8: "continue picks up at that phase with no double start".
// §1 two Claudes in one tmux session each get their own window · §2 one conversation in two panes has one command · §3 a crontab that cannot be read is said
// §4 only the engine that owns an open run acts, two processes · §5 a proof is never taken from the journal · §6 the store refuses a state that is none, and an end by patch
// §7 the card finds each kind of claude program · §8 a locked store does not hold the page · §9 one wide mask · §10 local time · §11 a killed run goes on
// §12 the words of a stray Claude · §13 the board gives nobody the handover block · §14 the card names the web page only when it is on
// §15 the list by hand says which Claude it leaves out · §16 each command in a text works as it is written
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { ASK, HERE, START, cliBox, HCONF, ROOT, child, dryRun, engine, parts, sessionRow, snapshotOf, store, tempDir, until, uuid, cleanEnv } from './hnd-engine-box.mjs';
import { FILES, STATES, SIDE_STATES, CODES, END_STATES, mask, say } from '../src/handover-contract.mjs';
import { openJournal } from '../src/handover-store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';
import { openPasscodes } from '../src/auth.mjs';
import { calmBox, U } from './fixtures/handover/box.mjs';
import { openSnapshot } from '../src/handover-snapshot.mjs';
import { resumeScript } from '../src/handover-card.mjs';
import { realBox } from '../src/handover.mjs';

const RUN = 'H-20261224-120000-0025';
const row = (more = {}) => ({ id: RUN, kind: 'real', from: 'alpha', to: 'beta', flowAfter: 'advanced3', startedBy: 'owner', door: 'cli', dir: '/made/up', contract: 1, ...more });
const LATER = '2999-01-01T00:00:00.000Z', NEVER = '2000-01-01T00:00:00.000Z';
async function papers(t, sessions) {
  const r = await dryRun(t, tempDir(t), { snap: snapshotOf(sessions) }); const read = (f) => readFileSync(join(r.folder, f), 'utf8'); const sh = read(FILES.resume);
  return { ...r, sh, card: read(FILES.card), block: (name) => sh.split('# ---- ').find((b) => b.includes(`: ${name}   (`)), after: (name, l) => sh.split('# ---- ').find((b) => b.includes(`: ${name}   (`)).split(`\n# ${l}\n`)[1]?.split('\n')[0] };
}

test('HND-T25 §1 two Claudes in one tmux session: each line A picks its own pane, only one line C makes the session', async (t) => {
  const p = await papers(t, [sessionRow('x', 1, { agents: [{ id: 'a', description: 'd', running: true }] }), sessionRow('x:1.0', 2), sessionRow('y', 3)]);
  assert.equal(p.after('x', 'A'), 'tmux attach -t %1'); assert.equal(p.after('x:1.0', 'A'), 'tmux attach -t =x:1.0'); assert.equal(p.after('y', 'A'), 'tmux attach -t =y');
  const cs = ['x', 'x:1.0'].map((n) => [p.sh.indexOf(`: ${n}   (`), p.after(n, 'C')]).sort((a, b) => a[0] - b[0]).map((c) => c[1]);
  assert.match(cs[0], /tmux new-session -d -s x /); assert.match(cs[1], /^tmux new-window -d -t =x: -c /); assert.ok(!cs[1].includes('new-session'));
});
test('HND-T25 §2 one conversation open in two panes: one command, the other says whose it is', async (t) => {
  const p = await papers(t, [sessionRow('y', 5, { why: 'ambiguous_session' }), sessionRow('z', 6, { sessionId: uuid(5), why: 'ambiguous_session' })]);
  assert.equal(p.sh.split(`--resume ${uuid(5)}`).length - 1, 1, 'line B of one block; line C only opens the window'); const other = p.block('y').includes('--resume 0') ? ['z', 'y'] : ['y', 'z'];
  assert.match(p.block(other[0]), new RegExp(`same conversation as ${other[1]}.*not start`, 'i')); assert.doesNotMatch(p.block(other[0]), /^(tmux|cd|systemd-run)/m);
});
test('HND-T25 §3 a crontab that cannot be read throws, so the look says it; no crontab is empty and fine', async () => {
  const cron = (r) => realBox({ home: '/made/up', config: HCONF, exec: async () => r }).crontab();
  assert.equal(await cron({ code: 0, stdout: 'a line\n', stderr: '' }), 'a line\n'); assert.equal(await cron({ code: 1, stdout: '', stderr: 'no crontab for owner\n' }), '');
  for (const r of [{ code: 127, stdout: '', stderr: 'spawn crontab ENOENT' }, { code: 1, stdout: '', stderr: 'Command failed: crontab -l' }, { code: 1, stdout: '', stderr: "can't open your crontab" }]) await assert.rejects(cron(r), undefined, r.stderr);
});

const ENGINE = `import { appendFileSync, existsSync, writeFileSync } from 'node:fs'; const [src, file, run, owner, stale, go] = process.argv.slice(1);
const { openHandoverStore, openJournal } = await import(src); const s = openHandoverStore({ file }); writeFileSync(go + '.' + owner, ''); while (!existsSync(go)) {}
try { s.take(run, owner, stale); await openJournal({ store: s, run, owner }).step({ phase: 4, step: 'exit', session: 'one', probe: () => 'not_done', act: async () => { appendFileSync(file + '.acts', owner); await new Promise((r) => setTimeout(r, 700)); } }); console.log('acted'); } catch (e) { console.log(e.code); }`;
const proc = (args) => new Promise((r) => { const p = spawn(process.execPath, ['--no-warnings', '--input-type=module', '-e', ENGINE, join(ROOT, 'src', 'handover-store.mjs'), ...args], { env: cleanEnv(), stdio: ['ignore', 'pipe', 'inherit'] }); let out = ''; p.stdout.on('data', (d) => { out += d; }); p.on('close', () => r(out.trim())); });
test('HND-T25 §4 two engine processes on one open run: one acts, once', async (t) => {
  const file = join(tempDir(t), 'd.sqlite'), go = `${file}.go`; const s = await store(file); t.after(() => s.end()); s.createRun(row());
  const both = [proc([file, RUN, 'aa', NEVER, go]), proc([file, RUN, 'bb', NEVER, go])]; await until('both ready', () => existsSync(`${go}.aa`) && existsSync(`${go}.bb`)); writeFileSync(go, '');
  assert.deepEqual((await Promise.all(both)).sort(), ['acted', 'run_taken']); assert.equal(readFileSync(`${file}.acts`, 'utf8').length, 2, 'one owner id'); assert.deepEqual(s.steps(RUN).map((x) => x.what), ['intent', 'done']);
});
test('HND-T25 §4 taking over needs a stale beat; the old engine and the engine of a closed run write nothing more', async (t) => {
  const s = await store(join(tempDir(t), 'd.sqlite')); t.after(() => s.end()); s.createRun(row()); const never = () => assert.fail('must not act'); const deed = { phase: 4, step: 'exit', session: 'one', probe: () => 'not_done', act: never };
  const old = s.take(RUN, 'old', NEVER); assert.throws(() => s.take(RUN, 'new', NEVER), { code: 'run_taken' }); s.take(RUN, 'old', NEVER); s.take(RUN, 'new', LATER);
  await assert.rejects(openJournal({ store: s, run: RUN, owner: 'old' }).step(deed), { code: 'run_taken' }); for (const f of [() => old.patch({ state: 'PARKING' }), () => old.close('ABORTED'), () => old.putLook({ checks: [] })]) assert.throws(f, { code: 'run_taken' });
  const beat = s.run(RUN).beatAt; old.beat(); assert.equal(s.run(RUN).beatAt, beat); assert.equal(s.steps(RUN).length, 0); assert.equal(s.run(RUN).state, 'DRAFT');
  s.close(RUN, 'ABORTED'); s.createRun(row({ id: `${RUN.slice(0, -1)}6` })); await assert.rejects(openJournal({ store: s, run: RUN, owner: 'new' }).step(deed), { code: 'run_taken' }); assert.throws(() => s.take(RUN, 'new', LATER), { code: 'run_taken' }); assert.equal(s.steps(RUN).length, 0);
});
test('HND-T25 §4 an engine that lost its run in the middle does not close it', async (t) => {
  const p = parts(tempDir(t)); const s = await store(p.file); t.after(() => s.end()); let id; const was = p.opts.snapshot.take; p.opts.snapshot.take = async () => { s.take(id, 'other', LATER); return was(); };
  const e = await engine(p.opts); t.after(() => e.end()); id = e.begin(ASK).id; await assert.rejects(e.run(id), { code: 'run_taken' }); assert.equal(s.run(id).closedAt, null); assert.equal(s.run(id).failed, null); assert.deepEqual(s.steps(id).map((x) => x.what), ['intent']);
});
test('HND-T25 §5 a proof cannot go through step(), so an old one is never believed', async (t) => {
  const s = await store(join(tempDir(t), 'd.sqlite')); t.after(() => s.end()); s.createRun(row()); const j = openJournal({ store: s, run: RUN });
  for (const step of ['idle', 'zero_claude', 'live', 'packet', 'marker', 'prefix']) await assert.rejects(j.step({ phase: 4, step, probe: () => 'done', act: () => 1 }), /proof/, step);
  assert.equal(s.steps(RUN).length, 0);
});
test('HND-T25 §6 patch takes the states of the contract that are no end', async (t) => {
  const s = await store(join(tempDir(t), 'd.sqlite')); t.after(() => s.end()); s.createRun(row());
  for (const state of ['NONSENSE', '', null, ...END_STATES]) assert.throws(() => s.patch(RUN, { state }), undefined, String(state)); assert.equal(s.run(RUN).state, 'DRAFT');
  for (const state of [...STATES, ...SIDE_STATES].filter((x) => !END_STATES.includes(x))) assert.equal(s.patch(RUN, { state }).state, state);
});
test('HND-T25 §7 the search for a Claude still running finds claude.exe too', async (t) => { const p = await papers(t, [sessionRow('one', 1)]); for (const text of [p.card, p.sh]) { assert.match(text, /ps -C claude,claude\.exe -o/); assert.doesNotMatch(text, /ps -C claude -o/); } });
test('HND-T25 §8 a locked store: the page gets its answer at once, with a fix', async (t) => {
  const p = parts(tempDir(t)); const e = await engine(p.opts); t.after(() => e.end()); const other = new DatabaseSync(p.file); t.after(() => other.close()); other.exec('BEGIN IMMEDIATE');
  const at = Date.now(); assert.throws(() => e.begin({ ...ASK, door: 'page' }), (x) => x.code === 'store_busy' && Boolean(x.reason)); assert.ok(Date.now() - at < 1500, `${Date.now() - at} ms`);
  other.exec('ROLLBACK'); assert.equal(e.begin({ ...ASK, door: 'page' }).door, 'page');
});
test('HND-T25 §9 one mask: tokens of each known kind and addresses go, ids, versions and folders stay', () => {
  const j = (...a) => a.join(''); const bad = [j('sk-', 'ant-oat01-abc_DEF'), j('gh', 'p_', 'a1'.repeat(12)), j('github', '_pat_', 'a1'.repeat(12)), j('xox', 'b-12-ab'), j('AK', 'IA', 'ABCDEFGH12345678'), j('ey', 'Jhbg.eyJz.c2ln'), j('z***', '@', 'made-up.example'), j('a.b+c', '@', 'x.example.org')];
  for (const b of bad) assert.equal(mask(`to ${b} end`), 'to [hidden] end', b.slice(0, 5)); for (const ok of [uuid(7), '/home/x/left-pad@1.2.3', 'feature/2026-12-24-a-b', 'claude-opus-5-6']) assert.equal(mask(ok), ok);
});
test('HND-T25 §9 a wide token in a flag is hidden and named, in every paper', async (t) => { const k = ['gh', 'p_', 'a1'.repeat(12)].join(''); const p = await papers(t, [sessionRow('one', 1, { args: ['--x', k] })]); assert.ok(!`${p.sh}${p.card}${JSON.stringify(p.view)}`.includes(k)); assert.equal(p.view.sessions[0].argsHidden, true); });
test('HND-T25 §10 the card, the list and the log show the time of this machine', async (t) => {
  const was = process.env.TZ; process.env.TZ = 'Asia/Kolkata'; t.after(() => { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; });
  const p = await papers(t, [sessionRow('one', 1)]); const log = readFileSync(join(p.folder, FILES.log), 'utf8'); for (const text of [p.sh, p.card]) { assert.ok(text.includes('2026-12-24 15:30'), 'the look was at 10:00 UTC'); assert.doesNotMatch(text, /\dT\d\d:/); } assert.doesNotMatch(log, /\dT\d\d:|\dZ/); assert.match(log, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d RUN/);
});
for (const [where, redone] of [['take', ['look', 'check', 'write']], ['checks', ['check', 'write']], [FILES.card, ['write']]]) test(`HND-T25 §11 a run killed at ${where} goes on from there, once its beat is stale`, async (t) => {
  const dir = tempDir(t); const r = await child(join(HERE, 'hnd-engine-child.mjs'), ['dry', dir, where]); const id = r.out.trim().split('\n')[0]; const p = parts(dir); const soon = await engine(p.opts); t.after(() => soon.end()); await assert.rejects(soon.run(id), { code: 'run_taken' });
  const e = await engine({ ...p.opts, box: { ...p.opts.box, now: () => Date.now() + 120_000 } }); t.after(() => e.end()); const v = await e.run(id); assert.equal(v.run.state, 'CLOSED'); assert.equal(v.run.result, 'PASS');
  assert.deepEqual(v.steps.slice(-2 * redone.length).map((s) => `${s.step} ${s.what}`), redone.flatMap((x) => [`${x} intent`, `${x} done`])); assert.equal(v.steps.filter((s) => s.what === 'done').length, 3);
});
test('HND-T25 §12 a stopped Claude in tmux is a stray too, and the words fit', async () => {
  const c = say('stray_claude', { names: ['susp'] }); assert.equal(c.level, 'FAIL'); assert.equal(c.words, 'a Claude runs that is not one of the sessions: susp'); assert.match(c.fix, /bring it back with fg, or close it yourself; the engine never stops it/);
});

test('HND-T25 §13 GET /api/board: no handover folder and no session name for a guest, an owner or the public address', async (t) => {
  const config = { users: ['owner1', 'guest1'], owners: ['owner1'], agents: [], maxBuilding: 8, similarAt: 0.5, models: {}, handover: { enabled: false, runsDir: '/made/up/runs', parkLast: ['crane'], typerFiles: ['/made/up/typer'] } };
  const passcodes = openPasscodes(join(tempDir(t), 'p.json')); passcodes.set('guest1', 'a made-up passcode 1234');
  const serve = async (more) => { const s = createDeskServer(openStore(':memory:', config), more); await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); t.after(() => { s.closeAllConnections(); s.close(); }); return `http://127.0.0.1:${s.address().port}`; };
  const local = await serve({}), out = await serve({ publicMode: true, passcodes });
  const cookie = (await fetch(`${out}/login`, { method: 'POST', body: JSON.stringify({ user: 'guest1', passcode: 'a made-up passcode 1234' }) })).headers.get('set-cookie').split(';')[0];
  for (const [base, headers] of [[local, { 'x-desk-user': 'guest1' }], [local, { 'x-desk-user': 'owner1' }], [out, { cookie }]]) { const r = await fetch(`${base}/api/board`, { headers }), text = await r.text(); assert.equal(r.status, 200, text); assert.equal(JSON.parse(text).config.handover, undefined); assert.ok(!/made.up|crane/.test(text)); }
});
test('HND-T25 §14 the card names the web page only when handover.enabled is true', async (t) => {
  for (const [enabled, named] of [[true, true], [false, false], [undefined, false]]) {
    const b = cliBox(t), file = join(b.deskHome, 'config.json'), conf = JSON.parse(readFileSync(file, 'utf8')); conf.handover.enabled = enabled; writeFileSync(file, JSON.stringify(conf));
    await b.cli(...START, '--dry-run'); const { out } = await b.cli('card'); assert.match(out, /ACCOUNT HANDOVER CARD/); assert.equal(out.includes('Web page:'), named, String(enabled));
  }
});
test('HND-T25 §15 the list by hand names each Claude that it leaves out', async (t) => {
  const line = (sh) => sh.split('\n').filter((l) => l.startsWith('# Not in this list: ')); const of = async (more, rows = [sessionRow('one', 1)]) => { const r = await dryRun(t, tempDir(t), { snap: snapshotOf(rows, more) }); return line(readFileSync(join(r.folder, FILES.resume), 'utf8')); };
  assert.deepEqual(await of({}), ['# Not in this list: no other Claude was seen.']);
  const [all, ...rest] = await of({ strays: [{ pid: 71, parent: 'bash', session: 'susp', stopped: true }, { pid: 72, parent: 'node', session: null, stopped: false }] }, [sessionRow('one', 1, { why: 'two_claudes', extra: [{ pid: 73, sessionId: uuid(8) }, { pid: 74, sessionId: null }] })]);
  assert.equal(rest.length, 0); assert.match(all, /Claude 71 in tmux session susp, stopped with Ctrl-Z/); assert.match(all, /Claude 72 outside tmux, under node/); assert.match(all, new RegExp(`Claude 73 in the pane of one, conversation ${uuid(8)}`)); assert.match(all, /Claude 74 in the pane of one, conversation not known/);
  assert.match((await of({ notLooked: ['processes'] }))[0], /not known/); assert.match((await of({ strays: [{ pid: 71, parent: 'x\ntouch PWNED', session: null, stopped: false }] }))[0], /under x touch PWNED/);
});
test('HND-T25 §15 the look keeps the id of a second Claude in one pane', async () => {
  for (const [argv, saved, want] of [[['--resume', U(4)], null, U(4)], [[], U(5), U(5)], [[], null, null]]) {
    const b = await calmBox(); const c = b.claude('quince', { id: U(3) }); const p = b.proc(c.pane.pid, ['/opt/node/bin/claude', ...argv], { stat: 'Sl+' }); const pid = p.pid ?? p; if (saved) writeFileSync(join(b.box.claudeDir, 'sessions', `${pid}.json`), JSON.stringify({ pid, sessionId: saved }));
    const snap = await openSnapshot({ box: b.box, config: b.config, scan: b.scan }).take(); b.end(); const row = snap.sessions.find((s) => s.name === 'quince'); assert.equal(row.why, 'two_claudes'); assert.deepEqual(row.extra, [{ pid, sessionId: want }]);
    assert.match(resumeScript({ run: { id: RUN }, snapshot: snap, projects: 'p' }), new RegExp(`Claude ${pid} in the pane of quince, conversation ${want ?? 'not known'}`));
  }
});
test('HND-T25 §16 no text names a command "handover" that nobody has', () => {
  const change = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8').split('\n- ').filter((x) => x.includes('T-0247')).join('\n'); const texts = [...Object.values(CODES).flat(), readFileSync(join(ROOT, 'bin', 'handover.mjs'), 'utf8'), change]; assert.ok(change);
  for (const x of texts) assert.doesNotMatch(x, /(?<![\w/.-])handover (?:start|status|card|doctor|continue|abort|back-out|back|session)\b/); for (const x of texts.join('\n').matchAll(/bin\/handover\.mjs start[^\n]*/g)) assert.match(x[0], /start (?:--dry-run )?--from <account> --to <account> --flow-after <word>/);
});
