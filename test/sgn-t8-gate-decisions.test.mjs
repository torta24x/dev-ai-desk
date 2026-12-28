// SGN-T8 (T-0269): who is the caller, and may they. Owner, 25 Dec: "both need to have a login detail when logged in then
// only then the person is allowed to press the prompt"; "One is a view user who cannot make any change".
// Seam: openSignIn(...).enter + gate of src/signin.mjs, asked with made-up requests on a scratch folder (local door).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { signInDesk, signInConfig, ownPageHeaders, fakeReq, setCookie, PORT } from './fixtures/signin-desk.mjs';

const NEW_TICKET = { method: 'POST', url: '/api/tickets' };
const bearer = (raw) => ({ authorization: `Bearer ${raw}` });
const page = (cookie, more = {}) => ({ ...ownPageHeaders(), cookie, ...more });
const refusal = (r) => { assert.equal(r.status, 401); assert.ok(['bad_token', 'not_signed_in'].includes(r.code), String(r.code)); };

test('a: a name in the x-desk-user header or in ?user= is nobody', async (t) => {
  const d = await signInDesk(t);
  for (const r of [{ url: '/api/board' }, { url: '/api/ci/runs?user=owner1' }, { url: '/api/people' }, { ...NEW_TICKET, headers: ownPageHeaders() }]) {
    const got = await d.pass({ ...r, headers: { ...r.headers, 'x-desk-user': 'owner1' } });
    assert.deepEqual([got.status, got.code], [401, 'not_signed_in'], r.url);
  }
});

test('b: a page without a session goes to the sign-in page', async (t) => {
  const d = await signInDesk(t);
  for (const url of ['/', '/index.html', '/filters.js']) assert.equal((await d.enter({ url })).answer.redirect, '/login', url);
});

test('c: a view user stays a view user, whatever name the request carries, and changes nothing', async (t) => {
  const d = await signInDesk(t); const headers = page(await d.cookieOf('viewer1'), { 'x-desk-user': 'owner1' });
  assert.deepEqual(await d.pass({ url: '/api/board?user=owner1', headers }), { status: 200, code: null, who: 'viewer1', kind: 'view' });
  for (const r of [NEW_TICKET, { method: 'PATCH', url: '/api/tickets/T-1' }, { method: 'POST', url: '/api/tickets/T-1/move' }, { method: 'POST', url: '/api/prompts' }, { method: 'POST', url: '/api/chat/send' }, { method: 'POST', url: '/api/layout' }])
    assert.equal((await d.pass({ ...r, headers })).code, 'view_only', r.url);
});

test('d: an owner who signed in is let through to every kind of change and read', async (t) => {
  const d = await signInDesk(t); const headers = page(await d.cookieOf('owner1'));
  for (const r of [NEW_TICKET, { method: 'PATCH', url: '/api/tickets/T-1' }, { method: 'POST', url: '/api/prompts' }, { method: 'POST', url: '/api/chainflow' }, { method: 'POST', url: '/api/layout' }, { url: '/api/accounts' }, { url: '/api/board' }, { url: '/' }])
    assert.deepEqual(await d.pass({ ...r, headers }), { status: 200, code: null, who: 'owner1', kind: 'admin' }, r.url);
});

test('e: a token is its agent, also when the request names an owner', async (t) => {
  const d = await signInDesk(t); const headers = { ...bearer(d.tokens.make('agent1')), 'x-desk-user': 'owner1' };
  // The desk command sends no Origin: the own-page rule is for cookies.
  for (const from of ['127.0.0.1', '::1', '::ffff:127.0.0.1'])
    assert.deepEqual(await d.pass({ ...NEW_TICKET, url: '/api/tickets?user=owner1', headers, from }), { status: 200, code: null, who: 'agent1', kind: 'agent' }, from);
  for (const url of ['/api/chainflow', '/api/prompts', '/api/accounts/login']) assert.equal((await d.pass({ method: 'POST', url, headers })).code, 'agent_scope', url);
});

test('f: a token that came from elsewhere is no token', async (t) => {
  const d = await signInDesk(t); const headers = bearer(d.tokens.make('agent1'));
  assert.equal((await d.pass({ url: '/api/board', headers })).status, 200, 'the token itself is good');
  for (const from of ['192.0.2.9', '::ffff:192.0.2.9', '2001:db8::1', undefined]) refusal(await d.pass({ url: '/api/board', headers, from: from ?? '' }));
  for (const h of ['cf-connecting-ip', 'cf-ray', 'x-forwarded-for', 'x-forwarded-host', 'x-real-ip', 'via', 'forwarded'])
    for (const value of ['127.0.0.1', '']) refusal(await d.pass({ url: '/api/board', headers: { ...headers, [h]: value } }));
});

test('g: a wrong token is refused, and the refusal does not repeat it', async (t) => {
  const d = await signInDesk(t); const raw = d.tokens.make('agent1'); const wrong = raw.slice(0, -4) + (raw.endsWith('AAAA') ? 'BBBB' : 'AAAA');
  for (const authorization of [`Bearer ${wrong}`, `Bearer ${raw}x`, `Bearer ${raw.slice(0, 20)}`, raw, 'Bearer ', '']) {
    const got = await d.enter({ url: '/api/board', headers: { authorization, 'x-desk-user': 'owner1' } });
    assert.equal(got.answer?.status, 401, authorization.slice(0, 7)); const told = JSON.stringify(got) + d.lines.join('\n');
    assert.ok(!told.includes(wrong) && !told.includes(raw), 'a token is in the answer or the log');
  }
});

// C1: the token file is read at each check, so its names are tested at each request, not once at the start.
test('h: a token row with the name of an owner, a person or a stranger, written while the desk runs, is void', async (t) => {
  const d = await signInDesk(t, { config: signInConfig({ agents: ['agent1', 'agent2', 'owner2', 'ghost'] }) });
  const good = d.tokens.make('agent1'); const before = JSON.parse(readFileSync(d.files.tokens, 'utf8'));
  assert.equal((await d.pass({ url: '/api/board', headers: bearer(good) })).kind, 'agent');
  // owner2 is in agents AND owners; ghost is in agents and not in users.
  for (const [i, name] of ['owner1', 'owner2', 'viewer1', 'stranger', 'ghost'].entries()) {
    const raw = 'dsk_' + String(i).repeat(43);
    writeFileSync(d.files.tokens, JSON.stringify({ ...before, [name]: createHash('sha256').update(raw).digest('hex') }));
    const got = await d.pass({ ...NEW_TICKET, headers: bearer(raw) });
    assert.deepEqual([got.status, got.code], [401, 'bad_token'], name);
    assert.ok(!d.lines.join('\n').includes(raw), 'the token is in the log');
    assert.equal((await d.pass({ url: '/api/board', headers: bearer(good) })).who, 'agent1', `the good agent goes on beside the row of ${name}`);
  }
  assert.ok(d.lines.length > 0, 'a void token is said in the log');
});

test('i: a change by cookie needs the own page with its port, and JSON; a read needs neither', async (t) => {
  const d = await signInDesk(t); const cookie = await d.cookieOf('owner1'); const { origin, ...noOrigin } = page(cookie);
  for (const [why, headers] of [['a page on the next port', page(cookie, { origin: `http://127.0.0.1:${PORT + 1}`, 'sec-fetch-site': 'same-site' })], ['no Origin', noOrigin], ['text', page(cookie, { 'content-type': 'text/plain' })], ['a form', page(cookie, { 'content-type': 'application/x-www-form-urlencoded' })], ['another site', page(cookie, { 'sec-fetch-site': 'cross-site' })]])
    assert.equal((await d.pass({ ...NEW_TICKET, headers })).code, 'bad_origin', why);
  // A browser sends no Origin on a read of its own page: the owner must still see the board and the prompt thread (C3).
  for (const url of ['/', '/api/board', '/api/prompts/P-1', '/api/accounts']) for (const method of ['GET', 'HEAD'])
    assert.equal((await d.pass({ method, url, headers: { cookie } })).status, 200, `${method} ${url}`);
});

test('j: a change that no rule names is refused, for an admin too, and no header changes the method', async (t) => {
  const d = await signInDesk(t); const headers = page(await d.cookieOf('owner1'));
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) assert.equal((await d.pass({ method, url: '/api/made-up', headers })).code, 'no_rule', method);
  assert.equal((await d.pass({ method: 'PUT', url: '/api/tickets/T-1', headers })).code, 'no_rule');
  const view = page(await d.cookieOf('viewer1'), { 'x-http-method-override': 'GET' });
  assert.equal((await d.pass({ ...NEW_TICKET, headers: view })).code, 'view_only');
});

test('k: the gate alone refuses a caller without a kind, and a local route on the public door is not there', async (t) => {
  const code = (d, a) => { try { d.signIn.gate({ method: 'GET', path: '/api/board', req: fakeReq({ headers: ownPageHeaders() }), ...a }); return null; } catch (e) { return e.code; } };
  const local = await signInDesk(t); const pub = await signInDesk(t, { publicMode: true });
  for (const d of [local, pub]) { assert.equal(code(d, { kind: null }), 'not_signed_in'); assert.equal(code(d, { kind: 'view' }), null); assert.equal(code(d, { kind: 'view', method: 'POST', path: '/api/tickets' }), 'view_only'); }
  assert.equal(code(local, { kind: 'admin', path: '/api/auto-move' }), null); assert.equal(code(pub, { kind: 'admin', path: '/api/auto-move' }), 'not_found');
});

test('l: health answers { ok: true } to a caller without a name, and no change goes through it', async (t) => {
  const d = await signInDesk(t);
  assert.deepEqual(await d.enter({ url: '/api/health' }), { answer: { status: 200, body: { ok: true } } });
  assert.equal((await d.pass({ method: 'POST', url: '/api/health', headers: ownPageHeaders() })).status, 401);
});

test('m: the lists are read at each request: a new owner is admin at once, a person taken off is out at once', async (t) => {
  const d = await signInDesk(t); const headers = page(await d.cookieOf('viewer1')); const kind = async () => (await d.pass({ url: '/api/board', headers })).kind;
  assert.equal(await kind(), 'view'); d.config.owners.push('viewer1'); assert.equal(await kind(), 'admin');
  d.config.owners.pop(); assert.equal(await kind(), 'view');
  d.config.users.splice(d.config.users.indexOf('viewer1'), 1); assert.equal((await d.pass({ url: '/api/board', headers })).status, 401);
});

test('n: signing in sets the cookie of this door for 7 days; the value under the public name is nobody', async (t) => {
  const d = await signInDesk(t); const r = await d.login('owner1', 'made up words of owner1');
  assert.equal(r.answer.status, 200); assert.equal(r.answer.body.user, 'owner1');
  const [pair, ...marks] = setCookie(r).split(/;\s*/); assert.match(pair, /^desk_local=\S{40,}$/); assert.deepEqual(marks.sort(), ['HttpOnly', 'Max-Age=604800', 'Path=/', 'SameSite=Strict']);
  const value = pair.split('=')[1]; assert.ok(!JSON.stringify(r.answer).includes(value), 'the value is in the cookie only');
  assert.equal((await d.pass({ url: '/api/board', headers: { cookie: `desk_session=${value}` } })).status, 401);
  // A session of the public door does not count here, also under this door's cookie name.
  const other = d.disk.door('public', { cookie: 'desk_session', ttlMs: 3600_000, lock: 'address' }).start('owner1', '127.0.0.1');
  for (const name of ['desk_local', 'desk_session']) assert.equal((await d.pass({ url: '/api/board', headers: { cookie: `${name}=${other}` } })).status, 401, name);
  // Both doors open in one browser: it sends both cookies.
  assert.equal((await d.pass({ url: '/api/board', headers: { cookie: `desk_session=${'0'.repeat(64)}; ${pair}` } })).who, 'owner1');
});

test('o: signing in and out need the own page; signing out ends the session', async (t) => {
  const d = await signInDesk(t); const cookie = await d.cookieOf('owner1'); const other = { origin: `http://127.0.0.1:${PORT + 1}` };
  const refused = await d.login('owner1', 'made up words of owner1', { headers: other }); assert.deepEqual([refused.answer.status, refused.answer.body.error, refused.cookie], [403, 'bad_origin', undefined]);
  assert.equal((await d.enter({ method: 'POST', url: '/logout', headers: page(cookie, other) })).answer.status, 403);
  assert.equal((await d.pass({ url: '/api/board', headers: { cookie } })).status, 200, 'another page signed the owner out');
  const out = await d.enter({ method: 'POST', url: '/logout', headers: page(cookie) });
  assert.equal(out.answer.status, 200); assert.ok([].concat(out.cookie).some((c) => /^desk_local=;.*Path=\/(;|$)/.test(c) && /Max-Age=0/.test(c)));
  assert.equal((await d.pass({ url: '/api/board', headers: { cookie } })).status, 401);
});

test('p: an agent cannot sign in as a person, and the page learns who looks at it', async (t) => {
  const d = await signInDesk(t, { people: ['owner1', 'viewer1', 'agent1'] });
  assert.equal((await d.login('agent1', 'made up words of agent1')).answer.status, 401);
  assert.deepEqual(d.signIn.viewer('view', 'viewer1'), { name: 'viewer1', kind: 'view', guest: true });
  assert.deepEqual(d.signIn.viewer('admin', 'owner1'), { name: 'owner1', kind: 'admin', guest: false });
});

// The lead's ruling of 25 Dec: the owner is never locked out by a list he also stands in, and no token gets his rights.
test('q: an owner whose name also stands in agents signs in as admin; a token with that name is void', async (t) => {
  const d = await signInDesk(t, { config: signInConfig({ agents: ['agent1', 'owner1'] }), people: ['owner1'] });
  assert.doesNotMatch((await d.enter({ url: '/login' })).answer.html, /No admin passcode|passcode\.mjs/, 'his passcode counts for the note');
  const headers = page(await d.cookieOf('owner1'));
  for (const r of [{ url: '/api/board' }, NEW_TICKET, { method: 'POST', url: '/api/chainflow' }]) assert.deepEqual(await d.pass({ ...r, headers }), { status: 200, code: null, who: 'owner1', kind: 'admin' }, r.url);
  const raw = d.tokens.make('owner1'); const got = await d.pass({ url: '/api/board', headers: bearer(raw) });
  assert.deepEqual([got.status, got.code], [401, 'bad_token']);
});

test('r: the page of a view user hides what changes and what is private; an admin page and a desk without sign-in hide nothing', async () => {
  const { applyViewer } = await import('../public/viewer.js'); const marks = new Map(); const styles = [];
  const doc = { documentElement: { setAttribute: (k, v) => marks.set(k, v), removeAttribute: (k) => marks.delete(k) }, head: { append: (el) => styles.push(el) },
    createElement: () => ({}), getElementById: (id) => styles.find((el) => el.id === id) ?? null };
  for (const viewer of [undefined, null, { name: 'owner1', kind: 'admin', guest: false }]) { applyViewer(viewer, doc); assert.equal(marks.size, 0); }
  applyViewer({ name: 'viewer1', kind: 'view', guest: true }, doc); applyViewer({ name: 'viewer1', kind: 'view', guest: true }, doc);
  assert.equal(marks.get('data-viewer'), 'view'); assert.equal(styles.length, 1, 'one style, however often the board draws');
  const [, list, rule] = /^(.*)\{(.*)\}$/s.exec(styles[0].textContent); assert.match(rule, /display:\s*none/);
  const hides = list.split(',').map((x) => x.trim()); for (const x of ['[data-change]', '[data-private]', '#accBtn', '#docsTab', '#promptTab', '#hoTab']) assert.ok(hides.includes(`[data-viewer="view"] ${x}`), x);
  assert.ok(hides.every((x) => x.startsWith('[data-viewer="view"] ')), 'a rule without the mark would hide it from the owner too');
  applyViewer({ name: 'owner1', kind: 'admin', guest: false }, doc); assert.equal(marks.size, 0, 'the owner signs in after a view user in the same page');
});

test('t: at the public address the refusal of a change that is not from the own page names public.origins (rework 3, 4)', async (t) => {
  const pub = await signInDesk(t, { publicMode: true }); const local = await signInDesk(t);
  const ask = (d) => { try { d.signIn.gate({ kind: 'admin', method: 'POST', path: '/api/tickets', req: fakeReq({ method: 'POST', url: '/api/tickets', headers: { ...ownPageHeaders(), host: 'rewritten.example.test' } }) }); return null; } catch (e) { return e; } };
  const p = ask(pub); assert.equal(p.code, 'bad_origin'); assert.match(p.reason, /public\.origins/);
  const l = ask(local); assert.equal(l.code, 'bad_origin'); assert.doesNotMatch(`${l.reason} ${l.message}`, /public\.origins/, 'the local address has no such list');
});
