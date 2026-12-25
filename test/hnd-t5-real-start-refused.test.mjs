// HND-T5 (T-0247) [sev:critical] a real start is refused: "not switched on yet", exit 3. (pr1.md; engine_changed of plan T5 was dropped by check.md)
// Lead's ruling: "Nobody but the owner starts a real run. The dry run sends, types and switches nothing."
// §1 the engine: only dryRun === true passes · §2 the command line: exit 3, words, no call to tmux, no run · §3 incomplete or odd requests
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ASK, START, cliBox, engine, parts, store, tempDir, walk } from './hnd-engine-box.mjs';

test('HND-T5 §1 begin refuses all but dryRun true, and leaves nothing behind', async (t) => {
  const p = parts(tempDir(t)); const e = await engine(p.opts); t.after(() => e.end());
  for (const dryRun of [false, undefined, null, 'true', 1, 'false', {}]) await assert.rejects(async () => e.begin({ ...ASK, dryRun }), (x) => x.code === 'not_switched_on' && /not switched on yet/.test(x.message) && /--dry-run/.test(x.reason), String(dryRun));
  assert.deepEqual(e.history(), []); assert.deepEqual(walk(p.runsDir), []); assert.deepEqual(p.calls, []);
});
test('HND-T5 §2 handover start without --dry-run: exit 3, nothing run, nothing kept', async (t) => {
  const b = cliBox(t); const r = await b.cli(...START);
  assert.equal(r.code, 3, r.err); assert.match(r.out + r.err, /not switched on yet/); assert.match(r.out + r.err, /--dry-run/);
  assert.deepEqual(b.calls(), []); assert.deepEqual(walk(b.runsDir), []); if (existsSync(b.file)) { const s = await store(b.file); assert.deepEqual(s.runs({ limit: 5 }), []); s.end(); }
});
test('HND-T5 §3 a wrong command = exit 2, and the words of later versions do nothing', async (t) => {
  const b = cliBox(t);
  for (const args of [[], ['frobnicate'], ['start', '--dry-run'], ['start', '--from', '--to', 'beta', '--flow-after', 'advanced3', '--dry-run'], [...START, '--dry-run', '--force'], [...START, '--dryrun']]) { const r = await b.cli(...args); assert.equal(r.code, 2, `${args.join(' ')} -> ${r.code} ${r.out}${r.err}`); assert.ok((r.out + r.err).trim(), 'says something'); assert.doesNotMatch(r.err, /\n\s+at /, 'no stack trace'); }
  for (const word of ['continue', 'back', 'back-out', 'abort']) { const r = await b.cli(word); assert.ok([2, 3].includes(r.code), `${word} -> ${r.code}`); }
  assert.deepEqual(b.calls().filter((c) => c.cmd === 'tmux' || c.cmd === 'systemd-run'), []); assert.deepEqual(walk(b.runsDir), []);
});
test('HND-T5 §3 begin refuses names that are no account name, and an incomplete request', async (t) => {
  const p = parts(tempDir(t)); const e = await engine(p.opts); t.after(() => e.end());
  for (const more of [{ from: '../../etc' }, { to: 'a b' }, { from: '' }, { to: undefined }, { from: ['alpha'] }, { flowAfter: undefined }, { flowAfter: 'x; rm' }, { flowAfter: 'advanced9' }]) await assert.rejects(async () => e.begin({ ...ASK, ...more }), (x) => x.code === 'bad_request' && Boolean(x.reason), JSON.stringify(more));
  assert.deepEqual(e.history(), []); assert.deepEqual(walk(p.runsDir), []);
});
