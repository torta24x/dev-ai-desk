// SGN-T9 [sev:critical] Dev Desk T-0269, phase 2: off is today.
// Owner words (25 Dec, verbatim): "the public one, and the private one both need to have a login detail"
// Law of the lead: OFF (the setting absent) = today's bytes and behaviour.
// The kept answers (test/fixtures/sgn-t9-kept-off.json) were recorded on the code before the wiring; test/sgn-t9-kept.mjs asks the same calls again.
// §1 the kept file is whole · §2 key absent, {}, false, "true", 1, and true with DESK_SIGNIN=off: no sign-in parts, the kept answers, call for call
// §3 off makes no sign-in file and sets no cookie on the local door; /api/health and the local /login are not there
// §5 the start says once whether the sign-in is on, and warns of a key or a DESK_SIGNIN that does not mean what it seems (rework 3, 5)
// §4 a real start (node src/server.mjs): the kept answers; with the key true and DESK_SIGNIN=off the same, and one loud line
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { signInParts } from '../src/signin.mjs';
import { CALLERS, callList, readKept, recordDesk, recordStart, unpack } from './sgn-t9-kept.mjs';

const kept = readKept();
const OFF = [['the key is absent', undefined, {}], ['signIn is {}', {}, {}], ['enabled is false', { enabled: false }, {}], ['enabled is the text "true"', { enabled: 'true' }, {}],
  ['enabled is 1', { enabled: 1 }, {}], ['signIn is true, not an object', true, {}], ['enabled is true and DESK_SIGNIN=off', { enabled: true }, { DESK_SIGNIN: 'off' }]];
// Changed 26 Dec (T-0256, lead ruling, shown to the owner with S1): T-0256 went live with the sign-in off as well: a signed-in person on the public
// address who is no owner (viewer1) is a guest. These calls of his are meant to differ from the kept file, which is not recorded again. A call that no longer
// differs is stale and turns red. Nobody else has an entry: not the owner, not the agent, not the local door, not the real start.
const NO_PROJECT = 'the ticket has no project, so it is hidden: 404 as a key that is not there', LOCAL_ONLY = 'no such route for a guest: it is stopped at the door, before the route says so in more words';
const GUEST_CHANGED = new Map([
  ...['GET /api/board', 'GET /api/board?user=owner1'].map((c) => [`public person ${c}`, 'tickets of open projects only, no sums']),
  ['public owner + forged header GET /api/board', "the cookie is viewer1's and only the header says owner1: he is the guest, as above"],
  ...['GET /api/tickets/T-1', 'GET /api/tickets/T-1/moves', 'PATCH /api/tickets/T-1', 'POST /api/tickets/T-1/move', 'POST /api/tickets/T-1/claim', 'POST /api/tickets/T-1/autofill'].map((c) => [`public person ${c}`, NO_PROJECT]),
  ['public person GET /api/tickets/T-999', 'the same words as a hidden ticket, so the key is not told back'], ['public person GET /api/activity', 'no open project has sessions: not known, which is not 0'],
  ['public person GET /api/flow', 'the sums are of open projects; tokens are not told'], ['public person GET /api/pipeline', 'the graph without commands, folders and links'],
  ['public person POST /api/system/refresh', 'refresh refused: it writes a stamp and tells a machine name'], ['public person POST /api/usage/refresh', 'refresh refused: it reads the customer database'],
  ...callList().filter(([method, path]) => method === 'POST' && path.startsWith('/api/handover/')).map(([method, path]) => [`public person ${method} ${path}`, LOCAL_ONLY]),
]);
// Each call that differs, the first three in full.
function same(got, want, what) {
  const keys = [...new Set([...Object.keys(want), ...Object.keys(got)])];
  const off = keys.filter((k) => JSON.stringify(got[k]) !== JSON.stringify(want[k]));
  assert.equal(off.length, 0, `${what}: ${off.length} of ${keys.length} answers are not the kept ones.\n${off.slice(0, 3).map((k) => `${k}\n  kept ${JSON.stringify(want[k])?.slice(0, 400)}\n  now  ${JSON.stringify(got[k])?.slice(0, 400)}`).join('\n')}`);
}

test('SGN-T9 §1 the kept answers are there, whole, and of the code before the wiring', () => {
  assert.ok(kept, 'test/fixtures/sgn-t9-kept-off.json is missing: it is recorded once, before the wiring (test/sgn-t9-record.mjs)');
  assert.match(kept.base, /^[0-9a-f]{40}$/); assert.deepEqual(kept.srcChanged, []);
  const desk = unpack(kept.desk), start = unpack(kept.start);
  for (const door of ['local', 'public']) for (const who of CALLERS) for (const [method, path] of callList()) assert.ok(desk[`${door} ${who} ${method} ${path}`]?.status, `no kept answer of: ${door} ${who} ${method} ${path}`);
  assert.ok(Object.keys(desk).length >= 900 && Object.keys(start).length >= 40, 'the kept list is short');
  // What "today" is, said once in words, so a kept file that was recorded on the wrong code is seen.
  assert.deepEqual([desk['local owner GET /api/board'].status, desk['local nobody GET /api/board'].body.error, desk['public nobody GET /api/board'].body.error, desk['public nobody GET /'].headers.location],
    [200, 'unknown_user', 'not_signed_in', '/login']);
  assert.equal(desk['local owner GET /api/board'].body.viewer, undefined); assert.equal(desk['local owner GET /api/board'].body.me, null);
  assert.equal(desk['public nobody GET /login'].body, '<file login.html>');
});

test('SGN-T9 §2 only the guest of the public address has calls that may differ: no owner, no agent, no local door, no real start', () => {
  assert.equal(GUEST_CHANGED.size, 24); const forged = 'public owner + forged header GET /api/board'; // named so in the kept file; recordDesk sends the cookie of viewer1
  assert.deepEqual([...GUEST_CHANGED.keys()].filter((k) => k !== forged && !k.startsWith('public person ')), []); for (const [k, why] of GUEST_CHANGED) assert.ok(why.length > 20, k);
  assert.deepEqual([...GUEST_CHANGED.keys()].filter((k) => k in unpack(kept.start)), [], 'an entry for the real start');
});

for (const [name, signIn, env] of OFF) test(`SGN-T9 §2 ${name}: no sign-in parts, and every answer is the kept one`, { timeout: 120000 }, async () => {
  const got = await recordDesk({ signIn, env });
  const now = { ...got.answers }, was = unpack(kept.desk); // the calls of a guest that are meant to differ, taken out of both sides
  const stale = [...GUEST_CHANGED.keys()].filter((k) => !was[k] || !now[k] || JSON.stringify(now[k]) === JSON.stringify(was[k])); assert.deepEqual(stale, [], `in GUEST_CHANGED, but the answer is the kept one: take it off the list (${name})`);
  for (const k of GUEST_CHANGED.keys()) { delete now[k]; delete was[k]; }
  assert.equal(got.parts, null, 'signInParts must answer null: the sign-in is on only for enabled exactly true');
  same(now, was, name);
  // §3
  assert.deepEqual(got.answers['the files of the data folder'], ['desk.sqlite', 'layout.sqlite', 'passcodes.json'], 'off writes no sessions.json and no agent-tokens.json');
  const cookies = Object.entries(got.answers).filter(([k, a]) => k.startsWith('local ') && a?.headers?.['set-cookie']);
  assert.deepEqual(cookies.map(([k]) => k), [], 'the local door sets no cookie while off');
  assert.deepEqual(['local owner GET /api/health', 'local nobody GET /api/health', 'public owner GET /api/health', 'local owner GET /login', 'local sign-in owner'].map((k) => got.answers[k].status), [404, 403, 404, 404, 404]);
  assert.deepEqual(got.logs.filter((l) => /OFF by DESK_SIGNIN/.test(l)).length, signIn?.enabled === true ? 1 : 0, 'the loud line, only when the key is true and the environment switches it off');
});

// 12-29 (T-0390, owner: "use more of Sonnet and Haiku, especially for testing"): at L1 and L2 the test writer is Sonnet and the runner Haiku. The kept file is
// not recorded again: these 4 cells of one answer are the only ones that may differ, and they held the models of before.
const keptStart = () => { const was = structuredClone(unpack(kept.start)); const m = was['local owner1 GET /api/chainflow'].body.models;
  for (const level of ['advanced', 'advanced2']) { assert.deepEqual([m[level].test, m[level].run], ['opus', 'sonnet'], `${level}: the kept models`); Object.assign(m[level], { test: 'sonnet', run: 'haiku' }); } return was; };
test('SGN-T9 §4 a real start without the key answers as before the wiring', { timeout: 120000 }, async () => {
  const got = await recordStart();
  same(got.answers, keptStart(), 'start, key absent');
  assert.deepEqual(got.lines, kept.start.lines); assert.deepEqual(got.files, kept.start.files);
  assert.doesNotMatch(got.out, /sign-in/i, 'a desk without the key says nothing of the sign-in');
});

test('SGN-T9 §4 a real start with the key true and DESK_SIGNIN=off: the same answers, and it says so loudly', { timeout: 120000 }, async () => {
  const got = await recordStart({ signIn: { enabled: true }, env: { DESK_SIGNIN: 'off' } });
  same(got.answers, keptStart(), 'start, DESK_SIGNIN=off');
  assert.deepEqual(got.files, kept.start.files, 'no sessions.json, no agent-tokens.json');
  assert.deepEqual(got.lines.filter((l) => !/sign-in/i.test(l)), kept.start.lines);
  assert.equal(got.out.split('\n').filter((l) => /sign-in is OFF by DESK_SIGNIN/.test(l)).length, 1, got.out);
});

// §5
const BASE = { users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'] };
const said = (t, more, env = {}) => { const dir = mkdtempSync(join(tmpdir(), 'sgn-t9w-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const logs = [];
  const parts = signInParts({ ...BASE, ...more }, { dataDir: dir, passcodes: null, env, log: (l) => logs.push(l) }); return { on: parts !== null, logs, files: readdirSync(dir) }; };
test('SGN-T9 §5 no key and no DESK_SIGNIN: not one new line', (t) => { assert.deepEqual(said(t, {}), { on: false, logs: [], files: [] }); assert.deepEqual(said(t, {}, { DESK_SIGNIN: 'off' }).logs, []); });
test('SGN-T9 §5 a plain true or false: one line, no warning', (t) => {
  assert.deepEqual(said(t, { signIn: { enabled: true } }), { on: true, logs: ['sign-in: on'], files: [] });
  assert.deepEqual(said(t, { signIn: { enabled: false } }), { on: false, logs: ['sign-in: off'], files: [] });
  assert.deepEqual(said(t, { signIn: { enabled: true } }, { DESK_SIGNIN: 'off' }).logs, ['sign-in: off', 'sign-in is OFF by DESK_SIGNIN']);
});
test('SGN-T9 §5 a key that is there but is no plain true or false: off, and a warning that names it', (t) => {
  for (const [more, names] of [[{ signIn: { enabled: 'true' } }, /signIn\.enabled/], [{ signIn: { enabled: 1 } }, /signIn\.enabled/], [{ signIn: true }, /signIn\.enabled/], [{ signIn: {} }, /signIn\.enabled/],
    [{ signIn: { Enabled: true } }, /signIn\.enabled/], [{ signin: { enabled: true } }, /"signin".*signIn/], [{ SIGNIN: { enabled: true } }, /"SIGNIN".*signIn/]]) {
    const got = said(t, more); assert.equal(got.on, false, JSON.stringify(more)); assert.equal(got.logs[0], 'sign-in: off'); assert.equal(got.logs.length, 2, got.logs.join(' | ')); assert.match(got.logs[1], /^WARNING: /); assert.match(got.logs[1], names);
  }
  const both = said(t, { signin: { enabled: false }, signIn: { enabled: true } }); assert.equal(both.on, true); assert.equal(both.logs[0], 'sign-in: on'); assert.match(both.logs[1], /"signin"/);
});
test('SGN-T9 §5 DESK_SIGNIN with any word but off switches nothing, and the start says so', (t) => {
  for (const word of ['OFF', '0', 'false', 'on', '']) {
    const on = said(t, { signIn: { enabled: true } }, { DESK_SIGNIN: word }); assert.equal(on.on, true, word); assert.equal(on.logs[0], 'sign-in: on'); assert.match(on.logs[1], /^WARNING: DESK_SIGNIN/);
    const off = said(t, {}, { DESK_SIGNIN: word }); assert.equal(off.on, false); assert.equal(off.logs[0], 'sign-in: off'); assert.match(off.logs[1], /^WARNING: DESK_SIGNIN/);
  }
  assert.ok(!said(t, { signIn: { enabled: true } }, { DESK_SIGNIN: 'made up secret word' }).logs.join(' ').includes('made up secret'), 'the value is not printed');
});
