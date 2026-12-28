// HND-T16 (T-0247; plan 2.1 checksums): sha256 of skills, hooks and CLAUDE.md, never of a sign-in file. Seam: openSnapshot().manifest().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeBox } from './fixtures/handover/box.mjs';
import { openSnapshot } from '../src/handover-snapshot.mjs';

// echo -n 'plum' | sha256sum, and so on: worked out by hand, not by the code
const SUM = { plum: '0467255695084cc12ffe0c55105907f74a9c189314b9fe87b878eb6fee787b99', pear: '97cfbe87531abe0c6bac7b21d616cb422faaa158a9f2ae7e8685c79eb85fc65e', fig: '8c39c63488260c318aea4cb09df75d79e27f13c6997489d4aee818cbb88a7d23', signin: '2bb80d537b1da3e38bd30361aa855686bde0eacd7162fef6a25fe97bf527a25b' };
function box() {
  const b = makeBox(); const c = b.claudeDir;
  b.file(join(c, 'skills', 'jam', 'SKILL.md'), 'plum'); b.file(join(c, 'hooks', "it's a hook.py"), 'pear'); b.file(join(c, 'CLAUDE.md'), 'fig');
  b.file(join(c, '.credentials.json'), 'secret'); b.file(join(c, '.claude.json'), 'secret'); b.file(join(b.home, '.claude.json'), 'secret');
  b.file(join(c, 'skills', '.credentials.json'), 'secret'); b.file(join(c, 'accounts', 'north.json'), 'secret');
  return b;
}
const get = (files, end) => { const k = Object.keys(files).filter((p) => p.endsWith(end)); assert.equal(k.length, 1, end); return files[k[0]]; };
const open = (b) => openSnapshot({ box: b.box, config: b.config, scan: b.scan });

test('HND-T16 §1 every file under the roots, with its true sum', async () => {
  const b = box(); b.config.sumRoots = ['skills', 'hooks', 'CLAUDE.md'].map((x) => join(b.claudeDir, x)); const { files } = await open(b).manifest(); b.end();
  assert.equal(get(files, 'skills/jam/SKILL.md'), SUM.plum); assert.equal(get(files, "it's a hook.py"), SUM.pear); assert.equal(get(files, 'CLAUDE.md'), SUM.fig);
  assert.equal(Object.keys(files).length, 3);
});
test('HND-T16 §2 a sign-in file or .claude.json is never in it, also when a root is wide or names it', async () => {
  const b = box(); b.config.sumRoots = [b.claudeDir, join(b.home, '.claude.json'), join(b.claudeDir, '.credentials.json')]; const { files } = await open(b).manifest(); b.end();
  assert.ok(Object.keys(files).some((p) => p.endsWith('skills/jam/SKILL.md')));
  assert.ok(!Object.keys(files).some((p) => /credentials|\.claude\.json$/.test(p)), Object.keys(files).join()); assert.ok(!Object.values(files).includes(SUM.signin));
});
test('HND-T16 §3 a changed byte changes its sum; a root that is missing and a loop of links do not stop it', async () => {
  const b = box(); b.config.sumRoots = [join(b.claudeDir, 'skills'), join(b.claudeDir, 'nowhere')]; symlinkSync(join(b.claudeDir, 'skills'), join(b.claudeDir, 'skills', 'jam', 'loop'));
  const one = (await open(b).manifest()).files; writeFileSync(join(b.claudeDir, 'skills', 'jam', 'SKILL.md'), 'fig'); const two = (await open(b).manifest()).files; b.end();
  const k = Object.keys(one).find((p) => p.endsWith('/skills/jam/SKILL.md')); assert.equal(one[k], SUM.plum); assert.equal(Object.keys(one).length, 1, 'each file once'); assert.equal(two[k], SUM.fig);
});
// Lead's ruling: files that change by themselves would make every handover look changed.
const STATE = ['chain-ledger.json', 'chain-flow', 'chain-flow-until', 'desk-sync.log'];
const withState = async () => { const b = box(); const hooks = join(b.claudeDir, 'hooks'); for (const n of STATE) b.file(join(hooks, n), 'pear'); b.file(join(hooks, '__pycache__', 'x.pyc'), 'pear');
  b.file(join(hooks, 'chain-flow.py'), 'plum'); b.file(join(b.claudeDir, 'skills', 'jam', 'chain-flow'), 'fig'); b.config.sumRoots = [hooks, join(b.claudeDir, 'skills')]; const m = await open(b).manifest(); b.end(); return { b, m }; };
test('HND-T16 §4 state files under hooks are left out of the sums; a real hook, and a skill file of that name, stay', async () => {
  const { b, m } = await withState();
  assert.deepEqual(Object.keys(m.files).map((p) => p.slice(b.claudeDir.length + 1)).sort(), ['hooks/chain-flow.py', "hooks/it's a hook.py", 'skills/jam/SKILL.md', 'skills/jam/chain-flow']);
});
test('HND-T16 §5 what was left out is named in the result', async () => {
  const { files: _files, ...rest } = (await withState()).m; for (const n of [...STATE, '__pycache__']) assert.ok(JSON.stringify(rest).includes(`${n}"`), `${n} is not named: ${JSON.stringify(rest)}`);
});
