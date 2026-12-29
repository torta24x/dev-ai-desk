// TSL-T11 [sev:high] Dev Desk T-0391 (R7): the desk command writes a sheet and runs by the real path, and reads the JSON from stdin.
// Owner words (2026-12-29, verbatim): "make a documentation of before and after implementation. If they match of what is expected
// as an output, we close saying the testing has been successful."
// TSL-T11 s1 `desk set T-n -` reads the body from stdin: a seen text with an apostrophe and a quote works; `desk set T-n '<json>'` is as before.
// TSL-T11 s2 over the wire: sheet write, run writes, the answer holds fields.testVerdict with round, open, sheetRev, matched, of; a refusal prints {error, message} and exits 1.
// TSL-T11 s3 two desk commands at the same moment against one desk lose no row. s4 bad JSON on stdin exits 2 and writes nothing.
// Mutants: stdin ignored (s1) / the body keys dropped by the server (s2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDeskServer } from '../src/server.mjs';
import { SHEET, cleanEnv, rig } from './helpers/tsl-fixture.mjs';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.mjs');
const run = (args, env, input) => new Promise((resolve) => {
  const child = spawn(process.execPath, ['--no-warnings', CLI, ...args], { env: cleanEnv(env) });
  let out = '', err = ''; child.stdout.on('data', (c) => (out += c)); child.stderr.on('data', (c) => (err += c));
  child.on('exit', (status) => resolve({ status, out, err })); if (input !== undefined) child.stdin.end(input); else child.stdin.end();
});
async function desk(t) {
  const g = rig(t); g.makePics(); const key = g.ticket(); const server = createDeskServer(g.store);
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  g.env = { DESK_URL: `http://127.0.0.1:${server.address().port}`, DESK_USER: 'zz-agent1' }; g.key = key; return g;
}
const json = (r) => JSON.parse(r.out);

test('TSL-T11 s1 (mutant: stdin ignored) desk set T-n - reads the body from stdin; the old form still works', async (t) => {
  const g = await desk(t);
  const sheet = await run(['set', g.key, '-'], g.env, JSON.stringify({ sheetBase: 0, fields: { expectedSheet: SHEET } }));
  assert.equal(sheet.status, 0, sheet.out + sheet.err); assert.deepEqual([json(sheet).fields.testVerdict.sheetRev, json(sheet).fields.testVerdict.of], [1, 3]);
  const tricky = `it's "not" as expected, the count still reads 3`;
  const row = { round: 1, item: 2, sheetRev: 1, actual: tricky, match: 'y', shot: g.shot(1, 2) };
  const ran = await run(['set', g.key, '-'], g.env, JSON.stringify({ addRuns: [row] }) + '\n');
  assert.equal(ran.status, 0, ran.out + ran.err); assert.equal(g.runs(g.key)[0].actual, tricky, 'stored as seen, no quoting trouble');
  const old = await run(['set', g.key, JSON.stringify({ addRuns: [{ ...row, item: 1, actual: 'plain text', shot: g.shot(1, 1) }] })], g.env);
  assert.equal(old.status, 0, old.out + old.err); assert.equal(g.runs(g.key).length, 2, 'the quoted form is as before');
  const other = await run(['set', g.key, JSON.stringify({ prompt: 'A new prompt' })], g.env); assert.equal(other.status, 0); assert.equal(g.get(g.key).prompt, 'A new prompt');
});

test('TSL-T11 s2 the answer of a run write holds the verdict with the open round; a refusal is printed and exits 1', async (t) => {
  const g = await desk(t); await run(['set', g.key, '-'], g.env, JSON.stringify({ sheetBase: 0, fields: { expectedSheet: SHEET } }));
  const r = (round, item, match) => ({ round, item, sheetRev: 1, actual: `seen ${item}`, match, ...(match === 'y' ? { shot: g.shot(round, item) } : {}) });
  const a = json(await run(['set', g.key, '-'], g.env, JSON.stringify({ addRuns: [r(1, 1, 'y'), r(1, 2, 'n')] })));
  assert.deepEqual([a.fields.testVerdict.state, a.fields.testVerdict.round, a.fields.testVerdict.open, a.fields.testVerdict.matched, a.fields.testVerdict.of, a.fields.testVerdict.sheetRev], ['mismatch', 1, 1, 1, 3, 1]);
  const stale = await run(['set', g.key, '-'], g.env, JSON.stringify({ addRuns: [{ ...r(1, 3, 'y'), sheetRev: 9 }] }));
  assert.equal(stale.status, 1); assert.equal(json(stale).error, 'stale_sheet'); assert.match(json(stale).message, /read it and test against it/);
  const wrong = await run(['set', g.key, '-'], g.env, JSON.stringify({ addRuns: [r(4, 3, 'y')] }));
  assert.equal(wrong.status, 1); assert.equal(json(wrong).error, 'bad_round'); assert.match(json(wrong).message, /round 1 is/);
  const typed = await run(['set', g.key, '-'], g.env, JSON.stringify({ fields: { testVerdict: { state: 'matched' } } }));
  assert.equal(typed.status, 1); assert.equal(json(typed).error, 'bad_value'); assert.match(json(typed).message, /set by the desk/);
  const done = json(await run(['set', g.key, '-'], g.env, JSON.stringify({ addRuns: [r(1, 3, 'y')] }))); assert.equal(done.fields.testVerdict.open, 2, 'round 1 is full: round 2 is open');
  const show = json(await run(['show', g.key], g.env)); assert.equal(show.fields.testRuns.length, 3); assert.equal(show.fields.testVerdict.state, 'mismatch');
  const asViewer = await run(['set', g.key, '-'], { ...g.env, DESK_USER: 'zz-viewer' }, JSON.stringify({ addRuns: [r(2, 1, 'y')] }));
  assert.equal(asViewer.status, 1); assert.equal(json(asViewer).error, 'owner_only');
});

test('TSL-T11 s3 two desk commands at the same moment against one desk lose no row', async (t) => {
  const g = await desk(t); await run(['set', g.key, '-'], g.env, JSON.stringify({ sheetBase: 0, fields: { expectedSheet: SHEET } }));
  const row = (item) => JSON.stringify({ addRuns: [{ round: 1, item, sheetRev: 1, actual: `seen ${item}`, match: 'y', shot: g.shot(1, item) }] });
  const all = await Promise.all([1, 2, 3].map((i) => run(['set', g.key, '-'], { ...g.env, DESK_USER: i === 2 ? 'zz-agent2' : 'zz-agent1' }, row(i))));
  assert.deepEqual(all.map((x) => x.status), [0, 0, 0], all.map((x) => x.out + x.err).join('\n'));
  assert.deepEqual(g.runs(g.key).map((r) => r.item).sort(), [1, 2, 3]); assert.equal(g.need(g.key).state, 'matched');
});

test('TSL-T11 s4 JSON that does not parse, or nothing on stdin, exits 2 and writes nothing', async (t) => {
  const g = await desk(t); const before = JSON.stringify(g.get(g.key));
  for (const input of ['{ not json', '', '   ']) { const r = await run(['set', g.key, '-'], g.env, input); assert.equal(r.status, 2, input); assert.match(r.err, /not JSON/); }
  assert.equal(JSON.stringify(g.get(g.key)), before);
});
