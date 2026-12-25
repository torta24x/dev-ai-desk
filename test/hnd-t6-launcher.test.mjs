// HND-T6 (T-0247) [sev:high] the engine runs in its own user service, not under a claude, tmux or the desk.
// Owner: "move everything into a different process". check.md G1: only --setenv=NAME=VALUE works on this systemd.
// §1 the words of the command · §2 a start that systemd refuses · §3 the real systemd-run with a harmless script · §4 the real engine in a real unit, on a made-up box
// §3 and §4 use a unit name of their own (hndtest-...), never desk-handover, and skip where there is no user systemd (GitHub).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { ASK, ROOT, cliBox, engine, parts, store, tempDir, until, cleanEnv } from './hnd-engine-box.mjs';
import { UNIT } from '../src/handover-contract.mjs';

const noSystemd = (() => { try { execFileSync('systemd-run', ['--user', '--wait', '--collect', '--quiet', '/bin/true'], { stdio: 'ignore', timeout: 15_000 }); return false; } catch { return 'no user systemd here'; } })();
async function launched(t, more = {}) { const p = parts(tempDir(t)); Object.assign(p.opts, more); const e = await engine(p.opts); t.after(() => e.end()); const run = await e.begin(ASK); return { ...p, e, run }; }
// Refuses to run anything but a user service with this file's own unit name.
const really = async (words, env = cleanEnv()) => { assert.equal(words[1], '--user'); assert.ok(words.some((w) => w.startsWith('--unit=hndtest-')) && !words.some((w) => w.includes('desk-handover')), 'only a unit of this test'); return new Promise((r) => execFile(words[0], words.slice(1), { env, timeout: 30_000 }, (e, out, err) => r({ code: e ? e.code ?? 1 : 0, err: String(err) }))); };

test('HND-T6 §1 systemd-run --user, the unit of a dry run, whole values, absolute paths, the run id last', async (t) => {
  const { e, run, launches, opts } = await launched(t); await e.launch(run.id); assert.equal(launches.length, 1); const w = launches[0];
  assert.match(w[0], /(^|\/)systemd-run$/); assert.ok(w.includes('--user')); assert.ok(w.includes('--collect')); assert.ok(w.includes(`--unit=${UNIT.dry}`)); assert.ok(!w.some((x) => x === `--unit=${UNIT.real}`));
  assert.ok(w.includes(`--setenv=HOME=${opts.env.HOME}`)); assert.ok(w.includes(`--setenv=PATH=${dirname(process.execPath)}:${opts.env.PATH}`)); assert.ok(!w.includes('--setenv'), 'the two-word form fails here');
  const [node, ...tail] = w.slice(w.indexOf(process.execPath)); assert.equal(node, process.execPath); assert.equal(tail.at(-1), run.id); const file = tail.find((x) => x.endsWith('.mjs')); assert.ok(isAbsolute(file) && file.endsWith('src/handover-run.mjs')); assert.ok(existsSync(file));
  assert.ok(!w.some((x) => /TMUX/.test(x)), 'nothing of the tmux pane goes along');
});
test('HND-T6 §2 a service that cannot start = launch_failed with a fix, and no text of systemd', async (t) => {
  const { e, run, answer } = await launched(t); answer.launch = { code: 1, stdout: '', stderr: 'Failed: made-up secret text' };
  await assert.rejects(e.launch(run.id), (x) => x.code === 'launch_failed' && Boolean(x.reason) && !/made-up secret/.test(x.message + x.reason)); assert.ok(!JSON.stringify(e.view(run.id)).includes('made-up secret'));
  assert.ok(e.view(run.id).run.failed, 'the row says why it never ran'); await assert.rejects(e.launch('H-20200101-000000-0000'), { code: 'no_run' });
});
test('HND-T6 §3 the real systemd-run takes these words; the script runs outside this process tree with whole values', { skip: noSystemd }, async (t) => {
  const dir = tempDir(t); const { e, run, launches } = await launched(t); await e.launch(run.id); const out = join(dir, 'seen.json'); const script = join(dir, 'harmless.mjs');
  writeFileSync(script, `import { readFileSync, renameSync, writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(out)} + '.t', JSON.stringify({ argv: process.argv.slice(2), home: process.env.HOME, path: process.env.PATH, tmux: process.env.TMUX ?? null, pane: process.env.TMUX_PANE ?? null, cgroup: readFileSync('/proc/self/cgroup', 'utf8') })); renameSync(${JSON.stringify(out)} + '.t', ${JSON.stringify(out)});`);
  const unit = `hndtest-${process.pid}-a`; const words = launches[0].map((x) => (x === `--unit=${UNIT.dry}` ? `--unit=${unit}` : x.endsWith('handover-run.mjs') ? script : x)); assert.ok(words.includes(`--unit=${unit}`) && words.includes(script));
  const r = await really(words, cleanEnv({ TMUX: '/made/up,1,0', TMUX_PANE: '%99' })); assert.equal(r.code, 0, r.err);
  await until('the script wrote what it saw', () => existsSync(out)); const seen = JSON.parse(readFileSync(out, 'utf8'));
  assert.deepEqual(seen.argv, [run.id]); assert.equal(seen.home, launches[0].find((x) => x.startsWith('--setenv=HOME=')).slice(14)); assert.equal(seen.path, launches[0].find((x) => x.startsWith('--setenv=PATH=')).slice(14));
  assert.deepEqual([seen.tmux, seen.pane], [null, null]); assert.ok(seen.cgroup.includes(`${unit}.service`), 'its own service'); assert.ok(!readFileSync('/proc/self/cgroup', 'utf8').includes(unit));
});
test('HND-T6 §4 the real engine in a real unit finds its own desk folder and closes the dry run', { skip: noSystemd }, async (t) => {
  const b = cliBox(t); const p = parts(b.top, { over: { env: b.env, file: b.file } }); p.opts.config.runsDir = p.opts.box.runsDir = b.runsDir; const e = await engine(p.opts); t.after(() => e.end());
  const run = await e.begin(ASK); await e.launch(run.id); const unit = `hndtest-${process.pid}-b`;
  const r = await really(p.launches[0].map((x) => (x === `--unit=${UNIT.dry}` ? `--unit=${unit}` : x))); assert.equal(r.code, 0, r.err); assert.ok(p.launches[0].some((x) => x.startsWith(ROOT)));
  t.after(() => { try { execFileSync('systemctl', ['--user', 'stop', `${unit}.service`], { stdio: 'ignore' }); } catch { /* it ended by itself */ } });
  const s = await store(b.file); t.after(() => s.end()); await until('the run closed', () => s.run(run.id).closedAt, 30_000); assert.equal(s.run(run.id).failed, null); assert.equal(s.run(run.id).counts.sessions, 1); assert.ok(existsSync(join(s.run(run.id).dir, 'CARD.txt')));
});
