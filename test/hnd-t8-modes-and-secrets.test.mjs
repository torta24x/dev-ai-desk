// HND-T8 (T-0247) [sev:critical] owner-only files, and no secret anywhere. (plan T45)
// pr1.md: "Never in a file, log, answer or page: token, credential bytes or hashes, e-mail (also masked), pane text, transcript text, text of an agent prompt"
// §1 folders 0700, files 0600, whatever the umask · §2 the real command with secrets planted in every source · §3 errors that carry secrets · §5 the engine's own last net, when a reader lets one through
// §6 a run folder that is there already with wide rights · §4 the scan itself can see a planted secret
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ASK, PLANTED, START, cliBox, dryRun, engine, modeOf, parts, sessionRow, snapshotOf, store, tempDir, walk } from './hnd-engine-box.mjs';

const sha = (s) => createHash('sha256').update(s).digest('hex');
const words = (more = []) => [...Object.values(PLANTED), sha(PLANTED.token), sha(PLANTED.refresh), PLANTED.token.slice(-20), PLANTED.email.split('@')[0], ...more];
const leaks = (text, list = words()) => list.filter((w) => text.includes(w));
const scan = (files) => files.filter((f) => lstatSync(f).isFile()).flatMap((f) => leaks(readFileSync(f, 'latin1')).map((w) => `${f}: ${w.slice(0, 12)}`));

test('HND-T8 §1 the run folder is 0700 and each file 0600, also with an open umask and an open parent', async (t) => {
  const was = process.umask(0); try {
    const dir = tempDir(t); mkdirSync(join(dir, 'runs')); chmodSync(join(dir, 'runs'), 0o755); const { folder } = await dryRun(t, dir); const all = walk(folder); assert.equal(modeOf(folder), '700'); assert.ok(all.length >= 8, String(all.length));
    for (const p of all) assert.equal(modeOf(p), lstatSync(p).isDirectory() ? '700' : '600', p);
  } finally { process.umask(was); }
  const fresh = await dryRun(t, tempDir(t)); assert.equal(modeOf(fresh.runsDir), '700', 'a runs folder the engine makes itself');
});
test('HND-T8 §2 token, e-mail, screen and transcript words reach no file, log, row or output', async (t) => {
  const b = cliBox(t, { flags: ['--append-system-prompt', `${PLANTED.pane} ${PLANTED.token}`] }); const w = b.world; const id = '00000001-0000-4000-8000-000000000000'; const sub = join(b.home, '.claude', 'projects', b.work.replace(/[^A-Za-z0-9]/g, '-'), id, 'subagents'); mkdirSync(sub, { recursive: true });
  const prompt = `count the owls ${PLANTED.transcript}`; writeFileSync(join(sub, 'agent-a1.jsonl'), JSON.stringify({ type: 'user', message: { role: 'user', content: prompt } }) + '\n'); writeFileSync(join(sub, 'agent-a1.meta.json'), JSON.stringify({ agentType: 'general-purpose', description: `look at rows for ${PLANTED.email} with ${PLANTED.token}` }));
  w.ps += `5100002 ${b.pid} S curl -H x:${PLANTED.token} ${PLANTED.email}\n5100009 1 S claude -p ${PLANTED.token} ${PLANTED.transcript}\n`; b.save();
  const outs = []; for (const args of [[...START, '--dry-run'], ['status'], ['card'], ['doctor']]) { const r = await b.cli(...args); outs.push(r.out, r.err); }
  const s = await store(b.file); t.after(() => s.end()); const [run] = s.runs({ limit: 5 }); assert.equal(run?.state, 'CLOSED', outs.join('')); assert.equal(run.failed, null); assert.equal(s.look(run.id).snapshot.sessions.length, 1, 'the look did see the session');
  assert.deepEqual(leaks(outs.join('\n')), []); assert.deepEqual(scan([...walk(b.runsDir), ...walk(b.deskHome)]), []); assert.deepEqual(leaks(JSON.stringify([s.runs({ limit: 5 }), s.look(run.id), s.steps(run.id)])), []);
  const planted = new Set(['home', 'world.json']); assert.deepEqual(scan(walk(b.top).filter((p) => !planted.has(relative(b.top, p).split('/')[0]))), [], 'nowhere else either');
});
test('HND-T8 §3 an error with a secret in its text, from any part, is not passed on', async (t) => {
  const text = `could not: ${PLANTED.token} ${PLANTED.email} ${PLANTED.transcript}`; const boom = () => { throw Object.assign(new Error(text), { code: 'EMADEUP' }); };
  for (const where of ['take', 'checks', 'manifest', 'liveNow', 'list', 'flowWord', 'page']) {
    const p = parts(tempDir(t)); if (['take', 'checks', 'manifest', 'page'].includes(where)) p.opts.snapshot[where] = boom; else if (where === 'flowWord') p.opts[where] = boom; else { const was = p.opts.accounts; p.opts.accounts = new Proxy(was, { get: (o, k) => (k === where ? boom : o[k]) }); }
    const e = await engine(p.opts); t.after(() => e.end()); const said = []; let id = null; try { const run = await e.begin(ASK); id = run.id; said.push(JSON.stringify(await e.run(id))); } catch (x) { said.push(`${x.code} ${x.message} ${x.reason}`); }
    said.push(JSON.stringify([e.history(), e.view(), await e.doctor().catch((x) => `${x.code} ${x.message}`), p.lines])); assert.deepEqual(leaks(said.join('\n')), [], where); assert.deepEqual(scan(walk(p.runsDir).concat(walk(p.opts.file.replace(/\/[^/]+$/, '')))), [], where);
    if (id) assert.ok(e.view(id).run.closedAt, `${where}: the run is closed`);
  }
});
test('HND-T8 §4 the account answer keeps the slot, not the address; and this scan sees a planted word', async (t) => {
  const { view, runsDir, lines } = await dryRun(t, tempDir(t)); assert.deepEqual(leaks(JSON.stringify(view) + lines.join('\n')), []); assert.deepEqual(scan(walk(runsDir)), []);
  writeFileSync(join(runsDir, 'x.txt'), `a ${PLANTED.masked} b`); assert.equal(scan(walk(runsDir)).length, 1);
});
test('HND-T8 §5 a token or address that comes in with the snapshot is stopped by the engine itself', async (t) => {
  const { token, email } = PLANTED;
  for (const [where, more] of [['name', { name: `one ${token} ${email}` }], ['helper', { agents: [{ id: 'a1', description: `rows of ${email} ${token}`, running: true }] }], ['folder', { cwd: `/srv/x/${email}/${token}` }], ['flag', { args: ['--append-system-prompt', `${token} ${email}`] }]]) {
    const { view, e, lines, runsDir, file, folder } = await dryRun(t, tempDir(t), { snap: snapshotOf([sessionRow('one', 1, more)]) }); const list = words([token.slice(0, 12)]); assert.equal(view.run.state, 'CLOSED', where); assert.equal(view.sessions.length, 1, where); assert.ok(walk(folder).length >= 8, where);
    const s = await store(file); t.after(() => s.end()); assert.deepEqual(leaks(JSON.stringify([view, e.history(), s.look(view.run.id), s.steps(view.run.id)]) + e.card() + lines.join('\n'), list), [], `${where}: rows and output`);
    assert.deepEqual(scan([...walk(runsDir), ...walk(file.replace(/\/[^/]+$/, '')).filter((f) => f.startsWith(file))]), [], `${where}: files`); assert.deepEqual(walk(runsDir).filter((f) => leaks(f, list).length), [], `${where}: file names`);
    if (where === 'flag') assert.deepEqual([view.sessions[0].args, view.sessions[0].why], [[], 'args_hidden'], 'half a flag is never written down');
  }
});
test('HND-T8 §6 a run folder that is there already with wide rights ends 0700, its files 0600', async (t) => {
  const p = parts(tempDir(t)); const e = await engine(p.opts); t.after(() => e.end()); const run = await e.begin(ASK);
  for (const d of [run.dir, join(run.dir, 'snapshot'), join(run.dir, 'sums')]) { mkdirSync(d, { recursive: true }); chmodSync(d, 0o777); }
  for (const f of ['CARD.txt', 'run.json', 'log.txt', 'snapshot/one.md']) { writeFileSync(join(run.dir, f), ''); chmodSync(join(run.dir, f), 0o666); }
  const v = await e.run(run.id); assert.equal(v.run.failed, null); assert.equal(v.run.state, 'CLOSED'); assert.equal(modeOf(run.dir), '700', 'the run folder');
  for (const f of walk(run.dir)) assert.equal(modeOf(f), lstatSync(f).isDirectory() ? '700' : '600', f);
});
