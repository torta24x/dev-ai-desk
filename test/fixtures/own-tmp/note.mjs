// Used by TST-T3. Leaves what this process sees in T3_OUT; stdout belongs to the runner.
import { mkdtempSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const ours = Boolean(process.env.T3_OUT); // without it a fixture does nothing: a run over all of test/ takes it too
export const make = () => mkdtempSync(join(tmpdir(), 'desk-left-'));
export function note(name, more = {}) {
  const file = join(process.env.T3_OUT, `${name}.json`);
  writeFileSync(`${file}.part`, JSON.stringify({ pid: process.pid, tmp: tmpdir(), own: process.env.DESK_TEST_TMP ?? null, ...more }));
  renameSync(`${file}.part`, file); // whole or not there
}
