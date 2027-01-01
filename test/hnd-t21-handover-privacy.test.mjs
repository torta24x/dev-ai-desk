// HND-T21 [sev:high] Dev Desk T-0247: no answer of the handover routes and no word of the page holds a token, an e-mail, pane text or transcript text.
// Owner words (2026-12-24, verbatim): "build a system to safley and completed move requried context to new account and back"
// HND-T21 s1 the real engine over a made-up box with planted secrets (screen, transcripts, prompts, crontab, a process, an agent name, the accounts): no answer has one of them.
// HND-T21 s2 the same when every read fails with a secret in its message. s3 a fault inside the engine is a plain 500, without its text.
// HND-T21 s4 the page draws the fields it knows, not what else an answer may hold, and keeps nothing in the browser.
// HND-T21 s5 (T-0431 part B) the mark of a renewal, the meta of the account and the log line of a renewal hold no token, refresh part or address.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { refuse, ROUTES } from '../src/handover-contract.mjs';
import { openHandover } from '../src/handover.mjs';
import { fullBox, leaks, PLANTED } from './fixtures/handover/box.mjs';
import { answer, fakeEngine, handoverWorld, PASSED, RUN1 } from './fixtures/handover-desk.mjs';

const P = await import('../public/handover.js').catch((e) => ({ missing: e.message })); const CONFIG = { users: ['owner1', 'guest1'], owners: ['owner1'], agents: [], maxBuilding: 8, similarAt: 0.5, models: {} }; const BODY = { from: 'north', to: 'south', flowAfter: 'advanced' };
async function desk(t, handover) { const server = createDeskServer(openStore(':memory:', CONFIG), { handover }); await new Promise((r) => { server.listen(0, '127.0.0.1', r); }); t.after(() => { server.closeAllConnections(); server.close(); }); return async (method, path, body, who = 'owner1') => { const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers: { 'x-desk-user': who, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, text: await r.text() }; }; }
const live = { verified: true, email: PLANTED.email, masked: PLANTED.email.replace(/^(.).*@/, '$1***@'), plan: 'Max', slot: 'north', checkedAt: '2026-12-24T18:00:00.000Z', problem: null, current: 'north' };
const slots = [{ name: 'north', email: PLANTED.email, plan: 'Max' }, { name: 'south', email: PLANTED.email, plan: 'Max' }]; const MASKED = live.masked;
async function real(t, spoil = () => {}, accounts = { list: () => slots, liveNow: async () => live }) {
  const { b } = await fullBox(); t.after(() => b.end()); spoil(b); const launched = []; const e = openHandover({ file: join(b.top, 'desk.sqlite'), config: b.config, box: b.box, accounts, scan: b.scan, flowWord: () => 'advanced2', env: { HOME: b.home, PATH: '/made/up' }, launchExec: async (...a) => { launched.push(a); return { code: 0, stdout: '', stderr: '' }; } }); t.after(() => e.end()); return { b, e, go: await desk(t, e) };
}
async function answers(go, e) { const first = await go('POST', ROUTES.dryRun, BODY); assert.equal(first.status, 202, first.text); const id = JSON.parse(first.text).id; const running = await go('GET', ROUTES.list); await e.run(id); const again = await go('POST', ROUTES.dryRun, { ...BODY, from: PLANTED.email }); return { first, running, again, list: await go('GET', ROUTES.list), one: await go('GET', `${ROUTES.list}/${id}`), id }; }
const clean = (all) => { for (const [name, r] of Object.entries(all)) if (r.text) { assert.deepEqual(leaks(r.text), [], `the answer "${name}"`); assert.ok(!r.text.includes(MASKED), `${name}: a masked e-mail`); } };

test('HND-T21 s1 the real engine over a box full of planted secrets: no answer has one', async (t) => {
  const { b, e, go } = await real(t); assert.ok(leaks(b.cron).length && leaks(b.panes.map((p) => p.text)).length, 'the secrets are really planted'); const all = await answers(go, e); assert.equal(all.list.status, 200); assert.equal(all.one.status, 200); for (const word of ['alder', 'elm', 'count the pears', 'tunnel']) assert.ok(all.one.text.includes(word), `${word}: the look really happened`); assert.ok(JSON.parse(all.one.text).card.length > 100, 'with its card'); clean(all); assert.deepEqual(b.refused, [], 'and only reads');
});
// The door is a net of its own: whatever an engine of a later pull request hands over.
test('HND-T21 s1 the door lets out the keys of the contract only, and masks a token or an e-mail in any text', async (t) => {
  const v = PASSED(); const GH = `ghp${'_'}MADEUPmadeupMADEUPmadeup0123456789ab`; Object.assign(v, { screen: PLANTED.screen }); Object.assign(v.run, { lastSaid: PLANTED.talk }); Object.assign(v.sessions[0], { paneText: PLANTED.screen, reply: { text: PLANTED.talk } }); v.sessions[0].agents[0].prompt = PLANTED.prompt; v.sessions[0].transcript.tail = PLANTED.talk; v.snapshot.capture = PLANTED.screen; v.checks[0].output = PLANTED.talk; v.steps = [{ seq: 1, phase: 1, session: null, step: 'look', what: 'done', code: null, at: '2026-12-24T17:30:01.000Z', output: PLANTED.talk }];
  v.sessions[1].agents = [{ id: 'a9', description: `use ${PLANTED.token} for ${PLANTED.email}`, running: false }]; v.sessions[1].args = ['--name', GH]; v.checks[1].words = `signed in as ${MASKED}`;
  const e = fakeEngine({ views: [v], card: `the card\n${PLANTED.email} ${PLANTED.token}\n`, choices: { slots: ['north'], live: 'north', flow: null, flows: [], who: PLANTED.email }, begin: () => v.run }); const go = await desk(t, e); const all = { list: await go('GET', ROUTES.list), one: await go('GET', `${ROUTES.list}/${RUN1}`), post: await go('POST', ROUTES.dryRun, BODY) }; assert.deepEqual(Object.values(all).map((r) => r.status), [200, 200, 202]); clean(all); for (const r of Object.values(all)) assert.ok(!r.text.includes(GH)); assert.ok(all.one.text.includes('count the lamps') && all.one.text.includes('the card'), 'the rest is there');
});
test('HND-T21 s1 every key of the contract does go out', async (t) => { const go = await desk(t, fakeEngine()); const want = PASSED(), got = JSON.parse((await go('GET', `${ROUTES.list}/${RUN1}`)).text); const { card, ...view } = got; assert.deepEqual(view, want); assert.ok(card); });
test('HND-T21 s2 a refusal that names an e-mail is masked', async (t) => { const go = await desk(t, fakeEngine({ begin: () => { throw refuse('no_account', { names: [PLANTED.email, PLANTED.token] }); } })); const r = await go('POST', ROUTES.dryRun, BODY); assert.ok(r.status >= 400 && r.status < 500); assert.match(r.text, /no saved account/); clean({ refusal: r }); });
test('HND-T21 s2 reads that fail with a secret in their message', async (t) => {
  const { e, go } = await real(t, (b) => { b.crontabFails = true; b.failCmd = (c) => c === 'git' || c === 'claude'; }, { list: () => slots, liveNow: async () => { throw new Error(`no answer for ${PLANTED.email} with ${PLANTED.token}`); } }); const all = await answers(go, e); assert.ok(all.one.text.includes('alder')); clean(all);
});
test('HND-T21 s2 the whole look fails: the reason goes out, the text of the fault does not', async (t) => { const { e, go } = await real(t, (b) => { b.scan = async () => { throw new Error(`ps said ${PLANTED.token} ${PLANTED.email}`); }; }); const all = await answers(go, e); assert.equal(JSON.parse(all.one.text).run.result, 'FAIL'); clean(all); });

test('HND-T21 s3 a fault inside the engine is a plain 500, without its text', async (t) => {
  const quiet = console.error; console.error = () => {}; t.after(() => { console.error = quiet; }); const e = fakeEngine(); e.view = () => { throw new Error(`cannot read ${PLANTED.token} of ${PLANTED.email}`); }; const go = await desk(t, e); for (const [m, p, b] of [['GET', ROUTES.list], ['GET', `${ROUTES.list}/${RUN1}`], ['POST', ROUTES.dryRun, BODY]]) { const r = await go(m, p, b); assert.equal(r.status, 500); assert.equal(r.text, '{"error":"server_error"}'); }
});

test('HND-T21 s4 the page draws the fields it knows and nothing else of an answer', async (t) => {
  assert.equal(P.missing, undefined, 'public/handover.js exists and loads'); const v = PASSED(); Object.assign(v, { screen: PLANTED.screen }); Object.assign(v.run, { email: PLANTED.email, token: PLANTED.token }); Object.assign(v.sessions[0], { paneText: PLANTED.screen, lastReply: PLANTED.talk }); v.sessions[0].agents[0].prompt = PLANTED.prompt; v.checks[0].output = PLANTED.talk; v.snapshot.capture = PLANTED.screen;
  const w = await handoverWorld(t, P, { list: answer([v]) }); await w.open(); for (const tab of ['sessions', 'checks', 'card', 'history']) { await w.go(tab); const marks = [w.root.textContent]; const down = (n) => { marks.push(n.title, JSON.stringify(n.dataset), n.getAttribute('aria-label') ?? ''); n.kids.forEach(down); }; down(w.root); assert.deepEqual(leaks(marks.join(' ')), [], tab); } await w.go('sessions'); assert.ok(w.text().includes('crane'));
  assert.ok(!/localStorage|sessionStorage|indexedDB|document\.cookie/.test(readFileSync(new URL('../public/handover.js', import.meta.url), 'utf8')), 'nothing is kept in the browser');
});

test('HND-T21 s5 the mark, the meta and the log line of a renewal hold no secret', async (t) => {
  const { renewBox, need, hanging, endProgram } = await import('./helpers/renew-box.mjs'); const e = await renewBox(t); const acc = e.renewer(); await hanging(e, acc); t.after(() => endProgram(e)); const text = [e.rfiles().filter((f) => f.endsWith('.mark')).map((f) => readFileSync(join(e.rdir, f), 'utf8')), readFileSync(e.metaFile('b'), 'utf8')].join('\n'); const logs = [];
  await endProgram(e); const tick = need('openRenewer')({ accounts: acc, cfg: e.cfg(), log: (l) => logs.push(l), notice: (l) => logs.push(l), now: e.now, every: () => ({ unref() {} }) }); await tick.tick();
  for (const re of [/tok-/, /ref-/, /(?<!\*\*\*@)example\.com/]) assert.doesNotMatch(text, re, String(re)); /* a meta holds the masked address, as before */ for (const re of [/tok-/, /ref-/, /example\.com/]) assert.doesNotMatch(logs.join('\n'), re, String(re)); assert.ok(logs.length >= 1 && logs.every((l) => /^renew \S+ [a-z_]+ \d+s$/.test(l) || !/tok-/.test(l)), logs.join('|'));
});
