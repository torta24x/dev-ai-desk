// MOD-T52 [sev:critical] Dev Desk T-0425: a hold file refuses an account switch also when the handover module is off.
// Owner words (2026-12-24, verbatim): "starting everything back with a proper prompt and information"
// s1 handover off, HOLD there: use, restart and the limits switch are refused, no file changed · s2 the hold gone: the same calls get past it · s3 a hold stops connect and disconnect
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import claude from '../src/modules/claude/index.mjs';
import handover from '../src/modules/handover/index.mjs';
import { openHolds } from '../src/handover-holds.mjs';
import { openModules } from './mod-kit.mjs';
import { picture } from './hnd-engine-box.mjs';
import { serve, sessions, system, world } from './fixtures/mod-claude-box.mjs';

const RUN = 'H-20270101-101500-a1b2';
async function desk(t) {
  let restarts = 0; const base = world({ config: { loginCommand: ['true'], limits: { on: true } } }), runsDir = join(base.root, 'runs'), file = join(runsDir, 'HOLD'); mkdirSync(runsDir); base.held = openHolds({ runsDir }).heldBy;
  const m = openModules({ defs: [sessions({ restarter: { scan: async () => ({}), restart: async () => { restarts += 1; return { sessions: [] }; } } }), system({}), claude, handover], base }); await m.startAll(); t.after(() => m.stopAll());
  assert.equal(m.state('handover'), 'off'); return { m, base, file, call: await serve(t, m, { held: base.held }), restarts: () => restarts };
}
test('MOD-T52 s1 held: nothing changes who is live', async (t) => {
  const d = await desk(t), before = picture(d.base.site.accountsDir); writeFileSync(d.file, `${RUN}\n`);
  for (const path of ['/api/accounts/beta/use', '/api/accounts/restart-sessions']) { const r = await d.call('POST', path, {}); assert.equal(r.error, 'handover_open', path); assert.match(r.message, new RegExp(RUN)); }
  const s = await d.m.part('claude').limits.route({ method: 'POST', path: '/api/limits/switch', isOwner: true, publicMode: true, fromOwnPage: true, readBody: async () => ({ stop: 'x', slot: 'beta' }) }); assert.equal(s.body.error, 'handover_open');
  assert.deepEqual(picture(d.base.site.accountsDir), before); assert.equal(d.restarts(), 0);
});
test('MOD-T52 s2 without the hold the same calls get past it', async (t) => {
  const d = await desk(t); writeFileSync(d.file, `${RUN}\n`); rmSync(d.file);
  const r = await d.call('POST', '/api/accounts/beta/use', {}); assert.ok(r.error && r.error !== 'handover_open', JSON.stringify(r)); assert.equal((await d.call('POST', '/api/accounts/restart-sessions', {})).status, 200); assert.equal(d.restarts(), 1);
});
test('MOD-T52 s3 while it is there no module goes on or off', async (t) => {
  const d = await desk(t); writeFileSync(d.file, `${RUN}\n`); assert.equal((await d.m.disconnect('claude')).code, 'held'); assert.equal((await d.m.connect('claude')).code, 'held'); assert.equal(d.m.state('claude'), 'on');
  assert.notEqual((await d.m.connect('handover')).code, 'held', 'but the handover itself: it is how the run is brought to its end (MOD-T9)');
});
