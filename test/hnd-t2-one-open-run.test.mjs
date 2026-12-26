// HND-T2 (T-0247) [sev:high] one open run at a time, proven with two real processes.
// Owner: "Think about it very carefully and structure it well." Two engines at once would exit or start a session twice.
// §1 two processes race: one wins, the other is told which run is open · §2 a killed owner still holds the place · §3 an end state frees it · §4 a dry run never blocks
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ASK, HERE, child, engine, parts, store, tempDir, until } from './hnd-engine-box.mjs';

const CHILD = join(HERE, 'hnd-engine-child.mjs');
const id = (n) => `H-20261224-1100${String(n).padStart(2, '0')}-00a${n % 10}`;
const row = (n, more = {}) => ({ id: id(n), kind: 'real', from: 'alpha', to: 'beta', flowBefore: null, flowAfter: 'advanced3', startedBy: 'owner', door: 'cli', state: 'DRAFT', dir: `/made/up/${n}`, contract: 1, engineSha: null, backOf: null, ...more });

test('HND-T2 §1 two processes start at the same moment: exactly one run is open', async (t) => {
  for (let round = 0; round < 5; round++) {
    const dir = tempDir(t); const file = join(dir, 'd.sqlite'); const go = join(dir, 'go'); const s0 = await store(file); s0.end();
    const both = [id(1), id(2)].map((x) => child(CHILD, ['race', file, x, go]));
    await until('both are at the line', () => [id(1), id(2)].every((x) => existsSync(`${go}.${x}`))); writeFileSync(go, '');
    const said = (await Promise.all(both)).map((r) => r.out.trim()); assert.deepEqual([...said].sort(), ['ok', 'run_open'], `round ${round}`);
    const s = await store(file); assert.equal(s.runs({ limit: 10 }).length, 1); assert.equal(s.openRun().id, id(said.indexOf('ok') + 1)); s.end();
  }
});

test('HND-T2 §2 the refusal names the open run and what to do, and stays while nothing closed it', async (t) => {
  const file = join(tempDir(t), 'd.sqlite'); const go = `${file}.go`; writeFileSync(go, '');
  assert.equal((await child(CHILD, ['race', file, id(1), go])).out.trim(), 'ok'); // that process is gone now
  const s = await store(file); t.after(() => s.end());
  assert.throws(() => s.createRun(row(2)), (e) => e.code === 'run_open' && e.message.includes(id(1)) && Boolean(e.reason)); assert.equal(s.run(id(2)), null);
  for (const state of ['READY', 'PARK_STUCK', 'TO_DEAD', 'SWITCH_FAILED']) { s.patch(id(1), { state }); assert.throws(() => s.createRun(row(2)), { code: 'run_open' }, state); }
  s.close(id(1), 'ABORTED'); assert.equal(s.openRun(), null); s.createRun(row(2)); assert.equal(s.openRun().id, id(2));
});

test('HND-T2 §3 a dry run neither blocks a real run nor is blocked by one', async (t) => {
  const p = parts(tempDir(t)); const s = await store(p.file); t.after(() => s.end()); const e = await engine(p.opts); t.after(() => e.end());
  const first = await e.begin(ASK); assert.equal(s.openRun(), null, 'an unfinished dry run is not an open run');
  s.createRun(row(3)); const second = await e.begin(ASK); await e.run(second.id); await e.run(first.id);
  assert.deepEqual([first.id, second.id].map((x) => s.run(x).state), ['CLOSED', 'CLOSED']); assert.equal(s.openRun().id, id(3)); assert.equal(s.run(id(3)).state, 'DRAFT', 'the open real run was not touched');
});
