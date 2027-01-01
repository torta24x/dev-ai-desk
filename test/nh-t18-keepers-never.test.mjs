// NH-T18 [sev:critical] Dev Desk T-0432 step NH, door ruling: the config refuses some machine parts as keepers: the other desk, the tunnel, the CI runners, sshd.
// s1 an id, a label or a flag path that names one of them stops the start (bad_config) · s2 a real start ends for one · s3 made-up keepers are still good
// The four names are put together here, so this file holds no word of the machine. Mutant: the list of refused names is empty.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startWith } from './fixtures/keepers-desk.mjs';

const W = { other: ['llm', 'desk'].join('-'), tunnel: ['desk', 'tunnel'].join('-'), runner: 'runner', runners: 'runners', ci: ['actions', 'runner'].join('-'), ssh: 'sshd' };
const row = (over = {}) => ({ id: 'alpha', label: 'Alpha keeper', flag: '/made/up/alpha/stopped', resumeHours: null, ...over });
const load = () => import('../src/keepers.mjs');
const cases = () => ({
  'id: the other desk': row({ id: W.other }), 'id: the tunnel': row({ id: W.tunnel }), 'id: runners': row({ id: W.runners }), 'id: a runner': row({ id: `ci-${W.runner}` }), 'id: sshd': row({ id: W.ssh }),
  'label: the other desk': row({ label: W.other.toUpperCase().replace('-', ' ') }), 'label: the tunnel': row({ label: `The ${W.tunnel}` }), 'label: sshd': row({ label: 'SSHD' }),
  'flag: the other desk': row({ flag: `/made/up/${W.other}/stopped` }), 'flag: the tunnel': row({ flag: `/made/up/${W.tunnel}/stopped` }), 'flag: a runner folder': row({ flag: `/made/up/${W.ci}-1/stopped` }), 'flag: sshd': row({ flag: `/made/up/${W.ssh}/stopped` }),
  'one bad row among good ones': null });

test('NH-T18 s1 keepersOf refuses the other desk, the tunnel, the runners and sshd', async () => {
  const { keepersOf } = await load(); const wrongly = [];
  for (const [what, r] of Object.entries(cases())) {
    const rows = r ? [r] : [row({ id: 'good-one', flag: '/made/up/good/stopped' }), row({ id: 'sshd' })];
    try { keepersOf({ keepers: { rows } }, { home: '/made/up/home' }); wrongly.push(`${what}: no error`); } catch (e) { if (e.code !== 'bad_config') wrongly.push(`${what}: code ${e.code}`); else if (!/keepers/.test(e.message)) wrongly.push(`${what}: the words do not name the key`); }
  }
  assert.deepEqual(wrongly, []);
});

test('NH-T18 s2 a real start ends for each of the four', async () => {
  for (const [what, r] of [['the other desk', row({ id: W.other })], ['the tunnel', row({ id: 'alpha', flag: `/made/up/${W.tunnel}/stopped` })], ['a runner', row({ label: `A ${W.runner}` })], ['sshd', row({ id: W.ssh })]]) {
    const out = await startWith({ rows: [r] }); assert.equal(out.ended, true, `${what}: the desk must not start`); assert.notEqual(out.status, 0); assert.match(out.out, /keepers/); assert.doesNotMatch(out.out, /Dev-orch on http|Dev Desk on http/);
  }
});

test('NH-T18 s3 made-up keepers, also with near words, are still good', async () => {
  const { keepersOf } = await load();
  const good = [row(), row({ id: 'shed', label: 'Shed keeper', flag: '/made/up/shed/stopped' }), row({ id: 'desk-two', label: 'Second desk', flag: '/made/up/two/stopped' }), row({ id: 'tunnel-note', label: 'Note keeper', flag: '/made/up/note/stopped' }), row({ id: 'gunner', label: 'Gunner keeper', flag: '/made/up/gunner/stopped' })];
  for (const r of good) assert.doesNotThrow(() => keepersOf({ keepers: { rows: [r] } }, { home: '/made/up/home' }), JSON.stringify(r.id));
});

// Final r1 item 4 (M1): the never-list reads the words with every mark taken out (a-z and 0-9 only), reads two folders of a flag path
// in both orders, and refuses a flag whose real path is inside a protected folder of config (keepers.protect, a list of folders).
// Every name here is made up or put together; no path of a machine is written in this file.
import { mkdirSync as mk, mkdtempSync, rmSync, symlinkSync as ln } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as pj } from 'node:path';
const T = { t: 'tunnel', d: 'desk', l: 'llm', cf: ['cloud', 'flared'].join('') };
const refused = (keepersOf, what, keepers) => { try { keepersOf({ keepers }, { home: '/made/up/home' }); return `${what}: no error`; } catch (e) { return e.code !== 'bad_config' ? `${what}: code ${e.code}` : !/keepers/.test(e.message) ? `${what}: the words do not name the key` : null; } };
const allRefused = async (cases) => { const { keepersOf } = await load(); assert.deepEqual(Object.entries(cases).map(([what, r]) => refused(keepersOf, what, { rows: [r] })).filter(Boolean), []); };
const allGood = async (rows) => { const { keepersOf } = await load(); for (const r of rows) assert.doesNotThrow(() => keepersOf({ keepers: { rows: [r] } }, { home: '/made/up/home' }), r.flag); };

test('NH-T18 s5 two folders of the flag path, in both orders, are refused', async () => {
  await allRefused({ [`${T.t}/${T.d}`]: row({ id: 'tun', flag: `/made/up/${T.t}/${T.d}/stopped` }), [`${T.d}/${T.t}`]: row({ id: 'tun', flag: `/made/up/${T.d}/${T.t}/stopped` }),
    [`~/${T.t}/${T.d}`]: row({ id: 'tun', flag: `~/work/${T.t}/${T.d}/stopped` }), [`id ${T.t}, flag ${T.t}/${T.d}`]: row({ id: T.t, label: 'Plain keeper', flag: `/made/up/${T.t}/${T.d}/stopped` }) });
  await allGood([row({ id: 'one', flag: `/made/up/${T.d}/stopped` }), row({ id: 'two', flag: `/made/up/${T.t}/stopped` }), row({ id: 'three', flag: `/made/up/${T.d}/notes/${T.t}s-of-wind/stopped` })]);
});

test('NH-T18 s6 the other desk written as one word is refused', async () => {
  await allRefused({ 'id': row({ id: `${T.l}${T.d}` }), 'label': row({ label: `${T.l.toUpperCase()}${T.d}` }), 'flag': row({ id: 'lm', flag: `/made/up/${T.l}${T.d}/stopped` }) });
});

test('NH-T18 s7 the other desk written with a dot or another mark is refused', async () => {
  await allRefused({ 'flag with a dot': row({ id: 'lm', flag: `/made/up/${T.l}.${T.d}/stopped` }), 'label with a dot': row({ label: `${T.l.toUpperCase()}.${T.d}` }), 'label with a plus': row({ label: `${T.l}+${T.d}` }),
    'flag with a dot in the tunnel': row({ id: 'tun', flag: `/made/up/${T.d}.${T.t}/stopped` }) });
});

test('NH-T18 s8 the tunnel program of the other way in is refused', async () => {
  await allRefused({ 'flag': row({ id: 'tun', flag: `/made/up/${T.cf}-${T.t}/stopped` }), 'id': row({ id: `${T.cf}-${T.t}` }), 'label': row({ label: `${T.cf[0].toUpperCase()}${T.cf.slice(1)} ${T.t}` }) });
});

test('NH-T18 s9 a flag whose real path is in a protected folder of config is refused; others are good', async (t) => {
  const { keepersOf } = await load(); const base = mkdtempSync(pj(tmpdir(), 'nh-t18-')); t.after(() => rmSync(base, { recursive: true, force: true }));
  const guarded = pj(base, 'guarded'), free = pj(base, 'free'); mk(pj(guarded, 'inner'), { recursive: true }); mk(free); ln(guarded, pj(base, 'alias'));
  const protect = [guarded]; const bad = [];
  for (const [what, flag] of [['inside', pj(guarded, 'stopped')], ['deeper', pj(guarded, 'inner', 'stopped')], ['through a link', pj(base, 'alias', 'inner', 'stopped')], ['the link itself', pj(base, 'alias', 'stopped')]]) {
    const no = refused(keepersOf, what, { protect, rows: [row({ id: 'plain', label: 'Plain keeper', flag })] }); if (no) bad.push(no);
  }
  assert.deepEqual(bad, []);
  assert.doesNotThrow(() => keepersOf({ keepers: { protect, rows: [row({ id: 'plain', label: 'Plain keeper', flag: pj(free, 'stopped') })] } }, { home: base }), 'a flag outside the protected folders is good');
  assert.doesNotThrow(() => keepersOf({ keepers: { protect, rows: [row({ id: 'plain', label: 'Plain keeper', flag: `${guarded}-other/stopped` })] } }, { home: base }), 'a folder with a longer name is not inside');
  assert.equal(refused(keepersOf, 'protect not a list', { protect: guarded, rows: [row()] }), null, 'protect must be a list');
  assert.equal(refused(keepersOf, 'protect not absolute', { protect: ['made/up'], rows: [row()] }), null, 'each protected folder is an absolute path');
});
