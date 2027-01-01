// HND-T9 (T-0247) [sev:critical] a dry run sends no key and changes nothing outside its run folder (and its rows in the desk store).
// Owner: "pause all the agents rather, right?" A look must not even do that.
// §1 the real command on a made-up box: each tmux call is a read · §2 every other file stays byte for byte · §3 status, card and doctor only look · §4 the engine asks the accounts, it does not switch
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { START, TMUX_READS, cliBox, dryRun, picture, store, tempDir, tmuxWord, uuid } from './hnd-engine-box.mjs';
import { FILES } from '../src/handover-contract.mjs';

const own = (b) => (p) => { const r = relative(b.top, p); return r === 'runs' || r.startsWith('runs/') || r.startsWith('desk/desk.sqlite') || r === 'calls.log'; };
const reads = (b) => { const tm = b.calls().filter((c) => c.cmd === 'tmux'); for (const c of tm) assert.ok(TMUX_READS.has(tmuxWord(c.args)), `tmux ${c.args.join(' ')}`); return tm; };

test('HND-T9 §1 §2 handover start --dry-run: only reads, only its own folder', async (t) => {
  const b = cliBox(t); const before = picture(b.top, own(b)); const r = await b.cli(...START, '--dry-run');
  const s = await store(b.file); t.after(() => s.end()); const [run] = s.runs({ limit: 5 }); assert.ok(run, r.out + r.err); assert.equal(run.state, 'CLOSED', r.out + r.err); assert.equal(run.failed, null); assert.equal(run.kind, 'dry');
  assert.equal(r.code, { PASS: 0, WAIT: r.code === 4 ? 4 : 0, FAIL: 3 }[run.result], `result ${run.result}, exit ${r.code}\n${r.out}${r.err}`);
  assert.ok(reads(b).length > 0, 'it did look at tmux'); assert.deepEqual(b.calls().filter((c) => ['systemd-run', 'claude'].includes(c.cmd) && !c.args.includes('--version')), []);
  assert.deepEqual(b.calls().filter((c) => c.cmd === 'crontab').map((c) => c.args).filter((a) => a.join() !== '-l'), []);
  assert.deepEqual(picture(b.top, own(b)), before); assert.ok(run.dir.startsWith(b.runsDir + '/') && run.dir.endsWith(run.id)); assert.ok(!existsSync(join(b.runsDir, 'HOLD')), 'a dry run makes no HOLD');
  for (const f of [FILES.run, FILES.sessions, FILES.card, FILES.resume, FILES.log, 'snapshot/one.md', 'sums/manifest.json']) assert.ok(existsSync(join(run.dir, f)), f);
  assert.deepEqual(s.look(run.id).snapshot.sessions.map((x) => [x.name, x.sessionId, x.args]), [['one', uuid(1), ['--model', 'opus']]]);
  assert.match(r.out, /PHASE 1 LOOK (PASS|WAIT|FAIL)/); assert.match(r.out, /\bone\b/);
});
test('HND-T9 §3 status, card and doctor look and change nothing', async (t) => {
  const b = cliBox(t); const none = await b.cli('status'); assert.equal(none.code, 0, none.err); await b.cli(...START, '--dry-run'); const before = picture(b.top, (p) => relative(b.top, p).startsWith('desk/desk.sqlite') || p.endsWith('calls.log')); const n = b.calls().length;
  const s = await store(b.file); const id = s.runs({ limit: 1 })[0].id; const st = await b.cli('status'); assert.equal(st.code, 0, st.err); assert.ok(st.out.includes(id)); assert.match(st.out, /\bone\b/);
  const card = await b.cli('card'); assert.equal(card.code, 0, card.err); assert.ok(card.out.includes(uuid(1))); assert.equal(b.calls().length, n, 'status and card read the store only');
  const doc = await b.cli('doctor'); assert.ok([0, 3, 4].includes(doc.code), doc.err); assert.doesNotMatch(doc.err, /\n\s+at /); reads(b);
  assert.deepEqual(picture(b.top, (p) => relative(b.top, p).startsWith('desk/desk.sqlite') || p.endsWith('calls.log')), before); assert.equal(s.runs({ limit: 5 }).length, 1, 'no run was made'); s.end();
});
test('HND-T9 §3 doctor answers in plain words when the accounts folder cannot be read', { skip: process.getuid?.() === 0 && 'root reads all' }, async (t) => {
  const b = cliBox(t); chmodSync(b.slots, 0o000); const r = await b.cli('doctor'); chmodSync(b.slots, 0o700); assert.doesNotMatch(r.err, /\n\s+at /, 'a stack trace is no answer'); assert.match(r.out + r.err, /fix: /); assert.equal(r.code, 3);
});
// 1 January 2027 (lead, after the owner's dry run): it also asks whether the sign-in of the other account works (probeSlot, HND-T95 s4); still no switch, no save.
test('HND-T9 §4 the engine only asks: list, who is live, and whether the other one works', async (t) => {
  const { touched, calls } = await dryRun(t, tempDir(t)); assert.ok(touched.includes('liveNow')); assert.deepEqual([...new Set(touched)].filter((k) => !['list', 'liveNow', 'current', 'probeSlot', 'renewals'].includes(k)), []); // 2027-01-01 (T-0431 part B): the engine may also ask which Claude programs are renewals; it never settles or starts one (HND-T97 s3)
  for (const c of calls) { assert.ok(!c[0].endsWith('systemd-run')); if (c[0] === 'tmux') assert.ok(TMUX_READS.has(tmuxWord(c.slice(1))), c.join(' ')); }
});
