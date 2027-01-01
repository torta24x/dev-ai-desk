// BCF-T2 [sev:critical] Dev Desk T-0194: GET /api/board, both listeners, read as raw text: no private config value leaves.
// T-0193 check, no owner words: "/api/board still sends access.emails, loginCommand, usage.envFile to every signed-in person".
// Lead ruling (forks A to E): users stays, one list for owner and guest, repos is not sent, two side finds are own tickets, own branch from main.
// BCF-T2 s1 five callers, no marker of a private place in the raw text. s2 the six keys, the same config for all five.
// BCF-T2 s3 the config is the literal written here. s4 the desk's own config is unchanged after the reads.
// BCF-T2 s5 what stays private still works: sign-in by e-mail, a move with its prompt. s6 a desk with no title and no dual.
// BCF-T2 s7 the rest of the answer is not narrowed (every key of 513d9d3 is there; bases only when the desk has one).
// T-0425 (plan 4b, board-config.mjs): one new key, site: what the machines are called, the zone and the language. It is the same for each caller who is no
// guest; a guest gets the zone only. The other keys are as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';

const SIX = ['dual', 'maxBuilding', 'owners', 'title', 'transitions', 'users'];
const own = ({ site, ...config }) => { assert.ok(site?.timeZone); return config; };
const REST = ['tickets', 'levels', 'statuses', 'moves', 'config', 'activity', 'me', 'prompt', 'chat']; // the keys of the answer on 513d9d3, desk without a base
const PASS = { own1: 'made up owner words', guest1: 'made up guest words' };
const MAIL = 'zz' + `mark-emails-key${'@'}example.com`;
// A desk with one marker of its own in every private place. title and shows hold none: they are sent as they are.
function marked() {
  const marks = {}; const m = (name) => (marks[name] = `zz${'mark-'}${name}`); const dir = (name) => `/zz-made-up/${m(name)}`;
  marks['emails-key'] = MAIL;
  const config = {
    title: 'Made-up Desk', maxBuilding: 8, users: ['own1', 'guest1', 'manager'], owners: ['own1'],
    dual: { focused: 0.8, refreshMs: 12345, animateMs: 250, zzExtra: m('dual-extra') },
    transitions: [
      { from: 'inbox', to: 'ready', shows: 'The prompt is checked.', label: m('row-label'), prompt: `${m('row-prompt')} {prompt}`, zzExtra: m('row-extra') },
      { from: 'building', to: 'paused', shows: 'The agent saves {key} and stops.', label: m('pause-label'), prompt: m('pause-prompt'), zzExtra: { deep: m('pause-extra') } }],
    agents: ['manager', m('agents')], emails: { [MAIL]: 'guest1', [`other${'@'}example.com`]: m('emails-value') },
    access: { enabled: false, teamDomain: m('access-team'), aud: m('access-aud'), emails: { [`${m('access-key')}${'@'}example.com`]: m('access-value') } },
    loginCommand: [m('login-command')], usage: { envFile: dir('usage-envfile') }, inbox: { tokenHashes: { [m('inbox-machine')]: m('inbox-hash') } },
    public: { host: m('public'), port: 1 }, host: m('host'), port: 4780, allowedHosts: [m('allowed-host')], paths: { home: dir('paths-home'), data: dir('paths-data') },
    pauseDir: dir('pause-dir'), activityDir: dir('activity-dir'), chainFlowFile: dir('chain-file'), repos: [dir('repos')],
    flow: { projectsDir: dir('flow') }, ci: { enabled: false, runsDir: dir('ci') }, system: { name: m('system') }, prompt: { enabled: false, targets: { manager: m('prompt-target') } },
    branches: { enabled: false, repos: [{ name: m('branches'), root: dir('branches-root') }] }, chat: { enabled: false, lockDir: dir('chat') }, autoMove: { mode: 'off', user: m('auto-move') },
    docs: { enabled: false, homes: [{ id: 'h', root: dir('docs') }] }, models: { manager: m('models') }, similarAt: 0.5, tagline: m('tagline'), chainFlow: m('chain-flow'), activity: { note: m('activity') },
    zzNew: m('new-key'),
  };
  return { config, marks };
}
// Both listeners over one store, and the five callers of the board.
async function desk(t, config) {
  const store = openStore(':memory:', config); const dir = mkdtempSync(join(tmpdir(), 'desk-bcf-')); const passcodes = openPasscodes(join(dir, 'passcodes.json'));
  for (const [name, code] of Object.entries(PASS)) passcodes.set(name, code);
  const servers = [createDeskServer(store), createDeskServer(store, { publicMode: true, passcodes })];
  for (const s of servers) await new Promise((r) => s.listen(0, '127.0.0.1', r));
  t.after(() => { for (const s of servers) { s.closeAllConnections(); s.close(); } rmSync(dir, { recursive: true, force: true }); });
  // node:http, not fetch: the headers go out as written, and the bytes come back as sent
  const call = (server, method, path, headers = {}, body) => new Promise((ok, no) => {
    const req = request({ host: '127.0.0.1', port: server.address().port, method, path, headers: { host: '127.0.0.1', 'content-type': 'application/json', ...headers } }, (res) => {
      let text = ''; res.setEncoding('utf8'); res.on('data', (c) => { text += c; }); res.on('end', () => ok({ status: res.statusCode, headers: res.headers, text })); });
    req.on('error', no); req.end(body && JSON.stringify(body)); });
  const local = (method, path, who, body, more = {}) => call(servers[0], method, path, { 'x-desk-user': who, ...more }, body);
  const login = (user, passcode) => call(servers[1], 'POST', '/login', {}, { user, passcode });
  const outside = async (who) => { const r = await login(who, PASS[who]); assert.equal(r.status, 200, `${who} signs in`); return call(servers[1], 'GET', '/api/board', { cookie: r.headers['set-cookie'][0].split(';')[0] }); };
  const relay = { 'x-forwarded-for': '198.51.100.7', 'cf-connecting-ip': '198.51.100.7', via: '1.1 made-up' };
  const callers = { 'public owner': () => outside('own1'), 'public guest': () => outside('guest1'), 'local owner': () => local('GET', '/api/board', 'own1'),
    'local agent': () => local('GET', '/api/board', 'manager'), 'local owner through a relay': () => local('GET', '/api/board', 'own1', undefined, relay) };
  const boards = async () => { const out = {}; for (const [name, ask] of Object.entries(callers)) { const r = await ask(); assert.equal(r.status, 200, name); out[name] = { text: r.text, body: JSON.parse(r.text) }; } return out; };
  return { store, local, login, boards };
}

test('BCF-T2 s1 no private config value in the raw answer, for any of the five callers', async (t) => {
  const { config, marks } = marked(); const d = await desk(t, config); const found = [];
  const look = (boards, list, desk) => { for (const [caller, { text }] of Object.entries(boards)) for (const [field, mark] of Object.entries(list)) if (text.includes(mark)) found.push(`${desk}: ${caller} gets ${field}`); };
  assert.ok(Object.keys(marks).length > 30, 'the markers are there');
  look(await d.boards(), marks, 'marked desk');
  const inside = `zz${'mark-'}inside-title`; const odd = await desk(t, { ...config, title: { zz: inside } });
  look(await odd.boards(), { 'an object given as title': inside }, 'odd desk');
  assert.ok(found.length === 0, `private fields leave by /api/board (${found.length}):\n${found.join('\n')}`); // names only, never a value
});

test('BCF-T2 s2 exactly the six keys, and one config for all five callers', async (t) => {
  const boards = Object.entries(await (await desk(t, marked().config)).boards());
  for (const [caller, { body }] of boards) assert.deepEqual(Object.keys(own(body.config)).sort(), SIX, caller);
  for (const [caller, { body }] of boards) assert.deepEqual(own(body.config), own(boards[0][1].body.config), caller);
});

test('BCF-T2 s3 the config of the answer is exactly this', async (t) => {
  for (const [caller, { body }] of Object.entries(await (await desk(t, marked().config)).boards())) assert.deepEqual(own(body.config), {
    title: 'Made-up Desk', maxBuilding: 8, users: ['own1', 'guest1', 'manager'], owners: ['own1'], dual: { focused: 0.8, refreshMs: 12345, animateMs: 250 },
    transitions: [{ from: 'inbox', to: 'ready', shows: 'The prompt is checked.' }, { from: 'building', to: 'paused', shows: 'The agent saves {key} and stops.' }] }, caller);
});

test('BCF-T2 s4 the desk keeps its whole config after the reads', async (t) => {
  const { config, marks } = marked(); const before = structuredClone(config); const d = await desk(t, config);
  await d.boards(); const kept = JSON.stringify(d.store.config);
  for (const [field, mark] of Object.entries(marks)) assert.ok(kept.includes(mark), `the desk lost ${field}`);
  assert.deepEqual(d.store.config, before);
});

test('BCF-T2 s5 after a read, sign-in by e-mail and a move with its prompt still work', async (t) => {
  const { config, marks } = marked(); const d = await desk(t, config); await d.boards();
  const signed = await d.login(MAIL, PASS.guest1); assert.equal(signed.status, 200, 'sign-in by e-mail'); assert.equal(JSON.parse(signed.text).user, 'guest1');
  const made = await d.local('POST', '/api/tickets', 'manager', { version: 'R1', category: 'Desk', feature: 'Board', name: 'Made-up ask', ownerWords: 'made-up words' }); assert.equal(made.status, 201);
  const key = JSON.parse(made.text).key;
  assert.equal((await d.local('PATCH', `/api/tickets/${key}`, 'manager', { prompt: 'Build it.', fields: { repeatCheck: 'clear' } })).status, 200);
  const moved = await d.local('POST', `/api/tickets/${key}/move`, 'manager', { to: 'ready' }); assert.equal(moved.status, 200, 'inbox to ready');
  assert.equal(JSON.parse(moved.text).action.prompt, `${marks['row-prompt']} Build it.`, 'the row still has its prompt inside the desk');
});

test('BCF-T2 s6 a desk with no title and no dual answers without them', async (t) => {
  const { config } = marked(); delete config.title; delete config.dual;
  for (const [caller, { body }] of Object.entries(await (await desk(t, config)).boards())) {
    assert.deepEqual(Object.keys(own(body.config)).sort(), ['maxBuilding', 'owners', 'transitions', 'users'], caller);
    for (const k of REST) assert.ok(k in body, `${caller}: ${k} is missing`);
  }
});

test('BCF-T2 s7 the rest of the answer is as before', async (t) => {
  const { config } = marked();
  for (const [caller, { body }] of Object.entries(await (await desk(t, config)).boards())) { for (const k of REST) assert.ok(k in body, `${caller}: ${k} is missing`); assert.ok(!('bases' in body), `${caller}: no base, no bases`); }
  const based = { ...config, branches: { enabled: false, repos: [{ name: 'made-up', dev: 'trunk-made-up', private: false }] } };
  for (const [caller, { body }] of Object.entries(await (await desk(t, based)).boards())) assert.deepEqual(body.bases, ['trunk-made-up'], caller);
});
