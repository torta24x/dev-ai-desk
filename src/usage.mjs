// T-0117 (owner 2026-12-10): "a very simple way to know if someone is actually using our product". The Trial usage tab
// reads the ERP dev database READ ONLY: one SELECT, inside a READ ONLY transaction, run by a one-shot postgres client
// container that takes the database address from the env file BY PATH (docker --env-file). The URL never enters this
// process, a log line or an answer. Orgs = every org that holds an `org_access` setting (a trial end), never a typed list.
// People = the org's users WITH an email (the trial owner and whoever they add); the copied history of a trial copy
// belongs to people with no email, so it is never counted as use.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';

export const USAGE_DAYS = 7;
export const USAGE_REFRESH_MS = 30 * 60 * 1000;
export const USAGE_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone; // T-0425: the zone of this machine; the start gives the zone of the desk (config timeZone)
export const NOT_TRACKED = 'not tracked';
// Δ 2026-12-10 (T-0117, owner via lead): sign-ins by our own tests are internal. Told apart by the browser's user agent;
// the IP cannot tell them apart (every sign-in reaches the ERP from its proxy's address). Fixed text, never request input.
export const INTERNAL_AGENTS = 'HeadlessChrome|Playwright|curl/|node-fetch|undici|python-requests';

/** Δ 2026-12-10 (T-0117, owner: "Let us make it 3 hours"): the auto refresh comes from config usage.refreshMinutes. */
export function usageIntervalMs(config) {
  const m = Number(config?.usage?.refreshMinutes);
  return Number.isFinite(m) && m > 0 ? m * 60 * 1000 : USAGE_REFRESH_MS;
}

/** The one statement. Pure text; `tz` and `days` are fixed constants here, never request input. */
// Δ 2026-12-13 (T-0122 r4, T-0124, B22): `now` (a Date or ISO text) fixes the clock for the day bars; default = the database clock.
// The bars used current_date (the SESSION zone's date) against buckets in `tz`, so from 18:30 to 24:00 UTC the newest IST day was missing.
export function usageSql({ days = USAGE_DAYS, tz = USAGE_TZ, internal = INTERNAL_AGENTS, now = null } = {}) {
  const t = now == null ? NaN : new Date(now).getTime();
  if (now != null && !Number.isFinite(t)) throw new Error('usage: now is not a date');
  const clock = now == null ? 'now()' : `'${new Date(t).toISOString()}'::timestamptz`;
  const d = Number(days) | 0;
  const z = String(tz).replace(/'/g, '');
  const ia = String(internal).replace(/'/g, '');
  return `
with orgs as (
  select ps.org_id, (ps.value->>'endsAt') as ends_at from platform_settings ps where ps.key = 'org_access'
),
people as (
  select u.org_id, u.id, u.email from users u join orgs o on o.org_id = u.org_id where u.email is not null
),
tries as (
  select h.org_id, h.at, h.ok, coalesce(h.ua, '') ~* '${ia}' as internal from login_history h join orgs o on o.org_id = h.org_id
),
signins as (select t.org_id, t.at from tries t where t.ok and not t.internal),
acts as (
  select a.org_id, a.action, a.at from audit_log a join people p on p.org_id = a.org_id and p.id = a.actor_id
),
views as (
  select r.org_id, r.at from request_log r join people p on p.org_id = r.org_id and p.id = r.principal_id
  where r.method = 'GET' and r.level = 'record' and r.principal_kind = 'user'
),
days as (
  select (${clock} at time zone '${z}')::date - g as day from generate_series(0, ${d - 1}) g
)
select coalesce(json_agg(json_build_object(
  'orgId', o.org_id,
  'endsAt', o.ends_at,
  'company', (select name from org_units cu where cu.org_id = o.org_id and cu.kind = 'company' order by cu.id limit 1),
  'people', (select count(*) from people p where p.org_id = o.org_id),
  'emails', (select json_agg(p.email order by p.email) from people p where p.org_id = o.org_id),
  'signIns', (select count(*) from signins s where s.org_id = o.org_id),
  'lastSignIn', (select max(s.at) from signins s where s.org_id = o.org_id),
  'internal', (select count(*) from tries t where t.org_id = o.org_id and t.ok and t.internal),
  'failed', (select count(*) from tries t where t.org_id = o.org_id and not t.ok and not t.internal),
  'created', (select count(*) from acts a where a.org_id = o.org_id and a.action = 'create'),
  'edited', (select count(*) from acts a where a.org_id = o.org_id and a.action in ('update', 'commit')),
  'viewed', (select count(*) from views v where v.org_id = o.org_id),
  'lastActivity', greatest(
    (select max(s.at) from signins s where s.org_id = o.org_id),
    (select max(a.at) from acts a where a.org_id = o.org_id),
    (select max(v.at) from views v where v.org_id = o.org_id)),
  'daily', (select json_agg(json_build_object(
      'day', dd.day,
      'signIns', (select count(*) from signins s where s.org_id = o.org_id and (s.at at time zone '${z}')::date = dd.day),
      'actions', (select count(*) from acts a where a.org_id = o.org_id and (a.at at time zone '${z}')::date = dd.day),
      'views', (select count(*) from views v where v.org_id = o.org_id and (v.at at time zone '${z}')::date = dd.day)
    ) order by dd.day) from days dd)
) order by o.org_id), '[]'::json)
from orgs o;`;
}

/** Every statement the tab sends: a read-only transaction around the one SELECT. */
export function usageScript(opts) {
  return `begin transaction read only;\n${usageSql(opts)}\ncommit;\n`;
}

/** Runs the script through a one-shot postgres client; the env file is read by docker, never by this process. */
export function dockerPsql({ envFile, image = 'postgres:16-alpine', dockerHost = 'unix:///var/run/docker.sock', timeoutMs = 120_000 }) {
  const env = { ...process.env, DOCKER_HOST: dockerHost }, live = new Map(); let over = false;
  const run = (script) => new Promise((resolve, reject) => {
    if (over) return reject(new Error('the read was stopped'));
    const name = `desk-usage-${randomUUID()}`, args = ['run', '--rm', '-i', '--name', name, '--env-file', envFile, image, 'sh', '-c', 'exec psql "$DATABASE_URL" -X -q -tA -v ON_ERROR_STOP=1'];
    const child = execFile('docker', args, { env, timeout: timeoutMs, maxBuffer: 8 << 20 }, (err, stdout, stderr) => {
      if (err) return reject(new Error(cleanError(stderr || err.message)));
      resolve(stdout);
    });
    const gone = new Promise((r) => { child.once('close', r); child.once('error', r); }); live.set(name, { child, gone }); gone.then(() => live.delete(name));
    child.stdin.on('error', () => { /* docker went before it read the script: the answer above says it */ });
    child.stdin.end(script);
  });
  // 2027-01-01 (T-0425): ends the read in flight and its container. The container has a name, for the end of the docker client does not end it.
  run.stop = async () => {
    over = true;
    await Promise.all([...live].map(async ([name, { child, gone }]) => {
      child.kill('SIGKILL'); await gone;
      await new Promise((r) => { execFile('docker', ['rm', '-f', name], { env, timeout: 4000, killSignal: 'SIGKILL' }, () => r()); });
    }));
  };
  return run;
}

/** A database error line, with anything that looks like a connection string taken out. */
export function cleanError(text) {
  return String(text).split('\n').map((l) => l.replace(/postgres(ql)?:\/\/\S+/gi, '[db]')).filter(Boolean).slice(0, 2).join(' ').slice(0, 300);
}

/** psql -tA prints the JSON on one line between BEGIN/COMMIT noise (suppressed by -q). Take the first JSON array. */
export function parseUsage(stdout) {
  const line = String(stdout).split('\n').map((l) => l.trim()).find((l) => l.startsWith('['));
  if (!line) throw new Error('no answer from the database');
  return JSON.parse(line).map((o) => ({
    orgId: o.orgId, company: o.company ?? null, emails: Array.isArray(o.emails) ? o.emails : [], endsAt: o.endsAt ?? null, people: Number(o.people) || 0,
    signIns: Number(o.signIns) || 0, lastSignIn: o.lastSignIn ?? null, internal: Number(o.internal) || 0, failed: Number(o.failed) || 0,
    created: Number(o.created) || 0, edited: Number(o.edited) || 0, viewed: Number(o.viewed) || 0,
    clicks: NOT_TRACKED, lastActivity: o.lastActivity ?? null,
    daily: (o.daily ?? []).map((d) => ({ day: d.day, signIns: Number(d.signIns) || 0, actions: Number(d.actions) || 0, views: Number(d.views) || 0 })),
  }));
}

/** The cache the server holds: last good orgs, when they were read, the last error. Refreshes on a timer. */
export function createUsage({ run, now = () => new Date(), intervalMs = USAGE_REFRESH_MS, tz = USAGE_TZ, setTimer = setInterval, clearTimer = clearInterval } = {}) {
  let state = { orgs: [], readAt: null, error: null, reading: false, nextAt: null };
  let inflight = null, over = false;
  async function refresh() {
    if (over) return view();
    if (inflight) return inflight;
    state = { ...state, reading: true };
    inflight = (async () => {
      try {
        const orgs = parseUsage(await run(usageScript({ tz })));
        state = { ...state, orgs, readAt: now().toISOString(), error: null };
      } catch (e) {
        state = { ...state, error: cleanError(e?.message ?? e) };
      } finally {
        state = { ...state, reading: false, nextAt: new Date(now().getTime() + intervalMs).toISOString() };
        inflight = null;
      }
      return view();
    })();
    return inflight;
  }
  function view() { return { orgs: state.orgs, readAt: state.readAt, error: state.error, reading: state.reading, nextAt: state.nextAt, refreshMinutes: intervalMs / 60000 }; }
  const timer = setTimer(() => { refresh(); }, intervalMs);
  timer?.unref?.();
  // 2027-01-01 (T-0425): stop() waits for the read in flight, which ends with its child; after it nothing reads.
  return { refresh, view, async stop() { over = true; clearTimer(timer); await run.stop?.(); await inflight; } };
}
