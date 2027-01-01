// MOD-T4 [sev:high] Dev Desk T-0425: the order of the start: a module after all that it needs and uses, else the order of the desk before.
// Owner words (2027-01-01, verbatim): "every outside link is a module".
// s1 the order of today, and each module after those that it needs and uses
// s2 the edges are the ones that were agreed: what each reads of another
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defineModule, startOrder } from '../src/modules/contract.mjs';
import { findModules, openModules } from '../src/modules/registry.mjs';
import { seedDefs } from '../src/modules/seed.mjs';
import * as server from '../src/server.mjs';

// Written from the start of server.mjs before the modules: usage, ci, system, claude usage, GitHub sync, limits, repos, auto-move (sessions), prompts, chat, docs, handover, inbox.
const BEFORE = ['usage', 'ci', 'system', 'claude', 'github-sync', 'repos', 'sessions', 'chat', 'docs', 'handover', 'machines'];
const EDGES = { ci: ['repos'], system: ['ci'], sessions: ['repos'], claude: ['sessions', 'system'], chat: ['repos', 'sessions'], handover: ['sessions', 'claude'], 'github-sync': ['github'] };

test('MOD-T4 s1 the order', async () => {
  const defs = (await findModules({ seed: seedDefs(server) })).defs.map(defineModule), order = startOrder(defs), at = (k) => order.indexOf(k); for (const d of defs) for (const k of [...d.needs, ...d.uses]) assert.ok(at(k) < at(d.kind), `${d.kind} after ${k}`);
  assert.deepEqual(BEFORE.filter((k) => !order.includes(k)), []);
  assert.equal(order[0], 'usage'); for (const [a, b] of [['repos', 'ci'], ['ci', 'system'], ['system', 'claude'], ['sessions', 'claude'], ['claude', 'handover'], ['sessions', 'chat'], ['chat', 'docs'], ['docs', 'handover'], ['handover', 'machines']]) assert.ok(at(a) < at(b), `${a} before ${b}`);
});
test('MOD-T4 s2 the edges, and the registry starts in this order', async () => {
  const { defs } = await findModules({ seed: seedDefs(server) }); for (const d of defs.map(defineModule)) assert.deepEqual([...new Set([...d.needs, ...d.uses])].sort(), [...(EDGES[d.kind] ?? [])].sort(), d.kind);
  const log = [], m = openModules({ defs: defs.map((d) => ({ ...d, legacy: () => ({ on: true }), start: () => { log.push(d.kind); return { stop: () => { log.push(`-${d.kind}`); }, status: () => ({ ok: true }) }; } })) }); await m.startAll(); const up = [...log]; assert.deepEqual(up, startOrder(defs.map(defineModule))); log.length = 0; await m.stopAll(); assert.deepEqual(log, up.reverse().map((k) => `-${k}`));
});
