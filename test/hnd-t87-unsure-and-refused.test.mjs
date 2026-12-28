// HND-T87 [sev:critical] Dev Desk T-0247: the five findings of the third final (rework6), and the words for the passcode.
// Lead's rulings (2026-12-25 17:35): "a Claude under the pane of the record = unsure: look only, never a start line." "abort and back out put From back when the live sign-in is
// unusable (empty, cut, missing) OR refused by Anthropic (401) while the From slot holds another token that is accepted. Refused both, or not reachable = nothing changed, said
// plainly with the step to take. Through the same save, lock and history as every switch. Never when the live one belongs to a third account that works."
// HND-T87 s1 a Claude lives in the window of the record with another conversation: unsure, only the look, no start line
// HND-T87 s2 the live sign-in is refused, the saved one of From is accepted: nothing is changed (first ruling withdrawn 18:15), the words say that it can pass
// HND-T87 s10 an empty live file is not written while a Claude runs. s11 nor when a sign-in was written into it in between. s12 no switch goes over a refusal
// HND-T87 s3 refused both: nothing is changed, and the step is said. s4 no answer about the live one: nothing is changed, though the saved one works. s5 a third account that works is left alone
// HND-T87 s6 the readable name of a before-desk slot also behind "under" and "still". s7 after close only sessions that are down are called ended
// HND-T87 s8 the note of an unsure session names resume-by-hand.sh of the run's folder. s9 no passcode set: the words that work
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nowOf, stepLines } from '../public/handover-now.js';
import { handoverRoute } from '../src/handover-api.mjs';
import { HOUR, cred, makeWorld, THREE, TWO } from './fixtures/handover/world-box.mjs';
import { accountsModule } from './fixtures/handover/world-engine.mjs';
import { said } from './fixtures/handover/world-person.mjs';
import { told, waits } from './fixtures/handover/world-checks.mjs';

const FAST = { sessions: TWO, config: { pollSec: 20, idleQuietSec: 40, markerMin: 2, strayWaitMin: 1, packetMin: 2, pauseDeliverMin: 2, idleWaitMin: 3,
  tmuxStart: '/home/made-up/desk-boot/start.sh', keeperStart: '/home/made-up/tmux-keeper/keep.sh' } }, opts = { timeout: 200_000 }, OLD = 'tok-amber-0';
const slotsOf = (w) => readdirSync(w.slots).filter((f) => f.endsWith('.json')).sort(), kept = (w) => slotsOf(w).map((f) => w.tokenIn(join(w.slots, f)));
// The live file holds an old sign-in of From that Anthropic refuses; the slot of From holds the one that works.
const oldLive = (w) => { writeFileSync(w.live, readFileSync(w.live, 'utf8').replaceAll(w.liveToken(), OLD)); w.dead.add(OLD); };
const begin = async (t, go, more = {}) => { const w = await makeWorld(t, { ...FAST, ...more }); if (go === 'abort') w.mute.add('elm pause'); await w.start(); return w; };

test('HND-T87 s1 a Claude in its window has another conversation: look only', opts, async (t) => {
  const w = await begin(t, 'abort', { sessions: THREE }), e = w.sessions.get('elm'), f = join(w.b.sessionsDir, `${e.main.pid}.json`), j = JSON.parse(readFileSync(f, 'utf8'));
  j.sessionId = '99999999-0000-4000-8000-000000000000'; writeFileSync(f, JSON.stringify(j)); // as after /clear
  const v = await w.abort(); assert.equal(v.run.state, 'ABORTED', told(v)); const x = v.options.notBack.find((y) => y.name === 'elm'); assert.ok(x, `elm is named: ${JSON.stringify(v.options.notBack)}`);
  assert.equal(x.unsure, true, JSON.stringify(x)); assert.ok(x.lines.length && x.lines.every((l) => /^ps /.test(l)), `only the look: ${x.lines.join(' | ')}`);
  const shown = [nowOf(v).what, nowOf(v).you, ...(stepLines(v)?.lines ?? []), readFileSync(join(v.run.dir, 'CARD.txt'), 'utf8').split('NOT OPEN AT THE END')[1] ?? ''].join('\n');
  assert.doesNotMatch(shown, /tmux attach -t =elm|claude --resume 00000003/, 'no line that goes into the box of a running Claude'); assert.match(nowOf(v).what, /not proven open: elm/); assert.deepEqual(w.faults(), []);
});

// Ruling of 25 Dec 18:15 (the first one is withdrawn): "a refused live sign-in is NEVER replaced by the tool. Put back only when the live file is empty, cut or
// missing, and only while no Claude runs, with the live bytes looked at once more right before the write." "The word nobody_live only when From's slot is refused too."
for (const go of ['abort', 'backOut']) test(`HND-T87 s2 ${go}, the live sign-in is refused, the saved one works: nothing is changed`, opts, async (t) => {
  const w = await begin(t, go); w.machineStop(); w.keeperUp(); oldLive(w); const before = readFileSync(w.live, 'utf8'), slots = slotsOf(w), saved = kept(w); const v = await w[go]();
  assert.equal(readFileSync(w.live, 'utf8'), before, 'the live file is not touched'); assert.deepEqual(slotsOf(w), slots, 'no slot is added'); assert.deepEqual(kept(w), saved, 'no slot is changed'); assert.deepEqual(w.lost(), []); assert.deepEqual(w.faults(), []);
  assert.ok(!v.checks.some((c) => ['from_put_back', 'nobody_live'].includes(c.code)), told(v)); const c = v.checks.find((x) => x.code === 'live_refused'); assert.ok(c, told(v));
  assert.match(c.words, /Anthropic refuses the live sign-in of amber/); assert.match(c.fix, /passing trouble/); assert.match(c.fix, /look again in a minute/); assert.match(c.fix, /type claude in a shell and sign in as amber/);
  if (go === 'abort') { assert.equal(v.run.state, 'ABORTED', told(v)); const n = nowOf(v); assert.match(n.what, /Anthropic refuses the live sign-in\./); assert.ok(!/(?:still|under) amber|put back|No working account/.test(n.what), n.what); assert.match(n.you, /sign in as amber/); assert.equal(n.level, 'bad'); }
  else waits(v); // as HND-T83 s1: its sessions say 401, the step names the sign-in by hand and "as live"
});

for (const go of ['abort', 'backOut']) test(`HND-T87 s3 ${go}, Anthropic refuses the live and the saved sign-in`, opts, async (t) => {
  const w = await begin(t, go); w.machineStop(); w.keeperUp(); w.dead.add(w.liveToken()); delete w.newest.amber; const before = readFileSync(w.live, 'utf8'), slots = slotsOf(w); const v = await w[go]();
  assert.equal(readFileSync(w.live, 'utf8'), before, 'the live file is not touched'); assert.deepEqual(slotsOf(w), slots, 'no slot is added'); assert.deepEqual(w.faults(), []);
  assert.ok(said(v).some((x) => /claude \/login/.test(x)), `the step is said: ${said(v).join(' | ')}`); if (v.run.closedAt) assert.ok(!/(?:still|under) amber/.test(nowOf(v).what), nowOf(v).what); // an open run says what it is doing, not who is live
  if (go === 'abort') { assert.equal(v.run.state, 'ABORTED', told(v)); assert.match(nowOf(v).what, /No working account is live\./); assert.ok(v.checks.some((c) => c.code === 'nobody_live' && /refuse/.test(c.words)), told(v)); assert.ok(!v.checks.some((c) => c.code === 'live_refused'), told(v)); }
  else { waits(v); assert.ok(v.actions.includes('continue_as_live'), `the way on is offered: ${told(v)}`); } // as HND-T83 s1: the owner signs in, then "as live"
});

test('HND-T87 s4 abort, Anthropic cannot be reached: nothing is changed', opts, async (t) => {
  const w = await begin(t, 'abort'); w.machineStop(); w.keeperUp(); oldLive(w); const before = readFileSync(w.live, 'utf8'), slots = slotsOf(w);
  Object.defineProperty(w, 'down', { get: () => w.asked.at(-1) === OLD }); const tried = () => w.asked.filter((x) => x === w.newest.amber).length, n = tried(); const v = await w.abort(); assert.ok(w.asked.includes(OLD)); assert.equal(tried(), n, 'the saved one is not even tried'); // no answer for the live one only: the saved one would be accepted
  assert.equal(readFileSync(w.live, 'utf8'), before, 'the live file is not touched'); assert.deepEqual(slotsOf(w), slots); assert.ok(!v.checks.some((c) => c.code === 'from_put_back'), told(v));
  assert.ok(!/(?:still|under) amber|put back/.test(nowOf(v).what), nowOf(v).what); assert.ok(v.checks.some((c) => ['live_unknown', 'nobody_live'].includes(c.code) && c.fix), `it is said with a step: ${told(v)}`);
});

test('HND-T87 s5 abort, a third account that works is live: it stays', opts, async (t) => {
  const w = await begin(t, 'abort'); w.machineStop(); w.keeperUp(); w.login('coral'); const tok = w.liveToken(); const v = await w.abort();
  assert.ok(v.run.closedAt, told(v)); assert.equal(w.liveToken(), tok, 'the third account stays live'); assert.ok(!v.checks.some((c) => c.code === 'from_put_back'), told(v)); assert.deepEqual(w.lost(), []); assert.ok(!/(?:still|under) amber/.test(nowOf(v).what), nowOf(v).what);
});

const NUL = Buffer.alloc(300);
test('HND-T87 s10 abort, the live file is empty while a Claude runs: it is not put back', opts, async (t) => {
  const w = await begin(t, 'abort'); assert.ok(w.up('oak') && w.up('elm')); writeFileSync(w.live, NUL); const slots = slotsOf(w), saved = kept(w); const v = await w.abort();
  assert.equal(v.run.state, 'ABORTED', told(v)); assert.equal(w.liveToken(), null, 'a Claude that runs can write its sign-in back: the tool writes nothing under it'); assert.deepEqual(slotsOf(w), slots); assert.deepEqual(kept(w), saved);
  assert.ok(!v.checks.some((c) => c.code === 'from_put_back'), told(v)); assert.ok(v.checks.some((c) => c.code === 'nobody_live'), told(v)); assert.ok(said(v).some((x) => /claude \/login/.test(x)));
});
for (const go of ['abort', 'backOut']) test(`HND-T87 s11 ${go}, the live file is empty, and a sign-in is written into it while Anthropic is asked about the saved one`, opts, async (t) => {
  const w = await begin(t, go); w.machineStop(); w.keeperUp(); writeFileSync(w.live, NUL); const slot = w.slotToken('amber'); let wrote = null;
  Object.defineProperty(w, 'down', { get: () => { if (!wrote && w.asked.at(-1) === slot) { w.login('coral'); wrote = w.liveToken(); } return false; } }); // claude /login by hand, in that second
  const v = await w[go](); assert.ok(wrote, 'the saved one was asked about'); assert.equal(w.liveToken(), wrote, 'what was written in between stays live'); assert.ok(!kept(w).includes(wrote), 'and it is not filed away as if it had been replaced');
  assert.ok(!v.checks.some((c) => c.code === 'from_put_back'), told(v)); assert.deepEqual(w.lost(), []); if (v.run.closedAt) assert.ok(!/(?:still|under) amber|put back/.test(nowOf(v).what), nowOf(v).what);
});

// ---- the accounts themselves: a refusal is only a mark, no switch goes over it (the reviewer's cases P1 and P2)
async function accountsBox(t) {
  const dead = new Set(), server = createServer((req, res) => { const k = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '', who = /^tok-([a-z]+)/.exec(k)?.[1]; if (!who || dead.has(k)) { res.writeHead(401); return res.end('{}'); }
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ account: { uuid: `uuid-${who}`, email: `${who}@orchard.example` } })); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const dir = mkdtempSync(join(tmpdir(), 'hnd-t87-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const slots = join(dir, 'slots'), home = join(dir, 'home'), live = join(home, '.credentials.json'); mkdirSync(slots); mkdirSync(home);
  const a = (await accountsModule()).openAccounts({ slotsDir: slots, liveFile: live, loginCommand: ['false'], profileUrl: `http://127.0.0.1:${server.address().port}/p`, profileTimeoutMs: 5000 });
  const slot = async (name, token, hours) => { writeFileSync(join(slots, `${name}.json`), cred(token, { expiresAt: Date.now() + hours * HOUR })); writeFileSync(join(slots, `${name}.meta`), JSON.stringify({ ids: [] })); assert.equal((await a.probeSlot(name)).verified, true); };
  const all = () => Object.fromEntries(readdirSync(slots).filter((f) => !f.startsWith('.switch')).sort().map((f) => [f, readFileSync(join(slots, f), 'utf8')]));
  return { a, dead, slots, live, slot, all };
}
for (const [k, mark, token, hours] of [['P1 a passing 401 on the newer sign-in of From itself', 'amber', 'tok-amber-new', 7], ['P2 a third account whose sign-in ends in this minute', 'coral', 'tok-coral-new', 0.001]]) test(`HND-T87 s12 ${k}: no switch goes over it`, async (t) => {
  const b = await accountsBox(t); await b.slot('amber', 'tok-amber-old', 1); if (mark !== 'amber') await b.slot(mark, `tok-${mark}-old`, 1); writeFileSync(join(b.slots, '.current'), `${mark}\n`);
  writeFileSync(b.live, cred(token, { expiresAt: Date.now() + hours * HOUR })); b.dead.add(token); const before = readFileSync(b.live, 'utf8'), was = b.all();
  const l = await b.a.liveNow({ fresh: true }); assert.equal(l.verified, false); assert.equal(l.problem?.refused, true, 'the refusal is a mark that can be read');
  for (const more of [{}, { refusedOk: true }]) { const e = await b.a.use('amber', more).then(() => null, (x) => x); assert.equal(e?.code, 'profile_unavailable', JSON.stringify(more)); }
  assert.equal(readFileSync(b.live, 'utf8'), before, 'the live sign-in stays'); assert.deepEqual(b.all(), was, 'no slot is added or changed, and the mark stays');
  b.dead.clear(); const after = await b.a.liveNow({ fresh: true }); assert.equal(after.verified, true, 'the trouble has passed: it works as before'); assert.equal(after.slot, mark);
});

// ---------------------------------------------------------------- the words (no world)
const SLOT = 'before-desk-20261225115312307-5a539b24', NAMED = /before-desk-20261225115312307-5a539b24 \(c\*\*\* at orchard\.example\)/;
const p = (name, state, more = {}) => ({ name, state, parkedAt: null, startedAt: null, ...more }), AT = '2026-12-25T10:00:00.000Z';
const view = (state, options = {}, more = {}) => ({ run: { id: 'H-20261225-100000-abcd', kind: 'real', from: 'harbour', to: 'meadow', state, failed: null, closedAt: AT, dir: '/made/up/runs/H-20261225-100000-abcd' }, alive: false, actions: [], waiting: null, checks: [],
  options: { ending: null, actualFrom: 'harbour', actualTo: 'meadow', notBack: [], startedAgain: [], endLive: null, names: { [SLOT]: 'c*** at orchard.example' }, ...options }, progress: [p('crane', 'back', { parkedAt: AT, startedAt: AT }), p('quay', 'back', { parkedAt: AT, startedAt: AT })], ...more });

test('HND-T87 s6 the readable name behind "under" and "still"', () => {
  const live = { slot: SLOT, verified: true, code: null };
  assert.match(nowOf(view('CLOSED', { actualTo: SLOT, endLive: live })).what, new RegExp(`^Done\\. All 2 sessions work under ${NAMED.source}\\.$`));
  assert.match(nowOf(view('BACKED_OUT', { actualFrom: SLOT, endLive: live })).what, new RegExp(`work under ${NAMED.source} again\\.$`));
  assert.match(nowOf(view('ABORTED', { actualFrom: SLOT, endLive: live }, { progress: [p('crane', 'cancelled'), p('quay', 'cancelled')] })).what, new RegExp(`The account is still ${NAMED.source}\\.$`));
  assert.match(nowOf(view('ABORTED', { endLive: { slot: 'harbour', verified: true, code: null } })).what, /The account is still harbour\.$/, 'a slot with a name of its own stays as it is');
});
test('HND-T87 s7 closed by order: who runs is not called ended', () => {
  const closed = (progress, notBack) => nowOf(view('ABORTED', { notBack, endLive: { slot: 'meadow', verified: true, code: null } }, { checks: [{ code: 'closed_by_order', level: 'WARN' }], progress })).what;
  const what = closed([p('crane', 'back', { parkedAt: AT, startedAt: AT }), p('quay', 'back', { parkedAt: AT, startedAt: AT }), p('pier', 'parked', { parkedAt: AT })], [{ name: 'pier', lines: ['tmux attach -t =pier', 'claude --resume made-up'], unsure: false }]);
  assert.match(what, /1 session is not open: pier\./); assert.doesNotMatch(what, /These had ended: crane, quay\./, what); assert.match(what, /open again[^.]*: crane, quay\./, what); assert.match(what, /^[A-Z].*\.$/);
});
test('HND-T87 s8 the note of an unsure session names the paper of the run', () => {
  const v = view('ABORTED', { notBack: [{ name: 'quay', lines: ['ps -C claude,claude.exe -o pid,tty,args'], unsure: true }, { name: 'crane', lines: ['tmux attach -t =crane', 'claude --resume made-up'], unsure: false }] }), step = stepLines(v);
  const note = step.sessions.find((s) => s.name === 'quay').note; assert.match(note, /look first/); assert.ok(note.includes('/made/up/runs/H-20261225-100000-abcd/resume-by-hand.sh'), note); assert.ok(step.lines.includes(note));
  assert.equal(step.sessions.find((s) => s.name === 'crane').note, 'crane', 'one that is surely closed has its lines here already');
});
test('HND-T87 s9 no passcode is set: the words name the command that works', async () => {
  const handover = { history: () => [], view: () => null, card: () => null, choices: async () => null };
  const e = await handoverRoute({ method: 'POST', path: '/api/handover/start', who: 'owner', isOwner: true, headers: {}, sameOrigin: () => true, handover, door: null, readBody: async () => ({}) }).then(() => null, (x) => x);
  assert.equal(e?.code, 'bad_passcode'); assert.match(e.reason, /node src\/passcode\.mjs <name>/); assert.match(e.reason, /folder of the running desk/); assert.doesNotMatch(e.reason, /desk-passcode/);
});
