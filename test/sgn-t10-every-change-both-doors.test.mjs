// SGN-T10 [sev:critical] Dev Desk T-0269, phase 2: every change, both doors, real listeners, the sign-in ON.
// Owner words (25 Dec, verbatim): "when logged in then only then the person is allowed to press the prompt. Also there will be two different kind
// of user. One is a view user who cannot make any change, gather with the admin, the admin can make the changes"
// The change rows come from ROUTES (SGN-T2 holds that list against the code) and are checked against RULES here (C13).
// §1 the list of changes is whole · §2 nobody: 401, with a forged name in the header or the address, a wrong token, a made-up cookie
// §3 a view user: refused, with a forged header and a method header too · §4 an agent: its own rows pass, an owner's row is refused, a token counts on the local door only
// §5 an admin's change from another page (other port, not JSON, no Origin) is refused; through a forward it passes
// §6 an admin reaches the route's own rule: the answer of the owner while the sign-in was off (the kept answers of SGN-T9)
// Not seen by any test (WIRE, planted fault): `who` read from x-desk-user while ON. enter() on the local door and the session on the public door
// both set `who` again before any route, so that line is a second lock: taking it away changes no answer.
// §7 methods and paths that are not routes · §8 the two doors in one browser, and sign-out · §9 nothing above changed a row or a file
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROUTES } from './sgn-t2-routes.mjs';
import { readKept, unpack } from './sgn-t9-kept.mjs';
import { GATE_CODES, PASS, doorsDesk, signInConfig } from './fixtures/signin-doors.mjs';

const { RULES, ruleFor } = await import('../src/signin-roles.mjs');
const CHANGES = ROUTES.filter((r) => r.change && !r.own);
const DOORS = ['local', 'public'];
const here = (r, door) => r.doors === 'both' || r.doors === door;
const said = (r) => `${r.status} ${r.json?.error ?? r.text.slice(0, 60)}`;
// One line for each answer that is not as it must be; the test fails with all of them.
const none = (wrong, what) => assert.equal(wrong.length, 0, `${what}: ${wrong.length} wrong\n${wrong.slice(0, 12).join('\n')}`);

test('SGN-T10 §1 the list of changes is whole: each change rule has a call here, and each call here is a change by its rule', () => {
  assert.ok(CHANGES.length >= 29, `only ${CHANGES.length} change rows`);
  for (const r of CHANGES) { const rule = ruleFor(r.method, r.path); assert.ok(rule, `no rule: ${r.method} ${r.path}`); assert.equal(rule.change, true, `${r.method} ${r.path} is no change by its rule`); }
  for (const rule of RULES.filter((x) => x.change && !x.own)) assert.ok(CHANGES.some((r) => r.method === rule.method && rule.path.test(r.path)), `no call for the change rule ${rule.id}`);
  for (const rule of RULES.filter((x) => x.method !== 'GET')) assert.equal(rule.change, true, `${rule.id}: a rule that is not a GET is a change`);
});

test('SGN-T10 §2 to §9 each change on each door: nobody, a view user, an agent, an admin', { timeout: 240000 }, async (t) => {
  // Changed 26 Dec (T-0256, lead ruling, shown to the owner with S1): a view user gets tickets of open projects only, and T-1 of this desk had no project: it has an open one now.
  const desk = await doorsDesk(t, { config: signInConfig({ branches: { repos: [{ name: 'open1', private: false }] } }) }); desk.store.update('T-1', { repo: 'open1' }, 'owner1'); const token = desk.token('agent1'); const kept = unpack(readKept().desk);
  const admin = {}, view = {}; for (const d of DOORS) { admin[d] = await desk.cookieOf(d, 'owner1'); view[d] = await desk.cookieOf(d, 'viewer1'); }
  const before = desk.state(); let calls = 0;
  const ask = (door, r, o, path = r.path) => { calls++; return desk.call(door, r.method, path, o); };

  await t.test('§2 nobody gets 401 and nothing else', async () => {
    const wrong = [];
    for (const door of DOORS) for (const r of CHANGES) {
      const tries = [['no name', {}, r.path], ['forged header', { headers: { 'x-desk-user': 'owner1' } }, r.path], ['?user=', {}, `${r.path}?user=owner1`],
        ['made-up cookie', { cookie: `desk_local=${'a'.repeat(64)}; desk_session=${'b'.repeat(64)}` }, r.path], ['not from the page', { own: false, headers: { 'x-desk-user': 'owner1' } }, r.path]];
      for (const [name, o, path] of tries) { const g = await ask(door, r, o, path); if (g.status !== 401 || g.json?.error !== 'not_signed_in') wrong.push(`${door} ${name} ${r.method} ${path}: ${said(g)}`); }
      // A token that nobody made: on the local door it is a wrong token, on the public door a token is not read at all.
      const g = await ask(door, r, { token: `dsk_${'z'.repeat(43)}`, headers: { 'x-desk-user': 'agent1' } });
      if (g.status !== 401 || g.json?.error !== (door === 'local' ? 'bad_token' : 'not_signed_in')) wrong.push(`${door} wrong token ${r.method} ${r.path}: ${said(g)}`);
    }
    none(wrong, 'nobody');
  });

  await t.test('§3 a view user is refused each change: 403 view_only, or 404 where that door has no such route', async () => {
    const wrong = [];
    for (const door of DOORS) for (const r of CHANGES) for (const [name, headers] of [['plain', {}], ['forged header', { 'x-desk-user': 'owner1', 'x-http-method-override': 'GET', 'x-forwarded-user': 'owner1' }]]) {
      const g = await ask(door, r, { cookie: view[door], headers }, name === 'plain' ? r.path : `${r.path}?user=owner1`);
      const want = here(r, door) ? [403, 'view_only'] : [404, 'not_found'];
      if (g.status !== want[0] || g.json?.error !== want[1]) wrong.push(`${door} view, ${name} ${r.method} ${r.path}: ${said(g)}, want ${want.join(' ')}`);
    }
    none(wrong, 'view');
  });

  await t.test('§4 an agent: an owner\'s change is refused (403 agent_scope), also with an owner\'s name in the header; on the public door a token is nobody', async () => {
    const wrong = [];
    for (const r of CHANGES.filter((x) => !x.kinds.includes('agent') && !x.loose)) for (const headers of [{}, { 'x-desk-user': 'owner1' }]) {
      const g = await ask('local', r, { token, own: false, headers });
      if (g.status !== 403 || g.json?.error !== 'agent_scope') wrong.push(`local agent ${r.method} ${r.path}: ${said(g)}`);
    }
    for (const r of CHANGES) { const g = await ask('public', r, { token, own: false }); if (g.status !== 401 || g.json?.error !== 'not_signed_in') wrong.push(`public token ${r.method} ${r.path}: ${said(g)}`); }
    // A token that came through a tunnel or a proxy of this machine is no token.
    for (const relay of ['x-forwarded-for', 'cf-connecting-ip', 'via', 'forwarded']) { const g = await ask('local', CHANGES[0], { token, own: false, headers: { [relay]: '192.0.2.7' } }); if (g.status !== 401 || g.json?.error !== 'bad_token') wrong.push(`local relayed token (${relay}): ${said(g)}`); }
    // A good token together with an admin's cookie: the token decides (D6), so an owner's change stays refused.
    const g = await ask('local', CHANGES.find((x) => x.path === '/api/chainflow'), { token, cookie: admin.local });
    if (g.status !== 403 || g.json?.error !== 'agent_scope') wrong.push(`token + admin cookie POST /api/chainflow: ${said(g)}`);
    none(wrong, 'agent');
  });

  await t.test('§5 an admin\'s change that does not come from the desk\'s own page is refused: 403 bad_origin', async () => {
    const wrong = [];
    for (const door of DOORS) for (const r of CHANGES.filter((x) => x.method !== 'GET')) { // a read is not asked for its page (C3)
      const port = desk.port[door];
      const tries = [['page on another port', { headers: { origin: `http://127.0.0.1:${port + 1}` } }], ['page of another site', { headers: { origin: 'http://elsewhere.example.test' } }],
        ['a form (text/plain)', { headers: { 'content-type': 'text/plain' } }], ['a form (urlencoded)', { headers: { 'content-type': 'application/x-www-form-urlencoded' } }],
        ['no Origin', { own: false, headers: { 'content-type': 'application/json' } }], ['cross-site fetch mark', { headers: { 'sec-fetch-site': 'cross-site' } }], ['Origin null', { headers: { origin: 'null' } }]];
      for (const [name, o] of tries) {
        const g = await ask(door, r, { cookie: admin[door], ...o });
        // The local listener refuses a page of another host by its own older rule, before the sign-in: bad_host. Either way no route is reached.
        const want = here(r, door) ? (door === 'local' && ['page of another site', 'Origin null'].includes(name) ? ['bad_host', 'bad_origin'] : ['bad_origin']) : ['not_found', 'bad_host'];
        if (![403, 404].includes(g.status) || !want.includes(g.json?.error)) wrong.push(`${door} admin, ${name} ${r.method} ${r.path}: ${said(g)}`);
      }
    }
    none(wrong, 'admin from another page');
  });

  await t.test('§9 nothing so far changed a row of the store, a window size, a prompt, a typed key or a sign-in file', () => {
    assert.ok(calls > 900, `only ${calls} calls`);
    assert.equal(desk.state(), before);
  });

  await t.test('§6 an admin from the own page reaches the route\'s own rule: the answer the owner got while the sign-in was off', async () => {
    const wrong = [];
    for (const door of DOORS) for (const r of CHANGES) {
      const g = await ask(door, r, { cookie: admin[door], headers: { 'x-desk-user': 'agent1' } }); const was = kept[`${door} owner ${r.method} ${r.path}`];
      assert.ok(was, `no kept answer: ${door} owner ${r.method} ${r.path}`);
      if (!here(r, door)) { if (g.status !== 404) wrong.push(`${door} admin ${r.method} ${r.path}: ${said(g)}, want 404: this door has no such route`); continue; }
      if (GATE_CODES.includes(g.json?.error) && g.json.error !== was.body?.error) wrong.push(`${door} admin ${r.method} ${r.path}: stopped by the sign-in: ${said(g)}`);
      else if (g.status !== was.status || (g.json?.error ?? null) !== (was.body?.error ?? null)) wrong.push(`${door} admin ${r.method} ${r.path}: ${said(g)}, while off the owner got ${was.status} ${was.body?.error ?? ''}`);
    }
    none(wrong, 'admin');
    // The presses of the handover keep their own passcode: without it, bad_passcode on the local door and no such route on the public one.
    for (const path of ['/api/handover/start', ...CHANGES.filter((r) => /\/(continue|back)$/.test(r.path)).map((r) => r.path)]) {
      const l = await desk.call('local', 'POST', path, { cookie: admin.local }), p = await desk.call('public', 'POST', path, { cookie: admin.public });
      assert.deepEqual([l.status, l.json?.error, p.status], [401, 'bad_passcode', 404], path);
    }
    // Through an SSH forward the page has another port in its address: Host and Origin agree, so the owner is not locked out (C2).
    const f = await desk.call('local', 'PATCH', '/api/tickets/T-1', { cookie: admin.local, at: 14780 });
    assert.equal(f.status, kept['local owner PATCH /api/tickets/T-1'].status, said(f));
  });

  await t.test('§4 an agent with its token passes on its own rows, from no page at all', async () => {
    const wrong = [];
    for (const r of CHANGES.filter((x) => x.kinds.includes('agent') && here(x, 'local'))) {
      const g = await ask('local', r, { token, own: false, headers: { 'x-desk-user': 'owner1' } }); const was = kept[`local agent ${r.method} ${r.path}`];
      if (GATE_CODES.includes(g.json?.error) || g.status === 401) wrong.push(`local agent ${r.method} ${r.path}: stopped by the sign-in: ${said(g)}`);
      else if (!r.loose && (g.status !== was.status || (g.json?.error ?? null) !== (was.body?.error ?? null))) wrong.push(`local agent ${r.method} ${r.path}: ${said(g)}, while off the agent got ${was.status} ${was.body?.error ?? ''}`);
    }
    none(wrong, 'agent on its own rows');
    // The name is the token's, never the header's: a ticket made with an owner's name in the header is from the agent.
    const made = await desk.call('local', 'POST', '/api/tickets', { token, own: false, headers: { 'x-desk-user': 'owner1' }, body: { name: 'made by the agent' } });
    assert.equal(made.status, 201, said(made)); assert.equal(made.json.receivedFrom, 'agent1');
  });

  await t.test('§7 a method or a path that is no route: never an act, 403 no_rule for a made-up change', async () => {
    const wrong = []; const was = desk.state();
    const paths = ['/api/tickets', '//api/tickets', '/api/tickets/', '/API/tickets', '/api%2Ftickets', '/api/tickets/T-1%2Fmove', '/api/./tickets', '/api/../api/tickets', '/api/tickets/T-1/move/', '/api/tickets/T-1/MOVE', '/api/zz', '/api/chat/send/', '/api/prompts/P-1111/reply/'];
    for (const door of DOORS) for (const path of paths) for (const method of ['POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS'])
      for (const [who, o] of [['nobody', { headers: { 'x-desk-user': 'owner1' } }], ['view', { cookie: view[door] }]]) {
        if (who === 'view' && method === 'POST' && path === '/api/tickets') continue; // the one real route of the list: §3 holds it
        const g = await desk.call(door, method, path, { ...o, body: { name: 'zz', to: 'ready' } });
        if (g.status < 300) wrong.push(`${door} ${who} ${method} ${path}: ${said(g)}`);
        if (who === 'nobody' && ![401, 302].includes(g.status)) wrong.push(`${door} nobody ${method} ${path}: ${said(g)}, want 401 (or the way to /login)`);
      }
    // HEAD on each change path, and a header that names another method: no act.
    for (const door of DOORS) for (const r of CHANGES) for (const o of [{ headers: { 'x-desk-user': 'owner1' } }, { cookie: view[door] }]) await desk.call(door, 'HEAD', r.path, o);
    for (const door of DOORS) for (const [who, cookie] of [['view', view[door]], ['admin', admin[door]]]) for (const h of ['x-http-method-override', 'x-method-override', 'x-http-method']) {
      const g = await desk.call(door, 'GET', '/api/tickets/T-1', { cookie, headers: { [h]: 'PATCH' }, body: { name: 'renamed' } }); if (g.status !== 200) wrong.push(`${door} ${who} GET with ${h}: ${said(g)}`);
    }
    none(wrong, 'tricks');
    assert.equal(desk.state(), was, 'a trick changed something');
    const bare = desk.store.createTicket({ name: 'no project' }, 'owner1').key; // §7, the same ruling: a ticket with no project is not there for a view user
    for (const door of DOORS) { const v = await desk.call(door, 'GET', `/api/tickets/${bare}`, { cookie: view[door] }), a = await desk.call(door, 'GET', `/api/tickets/${bare}`, { cookie: admin[door] }); assert.deepEqual([v.status, v.json?.error, a.status], [404, 'not_found', 200], `${door} ticket without a project`); }
    // A change that no rule knows is refused for every kind, the admin too (M4); nobody still gets 401.
    for (const door of DOORS) for (const [who, o, code] of [['admin', { cookie: admin[door] }, 'no_rule'], ['view', { cookie: view[door] }, 'no_rule'], ['nobody', {}, 'not_signed_in']]) for (const [method, path] of [['POST', '/api/zz'], ['PUT', '/api/tickets/T-1'], ['DELETE', '/api/tickets/T-1'], ['POST', '/api/tickets/T-1/delete']]) {
      const g = await desk.call(door, method, path, o); assert.deepEqual([g.status, g.json?.error], [code === 'no_rule' ? 403 : 401, code], `${door} ${who} ${method} ${path}`);
    }
    const g = await desk.call('local', 'POST', '/api/zz', { token, own: false }); assert.deepEqual([g.status, g.json?.error], [403, 'no_rule'], 'agent, made-up change');
  });

  await t.test('§8 one browser, both doors: each door knows its own cookie only, and a sign-out ends one door', async () => {
    const jar = `${admin.local}; ${admin.public}`; // a browser sends every cookie of the host to every port
    assert.match(admin.local, /^desk_local=/); assert.match(admin.public, /^desk_session=/);
    for (const d of DOORS) assert.equal((await desk.call(d, 'GET', '/api/board', { cookie: jar })).status, 200, `${d}, both cookies`);
    // The session of one door under the name of the other, and as it is at the other door: nobody.
    const value = (c) => c.split('=')[1];
    for (const [d, c] of [['public', admin.local], ['public', `desk_session=${value(admin.local)}`], ['local', admin.public], ['local', `desk_local=${value(admin.public)}`]])
      assert.deepEqual([(await desk.call(d, 'GET', '/api/board', { cookie: c })).status, (await desk.call(d, 'POST', '/api/tickets', { cookie: c, body: { name: 'zz' } })).status], [401, 401], `${d} ${c.split('=')[0]}`);
    // A sign-in at one door does not touch the cookie of the other.
    const again = await desk.login('local', 'owner1', undefined, { cookie: jar });
    assert.equal(again.status, 200); assert.ok(again.cookies.every((c) => !c.startsWith('desk_session')), again.cookies.join(' | '));
    // Two Set-Cookie lines at a sign-in: the name cleared for the old path /api, then the session for / (a shadow cookie cannot stay).
    for (const d of DOORS) for (const typed of ['owner1', 'owner1@example.test', ' Owner1@Example.Test ', 'OWNER1']) {
      const r = await desk.login(d, typed, PASS('owner1')); const name = d === 'local' ? 'desk_local' : 'desk_session';
      assert.deepEqual([r.status, r.json?.user, r.cookies.length], [200, 'owner1', 2], `${d} ${typed}: ${said(r)}`);
      assert.match(r.cookies[0], new RegExp(`^${name}=; .*Path=/api; .*Max-Age=0`)); assert.match(r.cookies[1], new RegExp(`^${name}=[0-9a-f]{64}; .*Path=/; .*Max-Age=${d === 'local' ? 604800 : 43200}`));
    }
    assert.ok(again.cookies.every((c) => /HttpOnly/.test(c) && /SameSite=Strict/.test(c)), again.cookies.join(' | '));
    assert.equal((await desk.call('public', 'GET', '/api/board', { cookie: jar })).status, 200);
    // Sign-out at the local door from another page: refused, the session lives.
    const cross = await desk.call('local', 'POST', '/logout', { cookie: jar, headers: { origin: `http://127.0.0.1:${desk.port.local + 1}` } });
    assert.deepEqual([cross.status, cross.json?.error], [403, 'bad_origin']); assert.equal((await desk.call('local', 'GET', '/api/board', { cookie: jar })).status, 200);
    // Sign-out at the local door: that session ends at once, also for a copy of the cookie; the public one lives.
    const out = await desk.call('local', 'POST', '/logout', { cookie: jar });
    assert.equal(out.status, 200); assert.ok(out.cookies.length === 2 && out.cookies.every((c) => /^desk_local=;/.test(c) && /Max-Age=0/.test(c)), out.cookies.join(' | '));
    assert.equal((await desk.call('local', 'GET', '/api/board', { cookie: jar })).status, 401, 'the local session is over');
    assert.equal((await desk.call('local', 'GET', '/', { cookie: jar })).headers.location, '/login');
    assert.equal((await desk.call('public', 'GET', '/api/board', { cookie: jar })).status, 200, 'the public session lives');
    assert.equal((await desk.call('local', 'GET', '/api/board', { cookie: view.local })).status, 200, 'another person stays signed in');
    const pub = await desk.call('public', 'POST', '/logout', { cookie: jar });
    assert.equal(pub.status, 200); assert.ok(pub.cookies.every((c) => /^desk_session=;/.test(c) && /Max-Age=0/.test(c)), pub.cookies.join(' | '));
    assert.equal((await desk.call('public', 'GET', '/api/board', { cookie: jar })).status, 401);
    // The file holds the sign-out: a new desk on the same folder (a deploy) does not bring the session back.
    desk.close(); const next = await doorsDesk(t, { dir: desk.dir });
    assert.equal((await next.call('local', 'GET', '/api/board', { cookie: admin.local })).status, 401); assert.equal((await next.call('public', 'GET', '/api/board', { cookie: admin.public })).status, 401);
    assert.equal((await next.call('local', 'GET', '/api/board', { cookie: view.local })).status, 200);
  });
});
