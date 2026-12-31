// BRN-T109 [sev:high] Dev Desk T-0413 (B2): a project of the Branches and CI pages may name its own gh folder (key ghDir), so a private repo can use another sign-in.
// Ask in one plain line: the Branches, CI and Deploy pages read GitHub with one sign-in; a project with ghDir reads it with the sign-in kept in that folder; a project without it changes nothing.
// BRN-T109 s1 two projects, the second with ghDir: each git and gh call of the second has GH_CONFIG_DIR = that folder; no call of the first has the key.
// BRN-T109 s2 no project has the key: the env of every call is deep-equal to childEnv(env, home) of today.
// BRN-T109 s3 "~/x" expands with the home of the desk.
// BRN-T109 s4 a relative path, a number, a path with a line break: that project is not readable, the other one is read.
// BRN-T109 s5 eventSource, runSource and hub().repos[i].env carry the folder for the second project, not for the first.
// BRN-T109 s6 the CI tab: its gh and git calls for a project carry the folder of that project; a hub without repos[i].env works as before.
// BRN-T109 s7 no answer of the Branches view or of the CI routes has ghDir or the folder path.
// BRN-T109 s8 GH_CONFIG_DIR in the env of the desk itself does not reach a project without the key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openBranches } from '../src/branches.mjs';
import { childEnv, makeRun } from '../src/branch-read.mjs';
import { ciDesk, ghRun, shaOf } from './ci-gh-rig.mjs';

const FOLDER = '/home/x/gh-other', NAMES = ['one', 'two'];
// Two real git folders, each with a branch; every call goes through a run that keeps its program, arguments, folder and env.
function rig(t, { second = { ghDir: FOLDER }, first = {}, env = { PATH: process.env.PATH }, extra = [] } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'brn-ghdir-'))); t.after(() => rmSync(top, { recursive: true, force: true }));
  const home = join(top, 'home'); mkdirSync(home); const old = console.error; const said = []; console.error = (...a) => { said.push(a.join(' ')); }; t.after(() => { console.error = old; });
  const gitEnv = { PATH: process.env.PATH, HOME: home, GIT_CONFIG_NOSYSTEM: '1' };
  const git = (dir, ...a) => execFileSync('git', ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, env: gitEnv, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  for (const n of NAMES) { const d = join(top, n); mkdirSync(d); git(d, 'init', '-q'); git(d, 'symbolic-ref', 'HEAD', 'refs/heads/main'); writeFileSync(join(d, 'a'), n); git(d, 'add', 'a'); git(d, 'commit', '-q', '-m', 'start'); git(d, 'checkout', '-q', '-b', `feature/${n}`); writeFileSync(join(d, 'b'), n); git(d, 'add', 'b'); git(d, 'commit', '-q', '-m', 'work'); git(d, 'checkout', '-q', 'main'); git(d, 'remote', 'add', 'gh', 'https://example.com/none.git'); }
  const calls = []; const real = makeRun();
  const run = async (file, args, o = {}) => { calls.push({ file, args: [...args], cwd: o.cwd, env: o.env }); if (/gh$/.test(file)) return args[0] === 'api' ? '{"resources":{"core":{"remaining":4000}}}' : '[]'; if (args[0] === 'ls-remote' || args[0] === 'fetch') throw Object.assign(new Error('no network'), { code: 1 }); return real(file, args, o); };
  const repo = (n, more) => ({ name: n, dir: join(top, n), remote: 'gh', github: `acme/${n}`, main: 'main', ci: ['ci'], private: true, ...more });
  const b = openBranches({ config: { users: ['owner1'], owners: ['owner1'], agents: [], branches: { enabled: true, replayHome: join(top, 'replay'), repos: [repo('one', first), repo('two', second), ...extra] } }, example: {}, dataDir: join(top, 'data'), home, env, run, now: () => Date.now() });
  mkdirSync(join(top, 'data'), { recursive: true });
  const g = { top, home, calls, said, b, of: (n) => calls.filter((c) => c.cwd === join(top, n) || c.cwd === n) };
  g.read = async () => { b.view(); await b.watch(); for (let i = 0; i < 4000 && b.view().reading; i++) await new Promise((r) => setTimeout(r, 5)); };
  g.view = () => b.view({ all: true });
  return g;
}
const withKey = (c) => 'GH_CONFIG_DIR' in (c.env ?? {});

test('BRN-T109 s1 every call of the project with ghDir carries the folder; no call of the other does', async (t) => {
  const g = rig(t); await g.read(); const two = g.of('two'), one = g.of('one');
  assert.ok(two.length > 3 && one.length > 3, 'both projects were read'); assert.ok(two.some((c) => /gh$/.test(c.file)) || two.some((c) => c.file === 'git'));
  for (const c of two) assert.equal(c.env.GH_CONFIG_DIR, FOLDER, `${c.file} ${c.args[0]}`); for (const c of one) assert.equal(withKey(c), false, `${c.file} ${c.args[0]}`);
});
test('BRN-T109 s2 no key: the env of every call is the one of today', async (t) => {
  const g = rig(t, { second: {} }); await g.read(); const want = childEnv({ PATH: process.env.PATH }, g.home);
  for (const c of g.calls.filter((x) => x.cwd !== undefined)) assert.deepEqual(c.env, want, `${c.file} ${c.args[0]}`);
  assert.ok(g.calls.length > 6);
});
test('BRN-T109 s3 ~/x expands with the home of the desk', async (t) => {
  const g = rig(t, { second: { ghDir: '~/gh-other' } }); await g.read();
  for (const c of g.of('two')) assert.equal(c.env.GH_CONFIG_DIR, join(g.home, 'gh-other'));
});
test('BRN-T109 s4 a bad value: that project is not readable, the other one is read', async (t) => {
  for (const bad of ['gh-other', 5, '/home/x/gh\nother', '/' + 'a'.repeat(300)]) {
    await t.test(String(bad).slice(0, 12), async (tt) => {
      const g = rig(tt, { second: { ghDir: bad } }); await g.read(); assert.equal(g.of('two').length, 0, 'no call for the bad project'); assert.ok(g.of('one').length > 3, 'the other is read');
      assert.ok(g.said.some((s) => /two: a config value is not allowed/.test(s)), 'it says so, without the value'); assert.ok(!g.said.some((s) => s.includes('gh-other') || s.includes('aaaa')));
    });
  }
});
test('BRN-T109 s5 eventSource, runSource and the hub carry the folder for the second project only', async (t) => {
  const g = rig(t); await g.read(); const rows = (n) => g.b.view({ repo: n, all: true }).repos.find((r) => r.name === n).rows; const hub = g.b.hub();
  assert.equal(hub.repos.find((r) => r.name === 'two').env.GH_CONFIG_DIR, FOLDER); assert.equal(withKey({ env: hub.repos.find((r) => r.name === 'one').env }), false); assert.equal(withKey({ env: hub.env }), false, 'the env at the top stays');
  for (const [n, want] of [['two', FOLDER], ['one', undefined]]) { const id = rows(n).find((r) => r.branch === `feature/${n}`).id; assert.equal(g.b.eventSource(id).env.GH_CONFIG_DIR, want, `event ${n}`); assert.equal(g.b.runSource(id).env.GH_CONFIG_DIR, want, `run ${n}`); }
});
test('BRN-T109 s6 the CI tab: calls of a project carry its own env; a hub without repos[i].env works as before', async (t) => {
  const d = ciDesk(t, { projects: [{ name: 'harbour' }, { name: 'lantern' }] }); const base = d.hub;
  d.hub = () => { const h = base(); return { ...h, repos: h.repos.map((r) => (r.name === 'lantern' ? { ...r, env: { ...h.env, GH_CONFIG_DIR: FOLDER } } : r)) }; };
  for (const [slug, n] of [['acme/harbour', 1], ['acme/lantern', 2]]) { d.gh.runs[slug] = [ghRun({ id: n * 10, slug, sha: shaOf(n) })]; d.gh.titles[shaOf(n)] = 'a title'; d.replay({ stamp: `20261228-0${n}0000`, repo: slug.split('/')[1], sha: shaOf(n) }); }
  d.open(); await d.fill(3); await d.gh.quiet();
  const ofSlug = (s) => d.gh.calls.filter((c) => c.kind !== 'rate' && (c.kind === 'git' ? c.opts.cwd.endsWith(s.split('/')[1]) : String(c.args[1]).includes(s)));
  const lan = ofSlug('acme/lantern'), har = ofSlug('acme/harbour'); assert.ok(lan.length >= 2 && har.length >= 2, 'both read, git included'); assert.ok(lan.some((c) => c.kind === 'git') && lan.some((c) => c.kind === 'runs'));
  for (const c of lan) assert.equal(c.opts.env.GH_CONFIG_DIR, FOLDER, c.kind); for (const c of har) assert.equal('GH_CONFIG_DIR' in c.opts.env, false, c.kind);
});
test('BRN-T109 s7 no answer has ghDir or the folder', async (t) => {
  const g = rig(t); await g.read(); const text = JSON.stringify(g.view()) + JSON.stringify(g.b.view({})); assert.ok(!/ghDir|gh-other/.test(text), 'the Branches view');
  const d = ciDesk(t, { projects: [{ name: 'harbour' }] }); const base = d.hub; d.hub = () => { const h = base(); return { ...h, repos: h.repos.map((r) => ({ ...r, env: { ...h.env, GH_CONFIG_DIR: FOLDER } })) }; };
  d.gh.runs['acme/harbour'] = [ghRun({ id: 10, sha: shaOf(1) })]; d.open(); await d.fill(3); const r = await d.ask('/api/ci/runs'); assert.equal(r.status, 200); const one = await d.ask('/api/ci/runs/' + d.ci.list?.().runs?.[0]?.id).catch(() => ({ text: '' }));
  assert.ok(!/ghDir|gh-other/.test(r.text + one.text), 'the CI routes'); assert.ok(!d.gh.calls.some((c) => JSON.stringify(c.args).includes('gh-other')), 'never an argument');
});
test('BRN-T109 s8 GH_CONFIG_DIR in the env of the desk does not reach a project without the key', async (t) => {
  const g = rig(t, { env: { PATH: process.env.PATH, GH_CONFIG_DIR: '/home/x/gh-desk' } }); await g.read();
  for (const c of g.of('one')) assert.equal(withKey(c), false); for (const c of g.of('two')) assert.equal(c.env.GH_CONFIG_DIR, FOLDER, 'its own folder, not the desk one');
  const h = g.b.hub(); assert.equal(withKey({ env: h.env }), false);
});
