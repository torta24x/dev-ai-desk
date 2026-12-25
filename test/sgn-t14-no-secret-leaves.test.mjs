// SGN-T14 [sev:critical] Dev Desk T-0269, phase 2: no passcode, token, cookie value or hash leaves the desk.
// Owner words (25 Dec, verbatim): "both need to have a login detail"
// Real listeners, the sign-in ON. Everything the desk says is gathered: each answer (head and body), each line of the sign-in log, each
// console line, the three sign-in files.
// §1 no secret in an answer, but the one Set-Cookie that hands the session to its owner · §2 no secret in a log or console line; a refusal logs a code only, no name
// §3 the files hold hashes only · §4 a broken passcode file: none of its text in an answer or a line · §5 a real start prints no secret
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startDesk } from './sgn-t9-kept.mjs';
import { PASS, doorsDesk, sessionOf, wire } from './fixtures/signin-doors.mjs';

const sha = (s) => createHash('sha256').update(s).digest('hex');
const DOORS = ['local', 'public'];

test('SGN-T14 §1 to §4 what the desk says and keeps holds no secret', { timeout: 120000 }, async (t) => {
  const said = []; // every console line of this process while the desk works
  for (const k of ['log', 'warn', 'error', 'info']) t.mock.method(console, k, (...a) => said.push(a.map((x) => (x instanceof Error ? `${x.stack}` : typeof x === 'string' ? x : JSON.stringify(x))).join(' ')));
  const desk = await doorsDesk(t); const token = desk.token('agent1'), other = desk.token('agent2'); const WRONG = 'a wrong made up passcode 4711';
  const answers = []; // [what, text of head and body]
  const keep = (what, r, { own = false } = {}) => { const head = { ...r.headers }; if (own) delete head['set-cookie']; answers.push([what, `${JSON.stringify(head)}\n${r.text}`]); return r; };
  const cookies = {};
  for (const d of DOORS) for (const who of ['owner1', 'viewer1']) { const r = await desk.login(d, who); assert.equal(r.status, 200); cookies[`${d} ${who}`] = r.cookie; keep(`${d} sign-in ${who}`, r, { own: true }); }
  const secrets = () => [['passcode of owner1', PASS('owner1')], ['passcode of viewer1', PASS('viewer1')], ['the wrong passcode', WRONG], ['token of agent1', token], ['token of agent2', other], ['hash of the token', sha(token)],
    ...Object.entries(cookies).flatMap(([k, c]) => [[`cookie value, ${k}`, c.split('=')[1]], [`hash of the cookie, ${k}`, sha(c.split('=')[1])]]),
    ...Object.values(JSON.parse(good)).flatMap((v) => (typeof v === 'string' ? [v] : Object.values(v ?? {})).filter((x) => typeof x === 'string' && x.length >= 16).map((x) => ['a field of passcodes.json', x]))];
  const good = readFileSync(desk.files.passcodes, 'utf8');

  // Each kind of refusal and of good answer, on both doors.
  for (const d of DOORS) {
    const admin = cookies[`${d} owner1`], view = cookies[`${d} viewer1`];
    keep(`${d} wrong passcode`, await desk.login(d, 'owner1', WRONG)); keep(`${d} unknown name`, await desk.login(d, 'zz', WRONG)); keep(`${d} passcode as a list`, await desk.call(d, 'POST', '/login', { body: { user: 'owner1', passcode: [PASS('owner1')] } }));
    keep(`${d} passcode in the address`, await desk.call(d, 'POST', `/login?passcode=${encodeURIComponent(PASS('owner1'))}`, { body: { user: 'owner1', passcode: WRONG } }));
    for (const [what, method, path, o] of [['nobody', 'GET', '/api/board', {}], ['view change', 'POST', '/api/tickets', { cookie: view }], ['view private', 'GET', '/api/prompts', { cookie: view }], ['no rule', 'POST', '/api/zz', { cookie: admin }],
      ['other page', 'POST', '/api/tickets', { cookie: admin, headers: { origin: 'http://127.0.0.1:1' } }], ['board', 'GET', '/api/board', { cookie: admin }], ['page', 'GET', '/', { cookie: admin }], ['sign-in page', 'GET', '/login', {}],
      ['cookie of the other door', 'GET', '/api/board', { cookie: cookies[`${d === 'local' ? 'public' : 'local'} owner1`] }], ['made-up cookie', 'GET', '/api/board', { cookie: `desk_local=${'c'.repeat(64)}` }],
      ['wrong token', 'GET', '/api/board', { token: `dsk_${'w'.repeat(43)}` }], ['token', 'GET', '/api/board', { token }], ['void token', 'GET', '/api/board', { token: `${token}x` }], ['relayed token', 'POST', '/api/tickets', { token, own: false, headers: { 'x-forwarded-for': '192.0.2.7' } }],
      ['agent scope', 'POST', '/api/chainflow', { token, own: false }], ['token and cookie', 'GET', '/api/layout', { token, cookie: admin }], ['bad JSON', 'POST', '/api/tickets', { cookie: admin, body: `{"passcode":"${WRONG}"` }],
      ['prompt with a wrong passcode', 'POST', '/api/prompts', { cookie: admin, body: { target: 'manager', text: 'made up', passcode: WRONG } }], ['handover start', 'POST', '/api/handover/start', { cookie: admin, body: { passcode: WRONG, from: 'harbour', to: 'meadow' } }]])
      keep(`${d} ${what}`, await desk.call(d, method, path, o));
    keep(`${d} health`, await desk.call(d, 'GET', '/api/health'));
  }
  // A token under a name that is no agent any more is void; the refusal names no token and no name.
  const tokens = JSON.parse(readFileSync(desk.files.tokens, 'utf8')); writeFileSync(desk.files.tokens, JSON.stringify({ ...tokens, owner1: tokens.agent2 }));
  const voided = keep('void token of an owner name', await desk.call('local', 'GET', '/api/board', { token: other })); assert.equal(voided.status, 401); writeFileSync(desk.files.tokens, JSON.stringify(tokens));

  // §4 a passcode file that cannot be read: a parse error of node quotes the text, hashes included.
  writeFileSync(desk.files.passcodes, good.slice(0, good.length - 9));
  for (const d of DOORS) { keep(`${d} broken file, sign-in`, await desk.login(d, 'owner1')); keep(`${d} broken file, board`, await desk.call(d, 'GET', '/api/board', { cookie: cookies[`${d} owner1`] })); keep(`${d} broken file, page`, await desk.call(d, 'GET', '/', { cookie: cookies[`${d} owner1`] })); keep(`${d} broken file, sign-in page`, await desk.call(d, 'GET', '/login')); }
  writeFileSync(desk.files.passcodes, good);
  for (const d of DOORS) keep(`${d} sign-out`, await desk.call(d, 'POST', '/logout', { cookie: cookies[`${d} viewer1`] }));

  assert.ok(answers.length > 60 && desk.lines.length >= 3, `${answers.length} answers, ${desk.lines.length} log lines`);
  const found = [];
  for (const [name, secret] of secrets()) {
    for (const [what, text] of answers) if (text.includes(secret)) found.push(`${name} in the answer of: ${what}`);
    for (const l of [...desk.lines, ...said]) if (l.includes(secret)) found.push(`${name} in a line: ${l.slice(0, 80)}`);
  }
  assert.deepEqual(found, []);
  // §2 a refusal logs a code: no person, no agent, no address, no path. One line for each code a minute, not one for each try.
  for (const l of desk.lines) { assert.match(l, /^sign-in[ a-z]*: [a-z_ ]+$/i, `not a code: ${l}`); assert.doesNotMatch(l, /owner1|viewer1|agent1|agent2|127\.0\.0\.1|\/api\//, l); }
  assert.ok(desk.lines.length <= 12, `the log grows with the tries: ${desk.lines.length} lines`);
  for (const l of said) assert.doesNotMatch(l, /SyntaxError|Unexpected token|JSON at position|scrypt/i, `a fault of the passcode file went to the console: ${l.slice(0, 200)}`);
  // §1 a 401 says what to do, never what was sent.
  for (const [what, text] of answers.filter(([w]) => /token|cookie|nobody/.test(w))) assert.doesNotMatch(text, /dsk_|[0-9a-f]{64}/, what);
  // §3 the files: hashes of tokens and of sessions, never the thing itself; closed to others.
  const sessions = readFileSync(desk.files.sessions, 'utf8'), kept = readFileSync(desk.files.tokens, 'utf8');
  for (const [k, c] of Object.entries(cookies)) { assert.ok(!sessions.includes(c.split('=')[1]), `sessions.json holds the cookie of ${k}`); }
  assert.ok(sessions.includes(sha(cookies['local owner1'].split('=')[1])), 'sessions.json keeps the hash of the session');
  assert.ok(!kept.includes(token) && !kept.includes(token.slice(4)) && kept.includes(sha(token)), 'agent-tokens.json keeps the hash only');
  assert.ok(!sessions.includes(PASS('owner1')) && !kept.includes(PASS('owner1')) && !good.includes(PASS('owner1')));
});

test('SGN-T14 §5 a real start with the sign-in on prints no passcode, token or cookie', { timeout: 120000 }, async (t) => {
  const desk = await startDesk({ signIn: { enabled: true }, people: ['owner1'] }); t.after(() => desk.stop()); const { L, P } = desk;
  const J = (port) => ({ host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json' });
  const made = await desk.run('bin/desk-signin.mjs', ['token', 'agent1']); const token = readFileSync(join(desk.dir, '.config', 'dev-desk', 'tokens', 'agent1'), 'utf8').trim();
  const check = await desk.run('bin/desk-signin.mjs', ['check']); assert.match(check.out.split('\n')[0], /^sign-in: on$/);
  const cookies = [];
  for (const port of [L, P]) {
    await wire(port, 'POST', '/login', J(port), { user: 'owner1', passcode: 'a wrong made up passcode 4711' });
    const r = await wire(port, 'POST', '/login', J(port), { user: 'owner1', passcode: PASS('owner1') }); assert.equal(r.status, 200); cookies.push(sessionOf(r).split('=')[1]);
    await wire(port, 'GET', '/api/board', { host: `127.0.0.1:${port}`, authorization: `Bearer ${token}x` }); await wire(port, 'GET', '/api/board', { host: `127.0.0.1:${port}`, authorization: `Bearer ${token}`, 'x-forwarded-for': '192.0.2.7' });
    await wire(port, 'GET', '/api/board', { host: `127.0.0.1:${port}`, cookie: `desk_local=${'c'.repeat(64)}` });
  }
  const file = join(desk.board, 'passcodes.json'); const good = readFileSync(file, 'utf8'); writeFileSync(file, good.slice(0, good.length - 9));
  for (const port of [L, P]) { await wire(port, 'POST', '/login', J(port), { user: 'owner1', passcode: PASS('owner1') }); await wire(port, 'GET', '/', { host: `127.0.0.1:${port}`, cookie: `${port === L ? 'desk_local' : 'desk_session'}=${cookies[port === L ? 0 : 1]}` }); }
  writeFileSync(file, good); await new Promise((r) => setTimeout(r, 200));
  const out = `${desk.out()}\n${made.out}\n${check.out}`;
  for (const [name, secret] of [['the passcode', PASS('owner1')], ['the wrong passcode', 'a wrong made up passcode 4711'], ['the token', token], ['the token hash', sha(token)], ['a cookie', cookies[0]], ['a cookie', cookies[1]], ['a cookie hash', sha(cookies[0])],
    ...Object.values(JSON.parse(good)).flatMap((v) => (typeof v === 'string' ? [v] : Object.values(v ?? {})).filter((x) => typeof x === 'string' && x.length >= 16).map((x) => ['a field of passcodes.json', x]))])
    assert.ok(!out.includes(secret), `${name} is in what the desk or its commands printed`);
  assert.doesNotMatch(desk.out(), /SyntaxError|Unexpected token|owner1/, desk.out());
});
