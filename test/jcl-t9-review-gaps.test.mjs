// JCL-T9 [sev:high] Dev Desk T-0393 (D17): the gaps of the review. The pill, the real start, two answer lines, the pick writer, a second press, a changed ticket, a closer who is also an agent, the counts.
// Owner words (2026-12-29, verbatim): "add a close path for answered junior issues"
// JCL-T9 s1 the status pill's Done asks and closes nothing on No · s2 closers: ["manager"] stops the real start and validateConfig · s3 the last answer line counts and is shown
// JCL-T9 s4 the last writer of the pick decides "picked automatically" (createdBy when none) · s5 after one No the button works again · s6 the panel moves to another ticket during GET /moves
// JCL-T9 s7 an owner who is also an agent, an unanswered issue with proof and a pull request: today's rule · s8 Done count, Needs you and the Closed blocker go and come back
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from '../src/store.mjs';
import * as configMod from '../src/config.mjs';
import { CONFIG as CRD, all, byClass, drawer, mk, need, panelJs, plain, runPage, tick, walk } from './helpers/crd-fixture.mjs';
import { PAUSE_DIR, at, fresh, json, junior, moved, normal } from './helpers/jcl-kit.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'); const T = 'T-0901';
const AUTO_LINE = (k) => `Close ${k}? Design pick: B, picked automatically, not by the owner. Fix not live.`;
const pillMenu = async (d) => { await d.fire(all(d.el, (n) => n.dataset?.role === 'status')[0], 'click'); return all(d.el, (n) => n.dataset?.role === 'moves')[0]; };

test('JCL-T9 s1 an answered issue in Waiting on you, pick by auto: the pill\'s Done asks; No closes nothing; Yes closes by the door', async () => {
  for (const yes of [false, true]) {
    const s = fresh(); const t = junior(s, {}); s.update(t.key, { fields: { designPick: 'B' } }, 'auto'); at(s, t.key, 'waiting_owner'); const asked = [];
    const answers = { [`GET /api/tickets/${t.key}/moves`]: () => plain(s.movesFor(t.key, 'owner')), [`POST /api/tickets/${t.key}/move`]: (b) => plain(s.move(t.key, b.to, 'owner', b)) };
    const d = drawer({ confirm: (q) => { asked.push(q); return yes; }, answers }); await d.open(plain(s.get(t.key))); await tick(5);
    const done = all(await pillMenu(d), (n) => n.tagName === 'BUTTON' && n.textContent === 'Done')[0]; assert.ok(done, 'the pill offers Done'); await d.fire(done, 'click'); await tick(20);
    assert.deepEqual(asked, [AUTO_LINE(t.key)], 'the pill asks, in the words of the door');
    if (!yes) { assert.equal(s.get(t.key).status, 'waiting_owner'); assert.equal(s.get(t.key).fields.closedBy, undefined); assert.equal(d.calls.filter(([m, p]) => m === 'POST' && /\/move$/.test(p)).length, 0, 'No sends nothing'); }
    else { assert.equal(s.get(t.key).status, 'done'); assert.equal(moved(s, t.key).at(-1).detail.action, 'Close'); }
  }
  // a normal ticket: the pill is as today, no confirm
  const s = fresh(); const n = normal(s, { answer: 'B' }); at(s, n.key, 'waiting_owner', { pr: true }); const asked = [];
  const d = drawer({ confirm: (q) => { asked.push(q); return false; }, answers: { [`POST /api/tickets/${n.key}/move`]: (b) => plain(s.move(n.key, b.to, 'owner', b)) } }); await d.open(plain(s.get(n.key))); await tick(5);
  await d.fire(all(await pillMenu(d), (x) => x.tagName === 'BUTTON' && x.textContent === 'Done')[0], 'click'); await tick(20); assert.deepEqual(asked, []); assert.equal(s.get(n.key).status, 'done');
});

test('JCL-T9 s2 closers: ["manager"] stops the real start and validateConfig', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'jcl-start-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const file = join(dir, 'config.json');
  writeFileSync(file, JSON.stringify({ users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], closers: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} }));
  const env = { PATH: process.env.PATH, HOME: dir, DESK_HOME: join(dir, 'board'), DESK_CONFIG: file, DESK_PORT: '0' };
  const run = spawnSync(process.execPath, ['--no-warnings', join(ROOT, 'src', 'server.mjs')], { env, timeout: 15000, encoding: 'utf8' });
  assert.equal(run.status, 1, `status ${run.status}, signal ${run.signal}: ${run.stderr}`); assert.match(run.stderr, /config key closers must name a person, not an agent: manager/); assert.equal(existsSync(join(dir, 'board')), false, 'stopped before any folder');
  const example = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8')); const base = { ...example, users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'] };
  assert.doesNotThrow(() => configMod.validateConfig(configMod.applyDefaults({ ...base, closers: [] })), 'the same config with no closers is fine');
  assert.throws(() => configMod.validateConfig(configMod.applyDefaults({ ...base, closers: ['manager'] })), /config key closers must name a person, not an agent: manager/);
});

test('JCL-T9 s3 two valid answer lines: the last one counts and is the one shown', () => {
  const s = fresh(); const t = junior(s, {}, { ownerWords: 'The lamp is dim\nOwner answer 12-28: A (first pick)\nOwner answer 12-29: B (second pick)' });
  const w = json(s.movesFor(t.key, 'owner').done); assert.equal(w.by, 'ownerWords'); assert.equal(w.shown, 'Owner answer 12-29: B (second pick)');
});

test('JCL-T9 s4 the last writer of the pick decides; with no writer in the history, the creator', () => {
  const auto = (s, k) => json(s.movesFor(k, 'owner').done).auto;
  const a = fresh(); const k1 = junior(a, {}).key; a.update(k1, { fields: { designPick: 'A' } }, 'owner'); a.update(k1, { fields: { designPick: 'B' } }, 'auto'); assert.equal(auto(a, k1), true, 'owner, then auto');
  const b = fresh(); const k2 = junior(b, {}).key; b.update(k2, { fields: { designPick: 'A' } }, 'auto'); b.update(k2, { fields: { designPick: 'B' } }, 'owner'); assert.equal(auto(b, k2), false, 'auto, then owner');
  const c = fresh(); const k3 = c.createTicket({ version: 'V', category: 'Junior issue', feature: 'F', name: 'Lamp is dim', ownerWords: 'The lamp is dim', prompt: 'Check.', fields: { objective: 'Find why', blocker: 'No access', designPick: 'B' } }, 'auto').key; assert.equal(auto(c, k3), true, 'made by auto, no update row');
  const e = fresh(); const k4 = junior(e, { designPick: 'B' }).key; assert.equal(auto(e, k4), false, 'made by the owner, no update row');
  const f = fresh(); const k5 = junior(f, {}).key; f.update(k5, { fields: { designPick: 'B' } }, 'auto'); f.update(k5, { fields: { note: 'x' } }, 'owner'); assert.equal(auto(f, k5), true, 'a later edit of another field is not a writer of the pick');
});

const ENTRY = { ok: true, door: 'close', by: 'fields.answer', shown: 'B (design review)', auto: false, live: null };
const MOVES_OK = (entry) => ({ inbox: { ok: false, reason: 'Already here', code: 'same' }, done: entry });
const J = (over = {}) => mk({ key: T, category: 'Junior issue', status: 'ready', ...over }, { objective: 'Find why the lamp is dim', blocker: 'No access to the room', answer: 'B (design review)' });

test('JCL-T9 s5 after one No the button works again', async () => {
  const asked = []; const answers = [false, true]; const d = drawer({ confirm: (q) => { asked.push(q); return answers.shift(); }, answers: { [`GET /api/tickets/${T}/moves`]: MOVES_OK(ENTRY) } });
  await d.open(plain(J())); await tick(5); const b = () => all(d.el, (n) => n.dataset?.role === 'door')[0];
  await d.fire(b(), 'click'); await tick(10); assert.equal(asked.length, 1); assert.equal(d.calls.filter(([m, p]) => m === 'POST').length, 0);
  await d.fire(b(), 'click'); await tick(10); assert.equal(asked.length, 2, 'the second press asks again'); assert.equal(d.calls.filter(([m, p]) => m === 'POST' && /\/move$/.test(p)).length, 1);
});

test('JCL-T9 s6 the panel moves to another ticket while GET /moves runs: no confirm that mixes the two', async () => {
  let release; const gate = new Promise((r) => { release = r; }); const asked = [];
  const d = drawer({ confirm: (q) => { asked.push(q); return true; }, answers: { [`GET /api/tickets/${T}/moves`]: async () => { await gate; return MOVES_OK(ENTRY); } } });
  await d.open(plain(J())); await tick(5); d.fire(all(d.el, (n) => n.dataset?.role === 'door')[0], 'click'); await tick(10);
  await d.open(plain(mk({ key: 'T-0902', category: 'Rooms', status: 'review', name: 'Another ticket' }))); await tick(5); release(); await tick(30);
  assert.deepEqual(asked, [], 'no confirm'); assert.equal(d.calls.filter(([m, p]) => m === 'POST' && /\/move$/.test(p)).length, 0);
});

test('JCL-T9 s7 an owner who is also an agent, an unanswered issue with proof and a pull request: exactly today\'s rule', () => {
  const s = fresh(); const j = junior(s, {}); at(s, j.key, 'waiting_owner', { pr: true }); const n = normal(s, {}); at(s, n.key, 'waiting_owner', { pr: true });
  assert.deepEqual(json(s.movesFor(j.key, 'both').done), json(s.movesFor(n.key, 'both').done), 'the same answer as for a normal ticket'); assert.deepEqual(json(s.movesFor(j.key, 'both').done), { ok: true });
  const done = s.move(j.key, 'done', 'both'); assert.equal(done.status, 'done'); assert.equal(done.fields.closedBy, undefined); assert.equal(moved(s, j.key).at(-1).detail.action, undefined, 'no Close word: not the door');
  assert.equal(s.move(n.key, 'done', 'both').status, 'done');
});

test('JCL-T9 s8 a close: Done count up by one, Needs you gone, Closed blocker shown; a reopen brings them back', async (t) => {
  const store = openStore(':memory:', { ...CRD, pauseDir: PAUSE_DIR, closers: [] }); const o = { by: 'agent1', agent: 'agent1', owner: 'owner1' };
  const mkT = (name, status) => { const x = store.createTicket({ version: 'V', category: 'Junior issue', feature: 'F', name, ownerWords: 'The lamp is dim', prompt: 'Check.', fields: { objective: 'Find why', blocker: 'No access to the room', answer: 'B (design review)' } }, 'owner1'); at(store, x.key, status, o); return x.key; };
  const k = mkT('Lamp one', 'review'); mkT('Lamp two', 'ready');
  const p = await runPage(t, store);
  const count = () => { const m = /Tasks done: (\d+) of (\d+)/.exec(p.byId.get('count').textContent); assert.ok(m, p.byId.get('count').textContent); return [Number(m[1]), Number(m[2])]; };
  const { P } = panelJs(); need(P, 'needsOf'); const needs = () => P.needsOf(plain(store.get(k)))?.items?.length ?? 0;
  const text = async () => { const d = drawer({}); await d.open(plain(store.get(k))); await tick(5); return d.el.textContent; };
  // T-0450: a junior's own text is no stop (owner 2027-01-02); the close path of JCL-T9 is as it was
  const [d0, n0] = count(); assert.equal(needs(), 0, 'Needs you before');
  store.move(k, 'done', 'owner1', { door: 'close' }); await p.page.load(); await tick(50); // the move is the door's own (T1, T6 cover the press); the page reads the desk as it does on each beat await tick(150);
  const [d1, n1] = count(); assert.deepEqual([d1, n1], [d0 + 1, n0], 'Done count up by one'); assert.equal(needs(), 0, 'Needs you gone'); assert.ok((await text()).includes('Closed blocker'), 'the blocker reads Closed blocker');
  store.move(k, 'inbox', 'owner1', { door: 'reopen' }); await p.page.load(); await tick(50);
  assert.deepEqual(count(), [d0, n0], 'Done count back'); assert.equal(needs(), 0, 'Needs you back'); assert.ok(!(await text()).includes('Closed blocker')); assert.equal(store.get(k).endedAt ?? null, null);
});
