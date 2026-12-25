// DGM-T5 [sev:high] Dev Desk T-0252: the harness diagram reads which guard is wired where, which runner has its hook, and files of a branch.
// Owner words (verbatim): "and more such loop , harness , groag need to bvisble there"
// DGM-T5 s1 wired, partly, off, not wired, each with its event, matcher and label.
// DGM-T5 s2 a settings file that cannot be read is "could not be read", never "not wired".
// DGM-T5 s3 a hook counts by its whole file name, in a hook command only. s4 nothing else of a settings file comes out.
// DGM-T5 s3b what Claude Code does not run is not wired: events at the top, another type, a remark, all hooks disabled.
// DGM-T5 s5 the runners: 4 of 6, none, not readable; look-alike lines. s6 the env value is never in the result.
// DGM-T5 s7 a real git repository: the text of a branch, gone files, no filter program is run.
// DGM-T5 s8 a bad ref or path is refused before git starts. s9 one look-up a scan; a text is read again only when the branch moved.
// DGM-T5 s10 a failure is not kept and says a code only. s11 all commands of a scan share 4 s. s12 no shell, short errors, a clean environment.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const V = 'ZEBRA-VALUE';
const part = async (name) => { const m = await import('../src/docs-graph-hooks.mjs'); assert.equal(typeof m[name], 'function', `${name} is exported`); return m[name]; };
const UNREAD = { code: 'unread', text: 'could not be read' };

// ---- settings files
const cmd = (name) => ({ type: 'command', command: `python3 "$PROJECT/.claude/hooks/${name}"`, timeout: 5 });
const on = (name, event = 'PreToolUse', matcher = 'Bash') => ({ hooks: { [event]: [{ ...(matcher === null ? {} : { matcher }), hooks: [cmd(name)] }] } });
const file = (label, body) => ({ label, text: typeof body === 'string' || body === null ? body : JSON.stringify(body, null, 2) });
const G = 'tea-guard.py';
const both = { hook: G, in: ['dev', 'main'], off: ['off'] };
const texts = (dev, main, off = {}) => ({ dev: file('the dev branch', dev), main: file('main checkout', main), off: file('switched off', off) });

test('DGM-T5 s1 wired, partly, off, not wired', async () => {
  const hookOf = await part('hookOf');
  const all = hookOf(both, texts(on(G), on(G, 'Stop', null)));
  assert.deepEqual(all.mark, { code: 'wired', text: 'wired' });
  assert.deepEqual(all.where.map((w) => [w.label, w.event, w.matcher]), [['the dev branch', 'PreToolUse', 'Bash'], ['main checkout', 'Stop', 'any']]);
  assert.deepEqual(hookOf(both, texts(on(G), {})).mark, { code: 'partly', text: 'only the dev branch' });
  assert.deepEqual(hookOf(both, texts({}, on(G))).mark, { code: 'partly', text: 'only main checkout' });
  assert.deepEqual(hookOf(both, texts({}, on('other.py'), on(G).hooks)).mark, { code: 'off', text: 'off' }, 'the file of switched-off hooks has its events at the top');
  assert.deepEqual(hookOf(both, texts({}, {}, on(G))).mark, { code: 'off', text: 'off' }, 'or below "hooks"');
  assert.deepEqual(hookOf(both, texts({}, on('other.py'))).mark, { code: 'notwired', text: 'not wired' });
  assert.equal(hookOf(both, texts(on(G), on(G), on(G))).mark.code, 'wired', 'wired wins over off');
  const late = { hooks: { Stop: [{ hooks: [cmd('other.py')] }], PreToolUse: [{ matcher: 'Edit', hooks: [cmd('other.py')] }, { matcher: 'Write', hooks: [cmd('other.py'), cmd(G)] }] } };
  assert.deepEqual(hookOf({ hook: G, in: ['dev'] }, texts(late, {})).where.map((w) => [w.event, w.matcher]), [['PreToolUse', 'Write']], 'the last hook of the last group is found, with its own matcher');
});

test('DGM-T5 s2 what cannot be read is not "not wired"', async () => {
  const hookOf = await part('hookOf');
  for (const [what, body] of [['no text', null], ['no JSON', '{ "hooks": '], ['empty', ''], ['a list', '[]'], ['null', 'null'], ['hooks is a word', { hooks: V }], ['an event is no list', { hooks: { Stop: {} } }], ['a group without hooks', { hooks: { Stop: [{ matcher: 'Bash' }] } }]]) {
    assert.deepEqual(hookOf({ hook: G, in: ['dev'] }, texts(body, {})).mark, UNREAD, what);
    assert.deepEqual(hookOf(both, texts(body, on(G))).mark, UNREAD, `${what}: "only main checkout" would be a guess`);
  }
  assert.deepEqual(hookOf({ hook: G, in: ['nowhere'] }, {}).mark, UNREAD, 'a file that was not handed in');
  assert.deepEqual(hookOf(both, texts({}, {}, null)).mark, UNREAD, 'off or not wired: not known');
  assert.equal(hookOf(both, texts(on(G), on(G), null)).mark.code, 'wired', 'the off file does not matter to a wired hook');
  const none = texts({}, {}); none.off = { label: 'switched off', text: null, gone: true };
  assert.equal(hookOf(both, none).mark.code, 'notwired', 'no file of switched-off hooks = nothing is switched off');
});

test('DGM-T5 s3 the whole name, in a hook command', async () => {
  const hookOf = await part('hookOf'); const code = (body, hook = G) => hookOf({ hook, in: ['dev'] }, texts(body, {})).mark.code;
  for (const name of [`old-${G}`, `${G}.bak`, `my${G}`, 'tea-guardXpy']) assert.equal(code(on(name)), 'notwired', name);
  assert.equal(code({ permissions: { allow: [`Bash(python3 hooks/${G})`] }, note: G }), 'notwired', 'a permission is no hook');
  assert.equal(code({ hooks: { PreToolUse: [{ matcher: G, hooks: [cmd('other.py')] }] } }), 'notwired', 'a matcher is no command');
  for (const command of [G, `python3 ~/hooks/${G}`, `python3 '/srv/hooks/${G}' --fast`, `"$P/${G}"`]) assert.equal(code({ hooks: { Stop: [{ hooks: [{ type: 'command', command }] }] } }), 'wired', command);
  assert.equal(code({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'python3', args: [`/srv/hooks/${G}`] }] }] } }), 'wired', 'the name as an argument');
});

test('DGM-T5 s3b what is written and does not run is not wired', async () => {
  const hookOf = await part('hookOf'); const mark = (dev, main = {}) => hookOf({ hook: G, in: ['dev', 'main'] }, texts(dev, main)).mark;
  assert.equal(mark(on(G).hooks).code, 'notwired', 'events at the top of a live settings file are not read by Claude Code');
  assert.equal(mark({ hooks: { Stop: [{ hooks: [{ type: 'prompt', command: G }] }] } }).code, 'notwired', 'another type');
  assert.equal(mark({ hooks: { Stop: [{ hooks: [{ type: 'command', command: `python3 other.py # was ${G}` }] }] } }).code, 'notwired', 'a remark');
  assert.deepEqual(mark({ ...on(G), disableAllHooks: true }), { code: 'off', text: 'off' });
  assert.deepEqual(mark({ ...on(G), disableAllHooks: true }, on(G)), { code: 'partly', text: 'only main checkout' });
  assert.equal(mark({ ...on(G), disableAllHooks: false }, on(G)).code, 'wired');
});

test('DGM-T5 s4 nothing else of the settings comes out', async () => {
  const hookOf = await part('hookOf');
  const body = { env: { A_KEY: V }, permissions: { allow: [V] }, hooks: { PreToolUse: [{ matcher: `Bash /srv/${V}`, hooks: [{ type: 'command', command: `KEY=${V} python3 /srv/${V}/${G} --pass ${V}` }] }], [`/srv/${V}`]: [{ hooks: [cmd(G)] }] } };
  const got = hookOf({ hook: G, in: ['dev'] }, texts(body, {})); assert.equal(got.mark.code, 'wired');
  const out = JSON.stringify(got); assert.ok(!out.includes(V), out); assert.ok(!out.includes('python3'), out);
  const bad = JSON.stringify(hookOf({ hook: G, in: ['dev'] }, texts(`{ "a": ${V} }`, {}))); assert.ok(!bad.includes(V), `a parse error quotes the file: ${bad}`);
});

// ---- env files
const KEY = 'JOB_HOOK'; const six = { env: KEY, in: ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'], holds: 'job-started.sh', say: 'runners' };
const HAS = `LANG=C\n${KEY}=/srv/${V}/job-started.sh\n`; const NOT = 'LANG=C\n';
const runners = (...bodies) => Object.fromEntries(bodies.map((text, i) => [`r${i + 1}`, { label: `runner ${i + 1}`, text }]));

test('DGM-T5 s5 the runners', async () => {
  const envOf = await part('envOf'); const four = envOf(six, runners(HAS, HAS, NOT, HAS, NOT, HAS));
  assert.deepEqual([four.mark.text, four.have, four.of], ['4 of 6 runners', 4, 6]);
  const all = envOf(six, runners(HAS, HAS, HAS, HAS, HAS, HAS)); assert.deepEqual([all.mark.code, all.have, all.of], ['wired', 6, 6]);
  const none = envOf(six, runners(NOT, NOT, NOT, NOT, NOT, NOT)); assert.deepEqual([none.mark, none.have], [{ code: 'notwired', text: 'not wired' }, 0]);
  for (const bodies of [[null, NOT, NOT, NOT, NOT, NOT], [HAS, HAS, null, HAS, HAS, HAS], [null, null, null, null, null, null], [HAS]]) assert.deepEqual(envOf(six, runners(...bodies)).mark, UNREAD, `${bodies.length} files handed in`);
  const one = (text) => envOf({ ...six, in: ['r1'] }, runners(text)).have;
  for (const line of [`#${KEY}=/srv/job-started.sh`, `# ${KEY}=/srv/job-started.sh`, `${KEY}_OLD=/srv/job-started.sh`, `MY_${KEY}=/srv/job-started.sh`, `${KEY}=/srv/other.sh`, `${KEY}=\nNEXT=/srv/job-started.sh`, `${KEY}=/srv/old-job-started.sh`, `${KEY}=/srv/job-started.sh.bak`]) assert.equal(one(`A=1\n${line}\n`), 0, line);
  assert.equal(one(`${KEY}=/srv/job-started.sh\n${KEY}=/srv/other.sh\n`), 0, 'the last one wins'); assert.equal(one(`${KEY}=/srv/other.sh\n${KEY}=/srv/job-started.sh\n`), 1);
  assert.equal(one(`A=1\r\n${KEY}=/srv/job-started.sh\r\n`), 1, 'line ends of the other kind'); assert.equal(one(`${KEY}=/srv/job-started.sh`), 1, 'no line end');
});

test('DGM-T5 s6 the env value stays inside', async () => {
  const envOf = await part('envOf');
  for (const t of [runners(HAS, HAS, HAS, HAS, HAS, HAS), runners(HAS, NOT, NOT, NOT, NOT, NOT), runners(`${KEY}=${V}`, NOT, NOT, NOT, NOT, NOT), runners(HAS, null, NOT, NOT, NOT, NOT)]) {
    const out = JSON.stringify(envOf(six, t)); assert.ok(!out.includes(V), out); assert.ok(!out.includes('/srv/'), out);
  }
});

// ---- git: a made-up repository in a temp folder
const CLEAN = { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Marlowe', GIT_AUTHOR_EMAIL: 'marlowe@example.com', GIT_COMMITTER_NAME: 'Marlowe', GIT_COMMITTER_EMAIL: 'marlowe@example.com' };
function repoOf(t, files) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'dgm-t5-'))); t.after(() => rmSync(root, { recursive: true, force: true }));
  const repo = join(root, 'shop'); mkdirSync(repo);
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { env: { ...CLEAN, HOME: root }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const commit = (more) => { for (const [p, body] of Object.entries(more)) { mkdirSync(dirname(join(repo, p)), { recursive: true }); writeFileSync(join(repo, p), body); git('add', '--', p); } git('commit', '-q', '-m', 'step'); };
  git('init', '-q'); git('checkout', '-q', '-b', 'work'); commit(files);
  return { root, repo, git, commit };
}
// The real run with a list of what it was asked.
const watched = async () => { const run = (await part('scanRun'))({ ms: 60000 }); const calls = []; const f = (c, args, o) => { calls.push([c, ...args]); return run(c, args, o); }; f.calls = calls; f.count = (word) => calls.filter((c) => c.includes(word)).length; return f; };

test('DGM-T5 s7 files of a branch', async (t) => {
  const gitText = await part('gitText'); const text = 'first\n  café €\n\n';
  const { root, repo, git, commit } = repoOf(t, { 'conf/set.json': text, 'a b.txt': 'blank\n' });
  git('checkout', '-q', '-b', 'side'); commit({ 'conf/set.json': 'side\n' }); git('update-ref', 'refs/remotes/gh/dev', 'work'); writeFileSync(join(repo, 'conf/set.json'), 'not committed\n');
  const run = await watched(); const get = (ref, path, at = repo) => gitText({ repo: at, ref, path }, run, new Map());
  assert.equal(get('gh/dev', 'conf/set.json').text, text, 'the branch, not the folder; each sign as written');
  assert.equal(get('side', 'conf/set.json').text, 'side\n');
  const gone = get('gh/dev', 'conf/none.json'); assert.deepEqual([gone.text, gone.code, gone.gone], [null, 'gone', true]);
  for (const [what, got] of [['no such branch', get('nowhere', 'conf/set.json')], ['no repository', get('gh/dev', 'conf/set.json', join(root, 'none'))]]) { assert.equal(got.text, null, what); assert.ok(!got.gone, `${what}: not known, so not "gone"`); assert.match(got.code, /^[A-Za-z][A-Za-z0-9_]{0,39}$/); assert.ok(!JSON.stringify(got).includes(root), what); }
  // A text filter named by the repository is a program. git show starts it; the reader must not.
  const ran = join(root, 'filter-ran'); const filter = join(root, 'filter.sh'); writeFileSync(filter, `#!/bin/sh\ntouch '${ran}'\ncat "$1"\n`); chmodSync(filter, 0o755);
  writeFileSync(join(repo, '.gitattributes'), '*.json diff=odd\n'); git('config', 'diff.odd.textconv', filter);
  git('show', '--textconv', 'work:conf/set.json'); assert.ok(existsSync(ran), 'the trap works'); rmSync(ran);
  assert.equal(get('work', 'conf/set.json').text, text); assert.ok(!existsSync(ran), 'no program of the repository ran');
});

test('DGM-T5 s8 a bad ref or path never reaches git', async () => {
  const gitText = await part('gitText'); let asked = 0; const run = () => { asked++; return ''; };
  const bad = (o, what) => { const got = gitText({ repo: '/srv/shop', ref: 'dev', path: 'a.txt', ...o }, run, new Map()); assert.equal(got.text, null, what); assert.equal(got.code, 'bad_git', what); assert.ok(!got.gone, what); assert.equal(asked, 0, `git was started for ${what}`); };
  for (const ref of ['--x', '-x', '--output=/srv/x', 'a..b', '..', '', 'dev:a.txt', 'dev x', 'dev\nx', undefined, 7]) bad({ ref }, `ref ${JSON.stringify(ref)}`);
  for (const path of ['--x', '-x', '../a.txt', 'a/../../b', 'a/..', '/etc/hosts', '', 'a\nb', undefined, 7]) bad({ path }, `path ${JSON.stringify(path)}`);
  for (const repo of ['', '-x', 'shop', undefined]) bad({ repo }, `repo ${JSON.stringify(repo)}`);
});

test('DGM-T5 s9 one look-up a scan, a second read only after the branch moved', async (t) => {
  const gitText = await part('gitText'); const { repo, commit } = repoOf(t, { 'a.txt': 'a1\n', 'b.txt': 'b1\n' }); const kept = new Map();
  const scan = async () => { const run = await watched(); const got = ['a.txt', 'b.txt', 'a.txt'].map((path) => gitText({ repo, ref: 'work', path }, run, kept).text); return { got, look: run.count('rev-parse'), read: run.count('cat-file') }; };
  assert.deepEqual(await scan(), { got: ['a1\n', 'b1\n', 'a1\n'], look: 1, read: 2 }, 'two files of one commit are two texts');
  assert.deepEqual(await scan(), { got: ['a1\n', 'b1\n', 'a1\n'], look: 1, read: 0 }, 'the branch stands still');
  commit({ 'a.txt': 'a2\n' }); assert.deepEqual(await scan(), { got: ['a2\n', 'b1\n', 'a2\n'], look: 1, read: 2 }, 'the branch moved');
});

test('DGM-T5 s10 a failure is not kept', async (t) => {
  const gitText = await part('gitText'); const { repo } = repoOf(t, { 'a.txt': 'a1\n' }); const kept = new Map(); const ask = { repo, ref: 'work', path: 'a.txt' };
  for (const word of ['rev-parse', 'cat-file']) {
    const real = await watched(); const late = (c, args, o) => { if (args.includes(word)) throw Object.assign(new Error(`${V} ${args.join(' ')}`), { code: 'ETIMEDOUT' }); return args.includes('rev-parse') ? real(c, args, o) : ''; };
    const got = gitText(ask, late, kept); assert.equal(got.text, null, word); assert.equal(got.code, 'ETIMEDOUT', word); assert.ok(!got.gone, 'late is not gone'); const out = JSON.stringify(got); assert.ok(!out.includes(V) && !out.includes(repo), out);
  }
  assert.equal(gitText(ask, await watched(), kept).text, 'a1\n', 'the next scan reads it');
});

test('DGM-T5 s11 all commands of one scan share 4 s', async () => {
  const scanRun = await part('scanRun'); let clock = 1000; const got = []; let takes = 1500;
  const run = scanRun({ now: () => clock, exec: (c, args, o) => { got.push(o.timeout); clock += takes; return 'x'; } });
  assert.equal(run('git', ['a']), 'x'); run('git', ['b']); run('git', ['c'], { ms: 2000 }); assert.deepEqual(got, [3000, 2500, 1000], 'never more than what is left');
  assert.throws(() => run('git', ['d']), (e) => e.code === 'budget'); assert.equal(got.length, 3, 'nothing left: not started');
  const next = []; scanRun({ now: () => clock, exec: (c, a, o) => { next.push(o.timeout); return ''; } })('crontab', ['-l'], { ms: 2000 }); assert.deepEqual(next, [2000], 'a new scan has its own 4 s');
  const gitText = await part('gitText'); const spent = gitText({ repo: '/srv/shop', ref: 'dev', path: 'a.txt' }, run, new Map()); assert.deepEqual([spent.text, spent.code, Boolean(spent.gone)], [null, 'budget', false]);
});

test('DGM-T5 s12 no shell, short errors, a clean environment', async (t) => {
  const scanRun = await part('scanRun'); const { root, repo } = repoOf(t, { 'a.txt': 'a1\n' }); const run = scanRun({ ms: 60000 });
  const mark = join(root, 'shell-ran'); assert.equal(run('echo', [`$(touch ${mark})`, `; touch ${mark}`]).trim(), `$(touch ${mark}) ; touch ${mark}`); assert.ok(!existsSync(mark));
  const fails = (why, code, f) => assert.throws(f, (e) => { assert.match(String(e.code), code, why); const all = [e.message, e.stack.split('\n')[0], JSON.stringify(e), String(e.cause ?? ''), String(e.stderr ?? ''), String(e.spawnargs ?? '')].join(' '); assert.ok(!all.includes(V) && !all.includes(root), `${why}: ${all}`); return true; });
  fails('git says no', /^exit_128$/, () => run('git', ['-C', join(root, V), 'status']));
  fails('no such program', /^ENOENT$/, () => run(join(root, V), []));
  fails('too much text', /^ENOBUFS$/, () => run('head', ['-c', '5000', '/dev/zero'], { max: 1000 }));
  const from = Date.now(); fails('too late', /^ETIMEDOUT$/, () => run('sleep', ['20'], { ms: 200 })); assert.ok(Date.now() - from < 10000, 'the command was stopped');
  const old = process.env.GIT_DIR; t.after(() => { if (old === undefined) delete process.env.GIT_DIR; else process.env.GIT_DIR = old; });
  process.env.GIT_DIR = join(root, 'none'); const gitText = await part('gitText');
  assert.equal(gitText({ repo, ref: 'work', path: 'a.txt' }, scanRun(), new Map()).text, 'a1\n', 'a GIT_DIR of the desk does not turn the reader to another repository');
});
