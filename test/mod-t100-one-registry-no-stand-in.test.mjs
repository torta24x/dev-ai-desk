// MOD-T100 [sev:high] Dev Desk T-0425: every outside link is a folder of its own behind one registry; nothing of the first days of the build is left.
// Owner words (2027-01-01, verbatim): "as of now the dev desk is ... in hard way connected to our Q server, our Mac, our login IDs ... anyone can start using it"
// s1 each kind of the contract has its folder and is found, in both directions; none was cut
// s2 no stand-in of the registry and no seed: no file, no import; the kit of the tests hands out the real one
// s3 no module imports the server, the registry or the folder of another module
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { KINDS } from '../src/modules/contract.mjs';
import * as registry from '../src/modules/registry.mjs';
import { openModules } from './mod-kit.mjs';

const ROOT = join(import.meta.dirname, '..'), HOME = join(ROOT, 'src', 'modules');
const files = (dir) => readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
const imports = (file) => [...readFileSync(join(ROOT, file), 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);

test('MOD-T100 s1 a folder for each kind, a kind for each folder', async () => {
  const folders = readdirSync(HOME, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name), said = [], { defs } = await registry.findModules({ log: (l) => said.push(l) });
  assert.deepEqual(folders.sort(), [...KINDS].sort()); assert.deepEqual(defs.map((d) => d.kind).sort(), [...KINDS].sort()); assert.deepEqual(said, []);
});
test('MOD-T100 s2 no stand-in and no seed', () => {
  for (const f of ['standin.mjs', 'seed.mjs']) assert.equal(existsSync(join(HOME, f)), false, f); assert.equal(openModules, registry.openModules);
  const bad = ['src', 'test', 'scripts', 'bin', 'e2e'].flatMap(files).filter((f) => /\.mjs$/.test(f) && imports(f).some((i) => /modules\/(?:standin|seed)\.mjs$/.test(i))); assert.deepEqual(bad, []);
});
test('MOD-T100 s3 a module stands alone', () => {
  const all = files('src/modules').filter((f) => f.split('/').length > 3), bad = []; assert.ok(all.length >= KINDS.length);
  for (const f of all) for (const i of imports(f)) { const kind = f.split('/')[2], up = /^\.\.\/([^./][^/]*)\//.exec(i)?.[1]; if (/(?:^|\/)(?:server|registry|store|api)\.mjs$/.test(i) && !/^\.\.\/\.\.\/store\.mjs$/.test(i) || (up && up !== kind)) bad.push(`${f}: ${i}`); }
  assert.deepEqual(bad, []);
});
