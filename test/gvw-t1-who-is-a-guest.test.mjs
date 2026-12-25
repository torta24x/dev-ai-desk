// GVW-T1 [sev:critical] Dev Desk T-0256: who is a guest, and which project is open.
// Lead, no owner words: "a guest (public listener today; a VIEW user of T-0269 on both listeners later) gets nothing
// of private projects and no folder path, command or machine address, in any answer."
// Owner 12-25 (T-0247 H4): "there will be two different kind of user. One is a view user who cannot make any change, gather with the admin".
// GVW-T1 s1 no kind: the listener and the owners list decide. s2 a kind decides on both listeners; an unknown one is a guest.
// GVW-T1 s3 open = a row with private exactly false. s4 a name in no list, no name, no list: private.
// GVW-T1 s5 two rows with one name (with "personal-" or by folder): open only when both are. s6 the rows are read once per config (K8).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const door = () => import('../src/guest-view.mjs');
const repos = (...rows) => ({ branches: { repos: rows } });

test('GVW-T1 s1 with no kind: a guest is a public caller who is no owner', async () => {
  const { guestOf } = await door(); const config = { owners: ['own1', 'own2'] };
  for (const [name, on, ask, want] of [
    ['public person', config, { who: 'person1', publicMode: true }, true],
    ['public agent', config, { who: 'manager', publicMode: true }, true],
    ['public owner', config, { who: 'own2', publicMode: true }, false],
    ['public person, kind null', config, { who: 'person1', publicMode: true, kind: null }, true],
    ['public owner, kind null', config, { who: 'own1', publicMode: true, kind: null }, false],
    ['public, part of an owner name', config, { who: 'own', publicMode: true }, true],
    ['public, nobody named', config, { who: undefined, publicMode: true }, true],
    ['public, a desk with no owners list', {}, { who: 'own1', publicMode: true }, true],
    ['public, owners is a text that holds the name', { owners: 'own1' }, { who: 'own1', publicMode: true }, true],
    ['local owner', config, { who: 'own1', publicMode: false }, false],
    ['local agent', config, { who: 'manager', publicMode: false }, false],
    ['local person', config, { who: 'person1', publicMode: false }, false],
    ['local person, listener not named', config, { who: 'person1' }, false],
  ]) assert.equal(guestOf(on, ask), want, name);
});

test('GVW-T1 s2 a kind decides on both listeners, and an unknown kind is a guest', async () => {
  const { guestOf } = await door(); const config = { owners: ['own1'] };
  for (const publicMode of [true, false]) {
    for (const [kind, want] of [['view', true], ['admin', false], ['agent', false], ['made-up', true], ['Admin', true], ['', true], [0, true], [false, true]]) {
      assert.equal(guestOf(config, { who: 'person1', publicMode, kind }), want, `kind ${JSON.stringify(kind)}, public ${publicMode}`);
    }
    assert.equal(guestOf(config, { who: 'own1', publicMode, kind: 'view' }), true, `a view user on the owners list, public ${publicMode}`);
  }
});

test('GVW-T1 s3 a project is open only when its row says private false', async () => {
  const { openOf } = await door();
  const open = openOf(repos(
    { name: 'zzopen', dir: '/zz/zzopen', private: false }, { name: 'Zz Shown', dir: '/zz/work/zzfolder/', private: false }, { dir: '~/zz/zznameless', private: false },
    { name: 'personal-zzhome', dir: '/zz/x1', private: false },
    { name: 'zzclosed', dir: '/zz/zzclosed-dir', private: true }, { name: 'zznokey', dir: '/zz/x2' }, { name: 'zznull', dir: '/zz/x3', private: null },
    { name: 'zzzero', dir: '/zz/x4', private: 0 }, { name: 'zztext', dir: '/zz/x5', private: 'false' }, { name: 'zzempty', dir: '/zz/x6', private: '' }));
  for (const [name, want] of [
    ['zzopen', true], ['Zz Shown', true], ['zzfolder', true], ['zznameless', true], ['zzhome', true], ['personal-zzhome', true], ['personal-zzopen', true],
    ['/some/where/zzopen', true], ['/some/where/zzopen/', true], [' zzopen ', true],
    ['zzclosed', false], ['zzclosed-dir', false], ['/some/where/zzclosed', false], ['personal-zzclosed', false],
    ['zznokey', false], ['zznull', false], ['zzzero', false], ['zztext', false], ['zzempty', false],
  ]) assert.equal(open.has(name), want, name);
});

test('GVW-T1 s4 a name in no list, no name and no list of projects are private', async () => {
  const { openOf } = await door();
  const open = openOf(repos({ name: 'zzopen', dir: '/zz/zzopen', private: false }, { private: false }, null, 'zztext', { name: '', dir: '', private: false }, { name: null, dir: 7, private: false }));
  assert.equal(open.has('zzopen'), true, 'broken rows beside it do no harm');
  for (const name of ['zzunlisted', 'zzopen2', 'zzope', '/zzopen/src', 'zztext', null, undefined, '', '   ', '/', 7, {}, [], ['zzopen'], true, 'null', 'undefined', 'constructor', '__proto__', 'toString', 'has'])
    assert.equal(open.has(name), false, `${typeof name} ${JSON.stringify(name)}`);
  for (const config of [{}, { branches: null }, { branches: {} }, { branches: { repos: null } }, { branches: { repos: 'zzopen' } }, { branches: { repos: { name: 'zzopen', private: false } } }, { branches: { repos: [] } }])
    assert.equal(openOf(config).has('zzopen'), false, JSON.stringify(config));
});

test('GVW-T1 s5 a name of two rows is open only when both rows are', async () => {
  const { openOf } = await door();
  const A = { name: 'zzone', dir: '/zz/a/zza', private: false };
  for (const [what, rows, name, want] of [
    ['the same name, the second private', [A, { name: 'zzone', dir: '/zz/b/zzb', private: true }], 'zzone', false],
    ['the same name, the first private', [{ name: 'zzone', dir: '/zz/b/zzb', private: true }, A], 'zzone', false],
    ['the same name, the second with no private key', [A, { name: 'zzone', dir: '/zz/b/zzb' }], 'zzone', false],
    ['a "personal-" twin is private', [A, { name: 'personal-zzone', dir: '/zz/b/zzb', private: true }], 'zzone', false],
    ['the open row is the "personal-" one', [{ name: 'personal-zzone', dir: '/zz/a/zza', private: false }, { name: 'zzone', dir: '/zz/b/zzb', private: true }], 'personal-zzone', false],
    ['the folder of a private row has the name', [A, { name: 'zztwo', dir: '/zz/b/zzone', private: true }], 'zzone', false],
    ['the private row has a "personal-" folder', [A, { name: 'zztwo', dir: '/zz/b/personal-zzone', private: true }], 'zzone', false],
    ['the folder of the open row is the name of a private one', [{ name: 'zzshown', dir: '/zz/a/zzone', private: false }, { name: 'zzone', dir: '/zz/b/zzb', private: true }], 'zzone', false],
    ['the open row keeps its other name', [{ name: 'zzshown', dir: '/zz/a/zzone', private: false }, { name: 'zzone', dir: '/zz/b/zzb', private: true }], 'zzshown', true],
    ['both rows open', [A, { name: 'personal-zzone', dir: '/zz/b/zzb', private: false }], 'zzone', true],
  ]) assert.equal(openOf(repos(...rows)).has(name), want, what);
});

test('GVW-T1 s6 the rows are read once for one config object, and two configs never share an answer', async () => {
  const { openOf } = await door(); const one = repos({ name: 'zzopen', private: false }), two = repos({ name: 'zzopen', private: true });
  let reads = 0; const counted = { get branches() { reads += 1; return one.branches; } };
  assert.equal(openOf(counted).has('zzopen'), true); const first = reads; assert.ok(first > 0);
  for (let i = 0; i < 5; i++) assert.equal(openOf(counted).has('zzopen'), true);
  assert.equal(reads, first, 'not read again');
  assert.equal(openOf(one).has('zzopen'), true); assert.equal(openOf(two).has('zzopen'), false);
});
