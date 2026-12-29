// NAV-T3 [sev:critical] Dev Desk T-0326: a shared link opened by somebody who is not signed in lands on its place after the sign-in, and on nothing else.
// Owner words (2026-12-29, verbatim): "So what is happening is going back and forth, sharing link becomes slightly more difficult."
// Both doors, nobody signed in. NAV-T3 s1 a listed address goes to the sign-in page with the way back. s2 all else goes to exactly /login.
// NAV-T3 s3 the right passcode answers the way back, and the page opens there. s4 a bad way back is the board. s5 a wrong passcode says nothing of it.
// NAV-T3 s6 the sign-in page itself: it hands the way back on, goes where the answer says, and leaves this address for nothing.
// Mutants: the answer holds next as it was sent (s4); a way back for unknown paths (s2); the guard of the sign-in page without the backslash (s6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { doorsDesk, PASS, sessionOf } from './fixtures/signin-doors.mjs';
import { BR, loadAddress, settle } from './helpers/nav-kit.mjs';

const DOORS = ['local', 'public'];
const signIn = (d, door, next, passcode = PASS('owner1')) => d.call(door, 'POST', '/login', { body: { user: 'owner1', passcode, ...(next === undefined ? {} : { next }) } });

test('NAV-T3 s1 a listed address, opened cold, goes to the sign-in page with its way back', async (t) => {
  const d = await doorsDesk(t); for (const door of DOORS) for (const [p, next] of [['/board/T-0304', '%2Fboard%2FT-0304'], ['/activity?ticket=T-7', '%2Factivity%3Fticket%3DT-7'], [`/branches/${BR}`, `%2Fbranches%2F${BR}`], ['/ci/run1/job2', '%2Fci%2Frun1%2Fjob2'], ['/accounts', '%2Faccounts']]) {
    const r = await d.call(door, 'GET', p); assert.equal(r.status, 302, `${door} ${p}`); assert.equal(r.headers.location, `/login?next=${next}`, `${door} ${p}`); assert.ok(!r.text.includes('<header>')); }
});
test('NAV-T3 s2 the board, a page file, an unknown or odd address and a change go to exactly /login', async (t) => {
  await loadAddress(); const d = await doorsDesk(t); for (const door of DOORS) { for (const p of ['/', '/index.html', '/filters.js', '/address.js', '/nope', '/board/', '//x/board', '/\\x/board', '/x/../board', '/./board', '/%62oard', '/prompts', '/threads', '/?next=/board', '/src/server.mjs']) { const r = await d.call(door, 'GET', p); assert.deepEqual([r.status, r.headers.location], [302, '/login'], `${door} ${p}`); }
    const r = await d.call(door, 'POST', '/board', {}); assert.deepEqual([r.status, r.headers.location], [302, '/login'], `${door} POST`); const a = await d.call(door, 'GET', '/api/board'); assert.deepEqual([a.status, a.headers.location], [401, undefined], 'an API call is not sent anywhere');
    const page = await d.call(door, 'GET', '/login?next=%2Fboard%2FT-0304'); assert.equal(page.status, 200); assert.ok(page.text.includes('id="f"') && !page.text.includes('T-0304'), 'the sign-in page, with nothing of the address in it'); }
});
test('NAV-T3 s3 the right passcode answers the way back, and that address opens with the new session', async (t) => {
  await loadAddress(); const d = await doorsDesk(t); for (const door of DOORS) for (const next of ['/board/T-0304', '/activity?ticket=T-7', `/branches/${BR}`, '/docs/flows']) {
    const r = await signIn(d, door, next); assert.equal(r.status, 200); assert.deepEqual(r.json, { user: 'owner1', next }, door); const page = await d.call(door, 'GET', next, { cookie: sessionOf(r) }); assert.equal(page.status, 200); assert.ok(page.text.includes('id="cards"')); }
});
test('NAV-T3 s4 a way back that is not on the list is the board', async (t) => {
  await loadAddress(); const d = await doorsDesk(t); const bad = ['//host', '/\\host', 'https://host/board', 'javascript:alert(1)', '\t//host', '/board\n', '#x', '/api/board', '/', '/login', '/logout', '%2F%2Fhost', '%252F%252Fhost', '/%5Chost', '/board/T-1#x', '/board/T-1?ticket=T-2', '/nope', `/deploy/${'a'.repeat(400)}`, 7, null, true, ['/board'], { a: '/board' }];
  for (const door of DOORS) for (const b of bad) { const r = await signIn(d, door, b); assert.equal(r.status, 200, JSON.stringify(b)); assert.equal(r.json.next, '/', `${door} ${JSON.stringify(b)} came back as ${JSON.stringify(r.json.next)}`); }
  for (const door of DOORS) { const r = await signIn(d, door, undefined); assert.equal(r.status, 200); assert.equal(r.json.next ?? '/', '/', 'nothing asked for: nothing but the board'); }
});
test('NAV-T3 s5 a wrong passcode answers as before, with no way back', async (t) => {
  await loadAddress(); const d = await doorsDesk(t); for (const door of DOORS) { const r = await signIn(d, door, '/board/T-0304', 'made up, not right'); assert.equal(r.status, 401); assert.ok(!('next' in r.json) && !r.text.includes('T-0304'), r.text); assert.equal(sessionOf(r), ''); }
});

// The script of the sign-in page in a browser of a few lines: the address, one answer of the desk, where it goes.
async function press({ search = '', hash = '', answer, ok = true }) {
  const html = readFileSync(new URL('../public/login.html', import.meta.url), 'utf8'); const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1]; const nodes = new Map(); const sent = [], went = [];
  const node = (id) => ({ id, value: id === 'u' ? 'owner1' : 'made up', classList: { add() {}, remove() {} }, focus() {}, select() {}, textContent: '' }); const location = { protocol: 'http:', hostname: '127.0.0.1', pathname: '/login', search, hash, get href() { return `http://127.0.0.1/login${search}${hash}`; }, set href(v) { went.push(v); }, assign: (v) => went.push(v), replace: (v) => went.push(v) };
  const page = { document: { getElementById: (id) => nodes.get(id) ?? nodes.set(id, node(id)).get(id) }, location, URLSearchParams, console, fetch: async (path, o) => { sent.push(JSON.parse(o.body)); return { ok, status: ok ? 200 : 401, json: async () => answer }; } }; page.window = page; vm.createContext(page); vm.runInContext(script, page);
  await nodes.get('f').onsubmit({ preventDefault() {} }); await settle(3); return { sent, went, error: nodes.get('e')?.textContent };
}
test('NAV-T3 s6 the sign-in page hands the way back on, goes where the desk says, and never to another address', async () => {
  await loadAddress(); const a = await press({ search: '?next=%2Fboard%2FT-0304', answer: { user: 'owner1', next: '/board/T-0304' } }); assert.equal(a.sent[0].next, '/board/T-0304'); assert.deepEqual(a.went, ['/board/T-0304']); assert.equal((await press({ answer: { user: 'owner1', next: '/' } })).sent[0].next ?? null, null);
  for (const next of ['//host', '/\\host', '/\\/host', '\\\\host', 'https://host', 'javascript:alert(1)', 'board', '', '/', undefined, null, 7, ['/board']]) assert.deepEqual((await press({ search: '?next=%2F%2Fhost', answer: { user: 'owner1', next } })).went, ['/'], JSON.stringify(next));
  assert.deepEqual((await press({ hash: '#ci/run1/job2', answer: { user: 'owner1', next: '/' } })).went, ['/#ci/run1/job2'], 'an old # link comes through the sign-in'); assert.deepEqual((await press({ hash: '#ci/run1', answer: { user: 'owner1', next: '/board/T-7' } })).went, ['/board/T-7']);
  const no = await press({ search: '?next=%2Fboard', ok: false, answer: { error: 'bad_login', message: 'wrong name or passcode', next: '/board' } }); assert.deepEqual(no.went, []); assert.equal(no.error, 'wrong name or passcode');
});
