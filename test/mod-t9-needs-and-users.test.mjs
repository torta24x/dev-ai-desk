// MOD-T9 [sev:high] Dev Desk T-0425: a need holds both ways, and who uses a module starts again when it goes on or off.
// Owner words (2027-01-01, verbatim): "connect and disconnect on the page".
// s1 no connect without the need; no disconnect while it is needed, but with the word for both
// s2 the users start again with and without the part, and never hold the part of one that stopped
// s3 a need that nobody wants: off with "waits for"; a need that failed: failed
// s4 a module that the config wants later (a Repo connector) starts, and nothing is written
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openModules } from '../src/modules/registry.mjs';
import { mk, row } from './fixtures/modules-desk.mjs';

const chain = (log) => { const say = (kind, more) => mk(kind, { ...more, start: (ctx) => { const held = (more.uses ?? []).concat(more.needs ?? []).map((k) => ctx.part(k)?.id ?? null); log.push(`+${kind}(${held})`); return { stop: () => { log.push(`-${kind}`); }, status: () => ({ ok: true }), part: null }; } });
  let n = 0; return [mk('github', { start: () => { const id = ++n; log.push(`+github${id}`); return { stop: () => { log.push(`-github${id}`); }, status: () => ({ ok: true }), part: { id } }; } }), say('sessions', { uses: ['github'] }), say('chat', { needs: ['sessions'], uses: ['github'] }), say('docs', {})]; };

test('MOD-T9 s1 both ways', async () => {
  const m = openModules({ defs: chain([]) }); assert.deepEqual(await m.connect('chat'), { ok: false, code: 'needs_off', needs: ['sessions'] }); assert.equal(m.state('chat'), 'failed'); await m.connect('sessions'); assert.equal((await m.connect('chat')).ok, true);
  assert.deepEqual(await m.disconnect('sessions'), { ok: false, code: 'needed_by', neededBy: ['chat'] }); assert.equal(m.state('sessions'), 'on'); assert.deepEqual(await m.disconnect('sessions', { withDependents: true }), { ok: true, stopped: ['chat', 'sessions'], again: [] });
});
test('MOD-T9 s2 users start again', async () => {
  const log = [], m = openModules({ defs: chain(log), want: { sessions: true, chat: true, docs: true } }); await m.startAll(); assert.deepEqual(log.splice(0), ['+sessions()', '+chat(,)', '+docs()'].map((x) => x));
  assert.deepEqual((await m.connect('github')).again, ['sessions', 'chat']); assert.deepEqual(log.splice(0), ['+github1', '-chat', '-sessions', '+sessions(1)', '+chat(1,)']); assert.deepEqual((await m.disconnect('github')).again, ['sessions', 'chat']);
  assert.deepEqual(log.splice(0), ['-github1', '-chat', '-sessions', '+sessions()', '+chat(,)']); assert.equal(m.state('chat'), 'on');
});
test('MOD-T9 s3 waits for, and failed', async () => {
  const m = openModules({ defs: chain([]), want: { chat: true } }); await m.startAll(); assert.equal(m.state('chat'), 'off'); assert.equal(row(m.list(), 'chat').reason, 'waits for sessions'); assert.equal(row(m.list(), 'chat').fix, 'connect sessions');
  const defs = chain([]).map((d) => (d.kind === 'sessions' ? { ...d, start: () => { throw new Error('no folder'); } } : d)), f = openModules({ defs, want: { chat: true, sessions: true } }); await f.startAll(); assert.equal(f.state('chat'), 'failed'); assert.equal(row(f.list(), 'chat').reason, 'needs sessions');
});
test('MOD-T9 s4 the config wants one later', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mod-t9-')), config = {}; let held = 'H-1'; const m = openModules({ defs: [mk('repos', { legacy: (c) => ({ on: c.branches === true }) })], dataDir: dir, base: { config, held: () => held } });
  await m.startAll(); assert.equal(await m.follow('repos'), false); config.branches = true; assert.equal(await m.follow('repos'), false, 'not under a run'); held = null; assert.equal(await m.follow('repos'), true); assert.equal(m.state('repos'), 'on'); assert.equal(existsSync(join(dir, 'modules.json')), false);
  const rows = openModules({ defs: [mk('server', { legacy: (c) => ({ on: c.connectors.some((x) => x.kind === 'server') }) })], base: { config: {}, connectors: { list: () => [{ kind: 'server' }] } } }); await rows.startAll(); assert.equal(rows.state('server'), 'on', 'the rows of the connectors are handed to legacy()');
});
test('MOD-T9 s5 a part that became another thing: its users start again, not under a run', async () => {
  const log = []; let held = null; const m = openModules({ defs: chain(log), want: { github: true, sessions: true, chat: true }, base: { held: () => held } }); await m.startAll(); log.length = 0;
  assert.deepEqual(await m.renew('github'), ['sessions', 'chat']); assert.deepEqual(log.splice(0), ['-chat', '-sessions', '+sessions(1)', '+chat(1,)']); held = 'H-1'; assert.deepEqual(await m.renew('github'), []); assert.deepEqual(log, []); held = null; for (const end = Date.now() + 15_000; log.length < 4 && Date.now() < end;) await new Promise((r) => setTimeout(r, 25)); assert.equal(log.length, 4, 'it waited for the end of the run'); await m.stopAll();
});
test('MOD-T9 s6 an off kind says why, when its legacy() knows', async () => {
  const m = openModules({ defs: [mk('repos', { legacy: () => ({ on: false, hint: 'config.json says no' }) })] }); await m.startAll(); const r = () => { const x = row(m.list(), 'repos'); return [x.state, x.reason]; }; assert.deepEqual(r(), ['off', 'config.json says no']); await m.connect('repos'); assert.deepEqual(r(), ['on', null]); await m.disconnect('repos'); assert.deepEqual(r(), ['off', null], 'a person did that');
});
test('MOD-T9 s7 when a need comes back, those that waited for it start', async () => {
  let bad = true; const defs = chain([]).map((d) => (d.kind === 'sessions' ? { ...d, start: () => { if (bad) throw new Error('slow disk'); return { stop() {}, status: () => ({ ok: true }) }; } } : d)).concat([mk('claude', { uses: ['sessions'] }), mk('handover', { needs: ['chat', 'claude'] })]);
  const m = openModules({ defs, want: { sessions: true, chat: true, claude: true, handover: true } }); await m.startAll(); assert.deepEqual(['sessions', 'chat', 'handover'].map((k) => m.state(k)), ['failed', 'failed', 'failed']); bad = false; const r = await m.connect('sessions'); assert.deepEqual(['sessions', 'chat', 'handover'].map((k) => m.state(k)), ['on', 'on', 'on']); assert.deepEqual(r.again, ['claude', 'chat', 'handover']);
  const w = openModules({ defs: chain([]), want: { chat: true } }); await w.startAll(); assert.match(row(w.list(), 'chat').reason, /waits for/); await w.connect('sessions'); assert.equal(w.state('chat'), 'on'); const n = openModules({ defs: chain([]), want: {} }); await n.startAll(); await n.connect('chat'); await n.connect('sessions'); assert.equal(n.state('chat'), 'failed', 'not wanted: it stays');
});
