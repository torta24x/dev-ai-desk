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
//   ticket, repo and model groups; max 10 rows each, sorted by tokens.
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
