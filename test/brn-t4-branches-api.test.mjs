// BRN-T4 [sev:high] Dev Desk T-0208: GET /api/branches on both listeners: who sees which project, and what is never sent.
// Owner words (2026-12-22, verbatim): "where the branches are and what state they are in, where are they stuck"
// BRN-T4 s1 off by default.
// BRN-T4 s2 known user, signed-in person.
// BRN-T4 s3 ownersOnly true: a non-owner on the public address, also when asking by name.
// BRN-T4 s4 ownersOnly false (owner 2026-12-22 Q9, verbatim: "everyone for now").
// BRN-T4 s5 no write method, bad values, peek.
// BRN-T4 s6 all rows of one project.
// BRN-T4 s7 a real project: nothing private in the text.
// BRN-T4 s8 folders and tokens in free text are masked for everyone; links stay whole (review R3).
// The two page files (/branches.js, /branches.css) are tested in BRN-T6: they ship with the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.mjs';
import * as SERVER from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';

// ---- real git in a temp folder; own HOME, no network; gh and ssh are small scripts first on PATH ----
const H = 3600_000;
const nap = (ms) => new Promise((r) => setTimeout(r, ms)); const iso = (ms) => new Date(ms).toISOString();
function gitBox(t, tag) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), tag))); t.after(() => rmSync(top, { recursive: true, force: true }));
  for (const d of ['home', 'data', 'bin', 'gh', 'wt']) mkdirSync(join(top, d));
  const env = { PATH: `${join(top, 'bin')}:${process.env.PATH}`, HOME: join(top, 'home'), LANG: 'C', GIT_CONFIG_NOSYSTEM: '1' };
  const git = (dir, args, at = Date.now() - H) => { const d = `${Math.floor(at / 1000)} +0000`; return execFileSync('git', ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: join(top, dir), env: { ...env, GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); };
  const script = (name, text) => writeFileSync(join(top, 'bin', name), `#!/bin/sh\n${text}\n`, { mode: 0o755 });
  // The fake gh answers per project name from gh/<name>.json and writes its argument count to gh.log.
  script('gh', `echo call >> '${top}/gh.log'\nfor a in "$@"; do case "$a" in name=*) n="\${a#name=}";; esac; done\nif [ -f "${top}/gh/$n.json" ]; then cat "${top}/gh/$n.json"; else echo "no such project" >&2; exit 1; fi`);
  const ghSays = (name, { open = [], done = [] } = {}) => writeFileSync(join(top, 'gh', `${name}.json`), JSON.stringify({ data: { rateLimit: { cost: 2, remaining: 4000, resetAt: iso(Date.now() + H) }, repository: { open: { totalCount: open.length, pageInfo: { hasNextPage: false }, nodes: open }, done: { totalCount: done.length, pageInfo: { hasNextPage: false }, nodes: done } } } }));
  const commit = (dir, subject, at) => { git(dir, ['commit', '-q', '--allow-empty', '-m', subject], at); return git(dir, ['rev-parse', 'HEAD']); };
  const branch = (dir, name, from, subjects, at) => { git(dir, ['checkout', '-q', '-b', name, from]); return subjects.map((s) => commit(dir, s, at)); };
  const init = (dir, trunk) => { mkdirSync(join(top, dir)); git(dir, ['init', '-q']); git(dir, ['symbolic-ref', 'HEAD', `refs/heads/${trunk}`]); commit(dir, 'start', Date.now() - 90 * H); };
  return { top, env, git, script, ghSays, commit, branch, init };
}

const { createDeskServer } = SERVER; const branchesEnabled = (c) => SERVER.branchesEnabled?.(c); // a missing export fails one section, not the file
const CFG = (branches = {}) => ({ users: ['owner1', 'guest1', 'agent1'], owners: ['owner1'], agents: ['agent1'], maxBuilding: 8, similarAt: 0.5, models: {}, branches: { enabled: true, repos: [], ...branches } });
const PASS = 'correct horse battery';
// A reader made of plain data: it counts what the route asks of it.
const row = (id, branch) => ({ id: id.repeat(16), branch, machines: ['qserver'], tip: 'a'.repeat(40), tipAt: 1, subject: 'plain', title: 'plain', ticket: null, ahead: 1, worktree: 'none', pr: null, state: 'open', at: 'local', movedAt: 1, stuck: null, cells: {} });
function plainReader() {
  const hidden = { open: [row('1', 'work/open')], beta: [row('2', 'work/secret-beta')] }; const asked = { watch: 0, view: 0 };
  const view = (want = {}) => ({ enabled: true, now: 1, refreshMs: 60000, reading: false, shots: true, stages: [], machines: [], repos: [['shared', false, hidden.open], ['secret-beta', true, hidden.beta], ['unsaid', undefined, []]].map(([name, priv, rows]) => ({ name, ...(priv === undefined ? {} : { private: priv }), collapsed: false, na: [], read: {}, counts: { total: 1200 }, rows: want.all && want.repo === name ? Array.from({ length: 1200 }, (_, i) => ({ ...rows[0], id: String(i).padStart(16, '0') })) : rows })) });
  return { asked, enabled: true, calls: () => 0, view: (w) => { asked.view++; return view(w); }, watch: async (w) => { asked.watch++; return view(w); }, shotSource: () => null };
}
async function listen(t, server) { await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); }); return `http://127.0.0.1:${server.address().port}`; }
async function desk(t, { config = {}, branches = null, publicMode = false } = {}) {
  let passcodes = null; if (publicMode) { const d = mkdtempSync(join(tmpdir(), 'brn-t4-pass-')); t.after(() => rmSync(d, { recursive: true, force: true })); passcodes = openPasscodes(join(d, 'passcodes.json')); for (const u of ['owner1', 'guest1']) passcodes.set(u, PASS); }
  const base = await listen(t, createDeskServer(openStore(':memory:', CFG(config)), { publicMode, passcodes, branches })); const jar = {};
  const call = async (path, user = 'owner1', init = {}) => { const headers = { ...(init.headers ?? {}) }; if (publicMode) { if (user) { if (!jar[user]) { const l = await fetch(base + '/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user, passcode: PASS }) }); assert.equal(l.status, 200); jar[user] = l.headers.get('set-cookie').split(';')[0]; } headers.cookie = jar[user]; } } else headers['x-desk-user'] = user;
    const res = await fetch(base + path, { redirect: 'manual', ...init, headers }); const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* not json */ } return { status: res.status, text, json, headers: res.headers }; }; return { base, call };
}
const names = (r) => r.json.repos.map((p) => p.name);

test('BRN-T4 s1 off: the page probe answers "enabled false" with 200, a shot is 404', async (t) => {
  assert.deepEqual([branchesEnabled({}), branchesEnabled({ branches: { enabled: 'yes' } }), branchesEnabled({ branches: { enabled: true } })], [false, false, true]);
  const d = await desk(t, { config: { enabled: false } }); for (const q of ['', '?peek=1', '?repo=alpha&all=1']) { const r = await d.call('/api/branches' + q); assert.equal(r.status, 200, q); assert.deepEqual(r.json, { enabled: false, repos: [] }, q); } assert.equal((await d.call('/api/branches/shot?id=' + '1'.repeat(16))).status, 404);
  const example = JSON.parse(readFileSync(new URL('../config.example.json', import.meta.url), 'utf8')); assert.equal(example.branches.enabled, false); assert.equal(example.branches.ownersOnly, true); assert.deepEqual(example.branches.repos, []);
});
test('BRN-T4 s2 who may ask: a known user here, a signed-in person on the public address', async (t) => {
  const local = await desk(t, { branches: plainReader() }); assert.equal((await local.call('/api/branches')).status, 200); assert.equal((await local.call('/api/branches', 'stranger')).status, 403); assert.equal((await local.call('/api/branches/shot?id=x', 'stranger')).status, 403);
  const pub = await desk(t, { branches: plainReader(), publicMode: true }); for (const p of ['/api/branches', '/api/branches?peek=1', '/api/branches/shot?id=' + '1'.repeat(16)]) { assert.equal((await pub.call(p, null)).status, 401, p); assert.equal((await pub.call(p, null, { headers: { 'x-desk-user': 'owner1' } })).status, 401, `${p} with only a name`); } assert.equal((await pub.call('/api/branches')).status, 200);
});
test('BRN-T4 s3 ownersOnly (the default): on the public address a non-owner gets only the projects marked not private', async (t) => {
  for (const config of [{}, { ownersOnly: true }, { ownersOnly: 'false' }]) { const pub = await desk(t, { config, branches: plainReader(), publicMode: true }); const g = await pub.call('/api/branches', 'guest1'); assert.deepEqual(names(g), ['shared']); assert.equal(g.json.shots, false); assert.doesNotMatch(g.text, /secret-beta|unsaid/); assert.deepEqual(names(await pub.call('/api/branches', 'guest1')), ['shared']); assert.deepEqual(names(await pub.call('/api/branches')), ['shared', 'secret-beta', 'unsaid']); assert.equal((await pub.call('/api/branches')).json.shots, true); }
  const local = await desk(t, { branches: plainReader() }); assert.deepEqual(names(await local.call('/api/branches', 'guest1')), ['shared', 'secret-beta', 'unsaid']);
});
test('BRN-T4 s3 a private project asked for by name answers like a name that does not exist', async (t) => {
  const pub = await desk(t, { branches: plainReader(), publicMode: true }); const a = await pub.call('/api/branches?repo=secret-beta&all=1', 'guest1'); const b = await pub.call('/api/branches?repo=nowhere&all=1', 'guest1'); assert.deepEqual([a.status, a.json.error, a.text], [400, 'bad_query', b.text]); assert.equal(b.status, 400); assert.equal((await pub.call('/api/branches?repo=secret-beta&all=1')).status, 200);
});
test('BRN-T4 s4 ownersOnly false (owner Q9 "everyone for now"): every signed-in person gets all projects; sign-in still holds', async (t) => {
  const pub = await desk(t, { config: { ownersOnly: false }, branches: plainReader(), publicMode: true }); const g = await pub.call('/api/branches', 'guest1'); assert.deepEqual(names(g), ['shared', 'secret-beta', 'unsaid']); assert.equal(g.json.shots, true); assert.equal((await pub.call('/api/branches', null)).status, 401); assert.equal((await pub.call('/api/branches?repo=secret-beta&all=1', 'guest1')).status, 200); assert.equal((await pub.call('/api/branches?repo=nowhere', 'guest1')).status, 400);
});
test('BRN-T4 s5 reading only: no write method, unknown values are 400, peek never starts a read', async (t) => {
  const r = plainReader(); const d = await desk(t, { branches: r }); for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) for (const p of ['/api/branches', '/api/branches/shot?id=' + '1'.repeat(16)]) assert.equal((await d.call(p, 'owner1', { method })).status, 404, `${method} ${p}`); assert.equal(r.asked.watch, 0);
  await d.call('/api/branches?peek=1'); assert.equal(r.asked.watch, 0, 'peek'); await d.call('/api/branches'); assert.equal(r.asked.watch, 1); for (const q of ['repo=', 'repo=Shared', 'repo=../shared', 'repo=%3Cb%3E', 'repo=__proto__']) assert.equal((await d.call('/api/branches?' + q)).status, 400, q); for (const id of ['', 'x', '1'.repeat(15), '1'.repeat(17), 'G'.repeat(16), '../../etc/passwd']) assert.equal((await d.call('/api/branches/shot?id=' + encodeURIComponent(id))).status, 400, id); assert.equal(r.asked.watch, 1, 'a refused question reads nothing');
});
test('BRN-T4 s6 all rows only for the asked project, 800 at most', async (t) => {
  const d = await desk(t, { branches: plainReader() }); const v = (await d.call('/api/branches?repo=shared&all=1')).json.repos; assert.deepEqual(v.map((p) => p.rows.length), [800, 1, 0]); assert.deepEqual((await d.call('/api/branches?repo=shared')).json.repos.map((p) => p.rows.length), [1, 1, 0], 'all is asked for by its own word');
});
test('BRN-T4 s7 a real project through the real reader: no folder, email or remote address in the answer; the board does not carry the setup', async (t) => {
  let B = null; try { B = await import('../src/branches.mjs'); } catch { /* the reader is not in yet */ } assert.ok(B, 'src/branches.mjs loads');
  const x = gitBox(t, 'brn-t4-'); x.init('alpha', 'main'); x.branch('alpha', 'work/a', 'main', ['one']); x.git('alpha', ['checkout', '-q', '--detach', 'main']); x.git('alpha', ['worktree', 'add', '-q', join(x.top, 'wt', 'a'), 'work/a']); x.git('alpha', ['remote', 'add', 'gh', 'git@example.com:acme/alpha.git']); x.ghSays('alpha');
  const block = { enabled: true, replayHome: join(x.top, 'replay'), shots: { roots: [join(x.top, 'wt')] }, repos: [{ name: 'alpha', dir: join(x.top, 'alpha'), main: 'main' }] }; const b = B.openBranches({ config: CFG(block), example: {}, dataDir: join(x.top, 'data'), home: join(x.top, 'home'), tickets: () => [], env: x.env, now: Date.now });
  const d = await desk(t, { config: block, branches: b }); assert.equal((await d.call('/api/branches?peek=1')).json.repos.length <= 1, true); let r = null; for (let i = 0; i < 500; i++) { r = await d.call('/api/branches'); if (!r.json.reading && r.json.repos[0]?.rows.length) break; await nap(20); } assert.equal(r.json.repos[0].rows[0].branch, 'work/a'); assert.equal(r.json.shots, true);
  for (const text of [r.text, (await d.call('/api/branches?repo=alpha&all=1')).text]) { assert.ok(!text.includes(x.top)); assert.doesNotMatch(text, /@|\/home|replay|example\.com/); } const board = await d.call('/api/board'); assert.equal(board.status, 200); assert.ok(!board.text.includes(x.top), 'the board answer holds no folder of this page');
});

test('BRN-T4 s8 free text: folders after any character and tokens are masked for every caller; https links stay whole; a branch name loses only a token', async (t) => {
  const at = (root) => `/${root}/someone/secret-place`; const tok = [`gh${'p_'}abcd1234efgh`, `gh${'o_'}abcd1234efgh`, `github${'_pat_'}abcd1234`, `sk${'-ant-'}abcd-1234`]; const link = `https://example.com/${'home'}/page/one`; const name = `feature/${'home'}/page`; const x = { ...plainReader() }; const plain = x.view;
  const bad = { ...row('1', name), title: `see:${at('home')} and (${at('Users')}) and x${at('root')} and ${link}`, subject: `key ${tok.join(' and ')}, a/b is fine`, pr: { number: 1, url: `https://github.com/${'home'}/root/pull/1`, title: `=${at('home')}`, base: 'root/dev' } }; const tokened = { ...row('2', `work/${tok[0]}`) };
  x.view = (w) => { const v = plain(w); v.repos[0].rows = [bad, tokened]; return v; }; x.watch = async (w) => x.view(w);
  for (const [publicMode, user] of [[false, 'owner1'], [true, 'owner1'], [true, 'guest1']]) { const d = await desk(t, { config: { ownersOnly: false }, branches: x, publicMode }); const r = await d.call('/api/branches', user); const who = `${user} ${publicMode ? 'public' : 'local'}`; assert.equal(r.status, 200); assert.ok(!r.text.includes('secret-place'), `${who}: a folder`); assert.ok(!r.text.includes('abcd'), `${who}: a token`); const [a, b] = r.json.repos[0].rows; assert.equal(a.branch, name, who); assert.ok(a.title.includes(link), `${who}: ${a.title}`); assert.equal(a.pr.url, bad.pr.url); assert.equal(a.pr.base, 'root/dev'); assert.match(a.subject, /a\/b is fine$/); assert.match(b.branch, /^work\//); }
});
