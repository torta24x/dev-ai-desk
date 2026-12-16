// T-0117 Trial usage: one test per counter on a fixture database, the read-only and no-secret laws, and the cache.
// The fixture runs the REAL statement in a throwaway postgres:16-alpine container (skipped when docker is absent).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { usageSql, usageScript, parseUsage, createUsage, cleanError, NOT_TRACKED } from '../src/usage.mjs';

const DOCKER_HOST = process.env.DOCKER_HOST || 'unix:///var/run/docker.sock';
const NAME = `desk-usage-test-${process.pid}`;
const env = { ...process.env, DOCKER_HOST };
let up = false;
const psql = (sql) => execFileSync('docker', ['exec', '-i', NAME, 'psql', '-U', 'postgres', '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1'], { input: sql, env }).toString();

// Δ 2026-12-13 (T-0122 r4, T-0124, B22): one fixed instant for fixture rows AND the statement; USAGE_TEST_NOW overrides it.
// Default is 19:00 UTC = 00:30 IST next day, the hour the real clock used to break the 7 bars.
const NOW_ISO = new Date(process.env.USAGE_TEST_NOW || '2026-12-13T19:00:00Z').toISOString();
const NOW_MS = Date.parse(NOW_ISO);
const FIXTURE = `
create table platform_settings (org_id text, key text, value jsonb);
create table users (id text, org_id text, email text);
create table org_units (id text, org_id text, kind text, name text);
create table login_history (id text, org_id text, user_id text, ok boolean, at timestamptz, ua text);
create table audit_log (id text, org_id text, actor_id text, action text, at timestamptz);
create table request_log (id text, org_id text, at timestamptz, method text, level text, principal_kind text, principal_id text);
insert into platform_settings values ('org-a','org_access','{"endsAt":"2026-12-15T23:59:59+05:30"}'), ('org-b','org_access','{"endsAt":"2026-12-15T23:59:59+05:30"}'), ('org-x','mailer','{}');
insert into org_units values ('c-a','org-a','company','TTO A'), ('c-b','org-b','company','TTO B');
-- org-a: owner u1 (email), a copied person u2 (no email)
insert into users values ('u1','org-a','one@x.test'), ('u2','org-a',null), ('u3','org-b','three@x.test'), ('ux','org-x','x@x.test');
insert into login_history values ('l1','org-a','u1',true, '${NOW_ISO}'::timestamptz - interval '1 hour','Mozilla/5.0 Chrome/131'), ('l2','org-a','u1',true, '${NOW_ISO}'::timestamptz - interval '2 days','Mozilla/5.0 Chrome/131'), ('l3','org-a','u1',false, '${NOW_ISO}'::timestamptz,'Mozilla/5.0 Chrome/131'), ('l4','org-b','u3',true, '${NOW_ISO}'::timestamptz - interval '3 hours',null), ('l5','org-x','ux',true, '${NOW_ISO}'::timestamptz,'x'),
 ('l6','org-a','u1',true, '${NOW_ISO}'::timestamptz,'Mozilla/5.0 HeadlessChrome/131'), ('l7','org-a','u1',true, '${NOW_ISO}'::timestamptz,'curl/8.7.1'), ('l8','org-a','u1',false, '${NOW_ISO}'::timestamptz,'Playwright/1.49'), ('l9','org-b','u3',false, '${NOW_ISO}'::timestamptz - interval '1 hour','Mozilla/5.0 Safari');
insert into audit_log values
 ('a1','org-a','u1','create', '${NOW_ISO}'::timestamptz - interval '1 hour'), ('a2','org-a','u1','update', '${NOW_ISO}'::timestamptz - interval '30 minutes'), ('a3','org-a','u1','commit', '${NOW_ISO}'::timestamptz - interval '20 minutes'),
 ('a4','org-a','u2','create', '${NOW_ISO}'::timestamptz - interval '40 days'), ('a5','org-a','system','create', '${NOW_ISO}'::timestamptz), ('a6','org-b','u3','update', '${NOW_ISO}'::timestamptz - interval '2 hours');
insert into request_log values
 ('r1','org-a', '${NOW_ISO}'::timestamptz - interval '10 minutes','GET','record','user','u1'), ('r2','org-a', '${NOW_ISO}'::timestamptz,'GET','list','user','u1'), ('r3','org-a', '${NOW_ISO}'::timestamptz,'POST','record','user','u1'),
 ('r4','org-a', '${NOW_ISO}'::timestamptz,'GET','record','user','u2'), ('r5','org-b', '${NOW_ISO}'::timestamptz,'GET','record','user','u3'), ('r6','org-b', '${NOW_ISO}'::timestamptz,'GET','record','user','u3');
`;

before(() => {
  try {
    execFileSync('docker', ['run', '-d', '--rm', '--name', NAME, '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', 'postgres:16-alpine'], { env, stdio: 'ignore' });
    for (let i = 0; i < 60; i++) { try { psql('select 1'); up = true; break; } catch { execFileSync('sleep', ['1']); } }
    if (up) psql(FIXTURE);
  } catch { up = false; }
});
after(() => { try { execFileSync('docker', ['rm', '-f', NAME], { env, stdio: 'ignore' }); } catch {} });

const read = () => parseUsage(psql(usageScript({ now: NOW_ISO })));
const org = (id) => read().find((o) => o.orgId === id);

test('§1 orgs: every org with an org_access setting, nothing else', (t) => {
  if (!up) return t.skip('docker not available');
  assert.deepEqual(read().map((o) => o.orgId), ['org-a', 'org-b']);
  assert.equal(org('org-a').company, 'TTO A');
  assert.deepEqual(org('org-a').emails, ['one@x.test'], 'the card names the people with an email');
  assert.equal(org('org-a').endsAt, '2026-12-15T23:59:59+05:30');
});

test('§2 sign-ins: successful only, count and last time', (t) => {
  if (!up) return t.skip('docker not available');
  const a = org('org-a');
  assert.equal(a.signIns, 2, 'the failed sign-in is not counted');
  assert.ok(a.lastSignIn && Date.parse(a.lastSignIn) > NOW_MS - 2 * 3600e3);
  assert.equal(org('org-b').signIns, 1);
});

test('§2b our own test sign-ins (headless browser, Playwright, curl) are internal: counted apart, never as use', (t) => {
  if (!up) return t.skip('docker not available');
  const a = org('org-a');
  assert.equal(a.signIns, 2, 'HeadlessChrome and curl sign-ins are not use');
  assert.equal(a.internal, 2);
  assert.ok(Date.parse(a.lastSignIn) < NOW_MS - 30 * 60e3, 'last sign-in is the last REAL one');
});

test('§2c failed sign-ins per org, internal ones left out', (t) => {
  if (!up) return t.skip('docker not available');
  assert.equal(org('org-a').failed, 1);
  assert.equal(org('org-b').failed, 1);
});

test('§3 records created: by people with an email only (not copied history, not system)', (t) => {
  if (!up) return t.skip('docker not available');
  assert.equal(org('org-a').created, 1);
  assert.equal(org('org-b').created, 0);
});

test('§4 records edited: update and commit by people with an email', (t) => {
  if (!up) return t.skip('docker not available');
  assert.equal(org('org-a').edited, 2);
  assert.equal(org('org-b').edited, 1);
});

test('§5 records viewed: GET of a record page by people with an email', (t) => {
  if (!up) return t.skip('docker not available');
  assert.equal(org('org-a').viewed, 1, 'list GETs, POSTs and the no-email person are not views');
  assert.equal(org('org-b').viewed, 2);
});

test('§6 clicks are not tracked; people counts only emailed users', (t) => {
  if (!up) return t.skip('docker not available');
  assert.equal(org('org-a').clicks, NOT_TRACKED);
  assert.equal(org('org-a').people, 1);
});

test('§7 last activity and the 7-day bars', (t) => {
  if (!up) return t.skip('docker not available');
  const a = org('org-a');
  assert.ok(Date.parse(a.lastActivity) > NOW_MS - 15 * 60e3, 'the newest of sign-in, action, view');
  assert.equal(a.daily.length, 7);
  const sum = (k) => a.daily.reduce((s, d) => s + d[k], 0);
  assert.equal(sum('signIns'), 2);
  assert.equal(sum('actions'), 3, 'the 40-day-old copied create is outside the bars and not the owner');
  assert.equal(sum('views'), 1);
});

test('§8 read-only law: one SELECT inside a READ ONLY transaction, no write verb', () => {
  const s = usageScript();
  assert.match(s, /^begin transaction read only;/);
  assert.match(s, /commit;\s*$/);
  assert.doesNotMatch(usageSql(), /\b(insert|update\s+\w+\s+set|delete\s+from|drop|alter|truncate|create\s+table)\b/i);
});

test('§9 no secret ever leaves: errors lose any connection string, the view has no URL', async () => {
  assert.doesNotMatch(cleanError('could not connect postgres://u:p@host:5432/db'), /u:p@host/);
  const u = createUsage({ run: async () => { throw new Error('x postgresql://u:secret@h/db y'); }, setTimer: () => null, clearTimer: () => {} });
  const v = await u.refresh();
  assert.doesNotMatch(JSON.stringify(v), /secret|postgres(ql)?:\/\//);
  assert.ok(v.error);
});

test('§10 cache: keeps the last good numbers on a failed read; one read at a time; the timer is 30 minutes', async () => {
  let n = 0; let timerMs = 0;
  const good = '[{"orgId":"o1","signIns":3,"daily":[]}]';
  const u = createUsage({ run: async () => { n += 1; if (n === 2) throw new Error('down'); return good; }, setTimer: (_f, ms) => { timerMs = ms; return null; }, clearTimer: () => {} });
  assert.equal(timerMs, 30 * 60 * 1000);
  await u.refresh();
  const bad = await u.refresh();
  assert.equal(bad.orgs[0].signIns, 3, 'last good numbers kept');
  assert.ok(bad.error);
  const [a, b] = await Promise.all([u.refresh(), u.refresh()]);
  assert.equal(n, 3, 'two refreshes at once share one read');
  assert.deepEqual(a, b);
});

test('§11 the refresh interval comes from config usage.refreshMinutes (owner 12-10: 3 hours); the label reads it', async () => {
  const { usageIntervalMs } = await import('../src/usage.mjs');
  assert.equal(usageIntervalMs({ usage: { refreshMinutes: 180 } }), 3 * 60 * 60 * 1000);
  assert.equal(usageIntervalMs({ usage: { refreshMinutes: 'x' } }), 30 * 60 * 1000, 'a bad value falls back to the default');
  let ms = 0;
  const u = createUsage({ run: async () => '[]', intervalMs: usageIntervalMs({ usage: { refreshMinutes: 180 } }), setTimer: (_f, m) => { ms = m; return null; }, clearTimer: () => {} });
  assert.equal(ms, 10_800_000);
  assert.equal((await u.refresh()).refreshMinutes, 180);
});
