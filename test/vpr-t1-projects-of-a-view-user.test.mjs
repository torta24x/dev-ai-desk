// VPR-T1 [sev:critical] Dev Desk T-0269: which projects a view user sees.
// Owner answers (2027-01-01, on the blocker page): "Open projects only: board, tickets, activity, reports"; "None until I tick them; on my word \"sign-in on\"".
// VPR-T1 s1 nothing is open from the start; a tick opens that project in all its names and nothing else; an untick closes it. s2 kept over a restart with who did it; a broken file opens nothing; a name nobody has, or a value that is no yes or no, is refused and changes nothing.
// VPR-T1 s3 over the wire with the sign-in on: the view user's board is empty, then holds the ticked project only, on both doors; only an owner reads or changes the ticks, from the desk's own page. s4 the box of the Accounts page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { doorsDesk, signInConfig } from './fixtures/signin-doors.mjs';
import { makeDocument } from './fake-dom.mjs';
import { openOf } from '../src/guest-view.mjs';
const V = await import('../src/view-projects.mjs').catch((e) => ({ missing: e.message })), B = await import('../public/view-projects.js').catch((e) => ({ missing: e.message }));
const CONFIG = () => ({ branches: { repos: [{ name: 'AC ERP', dir: '/made/up/AC_ERP' }, { name: 'Lamps', dir: '/made/up/lamp-shop', private: true }] } });
function rig(t, config = CONFIG()) { assert.equal(V.missing, undefined); const dir = mkdtempSync(join(tmpdir(), 'vpr-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const file = join(dir, 'view.json'); return { file, config, make: () => V.openViewProjects({ file, config, repos: () => ['AC_ERP', 'server', 'none', null, 'server'], now: () => 0 }), open: (n) => openOf(config).has(n) }; }

test('VPR-T1 s1 nothing until it is ticked', (t) => {
  const r = rig(t), v = r.make(); assert.deepEqual(v.list().projects, [{ name: 'AC ERP', open: false }, { name: 'Lamps', open: false }, { name: 'server', open: false }]); for (const n of ['AC_ERP', 'AC ERP', 'lamp-shop', 'server', 'none']) assert.equal(r.open(n), false, n);
  v.set('AC ERP', true, 'ann'); assert.deepEqual(['AC_ERP', 'AC ERP', 'Lamps', 'lamp-shop', 'server'].map(r.open), [true, true, false, false, false]); v.set('Lamps', true, 'ann'); assert.equal(r.open('lamp-shop'), true); v.set('AC ERP', false, 'ann'); assert.deepEqual(['AC_ERP', 'AC ERP', 'lamp-shop'].map(r.open), [false, false, true]);
});
test('VPR-T1 s2 kept, and closed when in doubt', (t) => {
  const r = rig(t); r.make().set('server', true, 'ann'); assert.equal(statSync(r.file).mode & 0o777, 0o600); assert.deepEqual(JSON.parse(readFileSync(r.file, 'utf8')).changes, [{ at: '1970-01-01T00:00:00.000Z', who: 'ann', project: 'server', open: true }]); const two = { ...r, config: CONFIG() }; V.openViewProjects({ file: r.file, config: two.config, repos: () => ['server'] }); assert.equal(openOf(two.config).has('server'), true, 'after a restart');
  const v = r.make(); for (const [n, on] of [['nowhere', true], ['server', 'yes'], [undefined, true], ['server', undefined]]) assert.throws(() => v.set(n, on, 'ann'), (e) => e.code === 'bad_value'); assert.equal(r.open('server'), true); writeFileSync(r.file, '{"open": ["ser'); r.make(); assert.equal(r.open('server'), false);
});
test('VPR-T1 s3 over the wire', { timeout: 60000 }, async (t) => {
  const r = rig(t, signInConfig({ branches: { enabled: true, repos: [{ name: 'Lamps', dir: '/made/up/lamp-shop' }] } })); let store = null; const views = V.openViewProjects({ file: r.file, config: r.config, repos: () => ['lamps', 'secret1'] });
  const desk = await doorsDesk(t, { config: r.config, more: { viewProjects: views }, ticket: false }); const token = desk.token('agent1'), owner = { local: await desk.cookieOf('local', 'owner1'), public: await desk.cookieOf('public', 'owner1') }, view = { local: await desk.cookieOf('local', 'viewer1'), public: await desk.cookieOf('public', 'viewer1') };
  for (const [name, repo] of [['A lamp', 'lamps'], ['Omega plan', 'secret1']]) { const c = await desk.call('local', 'POST', '/api/tickets', { cookie: owner.local, body: { name, repo } }); assert.ok(c.status < 300, c.text); }
  const seen = async (d) => (await desk.call(d, 'GET', '/api/board', { cookie: view[d] })).json.tickets.map((x) => x.name); for (const d of ['local', 'public']) assert.deepEqual(await seen(d), [], `${d}: nothing from the start`);
  for (const who of [{ cookie: view.local }, { token }, {}]) for (const method of ['GET', 'POST']) { const x = await desk.call('local', method, '/api/view-projects', { ...who, body: { name: 'Lamps', open: true } }); assert.ok([401, 403].includes(x.status), `${method} ${x.status}`); assert.doesNotMatch(x.text, /Lamps|secret1/); }
  assert.equal((await desk.call('local', 'POST', '/api/view-projects', { cookie: owner.local, body: { name: 'Lamps', open: true }, headers: { origin: 'https://evil.example' } })).status, 403); assert.deepEqual(await seen('local'), []);
  const set = await desk.call('local', 'POST', '/api/view-projects', { cookie: owner.local, body: { name: 'Lamps', open: true } }); assert.equal(set.status, 200, set.text); for (const d of ['local', 'public']) assert.deepEqual(await seen(d), ['A lamp'], d); assert.doesNotMatch((await desk.call('local', 'GET', '/api/board', { cookie: view.local })).text, /Omega|secret1/);
  await desk.call('public', 'POST', '/api/view-projects', { cookie: owner.public, body: { name: 'Lamps', open: false } }); assert.deepEqual(await seen('local'), []);
});
test('VPR-T1 s4 the box', async () => {
  assert.equal(B.missing, undefined); const document = makeDocument(); const el = (tag, p = {}, ...k) => { const n = document.createElement(tag); Object.assign(n, p); n.append(...k); return n; }; const calls = []; let bad = false; const state = { Lamps: false, server: true };
  const api = async (m, p, b) => { calls.push([m, p, b]); if (bad) throw Object.assign(new Error('x'), { reason: 'No such project' }); if (b) state[b.name] = b.open; return { projects: Object.entries(state).map(([name, open]) => ({ name, open })) }; };
  const box = B.viewProjectsBox({ el, api }); document.body.append(box); assert.equal(calls.length, 0, 'nothing is asked before it is opened'); await document.fire(box, 'toggle'); assert.match(box.textContent, /View users see 1 of 2 projects/); let ticks = box.querySelectorAll('input'); assert.deepEqual([...ticks].map((x) => x.checked), [false, true]);
  ticks[0].checked = true; await ticks[0].onchange(); assert.deepEqual(calls.at(-1), ['POST', '/api/view-projects', { name: 'Lamps', open: true }]); assert.match(box.textContent, /2 of 2/); bad = true; ticks = box.querySelectorAll('input'); ticks[1].checked = false; await ticks[1].onchange(); assert.equal(ticks[1].checked, true); assert.match(box.textContent, /Not saved: No such project/);
});
