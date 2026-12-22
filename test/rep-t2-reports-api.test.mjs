// REP-T2 [sev:critical] Dev Desk T-0205: GET /api/reports through createDeskServer, on both listeners.
// Owner words (2026-12-22, verbatim): "add thsi URL to dev desk , with other report based cron jobn URL in repot section on dev desk"
// REP-T2 s1 local, a known user: 200 with the rows of the reader; nothing about the job, the note or the folder.
// REP-T2 s2 local, an unknown user: 403; no file set: 200 with no reports.
// REP-T2 s3 public: no session 401; signed in 200; the x-desk-user header alone opens nothing.
// REP-T2 s4 with flow.inboxDir only, the file is <inboxDir>/reports.json.
// REP-T2 s5 the page files are served with their type.
// REP-T2 s6 read only: no other method answers 200 or changes the file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';

const R = await import('../src/reports.mjs').catch(() => null);
const CONFIG = { users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], maxBuilding: 8, similarAt: 0.5, models: {} };
const PASSCODE = 'pass for owner1 1234';
const DATA = { updatedAt: 'PLANTED-AT', reports: [
  { id: 'daily', name: 'Daily report', what: 'Counts of the day', url: 'https://example.test/daily', schedule: 'every day 07:00', lastPublished: '2026-12-22', share: 'owner', job: 'PLANTED-JOB', note: 'PLANTED-NOTE' },
  { id: 'bad-link', name: 'Bad link', url: 'javascript:alert(1)', share: 'public' }] };

async function desk(t, { flow = false, fileOption = true, publicMode = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'rep-t2-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'reports.json'); writeFileSync(file, JSON.stringify(DATA));
  const passcodes = openPasscodes(join(dir, 'passcodes.json')); passcodes.set('owner1', PASSCODE);
  const server = createDeskServer(openStore(':memory:', CONFIG), { publicMode, passcodes, ...(fileOption ? { reportsFile: file } : {}), ...(flow ? { flow: { inboxDir: dir } } : {}) });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const go = async (path, { method = 'GET', user, cookie, body } = {}) => { const res = await fetch(base + path, { method, redirect: 'manual', headers: { 'content-type': 'application/json', ...(user ? { 'x-desk-user': user } : {}), ...(cookie ? { cookie } : {}) }, body: body && JSON.stringify(body) });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ } return { status: res.status, type: res.headers.get('content-type') ?? '', cookie: (res.headers.get('set-cookie') ?? '').split(';')[0], text, json }; };
  return { dir, file, go };
}

test('REP-T2 s1 a known user gets the rows of the reader and nothing else', async (t) => {
  const d = await desk(t); const r = await d.go('/api/reports', { user: 'agent1' });
  assert.equal(r.status, 200); assert.match(r.type, /json/); assert.deepEqual(r.json, R.readReports(d.file)); assert.deepEqual(r.json.reports.map((x) => [x.id, x.url]), [['daily', 'https://example.test/daily'], ['bad-link', null]]);
  assert.ok(!/"job"|"note"|updatedAt|PLANTED|javascript/.test(r.text), r.text); assert.ok(!r.text.includes(d.dir), 'no folder in the answer');
});

test('REP-T2 s2 an unknown user is refused; with no file set there are no reports', async (t) => {
  const d = await desk(t); const r = await d.go('/api/reports', { user: 'stranger' });
  assert.equal(r.status, 403); assert.equal(r.json.error, 'unknown_user'); assert.equal(r.json.reports, undefined);
  const e = await (await desk(t, { fileOption: false })).go('/api/reports', { user: 'owner1' }); assert.equal(e.status, 200); assert.deepEqual(e.json, { reports: [] });
});

test('REP-T2 s3 the public listener asks for a session', async (t) => {
  const d = await desk(t, { publicMode: true });
  for (const user of [undefined, 'owner1']) { const r = await d.go('/api/reports', { user }); assert.equal(r.status, 401); assert.equal(r.json.error, 'not_signed_in'); assert.ok(!r.text.includes('example.test')); }
  const login = await d.go('/login', { method: 'POST', body: { user: 'owner1', passcode: PASSCODE } }); assert.equal(login.status, 200);
  const ok = await d.go('/api/reports', { cookie: login.cookie }); assert.equal(ok.status, 200); assert.equal(ok.json.reports.length, 2);
});

test('REP-T2 s4 with only the inbox folder known, its reports.json is read', async (t) => {
  const d = await desk(t, { flow: true, fileOption: false }); const r = await d.go('/api/reports', { user: 'owner1' });
  assert.equal(r.status, 200); assert.deepEqual(r.json.reports.map((x) => x.id), ['daily', 'bad-link']);
});

test('REP-T2 s5 the page files are served with their type', async (t) => {
  const d = await desk(t); const js = await d.go('/reports.js', { user: 'owner1' }); assert.equal(js.status, 200); assert.match(js.type, /javascript/); assert.match(js.text, /mountReports/);
  const css = await d.go('/reports.css', { user: 'owner1' }); assert.equal(css.status, 200); assert.match(css.type, /text\/css/);
});

test('REP-T2 s6 no other method answers 200 or changes the file', async (t) => {
  const d = await desk(t); const was = readFileSync(d.file, 'utf8'); assert.equal((await d.go('/api/reports', { user: 'owner1' })).status, 200, 'the route is on');
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) { const r = await d.go('/api/reports', { method, user: 'owner1', body: { reports: [] } }); assert.ok(r.status >= 400 && r.status < 500, `${method} ${r.status}`); assert.ok(!r.text.includes('example.test')); }
  assert.equal(readFileSync(d.file, 'utf8'), was);
});
