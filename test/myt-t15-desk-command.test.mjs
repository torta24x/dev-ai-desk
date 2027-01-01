// MYT-T15 [sev:high] Dev Desk T-0429: the desk command line (src/cli.mjs, case time) against a stub desk on this machine.
// Owner words (2027-01-01, verbatim): "answering questions on Artifact, that all need to be counted"
// MYT-T15 s1 `desk time answer T-0001 <iso>` posts route 8 once with kind answer, the ticket and the moment. s2 no time = now. s3 a wrong ticket is refused before any call.
// MYT-T15 s4 `desk time` prints the groups, used, limit and what is not seen, and no session name.
// Mutants: the ticket not checked; the time sent as text of the local zone; a session name in the printout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { guardEnv } from './helpers/no-real-home.mjs';
import { VIEW, clone } from './fixtures/my-time/page.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
async function stub(t) {
  const top = mkdtempSync(join(tmpdir(), 'myt15-')); t.after(() => rmSync(top, { recursive: true, force: true })); mkdirSync(join(top, 'home')); mkdirSync(join(top, 'desk')); const seen = [];
  const v = clone(VIEW); v.groups[0].parts.push({ kind: 'session', name: 'lead-secret-name', ms: 1000, n: 1, first: VIEW.now, last: VIEW.now });
  const server = createServer((req, res) => { let body = ''; req.on('data', (c) => { body += c; }); req.on('end', () => { seen.push({ method: req.method, url: req.url, body: body ? JSON.parse(body) : null, user: req.headers['x-desk-user'] }); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(req.method === 'GET' ? v : { ok: true, added: true })); }); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => server.close()); const url = `http://127.0.0.1:${server.address().port}`;
  const run = (...args) => new Promise((done) => { const env = guardEnv({ PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, HOME: join(top, 'home'), DESK_HOME: join(top, 'desk'), DESK_URL: url, DESK_USER: 'agent1', LANG: 'C.UTF-8' }); const c = spawn(process.execPath, ['--no-warnings', 'src/cli.mjs', ...args], { cwd: ROOT, env }); let out = '', err = ''; c.stdout.on('data', (x) => { out += x; }); c.stderr.on('data', (x) => { err += x; }); c.on('close', (code) => done({ code, out, err })); });
  return { seen, run };
}
test('MYT-T15 s1 time answer T-0001 <iso> posts route 8 once: kind answer, the ticket, the moment', async (t) => {
  const d = await stub(t); const r = await d.run('time', 'answer', 'T-0001', '2027-01-01T10:00:00Z'); assert.equal(r.code, 0, r.err + r.out); assert.equal(d.seen.length, 1); const c = d.seen[0]; assert.deepEqual([c.method, c.url], ['POST', '/api/my-time/moment']); assert.equal(c.body.kind, 'answer'); assert.equal(c.body.ticket, 'T-0001');
  assert.equal(typeof c.body.at === 'number' ? c.body.at : Date.parse(c.body.at), Date.parse('2027-01-01T10:00:00Z')); assert.deepEqual(Object.keys(c.body).sort(), ['at', 'kind', 'ticket']); assert.equal(c.user, 'agent1');
});
test('MYT-T15 s2 no time means now', async (t) => {
  const d = await stub(t); const before = Date.now(); const r = await d.run('time', 'answer', 'T-0001'); assert.equal(r.code, 0, r.err); const at = d.seen[0].body.at; const ms = typeof at === 'number' ? at : Date.parse(at); assert.ok(ms >= before - 5000 && ms <= Date.now() + 5000, String(at));
});
test('MYT-T15 s3 a wrong ticket or a wrong time is refused with no call', async (t) => {
  const d = await stub(t); for (const args of [['time', 'answer', 'x'], ['time', 'answer'], ['time', 'answer', 'T-0001', 'not a time'], ['time', 'answer', 'T-1 ']]) { const r = await d.run(...args); assert.notEqual(r.code, 0, args.join(' ')); } assert.equal(d.seen.length, 0);
});
test('MYT-T15 s4 time prints groups, used, limit and what is not seen, and no session name', async (t) => {
  const d = await stub(t); const r = await d.run('time'); assert.equal(r.code, 0, r.err); assert.deepEqual([d.seen[0].method, d.seen[0].url], ['GET', '/api/my-time']); for (const w of ['Group A', 'Group B', 'Group C']) assert.ok(r.out.includes(w), w);
  assert.ok(/relay|unclear|not seen|notSeen|not counted/i.test(r.out), 'what is not seen'); assert.ok(!r.out.includes('lead-secret-name'));
  assert.ok(/240|4:00/.test(r.out) && /120|2:00/.test(r.out), 'the limits');
});
