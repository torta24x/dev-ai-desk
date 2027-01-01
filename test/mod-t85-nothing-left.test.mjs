// MOD-T85 [sev:high] Dev Desk T-0425: docs, reports and my time together: after the stop nothing of them lives.
// Owner words: connect and disconnect on the page.
// s1 all on, the docs thread runs, all off: no timer, thread or child. s2 one goes off, the others stay on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fakeCtx, leftAfter, nothingLeft, openModules } from './mod-kit.mjs';

const KINDS = ['docs', 'reports', 'mytime'], there = existsSync(new URL('../src/time-api.mjs', import.meta.url));
async function open() {
  const defs = []; for (const k of KINDS) defs.push((await import(`../src/modules/${k}/index.mjs`)).default);
  const b = fakeCtx(), root = join(b.home, 'notes'); for (const d of [root, b.dataDir, b.inboxDir]) mkdirSync(d, { recursive: true, mode: 0o700 }); writeFileSync(join(root, 'one.md'), '# One\n');
  const config = { users: ['owner1'], owners: ['owner1'], agents: [], docs: { enabled: true, homes: [{ id: 'notes', label: 'Notes', kind: 'repo', root, include: ['**/*.md'] }] }, myTime: { enabled: there } };
  const mods = openModules({ defs, base: { ...b, config, site: { projectsDir: join(b.home, 'projects'), sessionsDir: join(b.home, 'sessions') }, store: { kept: () => [] } } }); await mods.startAll(); return mods;
}
const states = (mods) => Object.fromEntries(KINDS.map((k) => [k, mods.state(k)])), time = there ? 'on' : 'off';

test('MOD-T85 s1 all three stop and nothing is left', async () => {
  const left = await leftAfter(async () => { const mods = await open(); assert.deepEqual(states(mods), { docs: 'on', reports: 'on', mytime: time }); await mods.part('docs').docs.reader.ready(); await mods.stopAll(); assert.deepEqual(states(mods), { docs: 'off', reports: 'off', mytime: 'off' }); });
  assert.equal(nothingLeft(left), null);
});
test('MOD-T85 s2 one off, the others go on', async () => {
  const mods = await open(); await mods.disconnect('docs'); assert.deepEqual(states(mods), { docs: 'off', reports: 'on', mytime: time }); await mods.connect('docs'); await mods.disconnect('reports'); assert.deepEqual(states(mods), { docs: 'on', reports: 'off', mytime: time });
  assert.equal(await mods.part('docs').docs.reader.ready().then((l) => l.count), 1); await mods.stopAll();
});
