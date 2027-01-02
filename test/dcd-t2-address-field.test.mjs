// DCD-T2 [sev:high] Dev Desk T-0450: the page address (okUrl), the field value (decideError) and the store (create and update) refuse what is not a page of ours.
// Owner words (2027-01-02, verbatim): "when the ticket says it's blocked, it should have its artifact page inside the ticket itself so that I can click on the ticket go to the artifact page and make the required decision done that, and also waiting should be on that."
// DCD-T2 s1 okUrl: the good one (the parsed href) and each bad shape. s2 decideError: null, the good shapes, each bad shape.
// DCD-T2 s3 the store: create AND update answer bad_value for each bad shape, a good value is kept, null clears, a refused update writes nothing.
// DCD-T2 s4 a register row with a bad address gives no entry.
// Planted faults and the assert that catches each one:
//  hostname.endsWith in place of an exact host            -> s1 "claude.ai.evil.test" is no host, "evilclaude.ai", "sub.claude.ai"
//  check only on update, not on create                    -> s3 "create refuses" for every bad value
//  white space, backslash or control character let through (new URL forgives them) -> s1 "space", "backslash", "tab", "control"
//  500 characters refused or 501 let through              -> s1 boundary
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOSTS, T0, addr, clean, entryOf, href, json, row, rule, tk } from './helpers/dcd-kit.mjs';
import { fresh, normal } from './helpers/jcl-kit.mjs';

clean();
const long = (n) => { const base = addr('z'); return base + 'a'.repeat(n - base.length); };
const BAD_URLS = () => ({
  http: addr('x1').replace('https:', 'http:'), 'another host': addr('x1', 'art.example.test'), 'claude.ai.evil.test': addr('x1', 'claude.ai.evil.test'), 'evilclaude.ai': addr('x1', 'evilclaude.ai'), 'sub.claude.ai': addr('x1', 'sub.claude.ai'),
  'user name': ['https:', '', `user${'@'}claude.ai`, 'x1'].join('/'), 'user and password': ['https:', '', `user:word${'@'}claude.ai`, 'x1'].join('/'), port: ['https:', '', 'claude.ai:8443', 'x1'].join('/'),
  '501 characters': long(501), space: `${addr('x1')} y`, 'space inside': addr('x1').replace('artifact', 'arti fact'), backslash: `${addr('x1')}\\y`, tab: `${addr('x1')}\ty`, newline: `${addr('x1')}\ny`, control: `${addr('x1')}\u0001y`, 'javascript protocol': ['javascript:alert(1)'].join(''),
  'no protocol': 'claude.ai/artifact/x1', empty: '', 'a number': 5, 'a list': [addr('x1')], null: null, undefined,
});

test('DCD-T2 s1 okUrl: one good shape, the parsed href; each bad shape is null', async () => {
  const { okUrl } = await rule();
  assert.equal(okUrl(addr('x1'), HOSTS), href('x1')); assert.equal(okUrl(`${addr('x1')}?a=1#b`, HOSTS), `${href('x1')}?a=1#b`);
  assert.equal(okUrl(addr('x1').replace('claude.ai', 'CLAUDE.AI'), HOSTS), href('x1'), 'the parsed href: host in small letters');
  assert.equal(okUrl(long(500), HOSTS), new URL(long(500)).href, '500 characters pass'); assert.equal(okUrl(addr('x1', 'art.example.test'), ['art.example.test']), href('x1', 'art.example.test'), 'a host of the list');
  assert.equal(okUrl(addr('x1'), ['art.example.test']), null, 'claude.ai is not in this list'); assert.equal(okUrl(addr('x1'), ['other.example.test', 'claude.ai']), href('x1'), 'any one of the list');
  for (const [what, url] of Object.entries(BAD_URLS())) assert.equal(okUrl(url, HOSTS), null, what);
});

test('DCD-T2 s2 decideError: null for a good value, a short text for each bad one', async () => {
  const { decideError } = await rule(); const good = { url: addr('x1') };
  for (const v of [null, good, { ...good, question: 'Which colour?' }, { ...good, question: 'q'.repeat(160) }]) assert.equal(decideError(v, HOSTS), null, JSON.stringify(v).slice(0, 60));
  const bad = { 'a second key': { ...good, extra: 1 }, 'a second key, the old name': { ...good, ticket: 'T-0001' }, 'a two-line question': { ...good, question: 'one\ntwo' }, 'a return in the question': { ...good, question: 'one\rtwo' }, 'a long question': { ...good, question: 'q'.repeat(161) }, 'a question that is no text': { ...good, question: 5 },
    'a list': [good], 'a text': addr('x1'), 'a number': 5, 'no url': {}, 'only a question': { question: 'x' }, 'a bad url': { url: addr('x1', 'claude.ai.evil.test') }, 'http': { url: addr('x1').replace('https:', 'http:') } };
  for (const [what, v] of Object.entries(bad)) { const why = decideError(v, HOSTS); assert.equal(typeof why, 'string', what); assert.ok(why.length > 0 && why.length < 200, `${what}: a short why text`); }
});

test('DCD-T2 s3 the store: create AND update refuse a bad value with bad_value; good is kept; null clears; a refusal writes nothing', async () => {
  const s = fresh(); const okCode = (e) => { assert.equal(e?.code, 'bad_value', `${e?.code} ${e?.message}`); return true; };
  const badValues = { ...Object.fromEntries(['http', 'another host', 'claude.ai.evil.test', 'user name', 'port', '501 characters', 'space', 'backslash'].map((k) => [k, { url: BAD_URLS()[k] }])),
    'a second key': { url: addr('x1'), extra: 1 }, 'a two-line question': { url: addr('x1'), question: 'a\nb' }, 'a list': [{ url: addr('x1') }], 'a text': addr('x1') };
  for (const [what, v] of Object.entries(badValues)) {
    assert.throws(() => normal(s, { decide: v }), okCode, `create refuses ${what}`);
  }
  const { key } = normal(s, {}); const before = json(s.get(key));
  for (const [what, v] of Object.entries(badValues)) {
    assert.throws(() => s.update(key, { fields: { decide: v } }, 'owner'), okCode, `update refuses ${what}`);
    assert.deepEqual(json(s.get(key)), before, `${what}: a refused update writes nothing`);
  }
  const mine = { url: href('x1'), question: 'Which colour?' };
  s.update(key, { fields: { decide: mine } }, 'owner'); assert.deepEqual(json(s.get(key).fields.decide), mine, 'a good value is kept');
  s.update(key, { fields: { decide: { url: href('x2') } } }, 'owner'); assert.deepEqual(json(s.get(key).fields.decide), { url: href('x2') }, 'a value with no question');
  s.update(key, { fields: { decide: null } }, 'owner'); assert.equal(s.get(key).fields.decide ?? null, null, 'null clears');
  const made = normal(s, { decide: mine }); assert.deepEqual(json(s.get(made.key).fields.decide), mine, 'create keeps a good value');
});

test('DCD-T2 s4 a register row with a bad address gives no entry; a good one does', async () => {
  for (const [what, url] of Object.entries(BAD_URLS())) { if (typeof url !== 'string' || url === '') continue; assert.deepEqual(await entryOf(tk(), [row({ url })], { movedAt: T0 }), { waits: 'status', state: 'missing' }, `row url: ${what}`); }
  assert.equal((await entryOf(tk(), [row({ url: addr('ok1') })])).state, 'link');
});
