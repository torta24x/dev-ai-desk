// DCI-T97 [sev:high] Dev Desk T-0425: ci-run writes where the desk reads. The first that is there counts:
// s1 --dir, CI_RUNS_DIR, ci.runsDir of DESK_CONFIG, ci.runsDir of DESK_HOME/config.json, DESK_HOME/ci-runs · s2 with none of them: ci.runsDir of <program>/config.json, then <program>/data/ci-runs
// s3 DESK_CONFIG is the one config, as in the server: with no ci.runsDir in it, or not readable, no other config is asked · s4 README says the same order
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// A copy of the program in a folder of the test: the real one never gets a run.
function rig() {
  const top = mkdtempSync(join(tmpdir(), 'ci-run-where-')), app = join(top, 'app'), home = join(top, 'home'), desk = join(top, 'desk'); for (const d of [app, home, desk]) mkdirSync(d);
  for (const d of ['bin', 'src', 'package.json']) cpSync(join(ROOT, d), join(app, d), { recursive: true });
  const conf = (file, runsDir) => { writeFileSync(file, JSON.stringify(runsDir === undefined ? {} : { ci: { runsDir } })); return file; };
  const wrote = (env = {}, args = []) => {
    const r = spawnSync(process.execPath, [join(app, 'bin', 'ci-run.mjs'), ...args, '--', 'true'], { cwd: home, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: home, ...env } }); assert.equal(r.status, 0, r.stderr);
    const runs = readdirSync(top, { recursive: true }).filter((f) => f.endsWith('run.json')).map((f) => dirname(dirname(f))); const fresh = runs.filter((f) => !wrote.seen.includes(f)); wrote.seen = runs; assert.equal(fresh.length, 1, `${fresh} ${r.stderr}`); return fresh[0];
  }; wrote.seen = [];
  return { top, app, home, desk, conf, wrote };
}
test('DCI-T97 s1 the order', () => {
  const r = rig(), own = r.conf(join(r.top, 'own.json'), '~/by-config'), env = { DESK_HOME: r.desk, DESK_CONFIG: own, CI_RUNS_DIR: join(r.top, 'by-env') };
  assert.equal(r.wrote(env, ['--dir', join(r.top, 'by-dir')]), 'by-dir'); assert.equal(r.wrote(env), 'by-env'); delete env.CI_RUNS_DIR; assert.equal(r.wrote(env), 'home/by-config'); delete env.DESK_CONFIG;
  assert.equal(r.wrote(env), 'desk/ci-runs'); r.conf(join(r.desk, 'config.json'), join(r.top, 'by-desk')); assert.equal(r.wrote(env), 'by-desk');
});
test('DCI-T97 s2 a desk beside its code', () => {
  const r = rig(); assert.equal(r.wrote(), 'app/data/ci-runs'); r.conf(join(r.app, 'config.json'), '~/by-program'); assert.equal(r.wrote(), 'home/by-program'); assert.ok(!existsSync(join(r.home, 'code')));
});
test('DCI-T97 s3 one config only', () => {
  const r = rig(); r.conf(join(r.desk, 'config.json'), join(r.top, 'not-this-one')); assert.equal(r.wrote({ DESK_HOME: r.desk, DESK_CONFIG: r.conf(join(r.top, 'plain.json')) }), 'desk/ci-runs');
  assert.equal(r.wrote({ DESK_CONFIG: join(r.top, 'nowhere.json') }), 'app/data/ci-runs');
});
test('DCI-T97 s4 README', () => {
  const text = readFileSync(join(ROOT, 'README.md'), 'utf8'); assert.match(text, /Runs dir: `--dir`, else `CI_RUNS_DIR`, else `ci\.runsDir` of the config of the desk.{0,120}else `ci-runs` in its data folder/); assert.doesNotMatch(text, /ci-run` writes \(`~/);
  assert.doesNotMatch(text.split('## CI tab and ci-run')[1].split('\n## ')[0], /QServer|AC_ERP|my-ops/);
});
