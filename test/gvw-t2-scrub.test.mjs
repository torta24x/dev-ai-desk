// GVW-T2 [sev:critical] Dev Desk T-0256: what is taken out of every text a guest gets.
// Lead, no owner words: "a guest gets nothing of private projects and no folder path, command or machine address, in any answer."
// GVW-T2 s1 folders. s2 tokens and emails. s3 http links and bare addresses. s4 what stays: https links, branch names, version texts.
// GVW-T2 s5 deep: lists, objects, keys; other values stay; the input is never changed. s6 a caller who is no guest gets his own object back.
// GVW-T2 s9 (security review) folders the config names, ~name, drive letters, more roots; a route stays. s10 machine names, user@host, host:port, private links.
// GVW-T2 s7 (K6) the name of a listed project that is not open. s8 (K6) the key of a ticket that is not open.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const at = '@'; // no address in one piece in this file
const CONFIG = { owners: ['own1'], branches: { repos: [
  { name: 'zzopen', dir: '/zz/zzopen', private: false }, { name: 'zzbeta-app', dir: '/zz/zzbeta-app', private: false },
  { name: 'zzclosed', dir: '/zz/zzcellar', private: true }, { name: 'personal-zzmine', dir: '/zz/zzmine' }, { name: 'zzbeta', dir: '/zz/zzbeta', private: true },
  { name: 'Zz Two Words', dir: '/zz/zztwo', private: true }, { name: 'zz.dot', dir: '/zz/zz.dot', private: true }] } };
const TICKETS = [{ key: 'T-0001', repo: 'zzopen' }, { key: 'T-0002', repo: 'zzclosed' }, { key: 'T-0003', repo: 'zzunlisted' }, { key: 'T-0004', repo: null }, { key: 'T-0012', repo: 'personal-zzopen' }];
async function guest({ config = CONFIG, tickets = TICKETS, ...ask } = {}) {
  const { guestSee } = await import('../src/guest-view.mjs');
  return guestSee(config, { who: 'person1', publicMode: true, tickets: () => tickets, ...ask });
}
const same = (see, rows) => { for (const [from, to] of rows) assert.equal(see.scrub(from), to, from); };
const frozen = (v) => { if (v && typeof v === 'object') { Object.values(v).forEach(frozen); Object.freeze(v); } return v; };

test('GVW-T2 s1 folders of a machine leave as [path]', async () => {
  const see = await guest();
  same(see, [
    ['see /home/zzuser/code/a.txt now', 'see [path] now'], ['/Users/zzuser/code', '[path]'], ['/root/zz', '[path]'],
    ['in /tmp/zz-run/log', 'in [path]'], ['~/zz/code', '[path]'], ['--dir=/tmp/zz', '--dir=[path]'], ['"/var/zz/x" and /etc/zz', '"[path]" and [path]'],
  ]);
  for (const text of ['zzbox:/tmp/zzhidden/x', 'log:/home/zzhidden/x', 'cd $HOME/zzhidden', 'file:///home/zzhidden/x', '-home-zzhidden-code-x', 'cd /srv/zzhidden && ls', '/private/tmp/zzhidden/x', '/Volumes/zzhidden/x', '/usr/local/zzhidden', 'a\n/home/zzhidden/b\nc'])
    assert.ok(!see.scrub(text).includes('zzhidden'), `${text} -> ${see.scrub(text)}`);
});

test('GVW-T2 s2 tokens and emails leave as a fixed word', async () => {
  const see = await guest();
  for (const start of ['gh' + 'p_', 'gh' + 's_', 'github' + '_pat_', 'sk-' + 'ant-']) assert.equal(see.scrub(`with ${start}zzMadeUp0000 in it`), 'with [token] in it', start);
  same(see, [[`ask zz.person${at}example.com today`, 'ask [email] today'], [`<zz+tag${at}mail.example.co.in>`, '<[email]>']]);
});

test('GVW-T2 s3 an http link and a bare address leave as [address]', async () => {
  const see = await guest();
  same(see, [
    ['open http://192.0.2.10:4780/zz?a=b now', 'open [address] now'], ['http://zzbox.example/zz', '[address]'],
    ['on 192.0.2.10 today', 'on [address] today'], ['on 192.0.2.10:5432 today', 'on [address] today'], ['(192.0.2.10)', '([address])'],
    ['on 192.0.2.10.', 'on [address].'], ['localhost:4780', '[address]'],
    ['https://[2001:db8::7]:8443/zz', 'https://[address]/zz'], ['http://[::1]:4780/zz', '[address]'], ['https://[2001:db8:0:0:0:0:0:7]/', 'https://[address]/'], ['on fe80::7 and ::1', 'on [address] and [address]'],
  ]);
  for (const text of [`postgres://zzname:zzword${at}192.0.2.10:5432/zzbase`, 'HTTP://ZZBOX.example/zz', 'ssh://zzbox.example/zz', 'https://192.0.2.10/zz', 'https://192.0.2.10:8443/zz', 'host=192.0.2.10,port=1', `zzname${at}192.0.2.10`])
    assert.ok(!/192\.0\.2|zzbox|zzbase|zzword/i.test(see.scrub(text)), `${text} -> ${see.scrub(text)}`);
});

test('GVW-T2 s4 an https link, a branch name and a version text stay as they are', async () => {
  const see = await guest();
  for (const text of ['https://example.com/home/zz/page?a=1#b', 'see https://example.com/tmp/zz and go', 'v1.2.3', '1.2.3', 'v1.2.3.4', 'node 22.23.1', 'src/server.mjs:321', 'feature/2026-12-25-zz-words', 'and/or', '10:15', '[10:15:30] a::b', 'round 3 of 4', '', 'plain words'])
    assert.equal(see.scrub(text), text, text);
  const refs = { branch: 'feature/home/zz/page', base: 'release/tmp/zz', ref: 'x/var/zz' };
  assert.deepEqual(see.scrub(refs), refs, 'a branch name is no folder');
  assert.deepEqual(see.scrub({ rows: [refs] }), { rows: [refs] }, 'deeper too');
  assert.deepEqual(see.scrub({ branch: 'gh' + 'p_zzMadeUp0000' }), { branch: '[token]' }, 'a token in a branch name goes');
});

test('GVW-T2 s5 lists, objects and keys are read to the end, other values stay, the input is never changed', async () => {
  const see = await guest();
  const input = () => ({ n: 3, no: 0, yes: true, off: false, none: null, list: ['/tmp/zz', 7, null, [{ deep: 'at 192.0.2.10' }]], '/home/zz/file': { a: { b: { c: `zz${at}example.com` } } } });
  const given = frozen(input()); const got = see.scrub(given);
  assert.deepEqual(got, { n: 3, no: 0, yes: true, off: false, none: null, list: ['[path]', 7, null, [{ deep: 'at [address]' }]], '[path]': { a: { b: { c: '[email]' } } } });
  assert.deepEqual(given, input(), 'the input is as it was'); assert.notEqual(got, given);
  for (const v of [null, undefined, 0, 5, true, false]) assert.equal(see.scrub(v), v, String(v));
});

test('GVW-T2 s6 a caller who is no guest gets the same value back', async () => {
  const body = { cwd: '/home/zz/code', text: 'zzclosed T-0002 192.0.2.10' };
  for (const [name, ask] of Object.entries({ 'public owner': { who: 'own1' }, 'local person': { publicMode: false }, admin: { kind: 'admin' }, agent: { kind: 'agent' } })) {
    const see = await guest(ask); assert.equal(see.scrub(body), body, name); assert.equal(see.scrub('/home/zz'), '/home/zz', name);
  }
});

test('GVW-T2 s7 the name of a listed project that is not open leaves as [project]', async () => {
  const see = await guest();
  same(see, [
    ['merged zzclosed, then zzopen', 'merged [project], then zzopen'], ['(ZzClosed)', '([project])'], ['personal-zzclosed is done', '[project] is done'],
    ['zzcellar holds it', '[project] holds it'], ['zzmine and personal-zzmine', '[project] and [project]'], ['for Zz Two Words.', 'for [project].'], ['zz.dot ends', '[project] ends'],
    ['zzbeta and zzbeta-app', '[project] and zzbeta-app'], ['zzclosed-login page', '[project]-login page'], ['zzclosed', '[project]'],
    ['zzclosedown, azzclosed, zzclosed_x, zzXdot', 'zzclosedown, azzclosed, zzclosed_x, zzXdot'], // no whole word
  ]);
  assert.deepEqual(see.scrub({ a: ['at zzclosed'], branch: 'feature/zzclosed/page' }), { a: ['at [project]'], branch: 'feature/[project]/page' });
  assert.ok(!see.scrub('https://example.com/zz/zzclosed/pull/3').includes('zzclosed'), 'in an https link too');
  assert.deepEqual((await guest({ config: { branches: { repos: [{ name: 'zzone', private: false }, { name: 'personal-zzone', private: true }] } } })).scrub('on zzone'), 'on [project]', 'a private twin');
  for (const config of [{}, { branches: { repos: null } }, { branches: { repos: [{ private: true }, null, { name: '', private: true }] } }])
    assert.equal((await guest({ config })).scrub('zzclosed and more words'), 'zzclosed and more words', 'a config with no name to hide');
});

test('GVW-T2 s8 the key of a ticket that is not open leaves as T-[hidden]', async () => {
  const see = await guest();
  same(see, [
    ['T-0001 T-0002 T-0003 T-0004 T-0999', 'T-0001 T-[hidden] T-[hidden] T-[hidden] T-[hidden]'], // open, private, in no list, no project, not there
    ['held by T-0002)', 'held by T-[hidden])'], ['T-1 and T-2', 'T-1 and T-[hidden]'], ['T-0012, T-00120', 'T-0012, T-[hidden]'], ['T-shirt, T-', 'T-shirt, T-'], ['on t-0002-login', 'on T-[hidden]-login'],
    ['t0002 and T0002', 'T-[hidden] and T-[hidden]'], ['feature/x-t0003-page', 'feature/x-T-[hidden]-page'], ['t0001, T0012', 't0001, T0012'], // as branch names write it
    ['GVW-T2 and SYS-T13, 2026-12-25T1000, part0002', 'GVW-T2 and SYS-T13, 2026-12-25T1000, part0002'], // test ids and times
  ]);
  assert.deepEqual(see.scrub({ duplicateOf: 'T-0002', like: ['T-0001', 'T-0003'], 'T-0002': 1, 'T-0001': 2 }), { duplicateOf: 'T-[hidden]', like: ['T-0001', 'T-[hidden]'], 'T-[hidden]': 1, 'T-0001': 2 });
  assert.equal((await guest({ tickets: [] })).scrub('T-0001'), 'T-[hidden]', 'a desk with no ticket');
});

test('GVW-T2 s9 a folder that the config or the desk names, ~name, a drive letter and more roots leave as [path]; a route of the desk stays', async () => {
  const config = { ...CONFIG, branches: { repos: [...CONFIG.branches.repos, { name: 'zzdeep', dir: '/zzdisk/work/zzdeep/', private: true }] }, pauseDir: '/zzboard/pause', activityDir: '/zzlogs/projects', ci: { replayRoots: ['/zzruns/trees/*/reports'] }, title: '/', prompt: { text: 'see /zznot/a folder' } };
  const see = await guest({ config, place: () => ({ folders: ['/zzhome/maker', null, undefined, '/', '/zz home/with space'], machines: [] }) });
  same(see, [['in /zzdisk/work/zzdeep/src/a.mjs now', 'in [path] now'], ['/zzdisk/work/zzdeep-two/x', '[path]'], ['"/zzboard/pause"', '"[path]"'], ['log:/zzlogs/projects/x', 'log:[path]'], ['/zzruns/trees/one/reports/x', '[path]'], ['cd /zzhome/maker && ls', 'cd [path] && ls'], ['/zz home/with space/x', '[path]'],
    ['~zzuser/code/x', '[path]'], ['C:\\\\Users\\\\zz\\\\x'.replaceAll('\\\\', '\\'), '[path]'], ['on D:/zz/work now', 'on [path] now']]);
  for (const root of ['code', 'workspace', 'nix', 'Applications', 'lib', 'etc', 'usr', 'data', 'app', 'proc', 'run', 'boot', 'dev', 'snap', 'bin']) assert.equal(see.scrub(`at /${root}/zzhidden/x.`), 'at [path]', root);
  for (const text of ['GET /api/flow and /api/tickets/T-0001', '/api/board?x=1', '/login', 'and/or', 'data/pause and src/code/x.mjs', '/zznot/a', 'a ~5/min rate', 'https://example.com/data/zz', 'https://example.com/zzdisk/work/zzdeep', 'x: /y', 'D: drive']) assert.equal(see.scrub(text), text.replace(/zzdeep/, '[project]'), text);
  assert.deepEqual(see.scrub({ branch: 'feature/data/x' }), { branch: 'feature/data/x' });
});

test('GVW-T2 s10 a machine name leaves as [machine]; user@host, host:port and a private link as [address]; a public link and a file with its line stay', async () => {
  const config = { ...CONFIG, system: { name: 'zzdeskbox', machines: ['zzmac'] }, inbox: { tokenHashes: { 'zz-token-box': 'x' } }, host: '127.0.0.1', allowedHosts: ['zzalias', 'desk.example.com'] };
  let asked = 0; const see = await guest({ config, place: () => { asked += 1; return { folders: [], machines: ['zz-host-9', 'zz-long.example.lan', 'zzopen', '', null] }; } });
  assert.equal(asked, 0, 'nothing is looked up before a text needs it');
  same(see, [['on zz-host-9 and ZZMAC, ZzDeskBox.', 'on [machine] and [machine], [machine].'], ['zz-token-box', '[machine]'], ['zzalias', '[machine]'], ['zz-long', '[machine]'], ['zzopen stays', 'zzopen stays'], ['zzmacro, xzzmac', 'zzmacro, xzzmac'],
    [`ssh zzname${at}zzfarbox now`, 'ssh [address] now'], ['on zzfarbox:4780 now', 'on [address] now'], ['zz.example.com:8443', '[address]'], ['https://zzfarbox/x', '[address]'], ['https://zzfarbox:8443/x and more', '[address] and more']]);
  for (const end of ['lan', 'local', 'internal', 'ts.net', 'arpa', 'corp', 'home']) { assert.equal(see.scrub(`see https://zzfar.${end}:4780/x now`), 'see [address] now', end); assert.equal(see.scrub(`HTTPS://zzfar.zz.${end.toUpperCase()}/`), '[address]', end); }
  assert.equal(see.scrub('ping zzfar.lan now'), 'ping [address] now');
  for (const text of ['https://example.com/x', 'https://example.com:8443/x', 'https://github.com/a/b/pull/3', 'https://home.example.com/', 'src/server.mjs:1321', 'server.mjs:1321', 'line:1234', 'T-0001:1234', 'pnpm@9', 'zz@latest', '@types/node', '10:15', 'settings.local.json', '.env.local', 'https://desk.example.com/x'])
    assert.equal(see.scrub(text), text, text);
  assert.deepEqual(see.scrub({ branch: 'feature/zzmac-page' }), { branch: 'feature/zzmac-page' }, 'a branch name stays the same word on every page');
  assert.equal(asked, 1, 'once for a request');
  let never = 0; const own = await guest({ who: 'own1', config, place: () => { never += 1; return {}; } }); own.scrub('zz-host-9'); own.answer('GET', '/api/board', 200, { a: 'zz-host-9' }); assert.equal(never, 0, 'not for an owner');
});
