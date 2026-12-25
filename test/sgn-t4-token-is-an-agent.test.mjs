// SGN-T4 [sev:critical] A machine token is always an agent (T-0269).
// Owner words: "both need to have a login detail when logged in then only then the person is allowed to press the prompt"
// §1 make and check: the token names its agent; only a hash is on disk; the file is for its owner only
// §2 wrong, short, missing, changed = nobody; the file is read at each check
// §3 a missing or broken file = no token, and the desk goes on
// §4 a name that is an owner, a person or unknown is void, also when its row is written later (C1)
// §5 a hash that stands twice is void for both names
// §6 a file that is broken is set aside; one that cannot be read is left alone, and nothing is written
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, statSync, existsSync, mkdirSync, readdirSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { TOKEN, openTokens, checkTokenNames, tokenNameFault } from '../src/signin-tokens.mjs';

const CONFIG = { users: ['owner1', 'owner2', 'viewer1', 'agent1', 'agent2'], owners: ['owner1', 'owner2'], agents: ['agent1', 'agent2'] };
const place = (t) => { const dir = mkdtempSync(join(tmpdir(), 'sgn-t4-')); t.after(() => rmSync(dir, { recursive: true, force: true })); return join(dir, 'agent-tokens.json'); };
const bearer = (raw) => `Bearer ${raw}`;
const sha = (s) => createHash('sha256').update(s).digest('hex');

test('SGN-T4 §1: a new token names its agent, and only that agent', (t) => {
  const tokens = openTokens(place(t));
  const a = tokens.make('agent1'); const b = tokens.make('agent2');
  assert.match(a, /^dsk_[A-Za-z0-9_-]{43}$/); assert.match(bearer(a), TOKEN); assert.notEqual(a, b);
  assert.equal(tokens.check(bearer(a)), 'agent1');
  assert.equal(tokens.check(bearer(b)), 'agent2');
  assert.deepEqual([...tokens.agents()].sort(), ['agent1', 'agent2']);
});

test('SGN-T4 §1: the disk holds a hash, never the token, in a file of mode 0600', (t) => {
  const file = place(t); const raw = openTokens(file).make('agent1'); const text = readFileSync(file, 'utf8');
  assert.ok(!text.includes(raw) && !text.includes(raw.slice(4)), 'the raw token is on disk');
  assert.deepEqual(JSON.parse(text), { agent1: sha(raw) });
  assert.equal(statSync(file).mode & 0o777, 0o600);
});

test('SGN-T4 §1: a file that was open to others is 0600 after the next write', (t) => {
  const file = place(t); writeFileSync(file, '{}', { mode: 0o644 });
  openTokens(file).make('agent1');
  assert.equal(statSync(file).mode & 0o777, 0o600);
});

test('SGN-T4 §2: a wrong, short, missing or oddly written header is nobody', (t) => {
  const tokens = openTokens(place(t)); const raw = tokens.make('agent1');
  const other = raw.slice(0, -2) + (raw.endsWith('AA') ? 'BB' : 'AA');
  for (const h of [undefined, null, '', 'Bearer', 'Bearer ', raw, bearer(raw.slice(0, -1)), bearer(raw + 'A'), bearer(other), `Basic ${raw}`,
    `bearer ${raw}x`, ` ${bearer(raw)}`, `${bearer(raw)}\n`, `${bearer(raw)}, ${bearer(raw)}`, bearer(sha(raw)), bearer('agent1'), [bearer(raw)], 7, {}]) {
    assert.equal(tokens.check(h), null, JSON.stringify(h) ?? 'undefined');
  }
  assert.equal(tokens.check(bearer(raw)), 'agent1', 'the good token still works after the wrong ones');
});

test('SGN-T4 §2: a changed or dropped token stops at once, for an already open reader too', (t) => {
  const file = place(t); const desk = openTokens(file); const shell = openTokens(file);
  const first = shell.make('agent1'); assert.equal(desk.check(bearer(first)), 'agent1', 'made after the desk opened the file');
  const second = shell.make('agent1');
  assert.deepEqual([desk.check(bearer(first)), desk.check(bearer(second))], [null, 'agent1']);
  shell.make('agent2'); shell.drop('agent1');
  assert.deepEqual([desk.check(bearer(second)), desk.agents()], [null, ['agent2']]);
});

test('SGN-T4 §3: a missing or broken file means no token, and nothing is thrown', (t) => {
  const file = place(t); const raw = `dsk_${'A'.repeat(43)}`; const tokens = openTokens(file);
  assert.deepEqual([tokens.check(bearer(raw)), tokens.agents(), existsSync(file)], [null, [], false], 'reading makes no file');
  for (const text of ['', '{', 'null', '[]', '7', '"x"', '{"agent1":null}', '{"agent1":7}', '{"agent1":""}', '{"agent1":"abc"}', '{"agent1":{"a":1}}']) {
    writeFileSync(file, text);
    assert.doesNotThrow(() => tokens.check(bearer(raw)), text); assert.equal(tokens.check(bearer(raw)), null, text);
    assert.doesNotThrow(() => tokens.agents(), text);
  }
});

test('SGN-T4 §3: an object word of the language is not an agent', (t) => {
  const tokens = openTokens(place(t)); tokens.make('agent1');
  for (const w of ['__proto__', 'constructor', 'toString']) assert.ok(!tokens.agents().includes(w));
  assert.doesNotThrow(() => tokens.drop('constructor')); assert.deepEqual(tokens.agents(), ['agent1']);
});

test('SGN-T4 §4: owner, person and unknown names are void; it answers and never stops the start', () => {
  const names = (list, config = CONFIG) => checkTokenNames(config, list).map((v) => v.name).sort();
  assert.deepEqual(names(['agent1', 'agent2']), []);
  assert.deepEqual(names([]), []);
  assert.deepEqual(names(['agent1', 'owner1', 'viewer1', 'stranger1']), ['owner1', 'stranger1', 'viewer1']);
  assert.deepEqual(names(['agent1'], { ...CONFIG, owners: ['owner1', 'agent1'] }), ['agent1'], 'in agents AND in owners');
  assert.deepEqual(names(['agent9'], { ...CONFIG, agents: ['agent9'] }), ['agent9'], 'an agent that is not a user');
  assert.doesNotThrow(() => checkTokenNames({ users: ['owner1'], owners: ['owner1'] }, ['agent1']), 'a board with no agents key');
  assert.deepEqual(names(['agent1'], { users: ['owner1', 'agent1'], owners: ['owner1'] }), ['agent1']);
  for (const v of checkTokenNames(CONFIG, ['owner1', 'viewer1'])) assert.match(v.code, /^[a-z_]+$/);
});

test('SGN-T4 §4: the test of one name, asked at each request, follows the config of that moment', () => {
  assert.deepEqual(['agent1', 'owner1', 'viewer1', 'stranger1'].map((n) => tokenNameFault(CONFIG, n) === null), [true, false, false, false]);
  const config = structuredClone(CONFIG); config.owners.push('agent1');
  assert.equal(tokenNameFault(config, 'agent1'), 'owner');
  assert.equal(tokenNameFault(CONFIG, 'stranger1'), 'not_user'); assert.equal(tokenNameFault(CONFIG, 'viewer1'), 'not_agent');
});

test('SGN-T4 §4: a row written later with the name of an owner is void at the next check, not only at the start', (t) => {
  const file = place(t); const tokens = openTokens(file); tokens.make('agent1');
  assert.deepEqual(checkTokenNames(CONFIG, tokens.agents()), [], 'the start sees nothing wrong');
  const raw = `dsk_${'B'.repeat(43)}`;
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), owner1: sha(raw) }));
  const who = tokens.check(bearer(raw)); // what the door does at each request: the name, then the name test
  assert.ok(who === null || tokenNameFault(CONFIG, who) !== null, `a token acts as ${who}`);
  assert.ok(checkTokenNames(CONFIG, tokens.agents()).some((v) => v.name === 'owner1'));
});

test('SGN-T4 §4: a token is an agent or void: no token ever acts as a person (taken over from SGN-T1 s6)', () => {
  const config = (more = {}) => ({ users: ['owner1', 'owner2', 'viewer1', 'agent1', 'agent2'], owners: ['owner1', 'owner2', 'agent2'], agents: ['agent1', 'agent2'], ...more });
  assert.equal(tokenNameFault(config(), 'agent1'), null);
  for (const n of ['agent2', 'owner1', 'viewer1', 'nobody1', '', '__proto__', null, undefined, ['agent1']]) assert.ok(tokenNameFault(config(), n), `${JSON.stringify(n)} acts by token`);
  assert.ok(tokenNameFault(config({ users: ['owner1'] }), 'agent1'), 'off the list');
  assert.ok(tokenNameFault({ users: ['agent1'] }, 'agent1'), 'no agents list');
  assert.equal(tokenNameFault({ users: ['agent1'], agents: ['agent1'] }, 'agent1'), null, 'no owners list');
});

test('SGN-T4 §5: one hash under two names is nobody, whichever stands first; other tokens go on', (t) => {
  const file = place(t); const tokens = openTokens(file); const raw = tokens.make('agent1'); const other = tokens.make('agent2'); const h = sha(raw);
  for (const twice of [{ agent1: h, agent3: h }, { agent3: h, agent1: h }, { owner1: h, agent1: h }, { agent1: h, agent3: h, agent4: h }]) {
    writeFileSync(file, JSON.stringify({ ...twice, agent2: sha(other) }));
    assert.deepEqual([tokens.check(bearer(raw)), tokens.check(bearer(other))], [null, 'agent2'], Object.keys(twice).join());
  }
});

test('SGN-T4 §6: a broken file is kept aside as it was, and the new token works', (t) => {
  for (const text of ['', '{"agent1":"ab', '[]']) {
    const file = place(t); writeFileSync(file, text, { mode: 0o600 }); const tokens = openTokens(file); const raw = tokens.make('agent1');
    assert.equal(tokens.check(bearer(raw)), 'agent1');
    const bad = readdirSync(dirname(file)).filter((f) => f.includes('.bad-')); assert.equal(bad.length, 1, text);
    assert.equal(readFileSync(join(dirname(file), bad[0]), 'utf8'), text);
  }
});

test('SGN-T4 §6: a file that is there but cannot be read stops make and drop, and nothing is moved or written', (t) => {
  const folder = place(t); mkdirSync(folder); const tokens = openTokens(folder); // EISDIR, also for root
  for (const act of [() => tokens.make('agent1'), () => tokens.drop('agent1')]) assert.throws(act);
  assert.deepEqual([readdirSync(dirname(folder)), statSync(folder).isDirectory()], [['agent-tokens.json'], true]);
  if (process.getuid() === 0) return; // root reads everything
  const file = place(t); const shut = openTokens(file); const raw = shut.make('agent1'); const text = readFileSync(file, 'utf8');
  chmodSync(file, 0); let threw = 0; for (const act of [() => shut.make('agent2'), () => shut.drop('agent1')]) try { act(); } catch { threw++; }
  const there = readdirSync(dirname(file)); chmodSync(file, 0o600);
  assert.deepEqual([threw, there, readFileSync(file, 'utf8'), shut.check(bearer(raw))], [2, ['agent-tokens.json'], text, 'agent1']);
});
