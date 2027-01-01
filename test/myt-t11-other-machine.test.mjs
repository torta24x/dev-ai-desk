// MYT-T11 [sev:critical] Dev Desk T-0429: the other machine (src/mac-moments.mjs, the <machine>.moments file read by src/time-api.mjs).
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents."
// MYT-T11 s1 --print on a scratch projects folder: only the keys machine, at, moments[id, at, kind, session, repo, ticket]; no text, no path; a pasted start and an agent line are dropped.
// MYT-T11 s2 the file is taken once (two ticks, one count). s3 one wrong key: the file is not taken and named in machines[].fault. s4 absent = at null; older than 3 minutes = stale.
// Mutants: the text in a moment; the cwd path sent; the file read every tick and added twice; a file with an extra key taken; stale at 10 minutes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { guardEnv } from './helpers/no-real-home.mjs';
import { momentsFile } from '../src/time-contract.mjs';
import { SECRET, line, rig } from './fixtures/my-time/rig.mjs';
import { at, ms } from './fixtures/my-time/make.mjs';

const ROOT = new URL('..', import.meta.url).pathname; const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
const GA = { name: 'Group A', limitMin: 0, members: [{ kind: 'repo', name: 'alpha' }] };

test('MYT-T11 s1 --print: only the five fields leave, with no text and no path', (t) => {
  const top = mkdtempSync(join(tmpdir(), 'myt11-')); t.after(() => rmSync(top, { recursive: true, force: true })); const proj = join(top, 'projects', '-home-someone-code-alpha'); mkdirSync(proj, { recursive: true }); mkdirSync(join(top, 'home'));
  const now = Date.now(); const U1 = '00000000-0000-4000-8000-000000000001';
  writeFileSync(join(proj, 's1.jsonl'), [line({ at: now - 600000, text: `fix T-0412 ${SECRET}`, sessionId: 's1', cwd: '/made/up/alpha', uid: U1 }), line({ at: now - 500000, text: '<pasted_content 1> more', sessionId: 's1', cwd: '/made/up/alpha' }), line({ at: now - 400000, origin: 'agent', sessionId: 's1', cwd: '/made/up/alpha' })].map((l) => l + '\n').join(''));
  const env = guardEnv({ PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, HOME: join(top, 'home'), LANG: 'C.UTF-8' });
  const out = execFileSync(process.execPath, ['--no-warnings', 'src/mac-moments.mjs', '--print', '--once', '--machine', 'm2', '--projects', join(top, 'projects'), '--host', 'example.invalid', '--inbox', join(top, 'nowhere')], { cwd: ROOT, env, encoding: 'utf8', timeout: 60000 });
  assert.ok(!out.includes(SECRET), 'no text'); assert.ok(!out.includes('/home/someone') && !out.includes('someone'), 'no path'); const o = JSON.parse(out);
  assert.deepEqual(Object.keys(o).sort(), ['at', 'machine', 'moments']); assert.equal(o.machine, 'm2'); assert.equal(o.moments.length, 1, 'the pasted start and the agent line are dropped'); const m = o.moments[0];
  assert.deepEqual(Object.keys(m).sort(), ['at', 'id', 'kind', 'repo', 'session', 'ticket']); assert.deepEqual([m.kind, m.repo, m.ticket, m.at], ['message', 'alpha', 'T-0412', now - 600000]); assert.equal(m.id, sha(U1)); assert.equal(m.session, sha('s1'));
  const taken = momentsFile(o, 'm2', Date.now()); assert.ok(!taken.fault, JSON.stringify(taken)); assert.equal(taken.moments.length, 1);
});
let writes = 0;
const fileOf = (r, name, over = {}) => { const body = { machine: name, at: r.clock.t, moments: [{ id: sha('a'), at: at('10:00'), kind: 'message', session: null, repo: 'alpha', ticket: null }, { id: sha('b'), at: at('10:05'), kind: 'message', session: null, repo: 'alpha', ticket: null }], ...over }; const f = join(r.dirs.inbox, `${name}.moments`); writeFileSync(f, JSON.stringify(body)); const bump = new Date(Date.now() + 5000 * ++writes); utimesSync(f, bump, bump); return f; }; // a new mtime each time: a rewrite in the same tick with the same size is not a change
const machine = (v, name) => v.notSeen.machines.find((m) => m.name === name);
test('MYT-T11 s2 a .moments file is taken once: two ticks count 2 + 5 minutes, and the machine shows when it reported', async (t) => {
  const r = await rig(t, { clock: at('12:00'), myTime: { expect: ['m2'] } }); await r.setup([GA]); fileOf(r, 'm2'); await r.ticks(3); const v = await r.view();
  assert.equal(v.totalMs, ms(7)); assert.equal(r.count(v), 2); assert.deepEqual([machine(v, 'm2').at, machine(v, 'm2').stale, machine(v, 'm2').fault ?? null], [at('12:00'), false, null]);
  r.reopen(); await r.ticks(2); assert.equal((await r.view()).totalMs, ms(7), 'a restart does not take it again'); fileOf(r, 'm2', { at: at('12:00') }); await r.ticks(2); assert.equal((await r.view()).totalMs, ms(7), 'the same moments again: the same ids');
});
test('MYT-T11 s3 one wrong key, a wrong name or a wrong value: the file is not taken and the fault is named', async (t) => {
  for (const [what, file] of [['extra key', (r) => fileOf(r, 'm2', { moments: [{ id: sha('a'), at: at('10:00'), kind: 'message', session: null, repo: 'alpha', ticket: null, text: 'a message' }] })],
    ['machine name', (r) => fileOf(r, 'm2', { machine: 'm3' })], ['kind', (r) => fileOf(r, 'm2', { moments: [{ id: sha('a'), at: at('10:00'), kind: 'answer', session: null, repo: 'alpha', ticket: null }] })],
    ['repo with a path', (r) => fileOf(r, 'm2', { moments: [{ id: sha('a'), at: at('10:00'), kind: 'message', session: null, repo: '/home/x/alpha', ticket: null }] })], ['top key', (r) => fileOf(r, 'm2', { note: 'x' })]]) {
    const r = await rig(t, { clock: at('12:00') }); await r.setup([GA]); file(r); await r.ticks(2); const v = await r.view(); assert.equal(v.totalMs, 0, what); const m = machine(v, 'm2'); assert.ok(m, `${what}: the machine is named`); assert.equal(typeof m.fault, 'string', what); assert.ok(m.fault.length > 0);
  }
});
test('MYT-T11 s4 absent = at null; a file older than 3 minutes is stale, a fresh one is not', async (t) => {
  const r = await rig(t, { clock: at('12:00'), myTime: { expect: ['m2'] } }); await r.setup([GA]); await r.ticks(1); let v = await r.view(); assert.equal(machine(v, 'm2').at, null);
  fileOf(r, 'm2', { at: at('12:00') - 2 * 60000 }); await r.ticks(1); v = await r.view(); assert.equal(machine(v, 'm2').stale, false, '2 minutes old');
  fileOf(r, 'm2', { at: at('12:00') - 4 * 60000 }); await r.ticks(1); v = await r.view(); assert.equal(machine(v, 'm2').stale, true, '4 minutes old'); assert.equal(machine(v, 'm2').at, at('12:00') - 4 * 60000);
});
