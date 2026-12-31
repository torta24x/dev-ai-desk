// GHS-T4 [sev:high] Dev Desk T-0406: the switch, the route and the page of the GitHub board sync.
// Owner words: as GHS-T1. GHS-T4 s1 off unless the config says so; a bad value stops the start and names the key, not the value. s2 the clock: one round after the other, never two at once; read before write.
// GHS-T4 s3 the route: owners only, and no path of a sign-in folder in it. s4 the button: the count, what waits for the owner with a way to the ticket, an account that needs a sign-in; hidden while off or for nobody. s5 the ticket panel links its issue.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
const A = await import('../src/gh-sync-start.mjs').catch((e) => ({ missing: e.message })); const P = await import('../public/gh-sync.js').catch((e) => ({ missing: e.message }));
const GOOD = { enabled: true, mode: 'read', board: 'Dev Desk', accounts: [{ login: 'ann' }, { login: 'bob', dir: '~/x/gh-bob' }], repos: ['ann/one'], newAfter: '2026-12-31T00:00:00Z' };
const rest = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };

test('GHS-T4 s1 the config', () => {
  assert.equal(A.missing, undefined); assert.equal(A.ghSyncConfig({}, '/h'), null); assert.equal(A.ghSyncConfig({ githubSync: { ...GOOD, enabled: false } }, '/h'), null); const c = A.ghSyncConfig({ githubSync: GOOD }, '/h'); assert.equal(c.mode, 'read'); assert.equal(c.accounts[1].dir, '/h/x/gh-bob'); assert.equal(c.accounts[0].dir, null); assert.equal(c.pollMs, 60000);
  for (const [k, v] of [['mode', 'hush'], ['accounts', []], ['accounts', [{ login: 'a b' }]], ['repos', ['hush']], ['newAfter', 'hush'], ['pollSeconds', 1], ['perHour', 9999], ['board', '']]) assert.throws(() => A.ghSyncConfig({ githubSync: { ...GOOD, [k]: v } }, '/h'), (e) => e.message.includes(`githubSync.${k}`) && !e.message.includes('hush'), k);
});
test('GHS-T4 s2 the clock', async (t) => { t.mock.timers.enable({ apis: ['setTimeout'] }); let n = 0, free; const stop = A.beat({ round: () => { n++; return new Promise((r) => { free = r; }); } }, 1000); t.mock.timers.tick(1000); await rest(); assert.equal(n, 1); t.mock.timers.tick(5000); await rest(); assert.equal(n, 1, 'the first is not done'); free(); await rest(); t.mock.timers.tick(1000); await rest(); assert.equal(n, 2); stop(); free(); await rest(); t.mock.timers.tick(5000); assert.equal(n, 2); });
test('GHS-T4 s3 the route', () => { const sync = { status: () => ({ mode: 'write', accounts: [], links: {} }) }; assert.deepEqual(A.ghSyncAnswer(null, { isOwner: true }), { off: true }); assert.deepEqual(A.ghSyncAnswer(sync, { isOwner: true }).mode, 'write'); assert.throws(() => A.ghSyncAnswer(sync, { isOwner: false }), (e) => e.code === 'owner_only'); });

const STATE = { mode: 'write', at: 1000, ok: true, why: null, resting: false, accounts: [{ login: 'ann', state: 'ok' }, { login: 'bob', state: 'signed out' }], repos: ['ann/one'], boards: ['https://github.com/users/ann/projects/1'], toCreate: 4, linked: 12, asks: ['T-0007'], lost: [], faults: {}, links: { 'T-0007': { number: 3, url: 'https://github.com/ann/one/issues/3' } } };
test('GHS-T4 s4 the button', async () => {
  assert.equal(P.missing, undefined); const document = makeDocument(), bar = document.createElement('div'); document.body.append(bar); let answer = { off: true }; const opened = [], beats = []; let may = true, asked = 0; const g = P.mountGhSync({ document, bar, mayAsk: () => may, api: async () => { asked++; if (answer instanceof Error) throw answer; return answer; }, openTicket: (k) => opened.push(k), now: () => 61_000, schedule: (f, ms) => beats.push([f, ms]) }); assert.equal(beats[0][1], 60_000, 'the clock of the page asks'); may = false; await beats[0][0](); assert.equal(asked, 0, 'somebody who is no owner is not asked for'); may = true; await beats[0][0](); const btn = bar.querySelector('button'); assert.equal(btn.hidden, true);
  answer = STATE; await g.poll(); assert.equal(btn.hidden, false); assert.match(btn.textContent, /GitHub 12/); assert.match(btn.textContent, /1 waits/); assert.equal(g.of('T-0007').number, 3); assert.equal(g.of('T-0007').ask, true); assert.equal(g.of('T-0001'), null);
  await document.fire(btn, 'click'); const box = bar.querySelector('[data-testid="gh-box"]'); assert.equal(box.hidden, false); assert.match(box.textContent, /bob needs a sign-in/); assert.match(box.textContent, /4 tickets still go out/); const go = [...box.querySelectorAll('button')].find((b) => /T-0007/.test(b.textContent)); await document.fire(go, 'click'); assert.deepEqual(opened, ['T-0007']);
  answer = { ...STATE, at: null, ok: false }; await g.poll(); await document.fire(btn, 'click'); assert.match(box.textContent, /first look is running/);
  answer = new Error('403'); await g.poll(); assert.equal(btn.hidden, false, 'one failed look changes nothing');
});
