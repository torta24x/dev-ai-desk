// HND-T95 (T-0247) [sev:high] the dry run of 1 January 2027 left four things unsaid: where a session works, its older crons, the other account, and the scripts that nobody held.
// Owner (2027-01-01): "Dry run first, then the real run at a quiet hour". Lead: the next dry run must say all of it.
// HND-T95 s1 a session that sits in one folder and works in another shows the branch where it works; the folder it starts in stays the one for the way back; no such place = nothing made up.
// HND-T95 s2 a cron made long before the end of a big conversation is listed, a deleted one is not, one from before this Claude started is not; no prompt text. s3 a conversation that cannot be read is named.
// HND-T95 s4 the dry run asks whether the other account works: fine, or a FAIL with the step; nothing is saved, switched or renewed. s5 the page shows the working branch. s8 the door of the page lets it through. s7 the same with the runner of the desk itself, which answers 1 for nothing found and for out of time.
// HND-T95 s6 the hold guard goes into every crontab line and named script that the look calls a typer, also one that only calls such a script; held = nothing of it runs; undo gives the bytes back; the keeper of tmux is left alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { makeBox, U, PLANTED } from './fixtures/handover/box.mjs';
import { ASK, ROOT, engine, parts, tempDir } from './hnd-engine-box.mjs';
import { openSnapshot } from '../src/handover-snapshot.mjs';
const look = (b, more = {}) => openSnapshot({ box: b.box, config: { ...b.config, ...more }, scan: b.scan }).take();

test('HND-T95 s1 where a session works', async (t) => {
  const b = makeBox(); t.after(() => b.end()); const home = join(b.home, 'land', 'orchard'), tree = join(b.home, 'land', 'trees', 'pear'), plain = join(b.home, 'land', 'notes'); await b.repo(home, 'feature/home'); await b.repo(tree, 'feature/pear'); mkdirSync(plain, { recursive: true }); mkdirSync(join(tree, 'src'));
  b.claude('one', { id: U(1), cwd: home, more: b.used('Bash', { command: `cd ${home} && git log` }, 'a1') + b.used('Bash', { command: `cd ~/land/trees/pear && npm test` }, 'a2') + b.used('Bash', { command: `ls ${plain}; cd ${plain}` }, 'a3') });
  b.claude('two', { id: U(2), cwd: home, more: b.used('Edit', { file_path: join(tree, 'src', 'x.mjs') }, 'b1') }); b.claude('three', { id: U(3), cwd: home }); b.claude('four', { id: U(4), cwd: home, more: b.used('Bash', { command: 'cd /made/up/not/there; git -C "$X" status' }, 'd1') });
  const s = Object.fromEntries((await look(b)).sessions.map((x) => [x.name, x])); for (const n of ['one', 'two']) { assert.deepEqual(s[n].worksIn, { dir: tree, branch: 'feature/pear' }, n); assert.deepEqual([s[n].cwd, s[n].branch], [home, 'feature/home'], 'the way back stays'); } assert.equal(s.three.worksIn, null); assert.equal(s.four.worksIn, null);
});
test('HND-T95 s2 older crons', async (t) => {
  const b = makeBox(); t.after(() => b.end()); const c = (id, cron) => b.used('CronCreate', { cron, prompt: PLANTED.prompt }, id) + b.result(id, `Scheduled job ${id.slice(-8)}`), pad = b.said('claude-opus-5-5', 'x'.repeat(900_000)); const old = c('t_aaaa0001', '1 2 * * *').replaceAll(/"timestamp":"[^"]+"/g, '"timestamp":"2020-01-01T00:00:00.000Z"');
  b.claude('one', { id: U(1), more: old + c('t_aaaa0002', '*/9 * * * *') + c('t_aaaa0003', '5 5 * * *') + pad + b.used('CronDelete', { id: 'aaaa0003' }, 'x1') + pad, sf: { startedAt: Date.parse('2021-01-01T00:00:00Z') } }); const s = await look(b);
  assert.deepEqual(s.sessions[0].crons.map((x) => [x.id, x.when, x.durable]), [['aaaa0002', '*/9 * * * *', false]]); assert.equal(s.notLooked.some((x) => /cron/.test(x)), false, s.notLooked.join()); assert.doesNotMatch(JSON.stringify(s), new RegExp(PLANTED.prompt));
});
test('HND-T95 s3 one that cannot be read is named', { skip: process.getuid() === 0 }, async (t) => { const b = makeBox(); t.after(() => b.end()); const c = b.claude('one', { id: U(1), more: b.said('claude-opus-5-5', 'x'.repeat(900_000)) }); const f = join(b.folderOf(c.cwd), `${U(1)}.jsonl`); chmodSync(f, 0o000); const s = await look(b); chmodSync(f, 0o600); assert.ok(s.notLooked.some((x) => x.includes('one')), s.notLooked.join()); });
// 2027-01-01 (T-0431): a sign-in that works has a line of its own with its end date (HND-T96); before, it said only "fine".
test('HND-T95 s4 the other account is asked', async (t) => {
  for (const [answer, want] of [[{ verified: true, minutesLeft: 300, code: null }, ['to_works', 'PASS']], [{ verified: false, minutesLeft: 0, code: 'token_expired' }, ['to_dead', 'FAIL']], [null, ['to_not_proven', 'SKIP']]]) {
    const checks = [{ code: 'ok', level: 'PASS', words: 'fine', fix: 'nothing to do', about: 'tmux' }, { code: 'to_not_proven', level: 'SKIP', words: 'whether beta still works was not asked', fix: 'x', about: 'the other account' }], p = parts(tempDir(t), { checks }), asked = [];
    p.opts.accounts = { list: () => [{ name: 'alpha' }, { name: 'beta' }], current: () => 'alpha', liveNow: async () => ({ verified: true, slot: 'alpha' }), ...(answer ? { probeSlot: async (n) => { asked.push(n); return answer; } } : {}), use: () => assert.fail('switched'), saveLive: () => assert.fail('saved') };
    const e = await engine(p.opts); t.after(() => e.end()); const run = await e.begin(ASK), v = await e.run(run.id), c = v.checks.filter((x) => x.about === 'the other account'); assert.deepEqual(c.map((x) => [x.code, x.level]), [want]); assert.deepEqual(asked, answer ? ['beta'] : []);
    if (want[1] === 'FAIL') { assert.match(c[0].words, /beta/); assert.match(c[0].fix, /Accounts page/); assert.equal(v.run.result, 'FAIL'); }
  }
});
// 2027-01-01 (T-0431 part B): the words of the other account with renewal on and off (the full table is HND-T97 s1); here one of each, with the same probe answer.
test('HND-T95 s4b the other account is asked: renewal off keeps the words of part A, renewal on says ready', async (t) => {
  const long = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), end = new Date(Date.now() + 27.5 * 86_400_000).toISOString();
  for (const [state, code, words] of [['off', 'to_works', `beta works now; its sign-in ends ${long(end)}`], ['ready', 'to_ready', `beta is ready until ${long(end)}`]]) {
    const checks = [{ code: 'ok', level: 'PASS', words: 'fine', fix: 'nothing to do', about: 'tmux' }, { code: 'to_not_proven', level: 'SKIP', words: 'not asked', fix: 'x', about: 'the other account' }], p = parts(tempDir(t), { checks });
    p.opts.accounts = { list: () => [{ name: 'alpha' }, { name: 'beta', renew: { state, lastOkAt: null, nextAt: null, reason: null } }], current: () => 'alpha', liveNow: async () => ({ verified: true, slot: 'alpha' }), renewals: () => [], probeSlot: async () => ({ verified: true, minutesLeft: 300, code: null, signInEndsAt: end }) };
    const e = await engine(p.opts); t.after(() => e.end()); const run = await e.begin(ASK), v = await e.run(run.id), c = v.checks.filter((x) => x.about === 'the other account'); assert.deepEqual(c.map((x) => [x.code, x.words]), [[code, words]], state);
  }
});
test('HND-T95 s6 every typer gets the guard', async (t) => {
  const home = tempDir(t, 'hnd-t95-'), put = (p, text, mode = 0o755) => { const f = join(home, p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, text); chmodSync(f, mode); return f; }, log = put('calls', '', 0o600), tab = join(home, 'tab');
  for (const n of ['tmux', 'claude']) put(`.local/bin/${n}`, `#!/bin/bash\necho "${n} $*" >> ${log}\n`); put('.local/bin/crontab', `#!/bin/bash\n[ "$1" = -l ] && exec cat ${tab}\ncat "$1" > ${tab}.n && mv ${tab}.n ${tab}\n`);
  const wake = put('jobs/wake.sh', '#!/bin/bash\n[ -f /made/up/stopped ] && exit 0\ntmux send-keys -t one hello Enter\n'), runner = put('jobs/run.sh', `#!/bin/bash\nexec ${home}/jobs/inner.sh\n`); put('jobs/inner.sh', '#!/bin/bash\nclaude --resume x\n'); const lone = put('jobs/once.sh', '#!/usr/bin/env bash\ntmux send-keys -t two hello Enter\n'), keeper = put('jobs/keeper.sh', '#!/bin/bash\ntmux attach-session -t keeper\n');
  const cron = ['# mine', `*/10 * * * * ${wake} >/dev/null 2>&1 # wake`, `*/5 * * * * A=1 ${runner} >> ${home}/o 2>&1`, `* * * * * ${keeper}`, `1 1 * * * echo fine >> ${home}/o`, ''].join('\n'); writeFileSync(tab, cron); const conf = put('desk/config.json', JSON.stringify({ handover: { runsDir: join(home, 'handover'), typerFiles: [wake, lone] } }), 0o600), was = { wake: readFileSync(wake, 'utf8'), lone: readFileSync(lone, 'utf8') };
  const env = { HOME: home, PATH: `${home}/.local/bin:${dirname(process.execPath)}:/usr/bin:/bin`, LANG: 'C.UTF-8', DESK_HOME: join(home, 'desk'), DESK_CONFIG: conf }, run = (...a) => { const r = spawnSync(process.execPath, ['--no-warnings', join(ROOT, 'scripts', 'handover-holds-install.mjs'), ...a], { env, encoding: 'utf8', timeout: 60_000 }); assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout; };
  const all = () => { writeFileSync(log, ''); for (const l of readFileSync(tab, 'utf8').split('\n')) { const m = /^(?:\S+\s+){5}(.*)$/.exec(l); if (m && !l.startsWith('#')) spawnSync('/bin/sh', ['-c', m[1]], { env }); } spawnSync(lone, [], { env }); return readFileSync(log, 'utf8').split('\n').filter(Boolean); };
  const free = all(); assert.equal(free.length, 4, free.join()); const shown = run(); for (const w of ['wake.sh', 'run.sh', 'once.sh']) assert.ok(shown.includes(w), `${w}: ${shown}`); assert.equal(readFileSync(tab, 'utf8'), cron, 'only shown'); run('--apply'); assert.deepEqual(all(), free, 'no hold: as before');
  mkdirSync(join(home, 'handover'), { recursive: true }); writeFileSync(join(home, 'handover', 'HOLD'), 'H-20270101-020000-a1b2\n'); assert.deepEqual(all(), ['tmux attach-session -t keeper'], 'held: only the keeper of tmux'); assert.ok(readFileSync(tab, 'utf8').includes(`1 1 * * * echo fine`)); const once = readFileSync(tab, 'utf8'); run('--apply'); assert.equal(readFileSync(tab, 'utf8'), once);
  const { rmSync } = await import('node:fs'); rmSync(join(home, 'handover', 'HOLD')); run('--undo', '--apply'); assert.equal(readFileSync(tab, 'utf8'), cron); assert.deepEqual({ wake: readFileSync(wake, 'utf8'), lone: readFileSync(lone, 'utf8') }, was);
});
test('HND-T95 s5 the page shows where a session works', async (t) => {
  const { world, answer, viewOf, runRow, RUN1 } = await import('./hnd-t23-page-kit.mjs').catch(() => ({})); if (!world) { const src = readFileSync(join(ROOT, 'public', 'handover.js'), 'utf8'), m = /const whereOf = (\(s\) => \{.*?\}); \/\//s.exec(src); assert.ok(m, 'whereOf'); const el = (tag, cls, text) => ({ tag, textContent: text, title: '' }), f = new Function('el', `return ${m[1]};`)(el); assert.equal(f({ branch: 'feature/home' }), 'feature/home'); const b = f({ branch: 'feature/home', cwd: '/made/up/orchard', worksIn: { dir: '/made/up/pear', branch: 'feature/pear' } }); assert.equal(b.textContent, 'feature/pear'); assert.match(b.title, /Works in \/made\/up\/pear\nStarted in \/made\/up\/orchard \(feature\/home\)/); assert.match(src, /s\.ticket, whereOf\(s\), n,/); }
});
test('HND-T95 s7 with the runner of the desk itself: a big conversation with no cron is read, one that runs out of time is not', async (t) => {
  const { realExec } = await import('../src/sessions.mjs'); const b = makeBox(); t.after(() => b.end()); const of = b.box.exec, pad = b.said('claude-opus-5-5', 'x'.repeat(900_000)); let late = false; b.claude('one', { id: U(1), more: pad });
  b.box.exec = (cmd, a, o) => (['grep', 'sed'].includes(cmd) ? (late ? { code: 1, stdout: '', stderr: 'Command failed: made up' } : realExec(cmd, a)) : of(cmd, a, o)); const fine = await look(b); assert.equal(fine.notLooked.some((x) => /cron/.test(x)), false, fine.notLooked.join()); late = true; const s = await look(b); assert.ok(s.notLooked.some((x) => x.includes('crons of one')), s.notLooked.join());
});
test('HND-T95 s8 the working folder passes the door of the page, and nothing else of it', async () => {
  const { handoverRoute } = await import('../src/handover-api.mjs'), view = { run: { id: 'H-20270101-020000-a1b2', kind: 'dry' }, sessions: [{ name: 'one', branch: 'feature/home', worksIn: { dir: '/made/up/pear', branch: 'feature/pear', more: 'x' } }, { name: 'two', branch: 'main', worksIn: null }] };
  const handover = { history: () => [], choices: async () => ({}), view: () => view, card: () => null, real: false }, r = await handoverRoute({ method: 'GET', path: '/api/handover', who: 'owner', isOwner: true, headers: {}, sameOrigin: () => true, handover, door: null });
  assert.deepEqual(r.body.last.sessions[0].worksIn, { dir: '/made/up/pear', branch: 'feature/pear' }); assert.ok(!r.body.last.sessions[1].worksIn?.branch);
});
