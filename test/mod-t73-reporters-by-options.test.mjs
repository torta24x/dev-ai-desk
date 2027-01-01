// MOD-T73 [sev:high] Dev Desk T-0425: the reporters and ci-run name nothing of one house; folder, name and address are given.
// Owner words (2027-01-01, verbatim): "as of now the dev desk is ... in hard way connected to our Q server, our Mac, our login IDs ... anyone can start using it"
// s1 none of the words of PRT-T1 in the code of the five files · s2 mac-reporter: option, then env, then data/reporter.json, else nothing
// s3 with no host or no inbox it sends nothing and says what to give; --print needs neither · s4 ag-reporter: --machine, then env, then its old name; a reserved name is refused
// s5 ci-run: the folder by option and env; a record says "this machine" in the word that the desk reads
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { noComments } from './sgn-t2-routes.mjs';
import { NO_INBOX_TOKEN, OLD_LOCAL } from '../src/connectors-contract.mjs';
import { parseArgs } from '../src/mac-reporter.mjs';
import { report } from '../src/ag-reporter.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), read = (f) => readFileSync(join(ROOT, f), 'utf8');
test('MOD-T73 s1 no word of one house', () => {
  const words = Object.entries(runInNewContext(`(${/^const WORDS = (\{[\s\S]*?\});$/m.exec(read('test/prt-t1-no-fixed-literal.test.mjs'))[1]})`)); assert.ok(words.length > 10);
  const hits = ['src/mac-reporter.mjs', 'src/ag-reporter.mjs', 'src/inbox-api.mjs', 'bin/ci-run.mjs', 'scripts/mac-reporter-update.sh', 'scripts/bundle-reporter.mjs', 'src/modules/machines/index.mjs'].flatMap((f) => {
    const text = f.endsWith('.sh') ? read(f).replace(/^\s*#.*$/gm, '') : noComments(read(f)).replace(/;\s+\/\/ .*$/gm, ';'); return text.split('\n').flatMap((l) => words.filter(([, re]) => re.test(l)).map(([w]) => `${f} | ${w} | ${l.trim().slice(0, 100)}`)); });
  assert.deepEqual(hits, []);
});
test('MOD-T73 s2 option, env, saved file, nothing', () => {
  const env = { DESK_REPORT_HOST: 'env-host', DESK_REPORT_INBOX: '/env/inbox', DESK_REPORT_MACHINE: 'env-box' }, saved = { host: 'old-host', inbox: 'old/inbox', machine: 'old-box' }, of = (argv, from) => { const o = parseArgs(argv, from); return [o.host, o.inbox, o.machine]; };
  assert.deepEqual(of(['--host', 'h', '--inbox', '/i', '--machine', 'm'], { env, saved }), ['h', '/i', 'm']); assert.deepEqual(of([], { env, saved }), ['env-host', '/env/inbox', 'env-box']); assert.deepEqual(of([], { env: {}, saved }), ['old-host', 'old/inbox', 'old-box']);
  assert.deepEqual(of([], { env: {}, saved: {} }), [null, null, NO_INBOX_TOKEN[0]]); assert.equal(NO_INBOX_TOKEN[0], ['m', 'a', 'c'].join(''), 'a start line with no --machine goes on with the name that it always sent');
});
// The reporter as a process, with a home of its own and an ssh that only writes down what it is asked.
function rig() {
  const top = mkdtempSync(join(tmpdir(), 'mod-t73-')), bin = join(top, 'bin'), log = join(top, 'ssh.log'); mkdirSync(bin); writeFileSync(join(bin, 'ssh'), '#!/bin/sh\necho "$@" >> "$SSH_LOG"\ncat > /dev/null\n'); chmodSync(join(bin, 'ssh'), 0o755);
  const run = (args, env = {}) => spawnSync(process.execPath, ['--no-warnings', join(ROOT, 'src/mac-reporter.mjs'), '--tasks', join(top, 'none'), ...args], { encoding: 'utf8', timeout: 60_000, env: { PATH: `${bin}:${process.env.PATH}`, HOME: top, SSH_LOG: log, ...env } });
  return { run, asked: () => (existsSync(log) ? readFileSync(log, 'utf8') : '') };
}
test('MOD-T73 s3 nothing given: nothing sent', () => {
  const r = rig();
  for (const args of [[], ['--once'], ['--backfill'], ['--once', '--host', 'h']]) { const x = r.run(args); assert.notEqual(x.status, 0, args.join(' ')); assert.match(x.stderr, /--inbox.*DESK_REPORT_INBOX/); } assert.equal(r.asked(), '');
  const p = r.run(['--print']); assert.equal(p.status, 0, p.stderr); assert.ok(JSON.parse(p.stdout).system.mem.total > 0);
  const ok = r.run(['--once'], { DESK_REPORT_HOST: 'desk-box', DESK_REPORT_INBOX: 'some/inbox' }); assert.equal(ok.status, 0, ok.stderr); assert.match(r.asked(), /desk-box mkdir -p some\/inbox && /);
});
test('MOD-T73 s4 ag-reporter', async () => {
  const top = mkdtempSync(join(tmpdir(), 'mod-t73-ag-')), o = { project: 'zz-app', projects: top, print: true }, name = async (more, env = {}) => JSON.parse((await report({ ...o, ...more }, { env })).print).machine;
  assert.equal(await name({ machine: 'box-a' }, { DESK_REPORT_MACHINE: 'box-b' }), 'box-a'); assert.equal(await name({}, { DESK_REPORT_MACHINE: 'box-b' }), 'box-b'); assert.equal(await name({}), 'ag-server', 'the start line of before T-0425 has no --machine');
  for (const machine of [...NO_INBOX_TOKEN, 'Box A']) await assert.rejects(report({ ...o, machine }, { env: {} }), /--machine/, machine);
});
test('MOD-T73 s5 ci-run', () => {
  const top = mkdtempSync(join(tmpdir(), 'mod-t73-ci-')), go = (args, env) => spawnSync(process.execPath, [join(ROOT, 'bin/ci-run.mjs'), ...args, '--', 'true'], { cwd: top, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: top, ...env } });
  for (const [dir, r] of [['a', go(['--dir', join(top, 'a')], {})], ['b', go([], { CI_RUNS_DIR: join(top, 'b') })]]) { assert.equal(r.status, 0, r.stderr); const [id] = readdirSync(join(top, dir)); assert.equal(JSON.parse(readFileSync(join(top, dir, id, 'run.json'), 'utf8')).source, OLD_LOCAL); }
});
