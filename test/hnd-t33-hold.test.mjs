// HND-T33 (T-0247) [sev:critical] the HOLD file: while a run is open nothing else may type into tmux or start Claude.
// Plan 1: "Tied to run state, not to process life ... kept through any crash while a run is open; engine start and handover doctor remove a HOLD with no open run."
// §1 set, read, let go · §2 two processes · §3 a crash · §4 rights 0600 · §5 let go only for its own run · §6 doctor · §7 a broken file
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, modeOf, tempDir, until, cleanEnv } from './hnd-engine-box.mjs';

const A = 'H-20261224-231500-a1b2', B = 'H-20261224-231501-b2c3';
const open = async (runsDir, openRun = () => A) => (await import('../src/handover-holds.mjs')).openHolds({ runsDir, openRun });
const file = (d) => join(d, 'HOLD');
const refused = async (fn) => { let e = null; try { await fn(); } catch (x) { e = x; } assert.ok(e, 'it was not refused'); assert.equal(e.code, 'hold_taken', e.stack); };
// One hold() in a process of its own; it starts when <go> is there, prints ok or the code, then ends itself with SIGKILL.
function other(dir, run, go) {
  const code = `import { existsSync, writeFileSync, writeSync } from 'node:fs'; const { openHolds } = await import(${JSON.stringify(pathToFileURL(join(ROOT, 'src/handover-holds.mjs')).href)});
    const h = openHolds({ runsDir: ${JSON.stringify(dir)}, openRun: () => ${JSON.stringify(run)} }); writeFileSync(${JSON.stringify(`${go}.${run}`)}, '');
      while (!existsSync(${JSON.stringify(go)})) { /* start together */ }
    let said = 'ok'; try { await h.hold(${JSON.stringify(run)}); } catch (e) { said = e.code ?? e.message; } writeSync(1, said); process.kill(process.pid, 'SIGKILL');
      await new Promise(() => setTimeout(() => {}, 9e6));`;
  const p = spawn(process.execPath, ['--no-warnings', '--input-type=module', '-e', code], { env: cleanEnv(), stdio: ['ignore', 'pipe', 'inherit'] }); let out = ''; p.stdout.on('data', (d) => (out += d));
    const timer = setTimeout(() => p.kill('SIGKILL'), 60_000);
  return new Promise((r) => p.on('close', (_, signal) => { clearTimeout(timer); r({ out, signal }); }));
}

test('HND-T33 §1 no hold, then a hold that names its run, then none; the same run may set it twice', async (t) => {
  const d = tempDir(t); const h = await open(d); assert.equal(await h.heldBy(), null); await h.hold(A); assert.equal(await h.heldBy(), A); assert.ok(readFileSync(file(d),
    'utf8').includes(A));
  await h.hold(A); assert.equal(await h.heldBy(), A); assert.equal(await (await open(d)).heldBy(), A, 'another reader sees it'); await h.release(A); assert.equal(await h.heldBy(), null);
    assert.ok(!existsSync(file(d))); await h.release(A);
  const fresh = join(tempDir(t), 'not', 'made'); const h2 = await open(fresh); assert.equal(await h2.heldBy(), null, 'no folder yet'); await h2.hold(A); assert.equal(await h2.heldBy(), A);
});
test('HND-T33 §2 two processes at the same moment: one has it, the other is told so', async (t) => {
  for (let round = 0; round < 6; round++) {
    const top = tempDir(t); const d = join(top, 'runs'); mkdirSync(d); const go = join(top, 'go'); const both = [other(d, A, go), other(d, B, go)]; await until('both are at the line',
      () => existsSync(`${go}.${A}`) && existsSync(`${go}.${B}`), 60_000); writeFileSync(go, '');
    const said = (await Promise.all(both)).map((r) => r.out); assert.deepEqual([...said].sort(), ['hold_taken', 'ok'], `round ${round}`); assert.equal(await (await open(d)).heldBy(), [A,
      B][said.indexOf('ok')], `round ${round}`);
  }
});
test('HND-T33 §3 it stays when its process is killed, and the next engine of the same run goes on with it', async (t) => {
  const top = tempDir(t); const d = join(top, 'runs'); mkdirSync(d); const go = join(top, 'go'); writeFileSync(go, ''); const r = await other(d, A, go); assert.deepEqual([r.out,
    r.signal], ['ok', 'SIGKILL']);
  const h = await open(d); assert.equal(await h.heldBy(), A); await refused(() => h.hold(B)); await h.hold(A); await h.release(A); assert.equal(await h.heldBy(), null);
    assert.deepEqual(readdirSync(d), [], 'nothing is left behind');
});
test('HND-T33 §4 the file is 0600 and a folder it makes is 0700, also with an open umask', async (t) => {
  const was = process.umask(0); try { const d = join(tempDir(t), 'runs'); const h = await open(d); await h.hold(A); assert.equal(modeOf(file(d)), '600'); assert.equal(modeOf(d), '700');
    } finally { process.umask(was); }
});
test('HND-T33 §5 only its own run lets it go, and another run cannot take it', async (t) => {
  const d = tempDir(t); const h = await open(d); await h.hold(A); try { await h.release(B); } catch { /* a refusal is fine */ } assert.equal(await h.heldBy(), A);
    await refused(() => h.hold(B)); assert.equal(await h.heldBy(), A);
  try { await (await open(d)).release(); } catch { /* a refusal is fine */ } assert.equal(await h.heldBy(), A, 'an engine that did not set it and names no run');
  try { await h.release(A.slice(0, -1)); } catch { /* same */ } assert.equal(await h.heldBy(), A, 'part of the id is not the id');
});
test('HND-T33 §6 doctor removes a hold with no open run and keeps the one of the open run', async (t) => {
  const d = tempDir(t); let now = A; const h = await open(d, () => now); await h.doctor(); assert.equal(await h.heldBy(), null, 'nothing to do');
  await h.hold(A); await h.doctor(); assert.equal(await h.heldBy(), A, 'the run is open'); now = null; await h.doctor(); assert.equal(await h.heldBy(), null, 'the run is over');
    assert.ok(!existsSync(file(d)));
  await h.hold(A); const blind = await open(d, () => { throw new Error('store busy'); }); try { await blind.doctor(); } catch { /* fine */ } assert.equal(await h.heldBy(), A,
    'the store could not be asked: it stays');
});
test('HND-T33 §7 an empty or odd HOLD file counts as held; doctor clears it only when no run is open', async (t) => {
  for (const text of ['', 'not a run id\n']) {
    const d = tempDir(t); writeFileSync(file(d), text); let now = A; const h = await open(d, () => now);
    assert.notEqual(await h.heldBy(), null, 'the scripts look only whether the file is there, so the desk must not call it free'); await assert.rejects(async () => h.hold(B), (e) => e.code === 'hold_unknown' && `${e.message} ${e.reason}`.includes(file(d)), 'B is not the open run');
    const said = await h.doctor(); assert.ok(existsSync(file(d)), 'it may be the hold of the open run'); assert.equal(said.code, 'hold_unknown');
    await h.hold(A); assert.equal(await h.heldBy(), A, 'rework5 point 6: it belongs to the open run, which writes it again'); assert.equal(modeOf(file(d)), '600');
    writeFileSync(file(d), text); assert.equal(await h.release(B), false); assert.equal(await h.release(A), true, 'and takes it away at its end'); writeFileSync(file(d), text);
    now = null; await h.doctor(); assert.ok(!existsSync(file(d)), JSON.stringify(text)); assert.equal(await h.heldBy(), null);
  }
});
