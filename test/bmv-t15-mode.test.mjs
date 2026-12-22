// BMV-T15 [sev:high] Dev Desk T-0214: off, report and on.
// Owner words (2026-12-22, verbatim): "major ambigity , there are 18 agnt running in activity but in barod there is only 1 task in review , are we failing to add task while wortking /retro"
// BMV-T15 s1 off: nothing is read. s2 report: the list, and not one write. s3 a user that is not known: off, one log line.
// BMV-T15 s6 report lists merges too, from the time the report began. s7 a bad config value: off, one log line that names it.
// BMV-T15 s8 the config file is read again while the desk runs.
// BMV-T15 s4 the example file ships off. s5 GET /api/auto-move is for owners on the local listener.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { rig, load, serve, CONFIG, PROOF } from './fixtures/bmv/desk.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';

const spy = (calls) => (s) => new Proxy(s, { get: (x, k) => (typeof x[k] === 'function' ? (...a) => { calls.push(k); return x[k](...a); } : x[k]) });
const WRITES = ['update', 'move', 'autoNote', 'autofill', 'createTicket', 'claim'];
test('BMV-T15 s1 off: no read and no write', async (t) => {
  const calls = []; let lists = 0; const g = await rig(t, { auto: { mode: 'off' }, wrap: spy(calls), lists: { active: () => { lists++; return []; }, all: () => { lists++; return []; } } }); g.ticket(); const r = g.round(); assert.equal(r.moved, 0); assert.deepEqual(calls, []); assert.equal(lists, 0); assert.equal(g.auto.status().mode, 'off'); assert.deepEqual(g.said, []);
});
async function mixed(t, opts) {
  const g = await rig(t, { merged: [], ...opts }); g.ok = g.ticket(); g.noPrompt = g.ticket({ prompt: null }); g.old = g.ticket({ name: 'Show unit prices', ownerWords: 'show unit prices' }); g.like = g.ticket({ name: 'Show unit prices', ownerWords: 'show unit prices' }, {}); for (const k of [g.ok, g.noPrompt, g.like]) g.agent(`build ${k}`, { branch: `work/${k}` }); g.all = [g.ok, g.noPrompt, g.old, g.like]; return g;
}
test('BMV-T15 s2 report: the planned moves and refusals are listed, nothing is written, the first time is not kept', async (t) => {
  const calls = []; const g = await mixed(t, { auto: { mode: 'report' }, wrap: spy(calls) }); const before = g.all.map((k) => g.get(k)); for (let i = 0; i < 3; i++) g.round(); assert.deepEqual(g.all.map((k) => g.get(k)), before); assert.deepEqual(calls.filter((c) => WRITES.includes(c)), []); assert.equal(g.memory.onAt, undefined);
  const list = g.auto.report(); const row = (k) => JSON.stringify(list.filter((x) => x.key === k)); assert.equal(list.length, 3); assert.match(row(g.ok), /building/); assert.doesNotMatch(row(g.ok), /no_prompt|no_repeat_check|not_assigned/); assert.match(row(g.noPrompt), /no_prompt/); assert.match(row(g.like), /no_repeat_check/); assert.match(row(g.like), new RegExp(g.old)); assert.equal(g.auto.status().mode, 'report');
  g.cfg.autoMove = { ...g.cfg.autoMove, mode: 'on' }; g.auto = g.open(); g.round(); assert.equal(g.status(g.ok), 'building'); assert.equal(g.status(g.noPrompt), 'inbox'); assert.equal(g.status(g.like), 'inbox'); assert.ok(g.auto.status().onAt);
});
for (const [what, config] of [['users', { users: ['pat', 'manager'] }], ['agents', { agents: ['manager'] }]]) test(`BMV-T15 s3 the user auto is not in ${what}: off, one log line, nothing thrown`, async (t) => {
  const g = await rig(t, { config }); const key = g.ticket(); g.agent(`build ${key}`, { branch: 'work/a' }); for (let i = 0; i < 4; i++) g.round(); assert.equal(g.status(key), 'inbox'); assert.equal(g.auto.status().mode, 'off'); assert.equal(g.said.length, 1); assert.match(g.said[0], /auto/); assert.equal(g.get(key).history.length, 1);
});
test('BMV-T15 s4 the example file ships it off, with the keys the plan names', () => { const c = JSON.parse(readFileSync(new URL('../config.example.json', import.meta.url), 'utf8')); assert.deepEqual(c.autoMove, { mode: 'off', user: 'auto', since: null, maxPerRound: 20, budgetMs: 2000, mergeLookMs: 600000, repeatAt: 0.6, skipRepos: [] }); });
test('BMV-T15 s5 GET /api/auto-move: an owner reads it here; others and the public listener do not', async (t) => {
  const g = await mixed(t, { auto: { mode: 'report' }, config: { ...CONFIG, users: [...CONFIG.users, 'casey'] } }); g.round(); const flow = { db: g.db, config: g.cfg, status: () => ({ lastMs: 12 }) }; const passcodes = openPasscodes(join(g.dir, 'p.json')); passcodes.set('pat', 'made up words here');
  const base = await serve(t, createDeskServer(g.store, { flow, autoMove: g.auto })); const pub = await serve(t, createDeskServer(g.store, { flow, autoMove: g.auto, publicMode: true, passcodes })); const get = (user) => fetch(base + '/api/auto-move', { headers: { 'x-desk-user': user } });
  const r = await get('pat'); assert.equal(r.status, 200); const b = await r.json(); assert.equal(b.mode, 'report'); assert.equal(typeof b.last.ms, 'number'); assert.equal(b.report.length, 3); assert.equal((await get('casey')).status, 403); assert.equal((await get('manager')).status, 403);
  const s = await fetch(pub + '/login', { method: 'POST', body: JSON.stringify({ user: 'pat', passcode: 'made up words here' }) }); const cookie = s.headers.get('set-cookie').split(';')[0]; assert.equal((await fetch(pub + '/api/auto-move', { headers: { cookie } })).status, 404);
  const board = await (await fetch(pub + '/api/board', { headers: { cookie } })).json(); assert.ok(board.config.users, 'the config is there'); assert.ok(!('autoMove' in board.config), 'without the autoMove block');
  const none = await serve(t, createDeskServer(g.store)); const n = await fetch(none + '/api/auto-move', { headers: { 'x-desk-user': 'pat' } }); assert.equal(n.status, 200); assert.equal((await n.json()).mode, 'off');
});
test('BMV-T15 s6 report lists a merge, writes nothing, and the time the mode goes on is still its own', async (t) => {
  let clock = Date.now() + 1000; const calls = []; const g = await rig(t, { merged: [], auto: { mode: 'report' }, now: () => clock, wrap: spy(calls) }); const key = g.at('building', {}, PROOF); const branch = g.get(key).branch; g.round(); g.merged.push(g.pr(branch, { mergedAt: clock - 60_000_000 })); g.round(); assert.deepEqual(g.auto.report(), [], 'an old merge');
  const before = g.get(key); clock += 60_000; g.merged.push(g.pr(branch, { number: 8, head: 'b'.repeat(40), mergedAt: clock - 1000 })); g.round(); const list = g.auto.report(); assert.deepEqual(list.map((x) => [x.key, x.kind]), [[key, 'merge']]); assert.deepEqual(g.get(key), before); assert.deepEqual(calls.filter((c) => WRITES.includes(c)), []);
  clock += 60_000; g.cfg.autoMove = { ...g.cfg.autoMove, mode: 'on' }; g.auto = g.open(); g.round(); g.round(); assert.equal(g.status(key), 'building', 'merged before the mode was on'); g.merged.push(g.pr(branch, { number: 9, head: 'c'.repeat(40), mergedAt: clock + 1000 })); g.round(); assert.equal(g.status(key), 'waiting_owner');
});
for (const [key, value] of [['mode', 'ON'], ['mode', true], ['since', 'yesterday'], ['maxPerRound', -1], ['maxPerRound', 'many'], ['budgetMs', 'fast'], ['repeatAt', 6], ['repeatAt', 'high'], ['skipRepos', 'beta']]) test(`BMV-T15 s7 ${key} ${JSON.stringify(value)}: off, one log line that names it`, async (t) => {
  const g = await rig(t, { auto: { [key]: value } }); const k = g.ticket(); g.agent(`build ${k}`, { branch: 'work/a' }); for (let i = 0; i < 3; i++) g.round(); assert.equal(g.status(k), 'inbox'); assert.equal(g.auto.status().mode, 'off'); assert.equal(g.said.length, 1); assert.match(g.said[0], new RegExp(key));
});
test('BMV-T15 s8 mode and skipRepos follow the config file: off to on, a skipped repo, a broken file is off with one line, mended is on', async (t) => {
  const { configReader } = await load(); const g = await rig(t, { auto: { mode: 'off' } }); const file = join(g.dir, 'config.json'); let n = 0; const put = (text) => { writeFileSync(file, typeof text === 'string' ? text : JSON.stringify({ autoMove: text })); utimesSync(file, 1e9 + ++n, 1e9 + n); };
  put({ mode: 'off' }); const [a, b, c] = [g.ticket(), g.ticket(), g.ticket()]; const go = (k, repo) => g.agent(`build ${k}`, { branch: `work/${k}`, repo }); go(a, 'alpha'); g.auto = g.open({ reload: configReader(file, { mode: 'off' }) }); g.round(); assert.equal(g.status(a), 'inbox');
  put({ mode: 'on' }); g.round(); assert.equal(g.status(a), 'building'); put({ mode: 'on', skipRepos: ['beta'] }); go(b, 'beta'); g.round(); assert.equal(g.status(b), 'inbox'); assert.deepEqual(g.said, []);
  put('{ half a fi'); go(c, 'alpha'); for (let i = 0; i < 3; i++) g.round(); assert.equal(g.status(c), 'inbox'); assert.equal(g.auto.status().mode, 'off'); assert.equal(g.said.length, 1); put({ mode: 'on' }); g.round(); assert.deepEqual([g.status(b), g.status(c), g.auto.status().mode], ['building', 'building', 'on']);
});
