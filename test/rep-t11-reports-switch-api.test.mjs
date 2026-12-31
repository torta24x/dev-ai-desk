// REP-T11 [sev:critical] Dev Desk T-0412: GET /api/reports with the run state and POST /api/reports/switch, through createDeskServer, on both listeners.
// Owner words (voice 2026-12-31, verbatim): "I would want it to run on Q server, and it should not end until being explicitly asked for. Or rather ... the dev desk report section should have a reports and then a pause and play button to it, so that if I pause it, it should stop reproducing them, also need to have archive as an option as a tab, so I can move any report to archive if ... I am not using it for long enough."
// REP-T11 s1 owner GET: the new keys from planted files; next is null for paused, archived and link rows.
// REP-T11 s2 agent, view user and guest: none of the new keys, no archived row; with no switch and runs file the answer is readReports.
// REP-T11 s3 no answer holds the build text, the publish text, the cron, "version" or the folder.
// REP-T11 s4 owner POST: the five actions, 200, the file says the same, a second server reads it back.
// REP-T11 s5 refused, file unchanged.   s6 400 and 404.   s7 run while running keeps runNow.
// REP-T11 s8 lastPublished is the later day; a failed run does not move it.   s9 readInbox lists no machine for the switch and runs files.
// REP-T11 s10 the rule row; PUT and DELETE never answer 200.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';
import { readReports } from '../src/reports.mjs';
import { RULES } from '../src/signin-roles.mjs';
import { inboxMachines, readInbox } from '../src/collector.mjs';

const CONFIG = { users: ['owner1', 'agent1', 'viewer1'], owners: ['owner1'], agents: ['agent1'], maxBuilding: 8, similarAt: 0.5, models: {} };
const PASS = { owner1: 'pass for owner1 1234', viewer1: 'pass for viewer1 5678' };
const DATA = { reports: [
  { id: 'daily', name: 'Daily', url: 'https://example.test/daily', schedule: 'every day', lastPublished: '2026-12-22', share: 'public', cron: '37 9 * * *', build: 'PLANTED-BUILD', publish: 'PLANTED-PUBLISH', timeoutMin: 7 },
  { id: 'weekly', name: 'Weekly', url: 'https://example.test/weekly', share: 'public', cron: '0 8 * * 1' },
  { id: 'old', name: 'Old', url: 'https://example.test/old', share: 'public', cron: '0 8 * * *' },
  { id: 'link', name: 'Link', url: 'https://example.test/link', share: 'public' }] };
const LOCAL = (d) => new Date(d).getFullYear() + '-' + String(new Date(d).getMonth() + 1).padStart(2, '0') + '-' + String(new Date(d).getDate()).padStart(2, '0');

async function desk(t, { publicMode = false, dir, plant = {} } = {}) {
  dir ??= mkdtempSync(join(tmpdir(), 'rep-t11-')); if (!existsSync(join(dir, 'reports.json'))) { writeFileSync(join(dir, 'reports.json'), JSON.stringify(DATA)); t.after(() => rmSync(dir, { recursive: true, force: true })); }
  for (const [f, v] of Object.entries(plant)) writeFileSync(join(dir, f), JSON.stringify(v));
  const file = join(dir, 'reports.json'), passcodes = openPasscodes(join(dir, 'passcodes.json')); for (const [u, p] of Object.entries(PASS)) passcodes.set(u, p);
  const server = createDeskServer(openStore(':memory:', CONFIG), { publicMode, passcodes, reportsFile: file });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const go = async (path, { method = 'GET', user, cookie, body, headers = {}, raw } = {}) => { const res = await fetch(base + path, { method, redirect: 'manual', headers: { 'content-type': 'application/json', ...(user ? { 'x-desk-user': user } : {}), ...(cookie ? { cookie } : {}), ...headers }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ } return { status: res.status, text, json, cookie: (res.headers.get('set-cookie') ?? '').split(';')[0] }; };
  const login = async (user) => (await go('/login', { method: 'POST', body: { user, passcode: PASS[user] } })).cookie;
  const sw = () => (existsSync(join(dir, 'reports-switch.json')) ? readFileSync(join(dir, 'reports-switch.json'), 'utf8') : null);
  return { dir, file, go, login, sw };
}
const NEW = ['runs', 'paused', 'archived', 'running', 'lastRun', 'lastResult', 'note', 'next'];
const PLANT = () => ({ 'reports-switch.json': { weekly: { paused: true, archived: false, runNow: null, since: null }, old: { paused: false, archived: true, runNow: null, since: null } },
  'reports-runs.json': { daily: { since: 1, lastRun: new Date(2027, 0, 5, 9, 38).getTime(), lastResult: 'ok', note: null, version: 'PLANTED-V9', running: null, ranNow: null }, old: { since: 1, running: 12345, lastResult: 'failed', note: 'build failed (exit 2)', lastRun: 5 } } });

test('REP-T11 s1 the owner sees the run state of each row', async (t) => {
  const d = await desk(t, { plant: PLANT() }); const r = await d.go('/api/reports', { user: 'owner1' }), by = Object.fromEntries(r.json.reports.map((x) => [x.id, x]));
  assert.equal(r.status, 200); assert.deepEqual(Object.keys(by), ['daily', 'weekly', 'old', 'link']);
  for (const x of r.json.reports) for (const k of NEW) assert.ok(k in x, `${x.id} ${k}`);
  assert.deepEqual([by.daily.runs, by.daily.paused, by.daily.running, by.daily.lastResult, by.daily.lastRun], [true, false, false, 'ok', new Date(2027, 0, 5, 9, 38).getTime()]); assert.ok(Number.isFinite(by.daily.next));
  assert.deepEqual([by.weekly.paused, by.weekly.next], [true, null]); assert.deepEqual([by.old.archived, by.old.running, by.old.note, by.old.next], [true, true, 'build failed (exit 2)', null]);
  assert.deepEqual([by.link.runs, by.link.paused, by.link.archived, by.link.running, by.link.lastRun, by.link.lastResult, by.link.note, by.link.next], [false, false, false, false, null, null, null, null]);
});

test('REP-T11 s2 others get no new key and no archived row', async (t) => {
  const d = await desk(t, { plant: PLANT() });
  const a = await d.go('/api/reports', { user: 'agent1' }), v = await d.go('/api/reports', { user: 'viewer1' });
  for (const r of [a, v]) { assert.equal(r.status, 200); assert.deepEqual(r.json.reports.map((x) => x.id), ['daily', 'weekly', 'link']); for (const x of r.json.reports) for (const k of NEW) assert.ok(!(k in x), `${k}`); }
  const p = await desk(t, { publicMode: true, dir: d.dir }); const g = await p.go('/api/reports', { cookie: await p.login('viewer1') });
  assert.equal(g.status, 200); assert.deepEqual(g.json.reports.map((x) => x.id), ['daily', 'weekly', 'link']); assert.ok(!NEW.some((k) => g.text.includes(`"${k}"`)));
  const plain = await desk(t); assert.deepEqual((await plain.go('/api/reports', { user: 'agent1' })).json, readReports(plain.file));
});

test('REP-T11 s3 no answer holds the build, the publish, the cron, a version or the folder', async (t) => {
  const d = await desk(t, { plant: PLANT() }); const texts = [];
  for (const who of ['owner1', 'agent1', 'viewer1']) texts.push((await d.go('/api/reports', { user: who })).text);
  for (const a of ['pause', 'play', 'run', 'archive', 'restore']) texts.push((await d.go('/api/reports/switch', { method: 'POST', user: 'owner1', body: { id: 'daily', action: a } })).text);
  texts.push((await d.go('/api/reports/switch', { method: 'POST', user: 'owner1', body: { id: 'nope', action: 'run' } })).text);
  for (const x of texts) { assert.ok(!/PLANTED|37 9|"version"|"cron"|"build"|"publish"|timeoutMin/.test(x), x); assert.ok(!x.includes(d.dir), x); }
});

test('REP-T11 s4 the owner presses; the file and a second desk say the same', async (t) => {
  const d = await desk(t); const post = (id, action) => d.go('/api/reports/switch', { method: 'POST', user: 'owner1', body: { id, action } });
  let r = await post('daily', 'pause'); assert.deepEqual([r.status, r.json], [200, { id: 'daily', paused: true, archived: false, runNow: null }]);
  assert.equal(JSON.parse(d.sw()).daily.paused, true);
  r = await post('daily', 'play'); assert.deepEqual(r.json, { id: 'daily', paused: false, archived: false, runNow: null }); assert.ok(Number.isFinite(JSON.parse(d.sw()).daily.since));
  r = await post('daily', 'run'); assert.equal(r.status, 200); assert.ok(Number.isFinite(r.json.runNow)); assert.equal(JSON.parse(d.sw()).daily.runNow, r.json.runNow);
  r = await post('daily', 'archive'); assert.deepEqual([r.json.archived, r.json.runNow], [true, null]);
  r = await post('link', 'archive'); assert.equal(r.status, 200);
  r = await post('daily', 'restore'); assert.equal(r.json.archived, false);
  await post('weekly', 'pause'); await post('old', 'archive');
  const e = await desk(t, { dir: d.dir }); const g = await e.go('/api/reports', { user: 'owner1' }), by = Object.fromEntries(g.json.reports.map((x) => [x.id, x]));
  assert.deepEqual([by.daily.archived, by.weekly.paused, by.old.archived, by.link.archived], [false, true, true, true]);
});

test('REP-T11 s5 refused changes write nothing', async (t) => {
  const d = await desk(t), body = { id: 'daily', action: 'pause' }, none = () => assert.equal(d.sw(), null);
  let r = await d.go('/api/reports/switch', { method: 'POST', user: 'agent1', body }); assert.deepEqual([r.status, r.json.error], [403, 'owner_only']); none();
  r = await d.go('/api/reports/switch', { method: 'POST', user: 'stranger', body }); assert.equal(r.status, 403); none();
  r = await d.go('/api/reports/switch', { method: 'POST', user: 'owner1', body, headers: { origin: 'https://evil.test' } }); assert.ok(r.status >= 400 && r.status < 500, r.status); none();
  r = await d.go('/api/reports/switch', { method: 'POST', user: 'owner1', body, headers: { 'content-type': 'text/plain' } }); assert.ok(r.status >= 400 && r.status < 500); none();
  r = await d.go('/api/reports/switch', { method: 'POST', user: 'viewer1', body }); assert.ok([403, 404].includes(r.status), r.status); none();
  const p = await desk(t, { publicMode: true, dir: d.dir });
  r = await p.go('/api/reports/switch', { method: 'POST', body }); assert.equal(r.status, 401); none();
  r = await p.go('/api/reports/switch', { method: 'POST', user: 'owner1', body }); assert.equal(r.status, 401); none();
  r = await p.go('/api/reports/switch', { method: 'POST', body, cookie: await p.login('viewer1') }); assert.ok([403, 404].includes(r.status), r.status); none();
  r = await p.go('/api/reports/switch', { method: 'POST', body, cookie: await p.login('owner1') }); assert.equal(r.status, 200, 'the owner on the public listener'); assert.equal(JSON.parse(d.sw()).daily.paused, true);
});

test('REP-T11 s6 bad input is 400; an unknown id is 404', async (t) => {
  const d = await desk(t), post = (body, raw) => d.go('/api/reports/switch', { method: 'POST', user: 'owner1', body, raw });
  await post({ id: 'old', action: 'archive' });
  for (const [b, why] of [[{ action: 'pause' }, 'no id'], [{ id: 'daily', action: 'delete' }, 'delete'], [[1], 'array'], [{ id: 5, action: 'pause' }, 'id not text'], [{ id: 'link', action: 'pause' }, 'link row'], [{ id: 'link', action: 'play' }, 'link row'], [{ id: 'link', action: 'run' }, 'link row'], [{ id: 'old', action: 'run' }, 'archived']]) {
    const r = await post(b); assert.deepEqual([r.status, r.json], [400, { error: 'bad_input' }], why); }
  const bad = await post(undefined, '{not json'); assert.ok(bad.status >= 400 && bad.status < 500);
  const r = await post({ id: 'nope', action: 'run' }); assert.deepEqual([r.status, r.json], [404, { error: 'not_found' }]);
  const none = await desk(t, {}); void none;
});

test('REP-T11 s7 run pressed while running keeps runNow', async (t) => {
  const d = await desk(t, { plant: { 'reports-runs.json': { daily: { since: 1, running: Date.now() } }, 'reports-switch.json': { daily: { paused: false, archived: false, runNow: 111, since: null } } } });
  const r = await d.go('/api/reports/switch', { method: 'POST', user: 'owner1', body: { id: 'daily', action: 'run' } }); assert.deepEqual([r.status, r.json.runNow], [200, 111]);
});

test('REP-T11 s8 lastPublished is the later day; a failed run does not move it', async (t) => {
  const good = new Date(2027, 0, 5, 9, 38).getTime(), by = async (plant) => { const d = await desk(t, { plant }); return Object.fromEntries((await d.go('/api/reports', { user: 'agent1' })).json.reports.map((x) => [x.id, x])); };
  let r = await by({ 'reports-runs.json': { daily: { lastRun: good, lastResult: 'ok', version: 'v2' } } }); assert.equal(r.daily.lastPublished, LOCAL(good)); assert.equal(r.weekly.lastPublished, null);
  r = await by({ 'reports-runs.json': { daily: { lastRun: good, lastResult: 'failed', version: 'v2' } } }); assert.equal(r.daily.lastPublished, '2026-12-22');
  r = await by({ 'reports-runs.json': { daily: { lastRun: good, lastResult: 'ok', version: null } } }); assert.equal(r.daily.lastPublished, '2026-12-22');
  r = await by({ 'reports-runs.json': { daily: { lastRun: new Date(2026, 0, 5).getTime(), lastResult: 'ok', version: 'v2' } } }); assert.equal(r.daily.lastPublished, '2026-12-22', 'the file day is later');
});

test('REP-T11 s9 the inbox lists no machine for the switch and runs files', async (t) => {
  const d = await desk(t, { plant: PLANT() }), names = inboxMachines(d.dir).map((m) => m.name); assert.deepEqual(names.filter((n) => n.startsWith('reports')), []);
  const box = readInbox(d.dir); assert.ok(!JSON.stringify(box).includes('reports-'), JSON.stringify(box).slice(0, 200));
});

test('REP-T11 s10 the rule row is admin only; PUT and DELETE never answer 200', async (t) => {
  const row = RULES.find((x) => x.id === 'reports-switch'); assert.ok(row); assert.deepEqual([row.method, row.allow], ['POST', ['admin']]);
  const d = await desk(t); for (const method of ['PUT', 'DELETE', 'PATCH', 'GET']) { const r = await d.go('/api/reports/switch', { method, user: 'owner1', ...(method === 'GET' ? {} : { body: { id: 'daily', action: 'pause' } }) }); assert.notEqual(r.status, 200, method); }
  assert.equal(d.sw(), null);
});
