// MOD-T12 [sev:high] Dev Desk T-0425: each block of the seed starts, stops, starts again, and leaves nothing that runs.
// Owner words (2027-01-01, verbatim): "every outside link is a module".
// s1 each kind by itself, with what it needs: on, its part, off, on again, off; no timer, thread or child is left
// s2 all of them at once, and after the stop no further program is called and no round writes
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PARTS, defineModule } from '../src/modules/contract.mjs';
import { openModules } from '../src/modules/registry.mjs';
import { seedDefs } from '../src/modules/seed.mjs';
import * as server from '../src/server.mjs';
import { seedBase } from './fixtures/modules-desk.mjs';
import { leftAfter, nothingLeft } from './mod-kit.mjs';

const all = ({ home }) => ({ loginCommand: ['true'], limits: { on: true }, system: { claudeUsage: true, name: 'Desk' }, ci: { enabled: true, runsDir: `${home}/runs` }, docs: { enabled: true }, chat: { enabled: true }, prompt: { deliverMs: 1000 }, handover: { enabled: true }, flow: { refreshMs: 1000 },
  branches: { enabled: true, repos: [{ name: 'my-app', dir: `${home}/repo` }] }, inbox: { tokenHashes: { box1: 'a'.repeat(64) } } });
const quiet = async (f) => { const was = [console.error, console.warn, console.log]; console.error = console.warn = console.log = () => {}; try { return await f(); } finally { [console.error, console.warn, console.log] = was; } };
// not here: usage (docker), github-sync (an account of GitHub); their own module tests hold them
const KINDS = seedDefs(server).map((d) => d.kind).filter((k) => !['usage', 'github-sync'].includes(k));

for (const kind of KINDS) test(`MOD-T12 s1 ${kind}`, { timeout: 120000 }, async (t) => {
  const base = await seedBase(t, all), defs = seedDefs(server), d = defineModule(defs.find((x) => x.kind === kind)); let m;
  const left = await quiet(() => leftAfter(async () => {
    m = openModules({ defs, base, want: Object.fromEntries(defs.map((x) => [x.kind, [kind, ...d.needs].includes(x.kind)])) }); await m.startAll(); assert.equal(m.state(kind), 'on', base.lines.join(' | '));
    const names = Object.keys(m.part(kind) ?? {}); assert.ok(names.every((n) => PARTS[kind].includes(n)), names.join()); if (PARTS[kind]) assert.ok(names.length > 0);
    if (!d.fixed && d.live) { await m.disconnect(kind, { withDependents: true }); assert.equal(m.state(kind), 'off', base.lines.join(' | ')); assert.equal(m.part(kind), null); assert.equal((await m.connect(kind)).ok, true, base.lines.join(' | ')); } await m.stopAll(); assert.equal(m.state(kind), 'off', base.lines.join(' | '));
  }, { settleMs: 10_000 })); assert.equal(nothingLeft(left), null);
});
test('MOD-T12 s2 all at once, then silence', { timeout: 120000 }, async (t) => {
  const base = await seedBase(t, all), defs = seedDefs(server), m = openModules({ defs, base, want: Object.fromEntries(defs.map((x) => [x.kind, KINDS.includes(x.kind)])) });
  await quiet(async () => {
    await m.startAll(); for (const k of KINDS) assert.equal(m.state(k), 'on', `${k}: ${base.lines.join(' | ')}`); const flow = m.part('sessions').flow; for (const end = Date.now() + 30_000; !flow.status().runs;) { assert.ok(Date.now() < end, 'a round'); await new Promise((r) => setTimeout(r, 20)); }
    await m.stopAll(); const runs = flow.status().runs, calls = base.calls.length; await new Promise((r) => setTimeout(r, 2500)); assert.equal(flow.status().runs, runs, 'no further round'); assert.equal(base.calls.length, calls, 'no further program');
  });
});
