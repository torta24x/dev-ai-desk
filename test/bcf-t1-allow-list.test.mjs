// BCF-T1 [sev:critical] Dev Desk T-0194: the config of the board answer is built from an allow list (src/board-config.mjs alone).
// T-0193 check, no owner words: "/api/board still sends access.emails, loginCommand, usage.envFile to every signed-in person".
// Lead ruling (forks A to E): users stays, one list for owner and guest, repos is not sent, two side finds are own tickets, own branch from main.
// BCF-T1 s1 exactly six keys; a new key stays private. s2 only the named fields inside dual and a row. s3 the values are the config's own.
// BCF-T1 s4 a missing key is left out, never null. s5 a wrong shape is left out, and nothing rides along inside a named key.
// BCF-T1 s6 no config at all gives {}. s7 the config itself is never changed. s8 __proto__, constructor and inherited keys add nothing.
// T-0425 (plan 4b, board-config.mjs): one new key, site: what the machines are called, the zone and the language. Every case asks for the
// config's own keys as before (the helper takes site off); s9 holds what site may say.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const SIX = ['dual', 'maxBuilding', 'owners', 'title', 'transitions', 'users'];
const M = 'zz' + 'mark-'; const mail = (name) => `${M}${name}${'@'}example.com`;
// Loaded in each case, so a missing file fails every case by its name.
const whole = async () => (await import('../src/board-config.mjs')).boardConfig;
const load = async () => { const f = await whole(); return (config) => { const out = f(config); delete out.site; return out; }; };
// A desk with a marker in every private place; the six sent fields hold none.
const marked = () => ({
  title: 'Made-up Desk', maxBuilding: 8, users: ['own1', 'guest1', 'manager'], owners: ['own1'],
  dual: { focused: 0.8, refreshMs: 12345, animateMs: 250, zzExtra: `${M}dual` },
  transitions: [
    { from: 'inbox', to: 'ready', shows: 'The prompt is checked.', label: `${M}label1`, prompt: `${M}prompt1 {prompt}`, zzExtra: `${M}row1` },
    { from: 'building', to: 'paused', shows: 'The agent saves {key} and stops.', label: `${M}label2`, prompt: `${M}prompt2`, zzExtra: { deep: `${M}row2` } }],
  agents: ['manager', `${M}agent`], emails: { [mail('emails')]: 'guest1' }, access: { enabled: false, teamDomain: `${M}team`, aud: `${M}aud`, emails: { [mail('access')]: `${M}person` } },
  loginCommand: [`${M}login`], usage: { envFile: `/zz-made-up/${M}usage` }, inbox: { tokenHashes: { [`${M}machine`]: `${M}hash` } },
  public: { host: `${M}public`, port: 1 }, host: `${M}host`, port: 4780, allowedHosts: [`${M}allowed`], paths: { home: `/zz-made-up/${M}paths` },
  pauseDir: `/zz-made-up/${M}pause`, activityDir: `/zz-made-up/${M}activity`, chainFlowFile: `/zz-made-up/${M}chain`, repos: [`${M}repo`],
  flow: { projectsDir: `${M}flow` }, ci: { enabled: false, runsDir: `${M}ci` }, system: { name: `${M}system` }, prompt: { enabled: false, targets: { manager: `${M}target` } },
  branches: { enabled: false, repos: [{ name: `${M}branches` }] }, chat: { enabled: false, lockDir: `${M}chat` }, autoMove: { mode: 'off', user: `${M}auto` },
  docs: { enabled: false, homes: [`${M}docs`] }, models: { manager: `${M}model` }, similarAt: 0.5, tagline: `${M}tagline`, chainFlow: `${M}flowword`, activity: { note: `${M}act` },
  zzNew: `${M}new`,
});
const quiet = (answer, why) => assert.ok(!JSON.stringify(answer).includes(M), `${why}: a private value goes out`);

test('BCF-T1 s1 the answer has exactly the six keys, and a new config key stays private', async () => {
  const boardConfig = await load(); const answer = boardConfig(marked());
  assert.deepEqual(Object.keys(answer).sort(), SIX); assert.equal('zzNew' in answer, false); quiet(answer, 'the marked config');
});

test('BCF-T1 s2 only the named fields inside dual and inside a row', async () => {
  const boardConfig = await load(); const answer = boardConfig(marked());
  assert.deepEqual(Object.keys(answer.dual).sort(), ['animateMs', 'focused', 'refreshMs']);
  assert.equal(answer.transitions.length, 2);
  for (const r of answer.transitions) { assert.deepEqual(Object.keys(r).sort(), ['from', 'shows', 'to']); assert.ok(!('prompt' in r) && !('label' in r)); }
  assert.deepEqual(boardConfig({ dual: { zzExtra: 1 }, transitions: [{ prompt: 'x' }] }), { dual: {}, transitions: [{}] }, 'nothing named inside = an empty object');
});

test('BCF-T1 s3 the values are the config\'s own', async () => {
  const boardConfig = await load();
  assert.deepEqual(boardConfig(marked()), {
    title: 'Made-up Desk', maxBuilding: 8, users: ['own1', 'guest1', 'manager'], owners: ['own1'], dual: { focused: 0.8, refreshMs: 12345, animateMs: 250 },
    transitions: [{ from: 'inbox', to: 'ready', shows: 'The prompt is checked.' }, { from: 'building', to: 'paused', shows: 'The agent saves {key} and stops.' }] });
});

test('BCF-T1 s4 a missing key is left out, not null, and nothing throws', async () => {
  const boardConfig = await load();
  for (const gone of [['title'], ['dual'], ['transitions'], SIX]) {
    const c = marked(); for (const k of gone) delete c[k];
    assert.deepEqual(Object.keys(boardConfig(c)).sort(), SIX.filter((k) => !gone.includes(k)), `without ${gone}`);
  }
  assert.deepEqual(boardConfig({ dual: { focused: 0.7 } }), { dual: { focused: 0.7 } }, 'a missing field inside dual is left out too');
});

test('BCF-T1 s5 a wrong shape is left out or dropped, and carries nothing out', async () => {
  const boardConfig = await load(); const obj = { zz: `${M}obj` }, list = [`${M}list`];
  const cases = [
    ['title an object', { title: obj }, {}], ['title a list', { title: list }, {}], ['maxBuilding null', { maxBuilding: null }, {}], ['maxBuilding not finite', { maxBuilding: Infinity }, {}],
    ['owners a string', { owners: `${M}text` }, {}], ['users an object', { users: obj }, {}],
    ['owners with an object and a list inside', { owners: ['own1', obj, list, 'own2'] }, { owners: ['own1', 'own2'] }],
    ['users with an object and a list inside', { users: [obj, 'own1', list, 'guest1', null, 7] }, { users: ['own1', 'guest1'] }],
    ['transitions an object', { transitions: obj }, {}],
    ['a row null, a list, a text', { transitions: [null, list, `${M}text`, { from: 'a', to: 'b', shows: 'c' }] }, { transitions: [{ from: 'a', to: 'b', shows: 'c' }] }],
    ['a row field an object', { transitions: [{ from: 'a', to: list, shows: obj }] }, { transitions: [{ from: 'a' }] }],
    ['dual a list', { dual: list }, {}], ['dual a text', { dual: `${M}text` }, {}], ['dual null', { dual: null }, {}],
    ['dual.focused an object', { dual: { focused: obj, refreshMs: 5 } }, { dual: { refreshMs: 5 } }],
  ];
  for (const [why, config, want] of cases) { const answer = boardConfig(config); quiet(answer, why); assert.deepEqual(answer, want, why); }
});

test('BCF-T1 s6 no config at all gives an empty answer', async () => {
  const boardConfig = await load();
  for (const c of [null, undefined, [], 'x', 7]) assert.deepEqual(boardConfig(c), {}, String(c));
});

test('BCF-T1 s7 the config is not changed, and the answer shares nothing with it', async () => {
  const boardConfig = await load(); const config = marked(); const before = structuredClone(config);
  const answer = boardConfig(config); assert.deepEqual(config, before, 'by the call');
  answer.owners.push('guest1'); answer.users.push('x'); answer.dual.focused = 1; answer.transitions[0].shows = 'x'; answer.transitions.push({}); answer.title = 'x';
  assert.deepEqual(config, before, 'by a change to the answer');
});

test('BCF-T1 s8 a key named __proto__ or constructor, or an inherited key, adds nothing', async () => {
  const boardConfig = await load();
  const answer = boardConfig(JSON.parse(`{"title":"ok","__proto__":{"maxBuilding":"${M}a"},"constructor":{"x":"${M}b"},"dual":{"__proto__":{"focused":"${M}c"},"constructor":"${M}d"}}`));
  assert.deepEqual(answer, { title: 'ok', dual: {} }); quiet(answer, 'the parsed text');
  assert.equal(answer.maxBuilding, undefined); assert.equal(answer.dual.focused, undefined);
  assert.equal(Object.getPrototypeOf(answer), Object.prototype); assert.equal({}.maxBuilding, undefined);
  assert.deepEqual(boardConfig(Object.create({ title: `${M}parent` })), {}, 'a key of the parent object is not the config\'s own');
});

test('BCF-T1 s9 site: made from five named keys, always there, and nothing rides along', async () => {
  const boardConfig = await whole(); const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  assert.deepEqual(Object.keys(boardConfig(marked())).sort(), [...SIX, 'site'].sort()); quiet(boardConfig(marked()), 'the marked config');
  assert.deepEqual(boardConfig({}), { site: { machine: { id: 'local', label: 'This machine' }, machines: [], timeZone: zone } }, 'no key at all');
  const named = { timeZone: 'Asia/Tokyo', locale: 'de-DE', flow: { localMachine: { id: 'zzbox', label: 'Box', path: `${M}path` }, machines: [{ id: 'two', label: 'Number two', host: `${M}host` }, { id: 'three' }, { id: 'two', label: 'again' }, { id: `${M}BAD` }, 7, null], projectsDir: `${M}flow` }, site: { machine: { id: `${M}own` } } };
  const site = { machine: { id: 'zzbox', label: 'Box' }, machines: [{ id: 'two', label: 'Number two' }, { id: 'three', label: 'Three' }], timeZone: 'Asia/Tokyo', locale: 'de-DE' };
  assert.deepEqual(boardConfig(named), { site }); const before = structuredClone(named); boardConfig(named).site.machines.push(1); assert.deepEqual(named, before);
  assert.deepEqual(boardConfig(named, { guest: true }), { site: { timeZone: 'Asia/Tokyo', locale: 'de-DE' } }, 'a guest is told no machine');
  assert.deepEqual(boardConfig({ timeZone: 'No/Such', locale: '!!', flow: { machines: {} } }).site, { machine: { id: 'local', label: 'This machine' }, machines: [], timeZone: zone }, 'a word that is no zone or no language never reaches the page');
});
