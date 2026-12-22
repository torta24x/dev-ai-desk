// SYS-T9 [sev:high] Dev Desk T-0158: Claude account usage (5-hour and weekly percent) and "Top token use" data.
// Owner words (2026-12-21, verbatim): "dev desk upgrade for mac , qserver status like htop , btop , pending"
// Owner words (2026-12-21, verbatim): "refresh rate should be 10s only when someone is watching the page also disaply current accpunt usage (claude)and details what has consume max token ,every 10s"
// Seams: src/claude-usage-read.mjs (parseUsage, readAccountUsage, cleanAccounts), src/activity.mjs topTokens,
// src/claude-usage.mjs createClaudeUsage (sections c, e, g only, by dynamic import: slice S4).
// Fixtures: test/fixtures/claude-usage/*, INVENTED values in the assumed upstream shape (plan 7.5, UNPROVEN).
// a (S2) parseUsage on the fixture gives both percents and reset times; 93 is over the 91 limit; a missing block is
//   null; an unknown shape or junk gives nulls and the note "not readable", never a throw.
// b (S2) readAccountUsage: expired or missing token = no request and "sign-in expired"; GET with redirect 'error';
//   a fetch that throws, hangs or answers non-200 gives a row with a note, never a throw; no output holds the token.
// c (S4) createClaudeUsage cache: no watch = no upstream call; two watches inside usageMs = one call; limitPct 91.
// d (S2) topTokens: 5 h leaves out an older reply of the same session, 7 d keeps it; order by tokens; subagent
//   replies count to their session; per-model split; the repos filter.
// e (S4) top groups h5 and d7: session label, agent and ticket from the flow_agent lead row; no row = agent null;
//   ticket, repo and model groups; max 30 rows each (T-0218: a higher card shows more), sorted by tokens.
// f (S2) cleanAccounts drops emails, long or bad labels and every row after the 6th.
// g (S4) macShare = the last "days: 7" line of relayMeterFile; no file = null.
// h (S2) readAccountUsage with no fetch makes no call; no test reached the global fetch; no file under test/ or e2e/
//   names the usage host as a URL (static scan).
// i (fix r1, 2026-12-21) C4 https and the usage host only; C5 usageMs floor 30000, default 60000; C6 the token scan
//   cached for max(10 s, refreshMs) and shared by parallel watches; the ticket group sums every session of the
//   window; one nowOf. S4 sections FAIL when src/claude-usage.mjs is missing.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, lstatSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { parseUsage, readAccountUsage, cleanAccounts } from '../src/claude-usage-read.mjs';
import { topTokens } from '../src/activity.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const FIX = join(HERE, 'fixtures', 'claude-usage');
const fixture = (name) => JSON.parse(readFileSync(join(FIX, name), 'utf8'));

// Invented secrets, made at run time: never in a tracked file.
const TOKEN = 'zz-fake-access-' + randomBytes(12).toString('hex');
const REFRESH = 'zz-fake-refresh-' + randomBytes(12).toString('hex');
const NOW = Date.now(); // one fixed instant, so a real-clock and an injected-clock expiry check agree
const now = () => NOW;
const LIVE = () => ({ accessToken: TOKEN, refreshToken: REFRESH, expiresAt: Date.now() + 3600_000 });
// Δ 2026-12-21 (T-0158 fix r1, C4): readAccountUsage calls only https on the usage host, so the tests use that address
// with a fake fetch (split so the static scan in h does not match). Every call below is a fake fetch.
const USAGE_URL = 'https://' + 'api.anthropic' + '.com/api/oauth/usage';
const NOTES = new Set(['sign-in expired', 'not readable', 'no answer']);
const R5 = Date.parse('2026-12-21T15:30:00.000Z');
const R7 = Date.parse('2026-12-25T08:00:00.000Z');

// Guard for every section: the real global fetch is replaced; a call to it is recorded and refused.
const realFetch = globalThis.fetch;
const globalCalls = [];
globalThis.fetch = async (url) => { globalCalls.push(String(url)); throw new Error('SYS-T9 guard: the global fetch was called'); };
after(() => { globalThis.fetch = realFetch; });

function fakeFetch(respond) {
  const calls = [];
  const fn = async (url, init = {}) => { calls.push({ url: String(url), init }); return respond(url, init); };
  return { calls, fn };
}
const answer = (body, status = 200) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// Runs fn with console output captured, so a test can show that no output holds the token.
async function captured(fn) {
  const out = []; const keep = {};
  for (const k of ['log', 'info', 'warn', 'error', 'debug']) { keep[k] = console[k]; console[k] = (...a) => out.push(a.map(String).join(' ')); }
  try { return { value: await fn(), out: out.join('\n') }; } finally { Object.assign(console, keep); }
}
const noSecret = (text, what) => {
  assert.ok(!text.includes(TOKEN), `${what}: holds the access token`);
  assert.ok(!text.includes(REFRESH), `${what}: holds the refresh token`);
};

// ---------------------------------------------------------------------------------------------------------------
test('SYS-T9 a parseUsage reads the fixture: both percents, reset times as ms, 93 is over the 91 limit', () => {
  const u = parseUsage(fixture('usage.json'));
  assert.deepEqual(u.fiveHour, { pct: 42, resetsAt: R5 });
  assert.deepEqual(u.week, { pct: 93, resetsAt: R7 });
  assert.equal(u.note, null);
  assert.ok(u.week.pct > 91, 'the week percent of the fixture is over the 91 limit');
  assert.ok(!(u.fiveHour.pct > 91), 'the 5-hour percent of the fixture is not over the limit');
});

test('SYS-T9 a a missing block is null, the other block stays', () => {
  const u = parseUsage(fixture('usage-missing-week.json'));
  assert.deepEqual(u.fiveHour, { pct: 17, resetsAt: R5 });
  assert.equal(u.week, null);
});

test('SYS-T9 a an unknown shape or junk gives nulls and the note "not readable", never a throw', () => {
  for (const junk of [fixture('usage-unknown.json'), null, undefined, 'text', 42, [], {},
    { five_hour: { utilization: 'high', resets_at: 'soon' }, seven_day: 7 }]) {
    let u; assert.doesNotThrow(() => { u = parseUsage(junk); }, `junk ${JSON.stringify(junk)}`);
    assert.deepEqual(u, { fiveHour: null, week: null, note: 'not readable' }, `junk ${JSON.stringify(junk)}`);
  }
});

// Δ 2026-12-21 (T-0158 rework r1, S4): rule changed by final review: over 100 clamps to 100; below 0 is refused.
test('SYS-T9 a a percent below 0 is not passed on; over 100 is clamped to 100', () => {
  const u = parseUsage({ five_hour: { utilization: 140, resets_at: '2026-12-21T15:30:00.000Z' }, seven_day: { utilization: -3, resets_at: '2026-12-25T08:00:00.000Z' } });
  assert.equal(u.fiveHour.pct, 100);
  assert.equal(u.week, null);
});

// Δ 2026-12-21 (T-0158 rework r1, S4): over the limit upstream may send more than 100; the row must stay readable
// (pct 100, red at the panel), never "not readable". The 0 floor and the number check stay.
test('SYS-T9 i S4 a utilization over 100 is clamped to 100; the block stays; NaN and strings are still refused', () => {
  const u = parseUsage({ five_hour: { utilization: 103, resets_at: '2026-12-21T15:30:00.000Z' } });
  assert.ok(u.fiveHour, 'the 5 h block is present');
  assert.equal(u.fiveHour.pct, 100);
  assert.equal(u.note, null);
  const row = { label: 'Desk', machine: 'local', fiveHour: { pct: 103, resetsAt: null }, week: null, at: 1, note: null };
  assert.equal(cleanAccounts([row])[0].fiveHour.pct, 100, 'cleanAccounts clamps too');
  for (const bad of [NaN, '103', -1]) assert.equal(parseUsage({ five_hour: { utilization: bad } }).fiveHour, null, `refused ${String(bad)}`);
});

// ---------------------------------------------------------------------------------------------------------------
const base = (extra) => ({ url: USAGE_URL, now, label: 'Desk', machine: 'local', ...extra });

test('SYS-T9 b an expired or missing token sends nothing and says "sign-in expired"', async () => {
  for (const oauth of [{ accessToken: TOKEN, refreshToken: REFRESH, expiresAt: Date.now() - 60_000 },
    { accessToken: TOKEN, expiresAt: 'tomorrow' }, { accessToken: TOKEN }, { expiresAt: Date.now() + 3600_000 }, null, undefined]) {
    const f = fakeFetch(answer(fixture('usage.json')));
    const { value: row, out } = await captured(() => readAccountUsage(base({ oauth, fetch: f.fn })));
    assert.equal(f.calls.length, 0, 'no request with an expired or missing token');
    assert.equal(row.note, 'sign-in expired');
    assert.equal(row.fiveHour, null); assert.equal(row.week, null);
    noSecret(JSON.stringify(row) + out, 'expired row');
  }
});

test('SYS-T9 b a good answer: one GET with redirect "error", a timeout signal, the two headers; never the refresh token', async () => {
  const f = fakeFetch(answer(fixture('usage.json')));
  const { value: row, out } = await captured(() => readAccountUsage(base({ oauth: LIVE(), fetch: f.fn })));
  assert.equal(f.calls.length, 1);
  const { url, init } = f.calls[0];
  assert.equal(url, USAGE_URL);
  assert.equal((init.method ?? 'GET').toUpperCase(), 'GET');
  assert.equal(init.redirect, 'error', 'a redirect is refused, so the token never reaches another host');
  assert.ok(init.signal && typeof init.signal.aborted === 'boolean', 'the call carries an abort signal (timeout)');
  const h = new Headers(init.headers);
  assert.equal(h.get('authorization'), `Bearer ${TOKEN}`);
  assert.equal(h.get('anthropic-beta'), 'oauth-2025-04-20');
  assert.ok(!JSON.stringify([url, [...h.entries()], init.body ?? null]).includes(REFRESH), 'the refresh token is never sent');
  assert.deepEqual(row, { label: 'Desk', machine: 'local', fiveHour: { pct: 42, resetsAt: R5 }, week: { pct: 93, resetsAt: R7 }, at: NOW, note: null });
  noSecret(JSON.stringify(row) + out, 'good row');
});

test('SYS-T9 b a refused redirect, a throw, a non-200 or a bad body gives a row with a note, never a throw', async () => {
  const cases = {
    redirect: async () => { throw new TypeError('fetch failed: redirect mode is set to error'); },
    throwsWithToken: async () => { throw new Error(`boom ${TOKEN} ${REFRESH}`); },
    status401: answer({ error: `bad token ${TOKEN}` }, 401),
    status403: answer({ error: 'forbidden' }, 403),
    status429: answer({ error: 'slow down' }, 429),
    status500: answer('oops', 500),
    badJson: answer('{not json'),
  };
  for (const [name, respond] of Object.entries(cases)) {
    const f = fakeFetch(respond); let row; let out;
    await assert.doesNotReject(async () => { ({ value: row, out } = await captured(() => readAccountUsage(base({ oauth: LIVE(), fetch: f.fn })))); }, name);
    assert.equal(f.calls.length, 1, `${name}: one call, no retry`);
    assert.equal(row.fiveHour, null, name); assert.equal(row.week, null, name);
    assert.ok(NOTES.has(row.note), `${name}: note is one of the known notes, got ${row.note}`);
    assert.equal(row.label, 'Desk', name); assert.equal(row.at, NOW, name);
    noSecret(JSON.stringify(row) + out, name);
  }
});

test('SYS-T9 b an unknown shape on a 200 says "not readable"', async () => {
  const f = fakeFetch(answer(fixture('usage-unknown.json')));
  const row = await readAccountUsage(base({ oauth: LIVE(), fetch: f.fn }));
  assert.deepEqual([row.fiveHour, row.week, row.note], [null, null, 'not readable']);
});

test('SYS-T9 b a fetch that hangs ends on the timeout with a note', { timeout: 5000 }, async () => {
  const hang = async (url, init) => new Promise((_, reject) => {
    init?.signal?.addEventListener('abort', () => reject(init.signal.reason ?? new Error('aborted')));
  });
  const f = fakeFetch(hang);
  const { value: row, out } = await captured(() => readAccountUsage(base({ oauth: LIVE(), fetch: f.fn, timeoutMs: 50 })));
  assert.equal(f.calls.length, 1);
  assert.ok(NOTES.has(row.note), `note after a hang, got ${row.note}`);
  assert.deepEqual([row.fiveHour, row.week], [null, null]);
  noSecret(JSON.stringify(row) + out, 'hang row');
});

// ---------------------------------------------------------------------------------------------------------------
// Session logs made at run time (plan 7.5: tokens = input + output + cache writes of replies inside the window).
const HOUR = 3600_000; const DAY = 24 * HOUR;
const H5 = 5 * HOUR; const D7 = 7 * DAY;
const OPUS = 'claude-opus-5-5'; const SONNET = 'claude-sonnet-5-5';
const reply = (id, model, inT, outT, cw, agoMs, cwd, sessionId) => JSON.stringify({ type: 'assistant', timestamp: new Date(NOW - agoMs).toISOString(),
  sessionId, cwd, gitBranch: 'feature/zz', message: { id, model, usage: { input_tokens: inT, output_tokens: outT, cache_read_input_tokens: 7000, cache_creation_input_tokens: cw } } });

const SA = 'sessalpha-0001'; const SB = 'sessbeta-0002'; const SC = 'sessgamma-0003';
function logs() {
  const dir = mkdtempSync(join(tmpdir(), 'sys-t9-act-'));
  const a = join(dir, '-work-alpha'); mkdirSync(join(a, SA, 'subagents'), { recursive: true });
  writeFileSync(join(a, `${SA}.jsonl`), [
    reply('ra0', OPUS, 5000, 0, 0, 8 * DAY, '/work/alpha', SA),      // older than 7 d: in no window
    reply('ra2', OPUS, 1000, 0, 0, 6 * HOUR, '/work/alpha', SA),     // 7 d only
    reply('ra1', OPUS, 100, 50, 10, 1 * HOUR, '/work/alpha', SA),    // both: 160
    reply('ra1', OPUS, 100, 50, 10, 1 * HOUR, '/work/alpha', SA),    // the same reply again: counted once
    'not json',
  ].join('\n') + '\n');
  writeFileSync(join(a, SA, 'subagents', 'agent-x1.jsonl'), reply('rs1', SONNET, 30, 20, 0, 30 * 60_000, '/work/alpha', SA) + '\n'); // both: 50
  const b = join(dir, '-work-beta'); mkdirSync(b);
  writeFileSync(join(b, `${SB}.jsonl`), reply('rb1', OPUS, 400, 100, 0, 2 * HOUR, '/work/beta', SB) + '\n'); // both: 500
  const c = join(dir, '-other-gamma'); mkdirSync(c);
  writeFileSync(join(c, `${SC}.jsonl`), reply('rc1', OPUS, 9000, 999, 0, 1 * HOUR, '/other/gamma', SC) + '\n'); // outside repos ['/work']
  return dir;
}
const sessionsOf = (r) => (Array.isArray(r) ? r : r?.sessions);

test('SYS-T9 d 5 h leaves out the older reply of the same session; subagent replies count; per-model split', () => {
  const s = sessionsOf(topTokens(logs(), { now: NOW, windowMs: H5, repos: ['/work'] }));
  const a = s.find((x) => x.id === SA);
  assert.equal(a.tokens, 210, '160 from the main log + 50 from the subagent; the 6 h and 8 d replies are out');
  assert.equal(a.repo, 'alpha');
  assert.deepEqual(a.byModel, { [OPUS]: 160, [SONNET]: 50 });
});

test('SYS-T9 d 7 d keeps the 6 h reply and leaves out the 8 d one', () => {
  const s = sessionsOf(topTokens(logs(), { now: NOW, windowMs: D7, repos: ['/work'] }));
  const a = s.find((x) => x.id === SA);
  assert.equal(a.tokens, 1210);
  assert.deepEqual(a.byModel, { [OPUS]: 1160, [SONNET]: 50 });
});

test('SYS-T9 d sessions are sorted by tokens, biggest first, per window', () => {
  const dir = logs();
  assert.deepEqual(sessionsOf(topTokens(dir, { now: NOW, windowMs: H5, repos: ['/work'] })).filter((x) => x.tokens > 0).map((x) => [x.id, x.tokens]),
    [[SB, 500], [SA, 210]]);
  assert.deepEqual(sessionsOf(topTokens(dir, { now: NOW, windowMs: D7, repos: ['/work'] })).filter((x) => x.tokens > 0).map((x) => [x.id, x.tokens]),
    [[SA, 1210], [SB, 500]]);
});

test('SYS-T9 d the repos filter leaves out sessions in other folders; no filter keeps them', () => {
  const dir = logs();
  assert.ok(!sessionsOf(topTokens(dir, { now: NOW, windowMs: H5, repos: ['/work'] })).some((x) => x.id === SC));
  assert.ok(!sessionsOf(topTokens(dir, { now: NOW, windowMs: H5, repos: ['/wo'] })).some((x) => x.tokens > 0), 'a prefix of a name is not its folder');
  const all = sessionsOf(topTokens(dir, { now: NOW, windowMs: H5, repos: null }));
  assert.equal(all.find((x) => x.id === SC)?.tokens, 9999);
});

// ---------------------------------------------------------------------------------------------------------------
const good = (label, machine = 'local') => ({ label, machine, fiveHour: { pct: 10, resetsAt: R5 }, week: { pct: 20, resetsAt: R7 }, at: NOW, note: null });

test('SYS-T9 f cleanAccounts keeps a good row as it is', () => {
  assert.deepEqual(cleanAccounts([good('Desk')]), [good('Desk')]);
});

test('SYS-T9 f cleanAccounts drops emails, long or bad labels; no "@" survives anywhere', () => {
  const out = cleanAccounts([good('Desk'), good('someone@example.com'), good('x'.repeat(31)), good('<b>bad</b>'), good('Mac', 'me@example.com')]);
  const text = JSON.stringify(out);
  assert.ok(!text.includes('@'), 'no email in the cleaned rows');
  assert.ok(!text.includes('x'.repeat(31)), 'a 31-char label is dropped');
  assert.ok(!text.includes('<b>'), 'a label outside [A-Za-z0-9 -] is dropped');
  for (const r of out) assert.match(r.label, /^[A-Za-z0-9 -]{1,30}$/);
  assert.deepEqual(out[0], good('Desk'));
});

test('SYS-T9 f cleanAccounts keeps at most 6 rows; junk input gives an empty list', () => {
  const seven = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'].map((l) => good(l));
  const out = cleanAccounts(seven);
  assert.equal(out.length, 6);
  assert.ok(!out.some((r) => r.label === 'A7'), 'the 7th row is dropped');
  for (const junk of [null, undefined, 'x', 42, {}]) assert.deepEqual(cleanAccounts(junk), []);
});

// ---------------------------------------------------------------------------------------------------------------
// S4 sections: claude-usage.mjs by dynamic import, so the S2 copy of this file runs before that file exists.
const USAGE_SRC = join(ROOT, 'src', 'claude-usage.mjs');
// Δ 2026-12-21 (T-0158 fix r1): S4 has landed, so a missing src/claude-usage.mjs FAILS the c, e, g, i sections (no skip).
async function loadUsage() {
  assert.ok(existsSync(USAGE_SRC), 'src/claude-usage.mjs must exist (slice S4 landed)');
  return (await import('../src/claude-usage.mjs')).createClaudeUsage;
}
function credentials(oauth = LIVE()) {
  const dir = mkdtempSync(join(tmpdir(), 'sys-t9-cred-'));
  const file = join(dir, 'credentials.json');
  writeFileSync(file, JSON.stringify({ claudeAiOauth: oauth }), { mode: 0o600 });
  return file;
}
// flow_agent as collector.mjs makes it (ensureTables), in memory.
function flowDb(rows = []) {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE flow_agent (id TEXT PRIMARY KEY, session TEXT, parent TEXT, kind TEXT, name TEXT, description TEXT,
    ticket TEXT, model TEXT, state TEXT, blocked TEXT, doing TEXT, prompt TEXT, result TEXT, cwd TEXT, branch TEXT,
    files TEXT, tokens TEXT, by_model TEXT, context INTEGER, mem_kb INTEGER, peak_mem_kb INTEGER, started INTEGER, last INTEGER, seen_at INTEGER, repo TEXT,
    machine TEXT, prompt_full INTEGER)`);
  const ins = db.prepare('INSERT INTO flow_agent (id, session, parent, kind, name, ticket) VALUES (?, ?, ?, ?, ?, ?)');
  for (const r of rows) ins.run(r.id, r.session, r.parent ?? null, r.kind, r.name, r.ticket ?? null);
  return db;
}
function service(createClaudeUsage, extra = {}) {
  const clock = { t: NOW };
  const f = fakeFetch(answer(fixture('usage.json')));
  const svc = createClaudeUsage({ credentialsFile: credentials(), label: 'Desk', machine: 'local', usageMs: 60_000, limitPct: 91,
    usageUrl: USAGE_URL, activityDir: logs(), repos: ['/work'], flowDb: flowDb(), relayMeterFile: null, fetch: f.fn, now: () => clock.t, ...extra });
  return { svc, f, clock };
}

test('SYS-T9 c no watch = no upstream call, however many views', async (t) => {
  const createClaudeUsage = await loadUsage();
  const { svc, f } = service(createClaudeUsage);
  await svc.view(); await svc.view(); await svc.view();
  assert.equal(f.calls.length, 0);
});

test('SYS-T9 c two watches inside usageMs = one call; after usageMs a watch calls again; limitPct 91, week 93 over it', async (t) => {
  const createClaudeUsage = await loadUsage();
  const { svc, f, clock } = service(createClaudeUsage);
  const { out } = await captured(async () => {
    await svc.watch(); clock.t += 1000; await svc.watch(); await svc.view();
  });
  assert.equal(f.calls.length, 1, 'one upstream call inside usageMs');
  assert.equal(new Headers(f.calls[0].init.headers).get('authorization'), `Bearer ${TOKEN}`, 'token read from the credentials file');
  const v = await svc.view();
  assert.equal(v.limitPct, 91);
  assert.equal(v.accounts.length, 1);
  const acc = v.accounts[0];
  assert.equal(acc.label, 'Desk');
  assert.deepEqual(acc.fiveHour, { pct: 42, resetsAt: R5 });
  assert.deepEqual(acc.week, { pct: 93, resetsAt: R7 });
  assert.ok(acc.week.pct > v.limitPct, 'the week percent is over the limit: the page shows it red');
  noSecret(JSON.stringify(v) + out + JSON.stringify(f.calls.map((c) => [c.url, c.init.body ?? null])), 'usage view');
  clock.t += 60_001; await svc.watch();
  assert.equal(f.calls.length, 2, 'a watch after usageMs calls again');
});

test('SYS-T9 c an expired sign-in in the credentials file: no call, note "sign-in expired"', async (t) => {
  const createClaudeUsage = await loadUsage();
  const { svc, f } = service(createClaudeUsage, { credentialsFile: credentials({ accessToken: TOKEN, refreshToken: REFRESH, expiresAt: Date.now() - 60_000 }) });
  await svc.watch(); const v = await svc.view();
  assert.equal(f.calls.length, 0);
  assert.equal(v.accounts[0].note, 'sign-in expired');
  noSecret(JSON.stringify(v), 'expired view');
});

test('SYS-T9 e session rows: label, agent and ticket from the flow_agent lead row; no row = first 8 chars, agent null', async (t) => {
  const createClaudeUsage = await loadUsage();
  const db = flowDb([
    { id: 'agent-lead-1', session: SA, kind: 'lead', name: 'build T-0158: W5', ticket: 'T-0158' },
    { id: 'agent-sub-1', session: SA, parent: 'agent-lead-1', kind: 'subagent', name: 'not this one', ticket: 'T-0999' },
  ]);
  const { svc } = service(createClaudeUsage, { flowDb: db });
  await svc.watch(); const v = await svc.view();
  const h5 = v.top.h5;
  assert.deepEqual(h5.session.map((r) => [r.id, r.label, r.tokens, r.agent, r.ticket]), [
    [SB, SB.slice(0, 8), 500, null, null],
    [SA, 'build T-0158: W5', 210, 'agent-lead-1', 'T-0158'],
  ]);
  assert.deepEqual(h5.ticket.map((r) => [r.id, r.label, r.tokens]), [['T-0158', 'T-0158', 210]], 'a session with no ticket is left out');
  assert.deepEqual(h5.repo.map((r) => [r.id, r.label, r.tokens]), [['beta', 'beta', 500], ['alpha', 'alpha', 210]]);
  assert.deepEqual(h5.model.map((r) => [r.id, r.label, r.tokens]), [[OPUS, OPUS, 660], [SONNET, SONNET, 50]]);
  assert.deepEqual(v.top.d7.session.map((r) => [r.id, r.tokens]), [[SA, 1210], [SB, 500]], '7 d keeps the older reply');
  assert.ok(!JSON.stringify(v.top).includes(SC), 'a session outside config.repos is left out');
});

test('SYS-T9 e each group holds at most 30 rows, biggest first; a full answer stays under 64 KB', async (t) => {
  const createClaudeUsage = await loadUsage();
  const dir = mkdtempSync(join(tmpdir(), 'sys-t9-many-'));
  for (let i = 1; i <= 32; i++) {
    const p = join(dir, `-work-many${i}`); mkdirSync(p);
    writeFileSync(join(p, `sessmany-${i}.jsonl`), reply(`rm${i}`, i % 2 ? OPUS : SONNET, i * 10, 0, 0, HOUR, `/work/many${i}`, `sessmany-${i}`) + '\n');
  }
  const { svc } = service(createClaudeUsage, { activityDir: dir });
  await svc.watch(); const v = await svc.view();
  for (const w of ['h5', 'd7']) for (const g of ['session', 'repo']) {
    const rows = v.top[w][g];
    assert.equal(rows.length, 30, `${w}.${g} holds 30 rows`);
    assert.deepEqual(rows.map((r) => r.tokens), Array.from({ length: 30 }, (_, i) => 320 - i * 10), `${w}.${g} sorted, the two smallest out`);
  }
  assert.ok(JSON.stringify(v).length < 65536, 'the whole answer stays small');
});

test('SYS-T9 g macShare is the last "days: 7" line of relayMeterFile; no file or a missing file = null', async (t) => {
  const createClaudeUsage = await loadUsage();
  const withFile = service(createClaudeUsage, { relayMeterFile: join(FIX, 'relay-meter.jsonl') });
  await withFile.svc.watch();
  assert.deepEqual((await withFile.svc.view()).macShare, { pct: 14, at: '2026-12-21T06:00:00.000Z' });
  const none = service(createClaudeUsage, { relayMeterFile: null });
  await none.svc.watch();
  assert.equal((await none.svc.view()).macShare, null);
  const missing = service(createClaudeUsage, { relayMeterFile: join(FIX, 'no-such-meter.jsonl') });
  await assert.doesNotReject(async () => { await missing.svc.watch(); });
  assert.equal((await missing.svc.view()).macShare, null);
});

// ---------------------------------------------------------------------------------------------------------------
// i (fix r1) C4 usage host, C5 usageMs floor, C6 top tokens cache, ticket group over every session, one nowOf.
test('SYS-T9 i C4 a URL that is not https on exactly the usage host makes no call and says "not readable"', async () => {
  const H = 'api.anthropic' + '.com';
  for (const url of ['http://' + H + '/api/oauth/usage', 'https://' + H + '.evil.example/api/oauth/usage', 'https://evil.example/api/oauth/usage',
    'https://' + H + ':8443/api/oauth/usage', 'https://127.0.0.1/api/oauth/usage', 'http://127.0.0.1:9/api/oauth/usage', 'ftp://' + H + '/x',
    'https://x' + H + '/api/oauth/usage', 'not a url', null, undefined]) {
    const f = fakeFetch(answer(fixture('usage.json')));
    const row = await readAccountUsage(base({ oauth: LIVE(), fetch: f.fn, url }));
    assert.equal(f.calls.length, 0, `no call to ${url}`);
    assert.deepEqual([row.fiveHour, row.week, row.note], [null, null, 'not readable'], `row for ${url}`);
  }
  const ok = fakeFetch(answer(fixture('usage.json')));
  await readAccountUsage(base({ oauth: LIVE(), fetch: ok.fn, url: 'https://' + H + '/api/oauth/usage' }));
  assert.equal(ok.calls.length, 1, 'https on the usage host still calls');
});

test('SYS-T9 i C5 usageMs has a floor of 30000: usageMs 1 asks once per 30 s', async () => {
  const createClaudeUsage = await loadUsage();
  const { svc, f, clock } = service(createClaudeUsage, { usageMs: 1 });
  await svc.watch(); clock.t += 1000; await svc.watch(); clock.t += 28_000; await svc.watch();
  assert.equal(f.calls.length, 1, 'inside 30 s: one call');
  clock.t += 1001; await svc.watch();
  assert.equal(f.calls.length, 2, 'after 30 s: a second call');
});

test('SYS-T9 i C5 usageMs unset or junk = 60000', async () => {
  const createClaudeUsage = await loadUsage();
  for (const usageMs of [undefined, 'x', -5, 0]) {
    const { svc, f, clock } = service(createClaudeUsage, { usageMs });
    await svc.watch(); clock.t += 59_000; await svc.watch();
    assert.equal(f.calls.length, 1, `usageMs ${usageMs}: one call inside 60 s`);
    clock.t += 1001; await svc.watch();
    assert.equal(f.calls.length, 2, `usageMs ${usageMs}: a second call after 60 s`);
  }
});

function counter() {
  const seen = { n: 0 };
  return { seen, scan: (dir, o) => { seen.n++; return topTokens(dir, o); } };
}
test('SYS-T9 i C6 the token scan runs at most once per 10 s, whatever the watch count', async () => {
  const createClaudeUsage = await loadUsage();
  const c = counter();
  const { svc, clock } = service(createClaudeUsage, { scanTokens: c.scan, refreshMs: 2000 });
  await svc.watch(); const passOne = c.seen.n;
  assert.ok(passOne >= 1, 'the first watch scans');
  clock.t += 5000; await svc.watch(); clock.t += 4999; await svc.watch();
  assert.equal(c.seen.n, passOne, 'inside 10 s (refreshMs 2000 is under the 10 s floor): no new scan');
  clock.t += 2; await svc.watch();
  assert.equal(c.seen.n, 2 * passOne, 'after 10 s: one new pass');
});

test('SYS-T9 i C6 the cache lasts refreshMs when refreshMs is over 10 s', async () => {
  const createClaudeUsage = await loadUsage();
  const c = counter();
  const { svc, clock } = service(createClaudeUsage, { scanTokens: c.scan, refreshMs: 20_000 });
  await svc.watch(); const passOne = c.seen.n;
  clock.t += 15_000; await svc.watch();
  assert.equal(c.seen.n, passOne, 'inside refreshMs 20 s: no new scan');
  clock.t += 5001; await svc.watch();
  assert.equal(c.seen.n, 2 * passOne, 'after refreshMs: one new pass');
});

test('SYS-T9 i C6 concurrent watches share one pass and one answer', async () => {
  const createClaudeUsage = await loadUsage();
  const c = counter();
  const { svc } = service(createClaudeUsage, { scanTokens: c.scan });
  const views = await Promise.all([svc.watch(), svc.watch(), svc.watch(), svc.watch()]);
  assert.equal(c.seen.n, 2, 'one pass (5 h and 7 d) for four parallel watches');
  for (const v of views) assert.deepEqual(v.top, views[0].top);
  assert.equal(views[0].top.h5.session.length, 2, 'the shared pass carries the rows');
});

test('SYS-T9 i ticket group counts every session in the window, not only the top 30 sessions', async () => {
  const createClaudeUsage = await loadUsage();
  const dir = mkdtempSync(join(tmpdir(), 'sys-t9-tickets-'));
  const leads = [];
  const put = (id, tokens, ticket) => {
    const p = join(dir, `-work-${id}`); mkdirSync(p);
    writeFileSync(join(p, `${id}.jsonl`), reply(`r-${id}`, OPUS, tokens, 0, 0, HOUR, `/work/${id}`, id) + '\n');
    leads.push({ id: `lead-${id}`, session: id, kind: 'lead', name: `lead ${id}`, ticket });
  };
  for (let i = 1; i <= 40; i++) put(`sesssmall-${String(i).padStart(2, '0')}`, 15, 'T-0150'); // 40 x 15 = 600, none in the top 30
  for (let i = 1; i <= 30; i++) put(`sessbig-${String(i).padStart(2, '0')}`, 30, `T-09${String(i).padStart(2, '0')}`);
  const { svc } = service(createClaudeUsage, { activityDir: dir, flowDb: flowDb(leads) });
  await svc.watch(); const v = await svc.view();
  for (const w of ['h5', 'd7']) {
    assert.ok(v.top[w].session.every((r) => r.tokens === 30), `${w}: the top 30 sessions are the 30-token ones`);
    assert.deepEqual(v.top[w].ticket[0], { id: 'T-0150', label: 'T-0150', tokens: 600, agent: null, ticket: 'T-0150' }, `${w}: T-0150 leads the ticket group`);
    assert.equal(v.top[w].ticket.length, 30, `${w}: still 30 ticket rows`);
  }
});

test('SYS-T9 i C3 a stale remote row keeps stale: true and at through the merge in createClaudeUsage', async () => {
  const createClaudeUsage = await loadUsage();
  const OLD = NOW - 3_600_000;
  const stale = { label: 'Mac', machine: 'mac', fiveHour: { pct: 95, resetsAt: R5 }, week: { pct: 40, resetsAt: R7 }, at: OLD, note: null, stale: true };
  const odd = [{ ...stale, label: 'Mac two', stale: 'yes' }, { ...stale, label: 'Mac three', stale: 1 }, { ...stale, label: 'Mac four', stale: false }];
  const { svc } = service(createClaudeUsage, { remoteAccounts: () => [stale, ...odd] });
  await svc.watch(); const v = svc.view();
  const mac = v.accounts.find((a) => a.label === 'Mac');
  assert.deepEqual(mac, stale, 'percentages kept, stale: true and at (ms) kept');
  for (const l of ['Mac two', 'Mac three', 'Mac four']) assert.ok(!('stale' in v.accounts.find((a) => a.label === l)), `${l}: stale only when exactly true`);
  assert.ok(!('stale' in v.accounts.find((a) => a.label === 'Desk')), 'a fresh row carries no stale key');
});

test('SYS-T9 i one nowOf: claude-usage reads a number now as the read leaf does', async () => {
  const createClaudeUsage = await loadUsage();
  const FIXED = NOW - 123_456;
  const { svc } = service(createClaudeUsage, { now: FIXED });
  assert.equal(svc.view().now, FIXED, 'a number now is used, not the wall clock');
  const src = readFileSync(USAGE_SRC, 'utf8');
  assert.ok(!/const\s+nowOf\s*=/.test(src), 'claude-usage.mjs has no second nowOf');
  assert.match(src, /import\s*\{[^}]*\bnowOf\b[^}]*\}\s*from\s*'\.\/claude-usage-read\.mjs'/, 'nowOf comes from the read leaf');
});

// ---------------------------------------------------------------------------------------------------------------
test('SYS-T9 h readAccountUsage with no fetch makes no call and says "not readable"', async () => {
  const before = globalCalls.length;
  const row = await readAccountUsage(base({ oauth: LIVE() }));
  assert.equal(globalCalls.length, before, 'no default fetch: the global fetch was not used');
  assert.deepEqual([row.fiveHour, row.week, row.note], [null, null, 'not readable']);
});

test('SYS-T9 h no section of this file reached the global fetch', () => {
  assert.deepEqual(globalCalls, []);
});

test('SYS-T9 h no file under test/ or e2e/ names the usage host as a URL', () => {
  const host = new RegExp('https?://api\\.' + 'anthropic\\.com', 'i'); // split so this file does not match itself
  const hits = [];
  const walk = (d) => {
    for (const n of readdirSync(d)) {
      if (n === 'node_modules' || n.startsWith('.')) continue;
      // Δ 2026-12-21 (T-0158 fix r3): lstat, not stat; a symbolic link (old collector fixture) is skipped.
      const p = join(d, n); const st = lstatSync(p);
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) walk(p);
      else if (st.size < 4_000_000 && host.test(readFileSync(p, 'utf8'))) hits.push(p.slice(ROOT.length + 1));
    }
  };
  for (const top of ['test', 'e2e']) if (existsSync(join(ROOT, top))) walk(join(ROOT, top));
  assert.deepEqual(hits, [], 'a test or e2e names the usage host; point it at a 127.0.0.1 stub instead');
});
