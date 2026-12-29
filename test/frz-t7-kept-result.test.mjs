// FRZ-T7 [sev:high] Dev Desk T-0215: the last result is kept on disk and shown as old until the first scan ends (option 1b).
// Owner words: none (a session finding; the lead put option 1b in this slice).
// §1 the file: mode 0600 also over an open one, no half file, sums only: no log text, no reply id; none without a path.
// §2 after a restart the desk shows it at once with its own time; the first scan replaces it.
// §3 the pages say "from hh:mm" while it is shown, and not after.
// §4 a broken file, a file of another folder, repo list or version is ignored: "reading", then replaced by a good one.
// §5 a file that cannot be written never stops the numbers.
// Re-pin 12-29 (T-0324, plan-r2.md "Off the tile: ... tokens"): the board tile no longer shows tokens; they stand in the ticket drawer under Work as "Tokens spent" (380 before, 1380 after), so s3 reads them there. The point stays: the old number with "from when", then the real number without it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeDocument } from './fake-dom.mjs';
import { tmpRoot, cleanUp, smallTree, SMALL, GATE, SECRET_TEXT, gate, ungate, put, reply, readerModule, deskWith, boardPage, words, nap, until, drawerTokens } from './helpers/frz-fixture.mjs';

process.env.TZ = 'UTC';
after(cleanUp);
const OLD = Date.now() - 25 * 60_000; const HHMM = new Date(OLD).toISOString().slice(11, 16);
const make = async (o) => { const m = await readerModule(); assert.ok(m, 'src/activity-reader.mjs is there'); return m.createActivityReader({ workerFile: GATE, log: () => {}, ...o }); };

// A folder with a kept file of a scan 25 minutes ago; then one more reply of 1000 tokens was written.
async function kept(o = {}) {
  const root = tmpRoot(); smallTree(root, Date.now()); mkdirSync(join(root, 'data')); const keptFile = join(root, 'data', 'last.json'); const dir = join(root, 'logs');
  const r = await make({ dir, keptFile, ...o }); await r.ready(); await r.refresh({ now: OLD }); await r.stop();
  put(root, '-work-alpha/s1/subagents/agent-a2.jsonl', [reply('m40', Date.now(), { input: 1000, output: 0, write: 0 })]);
  return { root, dir, keptFile };
}

test('FRZ-T7 §1 the kept file: 0600, whole, sums only', async (t) => {
  const { root, dir, keptFile } = await kept(); const text = readFileSync(keptFile, 'utf8'); const j = JSON.parse(text);
  assert.equal(statSync(keptFile).mode & 0o777, 0o600); assert.deepEqual(readdirSync(join(root, 'data')), ['last.json'], 'nothing left beside it');
  assert.equal(j.dir, dir); assert.equal(j.now, OLD); assert.equal(j.activity.summary.total, SMALL.total);
  for (const s of [SECRET_TEXT, '"m1"', '"m3"', 'agent-a1', '"content"', '"replies"']) assert.ok(!text.includes(s), `no ${s} in the file`);
  // over a file others could read, and over a link left at the aside name
  chmodSync(keptFile, 0o644); const other = join(root, 'other'); writeFileSync(other, 'mine'); symlinkSync(other, `${keptFile}.tmp`);
  const r = await make({ dir, keptFile }); t.after(r.stop); await r.ready();
  assert.equal(statSync(keptFile).mode & 0o777, 0o600); assert.equal(JSON.parse(readFileSync(keptFile, 'utf8')).activity.summary.total, SMALL.total + 1000);
  assert.equal(readFileSync(other, 'utf8'), 'mine', 'the link was not written through');
});
test('FRZ-T7 §1 no path, no file', async (t) => {
  const root = tmpRoot(); smallTree(root, Date.now()); const r = await make({ dir: join(root, 'logs') }); t.after(r.stop); await r.ready();
  assert.deepEqual(readdirSync(root).sort(), ['answers', 'logs', 'starts']);
});

async function restarted(t, k) {
  gate(k.root, 'hold'); const reader = await make({ dir: k.dir, keptFile: k.keptFile }); const desk = await deskWith({ activityReader: reader }, { tickets: [{ name: 'zz', branch: 'feature/zz-1' }] });
  t.after(async () => { await reader.stop(); await desk.close(); }); return { reader, desk, release: async () => { ungate(k.root, 'hold'); await reader.ready(); } };
}
test('FRZ-T7 §2 after a restart: the old numbers at once, marked with their time; then the new ones', async (t) => {
  const { reader, desk, release } = await restarted(t, await kept()); const { createClaudeUsage } = await import('../src/claude-usage.mjs');
  const u = createClaudeUsage({ topSource: reader.top, topStatus: reader.status, fetch: async () => { throw new Error('no network'); } });
  const b = (await desk.get('/api/board')).body; const a = (await desk.get('/api/activity')).body; const v = (await u.watch()).top; // its windows end at OLD: of s1 only m1 (160) was written by then
  assert.equal(reader.status().scans, 0, 'all three answered before the first scan ended');
  assert.deepEqual([b.activity.stale, b.activity.at, b.activity.reading ?? false, b.activity.total, b.tickets[0].tokensSpent], [true, OLD, false, SMALL.total, SMALL.s1]);
  assert.deepEqual([a.stale, a.at, a.reading ?? false, a.summary.total], [true, OLD, false, SMALL.total]); assert.deepEqual([v.stale, v.at, v.reading, v.d7.repo[0].tokens], [true, OLD, false, 160]);
  await release(); const b2 = (await desk.get('/api/board')).body; const a2 = (await desk.get('/api/activity')).body; const v2 = (await u.watch()).top;
  assert.deepEqual([b2.activity.stale ?? false, b2.activity.total, b2.tickets[0].tokensSpent], [false, SMALL.total + 1000, SMALL.s1 + 1000]);
  assert.deepEqual([a2.stale ?? false, a2.summary.total], [false, SMALL.total + 1000]); assert.deepEqual([v2.stale, v2.d7.repo[0].tokens], [false, SMALL.s1 + 1000]);
});

test('FRZ-T7 §3 the pages say from when the old numbers are', async (t) => {
  const { reader, desk, release } = await restarted(t, await kept()); const p = await boardPage(desk); const { mountSysUsage } = await import('../public/sysusage.js');
  const view = async () => p.page.sessionsView((await desk.get('/api/activity')).body).map(words).join(' ');
  const card = async () => { const document = makeDocument(); const [usageRoot, tokensRoot] = [document.createElement('div'), document.createElement('div')]; const { createClaudeUsage } = await import('../src/claude-usage.mjs');
    const u = createClaudeUsage({ topSource: reader.top, topStatus: reader.status, fetch: async () => { throw new Error('no network'); } }); await u.watch();
    const m = mountSysUsage({ document, usageRoot, tokensRoot, api: async () => u.view(), openAgent: () => {}, openTicket: () => {}, visible: () => true, schedule: () => () => {} }); await m.show(); await nap(20); m.hide?.(); return tokensRoot.textContent; };
  const from = new RegExp(`from .*${HHMM}`); // the day stands before the hour when it was another day
  assert.match(p.text('count') + p.text('figure'), from); const d1 = await drawerTokens(p, desk); assert.match(d1.text, /Tokens spent\s*380\b/, 'the old number, read in the drawer'); assert.match(await view(), from); assert.match(await card(), from);
  await release(); await p.load();
  assert.doesNotMatch(p.text('count') + p.text('figure'), /from/); const d2 = await drawerTokens(p, desk); assert.match(d2.text, /Tokens spent\s*1380\b/, 'the new number, read in the drawer'); assert.doesNotMatch(await view(), /from/); assert.doesNotMatch(await card(), /from/);
});

const edit = (fn) => (f) => { const j = JSON.parse(readFileSync(f, 'utf8')); fn(j); writeFileSync(f, JSON.stringify(j)); };
const BAD = { empty: (f) => writeFileSync(f, ''), 'cut in half': (f) => { const s = readFileSync(f, 'utf8'); writeFileSync(f, s.slice(0, s.length / 2)); }, 'not an object': (f) => writeFileSync(f, 'null'),
  'another version': edit((j) => { j.v = 999; }), 'no version': edit((j) => { delete j.v; }), 'another folder': edit((j) => { j.dir = '/zz-other'; }), 'another repo list': edit((j) => { j.repos = ['/work/alpha']; }),
  'no summary': edit((j) => { delete j.activity.summary; }), 'no sessions list': edit((j) => { j.activity.sessions = {}; }), 'no top list': edit((j) => { delete j.top; }), 'no time': edit((j) => { j.now = 'x'; }) };
for (const [name, spoil] of Object.entries(BAD)) test(`FRZ-T7 §4 a kept file with ${name} is not shown, and a good one follows`, async (t) => {
  const k = await kept(); spoil(k.keptFile); const { reader, desk, release } = await restarted(t, k);
  assert.equal(reader.activity(), null); assert.equal(reader.top(), null); assert.deepEqual([reader.status().reading, reader.status().stale], [true, false]);
  assert.equal((await desk.get('/api/board')).body.activity.reading, true); await release();
  assert.equal(reader.activity().summary.total, SMALL.total + 1000); assert.equal(JSON.parse(readFileSync(k.keptFile, 'utf8')).activity.summary.total, SMALL.total + 1000);
});
test('FRZ-T7 §4 a board with a repo list never shows the kept sessions of all repos', async (t) => {
  const k = await kept(); gate(k.root, 'hold'); const r = await make({ dir: k.dir, keptFile: k.keptFile, repos: ['/work/beta'] }); t.after(r.stop); assert.equal(r.activity(), null);
  ungate(k.root, 'hold'); await r.ready(); assert.deepEqual(r.activity().sessions.map((s) => s.id), ['s2']);
});

test('FRZ-T7 §5 a folder that is not there: the numbers come, no crash', async (t) => {
  const root = tmpRoot(); smallTree(root, Date.now()); const keptFile = join(root, 'no-such-folder', 'last.json'); const lines = []; const r = await make({ dir: join(root, 'logs'), keptFile, log: (l) => lines.push(l) }); t.after(r.stop);
  await until('the numbers', () => r.status().scans > 0, 8000); assert.equal(r.activity().summary.total, SMALL.total); assert.deepEqual([r.status().stale, r.status().failures, lines, existsSync(keptFile)], [false, 0, ['activity result not kept: ENOENT'], false]);
});
