// MOD-T16 [sev:high] Dev Desk T-0425: a new desk starts nothing by itself: it shows what it found and waits for a click.
// Owner words (2027-01-01, verbatim): "anyone can start using it".
// s1 fresh: only what is on by default starts, whatever the config says; a click or the file decides the rest
// s2 found: the folders of an off module are there; nothing in them is read
// s3 the public address of a new desk needs the sign-in first; the real start says so, and the desk on this machine runs
// s4 an old desk (no modules.json) is not fresh: no file, no row, no line
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openModules } from '../src/modules/registry.mjs';
import { startConnectorDesk } from './fixtures/connectors-desk.mjs';
import { mk, row } from './fixtures/modules-desk.mjs';

const FRESH = JSON.stringify({ version: 1, fresh: true, modules: {} }), folder = (text) => { const d = mkdtempSync(join(tmpdir(), 'mod-t16-')); if (text) writeFileSync(join(d, 'modules.json'), text); return d; };
test('MOD-T16 s1 only what is on by default', async () => {
  const dir = folder(FRESH), defs = () => [mk('system', { byDefault: 'on' }), mk('sessions', { legacy: () => ({ on: true, values: {} }) }), mk('docs')], m = openModules({ defs: defs(), dataDir: dir }); await m.startAll(); assert.equal(m.fresh, true); assert.deepEqual(m.list().map((r) => r.state), ['on', 'off', 'off']);
  assert.equal(m.chosen('sessions'), false); await m.connect('sessions'); assert.equal(m.chosen('sessions'), true); const n = openModules({ defs: defs(), dataDir: dir }); await n.startAll(); assert.deepEqual(n.list().map((r) => r.state), ['on', 'on', 'off']);
});
test('MOD-T16 s2 found', () => {
  const home = folder(); mkdirSync(join(home, 'there')); chmodSync(join(home, 'there'), 0o000); const f = (fallback) => [{ key: 'dir', label: 'Folder', type: 'path', fallback }];
  const m = openModules({ defs: [mk('sessions', { fields: f('~/there') }), mk('docs', { fields: f('~/not-there') }), mk('ci'), mk('repos', { fields: f() })], base: { home } }); assert.deepEqual(m.list().map((r) => r.found), [true, false, false, false]); chmodSync(join(home, 'there'), 0o700);
});
test('MOD-T16 s3 the real start of a new desk', { timeout: 120000 }, async (t) => {
  const d = await startConnectorDesk({ startIt: false, withPublic: false, config: { public: { port: 1, host: '127.0.0.1' } } }); t.after(() => d.stop()); writeFileSync(join(d.board, 'modules.json'), FRESH); await d.start();
  const list = async () => (await d.get('/api/modules')).json, got = await list(); assert.equal(got.fresh, true); assert.deepEqual(got.modules.filter((r) => r.state !== 'off').map((r) => r.kind).sort(), ['signin', 'system']); assert.doesNotMatch(d.log, /public listener/); assert.equal((await d.get('/api/flow')).status, 200);
  const PASS = 'made up words of owner1'; assert.equal((await d.post('/api/modules/public/connect', { passcode: PASS })).json.ok, true); await d.restart(); const p = row((await list()).modules, 'public'); assert.equal(p.state, 'failed'); assert.equal(p.reason, 'turn the sign-in on first'); assert.doesNotMatch(d.log, /public listener (?:on|is off)/);
});
test('MOD-T16 s4 an old desk', { timeout: 120000 }, async (t) => {
  const d = await startConnectorDesk({}); t.after(() => d.stop()); const got = (await d.get('/api/modules')).json; assert.equal(got.fresh, false); assert.equal(row(got.modules, 'sessions').state, 'on'); assert.equal(row(got.modules, 'public').state, 'on');
  await d.halt(); for (const f of ['modules.json', 'module-secrets.json', 'module-tries.log']) assert.equal(existsSync(join(d.board, f)), false, f); assert.doesNotMatch(d.log, /module/i); const db = new DatabaseSync(join(d.board, 'desk.sqlite')); assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE name = 'module_audit'").all(), []); db.close();
});
