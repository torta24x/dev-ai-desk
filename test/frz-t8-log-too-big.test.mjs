// FRZ-T8 [sev:high] Dev Desk T-0215: a log too long to read in one piece (over about 512 MB) never costs the others their numbers.
// Owner words: none (a review finding of the builder; his checks, moved here).
// §1 600 MB and 2100 MB: left out, partial 1 in every answer and on the board page and the Sessions view; gone with the log.
// §2 no mark without such a log; one of another repo is not counted, one of an unknown folder is; an unchanged one is read once.
// §3 the Top token use card says it, and is quiet without.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, truncateSync } from 'node:fs';
import { join } from 'node:path';
import { scanActivity } from '../src/activity.mjs';
import { makeDocument } from './fake-dom.mjs';
import { tmpRoot, cleanUp, put, reply, readerModule, deskWith, boardPage, words, nap, until } from './helpers/frz-fixture.mjs';

after(cleanUp);
// ok 5 tokens, a helper of the big session 7; the big log itself is a hole: no disk used.
function tree(mb) {
  const root = tmpRoot(); const now = Date.now(); const one = (id, input) => [reply(id, now, { input, output: 0, write: 0 })];
  put(root, 'p/ok.jsonl', one('1', 5)); put(root, 'p/big/subagents/k.jsonl', one('2', 7)); const big = put(root, 'p/big.jsonl', one('3', 100)); if (mb) truncateSync(big, mb * 1024 * 1024);
  return { root, dir: join(root, 'logs'), big };
}

for (const mb of [600, 2100]) test(`FRZ-T8 §1 a log of ${mb} MB is left out and said so; the rest counts`, async (t) => {
  const { dir, big } = tree(mb); const mod = await readerModule(); assert.ok(mod); const { createClaudeUsage } = await import('../src/claude-usage.mjs');
  const r = mod.createActivityReader({ dir, log: () => {} }); const desk = await deskWith({ activityReader: r }); t.after(async () => { await r.stop(); await desk.close(); });
  await until('a finished scan', () => r.status().scans > 0); const top = r.top();
  assert.deepEqual([r.status().failures, r.activity().summary.total, r.activity().partial, r.status().partial, top.partial], [0, 12, 1, 1, 1]); assert.equal(top.d7.reduce((n, s) => n + s.tokens, 0), 12);
  assert.equal((await createClaudeUsage({ topSource: r.top, fetch: async () => { throw new Error('no network'); } }).watch()).top.partial, 1);
  assert.equal((await desk.get('/api/board')).body.activity.partial, 1); const p = await boardPage(desk); assert.match(p.text('count'), /\| 1 log too big/);
  assert.match(p.page.sessionsView((await desk.get('/api/activity')).body).map(words).join(' '), /\| 1 log too big/);
  rmSync(big); await r.refresh({ now: Date.now() }); assert.equal(r.activity().partial, undefined); assert.equal(r.top().partial, 0);
});

test('FRZ-T8 §2 whose log it is, and that it is read once', () => {
  assert.ok(!('partial' in scanActivity(tree(0).dir))); const { root, dir } = tree(600);
  const t0 = performance.now(); assert.equal(scanActivity(dir, { repos: ['/zz'] }).partial, undefined, 'its helper names another repo'); const first = performance.now() - t0;
  const t1 = performance.now(); assert.equal(scanActivity(dir, { repos: ['/work'] }).partial, 1); assert.ok(performance.now() - t1 < first / 3, 'the second look does not read it again');
  rmSync(join(root, 'logs/p/big'), { recursive: true }); assert.equal(scanActivity(dir, { repos: ['/zz'] }).partial, 1, 'no folder known: it may be ours');
});

test('FRZ-T8 §3 the Top token use card', async () => {
  const { mountSysUsage } = await import('../public/sysusage.js'); const g = () => ({ session: [], ticket: [], repo: [], model: [] });
  const card = async (partial) => { const document = makeDocument(); const [usageRoot, tokensRoot] = [document.createElement('div'), document.createElement('div')];
    const m = mountSysUsage({ document, usageRoot, tokensRoot, api: async () => ({ now: Date.now(), limitPct: 91, accounts: [], top: { reading: false, partial, h5: g(), d7: g() }, macShare: null }), openAgent() {}, openTicket() {}, visible: () => true, schedule: () => () => {} });
    await m.show(); await nap(20); m.hide?.(); return tokensRoot.textContent; };
  assert.match(await card(1), /1 log too big/); assert.match(await card(2), /2 logs too big/); assert.doesNotMatch(await card(0), /too big/);
});
