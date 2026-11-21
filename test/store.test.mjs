// Seam: the store's public functions. Every rule the board relies on is asserted here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/store.mjs';

const CONFIG = { users: ['owner', 'manager', 'builder-1'], owners: ['owner'], maxBuilding: 2, similarAt: 0.5,
  models: { build: 'opus-5.5 medium', light: 'sonnet-5.5' } };
const fresh = () => openStore(':memory:', CONFIG);
const ask = (over = {}) => ({ version: 'Release 2026-11', category: 'Estimation', feature: 'Building Models',
  name: 'Slab pieces read from the drawing', ownerWords: 'read slab pieces from the autocad drawing',
  receivedFrom: 'owner', receivedVia: 'phone', repo: 'AC_ERP', ...over });

test('a new ask becomes ticket T-0001 in Inbox under its three levels', () => {
  const s = fresh();
  const t = s.createTicket(ask(), 'manager');
  assert.equal(t.key, 'T-0001');
  assert.equal(t.status, 'inbox');
  assert.deepEqual([t.version, t.category, t.feature], ['Release 2026-11', 'Estimation', 'Building Models']);
  assert.equal(t.ownerWords, 'read slab pieces from the autocad drawing');
  assert.equal(s.createTicket(ask({ name: 'Stair reading' }), 'manager').key, 'T-0002');
});

const code = (c) => (e) => e.code === c;
const PROOF = { checks: 'gate: 34 pass', review: 'no findings left', commits: ['abc123'], snippet: 'if (x) fail()' };
const readied = (s, over = {}) => {
  const t = s.createTicket(ask(over), 'manager');
  s.update(t.key, { prompt: 'Build it test first.', fields: { repeatCheck: 'clear' } }, 'manager');
  return s.move(t.key, 'ready', 'manager');
};
const building = (s, over = {}, n = 1) => {
  const t = readied(s, over);
  s.update(t.key, { agent: `builder-${n}`, model: CONFIG.models.build, branch: `feature/${t.key.toLowerCase()}` }, 'manager');
  return s.move(t.key, 'building', 'manager');
};

test('a ticket leaves Inbox only with a clear repeat check and a prompt', () => {
  const s = fresh(); const t = s.createTicket(ask(), 'manager');
  assert.throws(() => s.move(t.key, 'ready', 'manager'), code('no_repeat_check'));
  s.update(t.key, { fields: { repeatCheck: 'clear' } }, 'manager');
  assert.throws(() => s.move(t.key, 'ready', 'manager'), code('no_prompt'));
  s.update(t.key, { prompt: 'Build it test first.' }, 'manager');
  assert.equal(s.move(t.key, 'ready', 'manager').status, 'ready');
});

test('a repeat is linked to the original and can never be built', () => {
  const s = fresh(); const a = s.createTicket(ask(), 'manager'); const b = s.createTicket(ask(), 'manager');
  assert.throws(() => s.move(b.key, 'duplicate', 'manager'), code('no_original'));
  assert.throws(() => s.move(b.key, 'duplicate', 'manager', { duplicateOf: b.key }), code('no_original'));
  const d = s.move(b.key, 'duplicate', 'manager', { duplicateOf: a.key });
  assert.deepEqual([d.status, d.duplicateOf], ['duplicate', 'T-0001']);
  assert.throws(() => s.move(b.key, 'ready', 'manager'), code('bad_move'));
});

test('the repeat check is offered the earlier ticket that asks for the same thing', () => {
  const s = fresh(); s.createTicket(ask(), 'manager'); s.createTicket(ask({ name: 'Vendor rate import', ownerWords: 'import vendor rates from excel' }), 'manager');
  const found = s.similar('Read the slab pieces from the AutoCAD drawing');
  assert.deepEqual(found.map((c) => c.key), ['T-0001']);
  assert.deepEqual(s.similar('payroll run for site staff'), []);
});

test('building needs an agent, a model and a branch, and stops at the cap', () => {
  const s = fresh(); const t = readied(s);
  assert.throws(() => s.move(t.key, 'building', 'manager'), code('not_assigned'));
  building(s, { name: 'Two' }, 1); building(s, { name: 'Three' }, 2);            // cap is 2
  s.update(t.key, { agent: 'builder-3', model: CONFIG.models.build, branch: 'feature/t-0001' }, 'manager');
  assert.throws(() => s.move(t.key, 'building', 'manager'), code('at_capacity'));
  assert.equal(s.get(t.key).status, 'ready');
});

test('two live tickets cannot claim the same file; a finished one lets go', () => {
  const s = fresh(); const a = building(s, { name: 'A' }, 1); const b = building(s, { name: 'B' }, 2);
  s.claim(a.key, ['apps/web/src/a.ts', 'apps/web/src/shared.ts'], 'builder-1');
  assert.throws(() => s.claim(b.key, ['apps/web/src/b.ts', 'apps/web/src/shared.ts'], 'builder-1'), code('claimed'));
  assert.deepEqual(s.get(b.key).claims, []);                                      // all or nothing
  s.move(a.key, 'ready', 'manager'); s.move(a.key, 'inbox', 'manager');           // back out of live work
  assert.deepEqual(s.get(a.key).claims, []);                                      // its claims are dropped
  assert.deepEqual(s.claim(b.key, ['apps/web/src/shared.ts'], 'builder-1').claims, ['apps/web/src/shared.ts']);
});

test('only an owner closes a ticket, and only with proof', () => {
  const s = fresh(); const t = building(s);
  s.move(t.key, 'review', 'builder-1'); s.update(t.key, { fields: PROOF }, 'manager'); s.move(t.key, 'waiting_owner', 'manager');
  assert.throws(() => s.move(t.key, 'done', 'manager'), code('owner_only'));
  assert.throws(() => s.move(t.key, 'done', 'owner'), code('no_proof'));
  s.update(t.key, { finalBranch: 'dev', fields: { pr: 'https://github.com/x/y/pull/14' } }, 'owner');
  const d = s.move(t.key, 'done', 'owner');
  assert.equal(d.status, 'done'); assert.ok(d.startedAt && d.endedAt);
});

test('skipping a column is refused and nothing changes', () => {
  const s = fresh(); const t = readied(s);
  assert.throws(() => s.move(t.key, 'done', 'owner'), code('bad_move'));
  assert.throws(() => s.move(t.key, 'review', 'manager'), code('bad_move'));
  assert.equal(s.get(t.key).status, 'ready');
});

test('every change is written to the ticket history with who did it', () => {
  const s = fresh(); const t = readied(s);
  assert.deepEqual(s.get(t.key).history.map((h) => `${h.who}:${h.action}`), ['manager:created', 'manager:updated', 'manager:moved']);
  assert.deepEqual(s.get(t.key).history[2].detail, { from: 'inbox', to: 'ready' });
});

test('a person who is not on the user list can do nothing', () => {
  const s = fresh();
  assert.throws(() => s.createTicket(ask(), 'stranger'), code('unknown_user'));
  const t = s.createTicket(ask(), 'manager');
  assert.throws(() => s.update(t.key, { prompt: 'x' }, 'stranger'), code('unknown_user'));
  assert.throws(() => s.move(t.key, 'duplicate', 'stranger'), code('unknown_user'));
});


test('a ticket waits on the owner only with its proof on it', () => {
  const s = fresh(); const t = building(s); s.move(t.key, 'review', 'builder-1');
  assert.throws(() => s.move(t.key, 'waiting_owner', 'manager'), code('no_proof'));
  s.update(t.key, { fields: { checks: PROOF.checks, review: PROOF.review, commits: PROOF.commits } }, 'manager');
  assert.throws(() => s.move(t.key, 'waiting_owner', 'manager'), code('no_proof')); // snippet still missing
  s.update(t.key, { fields: { snippet: PROOF.snippet } }, 'manager');
  assert.equal(s.move(t.key, 'waiting_owner', 'manager').status, 'waiting_owner');
});

test('only an owner records the final branch and the pull request', () => {
  const s = fresh(); const t = s.createTicket(ask(), 'manager');
  assert.throws(() => s.update(t.key, { finalBranch: 'dev' }, 'manager'), code('owner_only'));
  assert.throws(() => s.update(t.key, { fields: { pr: 'https://github.com/x/y/pull/1' } }, 'manager'), code('owner_only'));
  assert.throws(() => s.update(t.key, { fields: { pr: null } }, 'manager'), code('owner_only'));
  assert.throws(() => s.createTicket(ask({ fields: { pr: 'https://github.com/x/y/pull/1' } }), 'manager'), code('owner_only'));
  assert.equal(s.get(t.key).finalBranch, null);
  const o = s.update(t.key, { finalBranch: 'dev', fields: { pr: 'https://github.com/x/y/pull/1' } }, 'owner');
  assert.deepEqual([o.finalBranch, o.fields.pr], ['dev', 'https://github.com/x/y/pull/1']);
  assert.equal(s.update(t.key, { prompt: 'still fine', fields: { tokens: 1 } }, 'manager').prompt, 'still fine');
});

test('a claim taken in Inbox is checked again when the ticket goes live', () => {
  const s = fresh();
  const t1 = s.createTicket(ask({ name: 'One' }), 'manager');
  s.update(t1.key, { prompt: 'Build it test first.', fields: { repeatCheck: 'clear' } }, 'manager');
  s.claim(t1.key, ['a.js'], 'manager');                                           // Inbox claims are not live yet
  const t2 = readied(s, { name: 'Two' }); s.claim(t2.key, ['a.js'], 'manager');
  assert.throws(() => s.move(t1.key, 'ready', 'manager'), code('claimed'));
  assert.equal(s.get(t1.key).status, 'inbox');
});

test('a change that would break a ticket is refused with a reason, not a crash', () => {
  const s = fresh(); const t = s.createTicket(ask(), 'manager');
  for (const patch of [{ priority: null }, { priority: '' }, { name: '' }, { name: '   ' }, { name: 7 }, { prompt: { x: 1 } }, { fields: 'pr' }, { fields: [1] }])
    assert.throws(() => s.update(t.key, patch, 'manager'), (e) => e.code === 'bad_value', JSON.stringify(patch));
  assert.throws(() => s.createTicket(ask({ priority: 5 }), 'manager'), code('bad_value'));
  assert.equal(s.get(t.key).name, 'Slab pieces read from the drawing');
  assert.equal(s.update(t.key, { prompt: null, priority: 'high' }, 'manager').priority, 'high');
});

test('a change that is not an object is refused, and a ticket filed with no priority gets normal', () => {
  const s = fresh(); const t = s.createTicket(ask({ priority: null }), 'manager');
  assert.equal(t.priority, 'normal');
  for (const patch of [null, 7, 'name', [1]]) assert.throws(() => s.update(t.key, patch, 'manager'), code('bad_value'), JSON.stringify(patch));
  assert.throws(() => s.createTicket(null, 'manager'), code('bad_value'));
});

test('empty proof is no proof', () => {
  const s = fresh(); const t = building(s); s.move(t.key, 'review', 'builder-1');
  s.update(t.key, { fields: { ...PROOF, checks: {}, review: false } }, 'manager');
  assert.throws(() => s.move(t.key, 'waiting_owner', 'manager'), code('no_proof'));
});

test('blank proof is no proof, and proof cannot be taken off while the owner looks', () => {
  const s = fresh(); const t = building(s); s.move(t.key, 'review', 'builder-1');
  for (const blank of [{ checks: ' ' }, { review: [null] }, { commits: { x: null } }, { snippet: true }, { commits: [] }, { snippet: 3 }]) {
    s.update(t.key, { fields: { ...PROOF, ...blank } }, 'manager');
    assert.throws(() => s.move(t.key, 'waiting_owner', 'manager'), code('no_proof'), JSON.stringify(blank));
  }
  s.update(t.key, { fields: { ...PROOF, checks: { tests: '57 pass', gate: 'green' } } }, 'manager');
  s.move(t.key, 'waiting_owner', 'manager');
  for (const strip of [{ checks: null }, { review: '  ' }, { commits: [] }])
    assert.throws(() => s.update(t.key, { fields: strip }, 'manager'), code('no_proof'), JSON.stringify(strip));
  assert.deepEqual(s.get(t.key).fields.commits, PROOF.commits);
  assert.equal(s.update(t.key, { fields: { tokens: { opus: 1 } } }, 'manager').fields.tokens.opus, 1);
});

test('one file spelled two ways is still one claim', () => {
  const s = fresh(); const a = readied(s, { name: 'A' }); const b = readied(s, { name: 'B' });
  s.claim(a.key, ['src/store.mjs'], 'manager');
  for (const p of ['./src/store.mjs', 'src//store.mjs', 'src/x/../store.mjs', 'src/store.mjs/'])
    assert.throws(() => s.claim(b.key, [p], 'manager'), code('claimed'), p);
  assert.deepEqual(s.claim(b.key, ['SRC/store.mjs', './lib/a.js'], 'manager').claims, ['SRC/store.mjs', 'lib/a.js']); // Linux: case is a different file
  for (const p of ['/etc/passwd', '../other/x.js', 'src/../../x.js', '', '.'])
    assert.throws(() => s.claim(b.key, [p], 'manager'), code('bad_value'), p);
});

test('claim paths must be a list of file names', () => {
  const s = fresh(); const a = readied(s);
  for (const paths of ['abc', [{}], [], null, [1]]) assert.throws(() => s.claim(a.key, paths, 'manager'), code('bad_value'), JSON.stringify(paths));
  assert.deepEqual(s.get(a.key).claims, []);
});

test('claim edge spellings: root, spaces, and old rows of this ticket', () => {
  const s = fresh(); const a = readied(s, { name: 'A' }); const b = readied(s, { name: 'B' });
  for (const p of ['/', '//']) assert.throws(() => s.claim(a.key, [p], 'manager'), code('bad_value'), p);
  s.claim(a.key, ['src/store.mjs'], 'manager');
  assert.throws(() => s.claim(b.key, ['src/store.mjs '], 'manager'), code('claimed'));
  assert.deepEqual(s.claim(a.key, ['./src/store.mjs'], 'manager').claims, ['src/store.mjs']);
});

test('a gate table may say yes with true inside it', () => {
  const s = fresh(); const t = building(s); s.move(t.key, 'review', 'builder-1');
  s.update(t.key, { fields: { ...PROOF, checks: { lint: true, unit: true, gate: 'green' } } }, 'manager');
  assert.equal(s.move(t.key, 'waiting_owner', 'manager').status, 'waiting_owner');
});

test('invisible text is no proof, before the move or after it', () => {
  const s = fresh(); const t = building(s); s.move(t.key, 'review', 'builder-1');
  const blanks = ['\u200b', '\u00a0', '\u2060\ufeff', '\u200e \u3000', '\u180e', '\u00ad', '\u3164\uffa0\u115f\u1160',
    '\ufe0f', '\u034f', '\u2800', '\u17b4\u17b5', '\u{e0100}', '\u180b'];
  const forms = (z) => [z, [z], { c: z }];
  for (const z of blanks) {
    s.update(t.key, { fields: { checks: z, review: [z], commits: { c: z }, snippet: z } }, 'manager');
    assert.throws(() => s.move(t.key, 'waiting_owner', 'manager'), code('no_proof'), JSON.stringify(z));
  }
  s.update(t.key, { fields: PROOF }, 'manager'); s.move(t.key, 'waiting_owner', 'manager');
  for (const z of blanks) for (const k of Object.keys(PROOF)) for (const v of forms(z))
    assert.throws(() => s.update(t.key, { fields: { [k]: v } }, 'manager'), code('no_proof'), `${k} ${JSON.stringify(v)}`);
  assert.equal(s.update(t.key, { fields: { checks: '\u200bgate green' } }, 'manager').fields.checks, '\u200bgate green'); // kept as typed
});

test('a prompt, name, level, path or pull request that shows nothing is refused', () => {
  const s = fresh(); const z = '\u200b\u2060';
  assert.throws(() => s.createTicket(ask({ name: z }), 'manager'), code('bad_value'));
  assert.throws(() => s.createTicket(ask({ feature: z }), 'manager'), code('missing_level'));
  const t = s.createTicket(ask(), 'manager');
  assert.throws(() => s.update(t.key, { priority: z }, 'manager'), code('bad_value'));
  s.update(t.key, { prompt: z, fields: { repeatCheck: 'clear' } }, 'manager');
  assert.throws(() => s.move(t.key, 'ready', 'manager'), code('no_prompt'));
  s.update(t.key, { prompt: 'Build it.' }, 'manager'); s.move(t.key, 'ready', 'manager');
  assert.throws(() => s.claim(t.key, [z], 'manager'), code('bad_value'));
  const b = building(s, { name: 'B' }, 2); s.move(b.key, 'review', 'builder-1'); s.update(b.key, { fields: PROOF }, 'manager'); s.move(b.key, 'waiting_owner', 'manager');
  s.update(b.key, { fields: { pr: z } }, 'owner');
  assert.throws(() => s.move(b.key, 'done', 'owner'), code('no_proof'));
});

test('text that only looks the same is the same, and agent, model and branch must show something', () => {
  const s = fresh(); const z = '\u200b';
  const a = readied(s, { name: 'A', category: 'Estimation' }); const b = readied(s, { name: 'B', category: `Estimation${z}` });
  assert.equal(s.levels().filter((l) => l.kind === 'category').length, 1);
  s.claim(a.key, ['src/store.mjs'], 'manager');
  assert.throws(() => s.claim(b.key, [`src/store.mjs${z}`], 'manager'), code('claimed'));
  s.update(b.key, { agent: 'builder-1', model: 'opus', branch: z }, 'manager');
  assert.throws(() => s.move(b.key, 'building', 'manager'), code('not_assigned'));
  for (const v of ['\u{1d159}', '\u2800']) assert.throws(() => s.update(b.key, { priority: v }, 'manager'), code('bad_value'), v);
  assert.equal(s.update(b.key, { priority: '\ue0a0' }, 'manager').priority, '\ue0a0');   // an icon-font glyph shows something
});

test('a pull request recorded as a number closes a ticket', () => {
  const s = fresh(); const t = building(s); s.move(t.key, 'review', 'builder-1'); s.update(t.key, { fields: PROOF }, 'manager');
  s.move(t.key, 'waiting_owner', 'manager'); s.update(t.key, { fields: { pr: 42 } }, 'owner');
  assert.equal(s.move(t.key, 'done', 'owner').status, 'done');
});

test('a ticket moves to another version, category or feature by name', () => {
  const s = fresh(); const t = s.createTicket(ask(), 'manager');
  const moved = s.update(t.key, { feature: 'Stairs' }, 'manager');
  assert.deepEqual([moved.version, moved.category, moved.feature], ['Release 2026-11', 'Estimation', 'Stairs']);
  const again = s.update(t.key, { version: 'Release 2026-12' }, 'manager');
  assert.deepEqual([again.version, again.category, again.feature], ['Release 2026-12', 'Estimation', 'Stairs']);
  assert.throws(() => s.update(t.key, { category: '  ' }, 'manager'), code('missing_level'));
  assert.equal(s.get(t.key).history.at(-1).detail.version, 'Release 2026-12');
});

test('a version, category or feature must be text', () => {
  const s = fresh(); const t = s.createTicket(ask(), 'manager');
  for (const patch of [{ version: {} }, { category: [1] }, { feature: 7 }]) assert.throws(() => s.update(t.key, patch, 'manager'), code('bad_value'), JSON.stringify(patch));
  assert.equal(s.get(t.key).version, 'Release 2026-11');
});

test('round 7: a version, category or feature name is at most 120 characters', () => {
  const s = fresh(); const t = s.createTicket(ask(), 'manager');
  assert.throws(() => s.update(t.key, { feature: 'x'.repeat(121) }, 'manager'), code('bad_value'));
  assert.throws(() => s.createTicket(ask({ category: 'y'.repeat(121) }), 'manager'), code('bad_value'));
  assert.equal(s.update(t.key, { feature: 'z'.repeat(120) }, 'manager').feature.length, 120);
});

test('sub-asks on a ticket: numbered, short, with who and state, at most 30', () => {
  const s = fresh(); const t = s.createTicket(ask(), 'manager');
  const a = (n, o = {}) => ({ n, item: `Ask ${n}`, who: 'agent', state: 'next', note: '', ...o });
  const base = () => s.get(t.key).fields.asksRev ?? 0;
  const ok = s.update(t.key, { fields: { asks: [a(1), a(2, { who: 'owner', state: 'stuck', note: 'needs a sample' })] }, asksBase: base() }, 'manager');
  assert.equal(ok.fields.asks.length, 2);
  for (const bad of [[a(0)], [a(1.5)], [a(1), a(1)], [a(1, { item: '​' })], [a(1, { item: 'x'.repeat(201) })], [a(1, { who: 'manager' })],
    [a(1, { state: 'later' })], [a(1, { note: 'y'.repeat(201) })], [a(1, { note: 7 })], Array.from({ length: 31 }, (_, i) => a(i + 1)), 'asks', [null], [a(1, { extra: 1 })]])
    assert.throws(() => s.update(t.key, { fields: { asks: bad }, asksBase: base() }, 'manager'), code('bad_value'), JSON.stringify(bad).slice(0, 60));
  assert.throws(() => s.createTicket(ask({ fields: { asks: [a(0)] } }), 'manager'), code('bad_value'));
  assert.equal(s.update(t.key, { fields: { asks: null }, asksBase: base() }, 'manager').fields.asks, undefined);
});

test('round 10: ask text has no control, bidi or invisible format characters, and n is at most 999', () => {
  const s = fresh(); const t = s.createTicket(ask(), 'manager');
  const a = (o) => ({ n: 1, item: 'Ask', who: 'agent', state: 'next', note: '', ...o });
  for (const o of [{ item: 'a\u0000b' }, { item: 'a\u001b[31mb' }, { item: 'a\nb' }, { item: 'abc‮def' }, { note: 'x⁦y' }, { note: 'x​y' }, { n: 1000 }, { n: 1e21 }])
    assert.throws(() => s.update(t.key, { fields: { asks: [a(o)] }, asksBase: s.get(t.key).fields.asksRev ?? 0 }, 'manager'), code('bad_value'), JSON.stringify(o));
});

test('round 10: an asks write must name the version it started from, so two writers never lose an edit', () => {
  const s = fresh(); const t = s.createTicket(ask(), 'manager');
  const a = (n, o = {}) => ({ n, item: `Ask ${n}`, who: 'agent', state: 'next', note: '', ...o });
  const base = s.update(t.key, { fields: { asks: [a(1), a(2)] }, asksBase: 0 }, 'manager').fields.asksRev;
  assert.throws(() => s.update(t.key, { fields: { asks: [a(1)] } }, 'manager'), (e) => e.code === 'bad_value' && e.reason === 'Asks need asksBase');
  s.update(t.key, { fields: { asks: [a(1, { state: 'done' }), a(2)] }, asksBase: base }, 'owner');
  assert.throws(() => s.update(t.key, { fields: { asks: [a(1), a(2), a(3)] }, asksBase: base }, 'manager'), (e) => e.code === 'stale_asks' && e.reason === 'Asks changed, reload');
  assert.equal(s.get(t.key).fields.asks[0].state, 'done');
});

test('round 10 review: only asks writes move the asks version; old asks never lock later edits; ZWJ text is fine', async () => {
  const { mkdtempSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path'); const { DatabaseSync } = await import('node:sqlite');
  const file = join(mkdtempSync(join(tmpdir(), 'desk-legacy-')), 'desk.sqlite'); const s = openStore(file, CONFIG); const t = s.createTicket(ask(), 'manager');
  const legacy = [{ n: 1, item: 'old\nline', who: 'agent', state: 'next' }, { n: 1500, item: 'big n', who: 'agent', state: 'next' }];
  const raw = new DatabaseSync(file); raw.prepare('UPDATE tickets SET fields=? WHERE id=1').run(JSON.stringify({ asks: legacy })); raw.close(); // saved before the stricter rules
  s.update(t.key, { prompt: 'unrelated change', fields: { retries: 1 } }, 'manager');
  const rev = s.get(t.key).fields.asksRev ?? 0; assert.equal(rev, 0);                 // only asks writes move it
  const asks = [...legacy, { n: 2, item: '\u{1F468}\u200D\u{1F4BB} review chips', who: 'owner', state: 'next', note: '' }];
  const out = s.update(t.key, { fields: { asks }, asksBase: rev }, 'owner');
  assert.deepEqual([out.fields.asks.length, out.fields.asksRev], [3, 1]);
  assert.throws(() => s.update(t.key, { fields: { asksRev: 9 } }, 'owner'), (e) => e.reason === 'Set by the desk');
});

test('round 11: line and paragraph separators are not one plain line either', () => {
  const s = fresh(); const t = s.createTicket(ask(), 'manager');
  for (const item of ['line1\u2028line2', 'para1\u2029para2', 'next\u0085line'])
    assert.throws(() => s.update(t.key, { fields: { asks: [{ n: 1, item, who: 'agent', state: 'next', note: '' }] }, asksBase: 0 }, 'manager'), code('bad_value'), JSON.stringify(item));
});

// T-0033: a ticket needs only the owner's words; the manager fills the rest with desk autofill, marked auto.
const AGENTS = { ...CONFIG, agents: ['manager'] };
test('T-0033: a ticket filed with only the prompt is accepted, named from its first line, the rest not set yet', () => {
  const s = openStore(':memory:', AGENTS);
  const long = 'Make the new ticket form simpler and put the prompt first, everything else optional, sorted by the agent';
  const t = s.createTicket({ ownerWords: `\n  ${long}\nsecond line` }, 'owner');
  assert.equal(t.status, 'inbox');
  assert.equal(t.name, long.slice(0, 80).trimEnd());
  assert.deepEqual([t.version, t.category, t.feature, t.repo, t.priority], ['', '', '', null, 'normal']);
  assert.deepEqual(t.fields.auto, ['name']);
  assert.deepEqual(t.fields.autoPending, ['version', 'category', 'feature', 'repo', 'priority']);
  assert.equal(s.createTicket({ prompt: 'Only a prompt' }, 'owner').name, 'Only a prompt');
  assert.throws(() => s.createTicket({}, 'owner'), code('bad_value'));             // nothing at all is still refused
  assert.throws(() => s.createTicket({ ownerWords: '​' }, 'owner'), code('bad_value'));
  assert.throws(() => s.createTicket({ ownerWords: 'x', feature: '  ' }, 'owner'), code('missing_level')); // a level given must show something
  const full = s.createTicket(ask({ priority: 'normal' }), 'manager');                  // a ticket filed with every field has no auto marks
  assert.equal(full.fields.auto, undefined); assert.equal(full.fields.autoPending, undefined);
});

test('T-0033: autofill fills empty and auto fields, marks them auto, and refuses a field the owner set', () => {
  const s = openStore(':memory:', AGENTS);
  const t = s.createTicket({ ownerWords: 'Board form simpler', repo: 'dev-desk' }, 'owner');      // the owner named the repo
  const fill = { version: 'Dev setup 2026-11', category: 'Dev Desk', feature: 'Dev Desk board', name: 'Simpler new ticket form', priority: 'high', taskType: 'feature' };
  const done = s.autofill(t.key, fill, 'manager');
  assert.deepEqual([done.version, done.category, done.feature, done.name, done.priority, done.fields.taskType, done.repo],
    ['Dev setup 2026-11', 'Dev Desk', 'Dev Desk board', 'Simpler new ticket form', 'high', 'feature', 'dev-desk']);
  assert.deepEqual([...done.fields.auto].sort(), ['category', 'feature', 'name', 'priority', 'taskType', 'version']);
  assert.equal(done.fields.autoPending, undefined);
  assert.throws(() => s.autofill(t.key, { repo: 'qserver' }, 'manager'), (e) => e.code === 'owner_set' && /repo/.test(e.message));
  assert.equal(s.get(t.key).repo, 'dev-desk');
  assert.equal(s.autofill(t.key, { feature: 'Board form' }, 'manager').feature, 'Board form');   // still auto: the manager may change its pick
  assert.equal(s.get(t.key).history.at(-1).action, 'autofilled');
  // Only the manager auto-fills; a person edits, and the marks are the desk's own.
  assert.throws(() => s.autofill(t.key, { feature: 'x' }, 'owner'), code('agent_only'));
  for (const bad of [{ fields: { auto: [] } }, { fields: { autoPending: ['repo'] } }]) assert.throws(() => s.update(t.key, bad, 'owner'), code('bad_value'), JSON.stringify(bad));
  for (const bad of [{ owner: 'x' }, { fields: { taskType: 'x' } }, { feature: '  ' }, { repo: 7 }, []]) assert.throws(() => s.autofill(t.key, bad, 'manager'), (e) => ['bad_value', 'missing_level'].includes(e.code), JSON.stringify(bad));
  assert.equal(s.createTicket({ ownerWords: 'x', fields: { auto: ['repo'] } }, 'owner').fields.auto.includes('repo'), false);
});

test('T-0033: a person\'s edit of an auto field takes the mark off, so a later autofill leaves it', () => {
  const s = openStore(':memory:', AGENTS);
  const t = s.createTicket({ ownerWords: 'Simpler form' }, 'owner');
  s.autofill(t.key, { version: 'V', category: 'C', feature: 'F', repo: 'qserver' }, 'manager');
  const edited = s.update(t.key, { repo: 'dev-desk', feature: 'Board' }, 'owner');
  assert.deepEqual([...edited.fields.auto].sort(), ['category', 'name', 'version']);
  assert.throws(() => s.autofill(t.key, { repo: 'qserver' }, 'manager'), code('owner_set'));
  assert.throws(() => s.autofill(t.key, { feature: 'F' }, 'manager'), code('owner_set'));
  assert.deepEqual([s.get(t.key).repo, s.get(t.key).feature], ['dev-desk', 'Board']);
  s.update(t.key, { fields: { taskType: 'bug' } }, 'owner');
  assert.throws(() => s.autofill(t.key, { taskType: 'feature' }, 'manager'), code('owner_set'));
  const byAgent = s.update(t.key, { version: 'V2' }, 'manager');                           // a plain edit, even the manager's, is not auto
  assert.equal(byAgent.fields.auto.includes('version'), false);
  const only = s.update(t.key, { category: 'Other' }, 'owner');                              // re-filing under a level never refused for a not-set one
  assert.equal(only.category, 'Other');
  const pending = s.createTicket({ ownerWords: 'Not set yet' }, 'owner');
  assert.equal(s.update(pending.key, { feature: 'Only feature' }, 'owner').feature, 'Only feature'); // version and category stay not set
  assert.deepEqual(s.get(pending.key).fields.autoPending, ['version', 'category', 'repo', 'priority']);
});

test('T-0033: a repo the manager records with desk set (the prompt named it) is not marked auto, and autofill leaves it', () => {
  const s = openStore(':memory:', AGENTS);
  const t = s.createTicket({ ownerWords: 'Fix the stock report in AC_ERP' }, 'owner');
  const set = s.update(t.key, { repo: 'AC_ERP' }, 'manager');
  assert.equal(set.fields.autoPending.includes('repo'), false);
  assert.throws(() => s.autofill(t.key, { repo: 'qserver' }, 'manager'), code('owner_set'));
  assert.equal(s.get(t.key).repo, 'AC_ERP');
});

test('T-0033 adversarial: a stale autofill after the owner\'s edit, and a double autofill, never overwrite the owner', async () => {
  const s = openStore(':memory:', AGENTS);
  const t = s.createTicket({ ownerWords: 'Simpler form' }, 'owner');
  const seen = s.get(t.key);                                            // the manager reads: repo empty, so it plans to fill it
  assert.equal(seen.repo, null);
  s.update(t.key, { repo: 'dev-desk' }, 'owner');                     // the owner sets it meanwhile
  assert.throws(() => s.autofill(t.key, { repo: 'qserver', feature: 'F' }, 'manager'), code('owner_set')); // checked at write time, all or nothing
  assert.deepEqual([s.get(t.key).repo, s.get(t.key).feature], ['dev-desk', '']);
  // Two autofills sent at once: both write only auto fields, the owner's repo stays.
  const both = await Promise.allSettled([1, 2].map((n) => Promise.resolve().then(() => s.autofill(t.key, { feature: `F${n}` }, 'manager'))));
  assert.deepEqual(both.map((r) => r.status), ['fulfilled', 'fulfilled']);
  assert.deepEqual([s.get(t.key).repo, s.get(t.key).feature], ['dev-desk', 'F2']);
  // A person's same-value edit still counts as theirs: the manager can no longer change it.
  s.update(t.key, { feature: 'F2' }, 'owner');
  assert.throws(() => s.autofill(t.key, { feature: 'F3' }, 'manager'), code('owner_set'));
});

test('T-0033 review: priority left unset is autofillable; autofill works only in Inbox or Ready, with known values', () => {
  const s = openStore(':memory:', AGENTS);
  const t = s.createTicket({ ownerWords: 'Named and filed', name: 'Named', version: 'V', category: 'C', feature: 'F' }, 'owner');
  assert.equal(s.autofill(t.key, { priority: 'high' }, 'manager').priority, 'high');
  for (const bad of [{ priority: 'High' }, { priority: 'urgent' }, { taskType: 'anything' }]) assert.throws(() => s.autofill(t.key, bad, 'manager'), code('bad_value'), JSON.stringify(bad));
  assert.equal(s.autofill(t.key, { taskType: 'bug fix' }, 'manager').fields.taskType, 'bug fix');
  const b = building(s, { name: 'B', ownerWords: 'x' }); s.move(b.key, 'review', 'builder-1');
  assert.throws(() => s.autofill(b.key, { taskType: 'chore' }, 'manager'), code('bad_value'));
});

test('T-0033 review: a field the owner cleared stays cleared, and any plain edit (manager desk set too) takes the auto mark off', () => {
  const s = openStore(':memory:', AGENTS);
  const t = s.createTicket({ ownerWords: 'Clear me' }, 'owner');
  s.autofill(t.key, { repo: 'qserver', taskType: 'feature', feature: 'F' }, 'manager');
  s.update(t.key, { repo: null, fields: { taskType: null } }, 'owner');                  // the owner means: none
  assert.throws(() => s.autofill(t.key, { repo: 'qserver' }, 'manager'), code('owner_set'));
  assert.throws(() => s.autofill(t.key, { taskType: 'feature' }, 'manager'), code('owner_set'));
  const set = s.update(t.key, { feature: 'Named in the prompt' }, 'manager');
  assert.equal(set.fields.auto.includes('feature'), false);
  assert.equal(s.createTicket({ ownerWords: 'a' + '\u{1F600}'.repeat(50) }, 'owner').name, 'a' + '\u{1F600}'.repeat(50)); // cut by characters, never half an emoji
});
