// CON-T1 (T-0425, [sev: critical]): the one shape of a connector. "everything should be connected in a structured fashion" (owner).
// s1 the exact config for one connector of each kind (the table of the plan, 1a) · s2 no connector that gives a key = the same object back
// s3 config.json wins, and shadowed() says so · s4 each type refuses hostile values · s5 kinds, names, keys, tokens, secret fields
// s6 a whole file: one fault refuses it, a fault holds no value · s7 siteOf and isHere
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KINDS, KIND_IDS, LATER, LIMITS, NOT_MACHINES, TYPES, checkConnector, checkFile, isHere, looksSecret, overlay, shadowed, siteOf } from '../src/connectors-contract.mjs';

const HASH = 'ab'.repeat(32), base = () => ({ users: ['owner'], owners: ['owner'] });
const claude = { kind: 'claude', name: 'main', configDir: '~/.claude-work', accountsDir: '~/.claude-work-accounts' };
const server = { kind: 'server', name: 'build box', host: 'server.example.com', port: 2222, user: 'someone', keyPath: '~/.ssh/id_desk', deployFile: '/srv/app/last-sha', machine: 'buildbox', inboxHash: HASH };
const repo = { kind: 'repo', name: 'my-app', path: '/home/someone/my-app', remote: 'origin', github: 'someone/my-app', dev: 'origin/main', server: 'build box' };
const github = { kind: 'github', name: 'someone', login: 'someone', configDir: '~/.config/gh-someone' };
const pub = { kind: 'public', name: 'desk', url: 'https://desk.example.com', port: 4790 };
const deploy = { kind: 'ssh', host: 'server.example.com', path: '/srv/app/last-sha', from: 'dev', port: 2222, user: 'someone', keyPath: '~/.ssh/id_desk' };
const row = { name: 'my-app', dir: '/home/someone/my-app', remote: 'origin', github: 'someone/my-app', dev: 'origin/main', private: true, deploy };
const codes = (c, o) => checkConnector(c, o).map((f) => f.code), ok = (c) => assert.deepEqual(checkConnector(c), [], JSON.stringify(c));

test('s1 one connector of each kind gives exactly the keys of the plan', () => {
  const inbox = { tokenHashes: { buildbox: HASH } };
  const want = [
    ['claude', [claude], { paths: { claudeDir: '~/.claude-work', accountsDir: '~/.claude-work-accounts' } }],
    ['server alone', [server], { inbox }],
    ['repo with its server', [server, repo], { inbox, branches: { repos: [row], enabled: true } }],
    ['repo with its GitHub', [server, repo, github], { inbox, branches: { repos: [{ ...row, ghDir: '~/.config/gh-someone' }], enabled: true } }],
    ['GitHub with a token only', [server, repo, { kind: 'github', name: 'someone', login: 'someone', secrets: { token: true } }], { inbox, branches: { repos: [row], enabled: true } }],
    ['public', [pub], { public: { port: 4790, host: '127.0.0.1', url: 'https://desk.example.com', secureCookie: true, origins: ['desk.example.com'] } }],
  ];
  for (const [what, list, more] of want) {
    const config = base(), before = structuredClone(config), got = overlay(config, list);
    assert.deepEqual(got, { ...base(), ...more }, what); assert.deepEqual(config, before, `${what}: the input is not changed`);
  }
  const some = { ...base(), system: { machines: ['other'] }, repos: ['first'], branches: { repos: [{ name: 'first', dir: '/a' }] } }, got = overlay(some, [server, repo]);
  assert.deepEqual(got.system.machines, ['other', 'buildbox']); assert.deepEqual(got.repos, ['first', '/home/someone/my-app'], 'repos is a list of folders, never of names');
  for (const have of ['/home/someone/my-app', '/home/someone/my-app/']) assert.deepEqual(overlay({ ...base(), repos: [have] }, [repo]).repos, [have], 'the same folder is not added twice');
  assert.deepEqual(overlay({ ...base(), repos: ['~/my-app'] }, [{ ...repo, path: '~/my-app/' }]).repos, ['~/my-app']); assert.deepEqual(overlay({ ...base(), repos: [] }, [{ ...repo, path: '~/my-app' }]).repos, ['~/my-app'], 'the path as it was given');
  assert.equal(Object.hasOwn(overlay(base(), [repo]), 'repos'), false, 'no list = all folders, left so');
  assert.deepEqual(got.branches.repos.map((r) => r.name), ['first', 'my-app']);
  assert.equal(overlay(base(), [{ ...server, deployFile: undefined, name: 'x' }, { ...repo, server: 'x' }]).branches.repos[0].deploy, undefined);
  assert.equal(overlay({ ...base(), flow: { localMachine: { id: 'buildbox' } } }, [server, pub]).inbox, undefined, 'this machine needs no token');
});

test('s2 a connector that gives no key gives the same object back', () => {
  for (const list of [[], null, [{ kind: 'notify', name: 'phone' }], [{ kind: 'public', name: 'desk', url: 'https://desk.example.com' }], [{ kind: 'repo', name: 'my-app', url: 'https://github.com/someone/my-app.git' }],
    [{ kind: 'server', name: 's', host: 'server.example.com' }], [{ kind: 'github', name: 'g', login: 'someone' }], [{ ...server, host: '-oProxyCommand=x' }]]) { const c = base(); assert.equal(overlay(c, list), c, JSON.stringify(list)); }
});

test('s3 config.json wins over a connector, whole and also with false', () => {
  const config = { ...base(), paths: { claudeDir: '/opt/c', accountsDir: null }, public: { port: 1, host: '0.0.0.0', url: 'x', secureCookie: false, origins: ['desk.example.com'] },
    branches: { enabled: false, repos: [{ name: 'My App', dir: '/other' }] }, inbox: { tokenHashes: { buildbox: 'cd'.repeat(32) } } };
  const mine = [{ ...claude, id: 'c_1' }, { ...server, id: 'c_2' }, { ...repo, id: 'c_3' }, { ...pub, id: 'c_4' }];
  assert.equal(overlay(config, mine), config);
  assert.deepEqual(shadowed(config, mine).map((r) => [r.id, r.keys]), [['c_1', ['paths.claudeDir', 'paths.accountsDir']], ['c_2', ['inbox.tokenHashes']], ['c_3', ['branches.repos', 'branches.enabled']], ['c_4', ['public.port']]]);
  assert.deepEqual(shadowed(base(), mine), []);
  const out = overlay({ ...base(), branches: { enabled: false } }, [repo]); assert.equal(out.branches.enabled, false); assert.equal(out.branches.repos.length, 1);
  const off = { ...base(), branches: { enabled: false } }, url = { kind: 'repo', id: 'c_6', name: 'by-url', url: 'https://github.com/someone/my-app.git' };
  assert.deepEqual(shadowed(off, [{ ...repo, id: 'c_5' }, url]), [{ id: 'c_5', name: 'my-app', keys: ['branches.enabled'] }], 'a repo with a folder loses to branches.enabled false; one without a folder gives nothing anyway');
  for (const branches of [undefined, {}, { enabled: true }]) assert.deepEqual(shadowed({ ...base(), branches }, [{ ...repo, id: 'c_5' }]), []);
  const odd = { ...server, machine: 'constructor' }; assert.equal(Object.hasOwn(overlay({ ...base(), inbox: { tokenHashes: {} } }, [odd]).inbox.tokenHashes, 'constructor'), true); assert.deepEqual(shadowed({ inbox: { tokenHashes: {} } }, [odd]), []);
});

test('s4 each type refuses what a reader would refuse or a child would take as an option', () => {
  const bad = { host: ['-oProxyCommand=x', 'a@b', 'a b', '', 'a;b', 'a\nb', ' a'], user: ['-l', 'a@b', '1a', 'a b'], port: [0, 65536, '22', 1.5, null], path: ['-F/x', '/a/../b', 'a/b', '/', '~', '~other/x', '/a\nb', '/..'],
    sshpath: ['/a b', '/a/../b', '/a..b', '~/x', '-x', '/a$x'], ref: ['--upload-pack=x', 'a..b', 'a'.repeat(101), 'a//b', '/a', 'a b'], remote: ['-x', '', 'a/b', 'a'.repeat(41)], slug: ['-R/x', 'a', 'a/b/c', 'a/'], login: ['-x', 'a_b', 'a'.repeat(40)],
    url: ['https://user:pass@example.com', 'https://user@example.com', 'https://example.com/?x=1', 'https://example.com/#x', 'ftp://example.com', 'example.com', '-x@example.com:a/b', 'git@-x:a/b', 'javascript:alert(1)'],
    machine: ['local', 'github', 'A', 'a_b', 'a'.repeat(21), '__proto__'], sha256: ['x', HASH.toUpperCase(), `${HASH}0`], text: ['-x', '', ' x', 'x'.repeat(61), 'a\u0000b'], words: [['-x'], ['a', ''], 'a', Array(21).fill('a')], flag: ['true', 1] };
  for (const [type, list] of Object.entries(bad)) for (const v of list) assert.equal(TYPES[type](v), false, `${type}: ${JSON.stringify(v)}`);
  assert.deepEqual(Object.keys(bad).sort(), Object.keys(TYPES).sort(), 'every type is looked at');
  const good = { host: 'server.example.com', user: 'some_one', port: 22, path: '~/a b/c', sshpath: '/srv/app/last-sha', ref: 'origin/release/1.0', remote: 'origin', slug: 'someone/my.app', login: 'some-one', url: 'git@example.com:someone/my-app.git', machine: 'mac', sha256: HASH, text: 'build box', words: ['CI', 'a b'], flag: false };
  for (const [type, v] of Object.entries(good)) assert.equal(TYPES[type](v), true, type);
  assert.equal(TYPES.ref('a'.repeat(100)), true);
});

test('s5 kinds, names, keys, token shapes and secret fields', () => {
  assert.deepEqual(KIND_IDS, ['server', 'repo', 'github', 'claude', 'public', 'notify']); assert.deepEqual(KIND_IDS.filter((k) => KINDS[k].optional), ['public', 'notify']);
  for (const c of [claude, server, repo, github, pub, { kind: 'notify', name: 'phone', url: LATER }, { ...github, token: LATER }, { ...server, machine: 'mac', inboxHash: undefined }]) ok(c);
  for (const c of [null, [], 'x', 1]) assert.deepEqual(codes(c), ['not_object']);
  for (const kind of ['constructor', '__proto__', 'x', undefined, ['server']]) assert.deepEqual(codes({ kind, name: 'x' }), ['bad_kind']);
  assert.deepEqual(codes(JSON.parse('{"kind":"github","name":"x","login":"someone","__proto__":{"a":1}}')), ['unknown_key']); assert.equal(checkConnector({ ...github, evil_name: 1 })[0].at, 'connector.?');
  assert.deepEqual(codes({ ...repo, name: 'my app!' }), ['bad_name']); assert.deepEqual(codes({ ...repo, name: 'a'.repeat(41) }), ['bad_name']); ok({ ...server, name: 'box! (big)' }); assert.deepEqual(codes({ ...server, name: '-x' }), ['bad_name']);
  const token = `ghp_${'a1B2'.repeat(9)}`; assert.deepEqual(codes({ ...github, name: token }), ['looks_secret']); assert.deepEqual(codes({ ...repo, ci: [token] }), ['looks_secret']); assert.equal(looksSecret('aB3'.repeat(14)), true); assert.equal(looksSecret('a-long-branch-name-that-says-what-it-does-2027'), false);
  for (const v of [token, '', 'later', 1, {}, true]) assert.deepEqual(codes({ ...github, token: v }), ['secret_in_file'], JSON.stringify(v));
  assert.deepEqual(codes({ kind: 'notify', name: 'x', url: 'https://hook.example.com/x' }), ['secret_in_file']);
  for (const machine of NOT_MACHINES) assert.ok(codes({ ...server, machine }).includes('reserved_machine'), machine);
  assert.deepEqual(codes({ ...server, machine: undefined }), ['hash_needs_machine']); assert.deepEqual(codes({ kind: 'repo', name: 'x' }), ['need_path_or_url']); assert.deepEqual(codes({ kind: 'server', name: 'x' }), ['missing']);
  assert.deepEqual(codes({ ...github, id: 'c_1', secrets: {} }), ['unknown_key', 'unknown_key']); assert.deepEqual(codes({ ...github, id: 'c_1', secrets: {}, test: null, addedAt: 'x', changedAt: 'x' }, { stored: true }), []);
});

test('s6 a file with one fault is refused whole, and no fault holds a value', () => {
  const good = checkFile({ version: 1, connectors: [server, repo, { ...github, token: LATER, configDir: null }] }); assert.equal(good.ok, true); assert.deepEqual(good.connectors[2], { kind: 'github', name: 'someone', login: 'someone' });
  const one = (data, at, code) => { const r = checkFile(data); assert.equal(r.ok, false); assert.deepEqual(r.connectors, []); assert.deepEqual(r.faults[0], { at, code }); };
  one(null, 'file', 'bad_file'); one({ version: 1, connectors: [], x: 1 }, 'file.?', 'unknown_key'); one({ version: 2, connectors: [] }, 'file.version', 'bad_version'); one({ version: 1, connectors: {} }, 'file.connectors', 'bad_file');
  one({ version: 1, connectors: Array(LIMITS.connectors + 1).fill(server) }, 'file.connectors', 'too_many'); one({ version: 1, connectors: [claude, { ...claude, name: 'two' }] }, 'connectors[1]', 'too_many_of_kind');
  one({ version: 1, connectors: [repo, { ...repo, name: 'MY_APP' }] }, 'connectors[1].name', 'double_name');
  const r = checkFile({ version: 1, connectors: [server, { ...github, token: 'MARKER-value' }, { ...github, MARKER: 1 }] }); assert.deepEqual(r.faults, [{ at: 'connectors[1].token', code: 'secret_in_file' }, { at: 'connectors[2].?', code: 'unknown_key' }]); assert.ok(!JSON.stringify(r).includes('MARKER'));
});

test('s7 this desk by name and folder', () => {
  assert.deepEqual(siteOf({}, { home: '/home/someone', zone: 'Europe/Paris' }), { machine: { id: 'local', label: 'This machine' }, old: { local: null, reporter: null }, claudeDir: '/home/someone/.claude', accountsDir: '/home/someone/.claude-accounts', projectsDir: '/home/someone/.claude/projects', sessionsDir: '/home/someone/.claude/sessions', credentialsFile: '/home/someone/.claude/.credentials.json', timeZone: 'Europe/Paris', title: 'Dev-orch' });
  const s = siteOf({ title: 'A desk', timeZone: 'UTC', paths: { claudeDir: '/opt/c/', accountsDir: '~/a' }, flow: { localMachine: { id: 'box', label: 'Box' } } }, { home: '/h' });
  assert.deepEqual([s.machine, s.projectsDir, s.accountsDir, s.timeZone, s.title], [{ id: 'box', label: 'Box' }, '/opt/c/projects', '/h/a', 'UTC', 'A desk']);
  assert.deepEqual([null, undefined, 'box', 'old-box', 'other', 'local'].map((n) => isHere(n, s)), [true, true, true, false, false, false]);
  // an old name counts only when the config says it
  const was = siteOf({ flow: { localMachine: { id: 'box' }, oldNames: { local: 'old-box', reporter: 'BAD NAME' } } }); assert.deepEqual(was.old, { local: 'old-box', reporter: null }); assert.equal(isHere('old-box', was), true); assert.equal(isHere('other', was), false);
});
