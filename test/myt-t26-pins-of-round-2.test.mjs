// MYT-T26 [sev:high] Dev Desk T-0429 round 2: the lists that a new route must be in, and the words of the docs: pinned so that a guard does not surprise the merge (trap 1 of ci-traps.md).
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents."
// MYT-T26 s1 ROUTES of the contract has n 9, local, person+agent. s2 the row of signin-roles for /slots: local, admin and agent only. s3 the list of test/sgn-t2-routes.mjs. s4 the module pattern takes /slots and nothing beside it.
// MYT-T26 s5 the usage line of the desk command, as a whole. s6 the constants of the contract. s7 docs/my-time.md names the order of the sources and the four limits.
// Mutants: route 9 on both doors; /slots open to a view user; the row missing from sgn-t2-routes; the pattern without |slots or with a wild card; the usage line without page; the limits not said in the docs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ROUTES as CONTRACT, SLOT_BEATS, SLOT_KEEP_H, SLOT_MS, SLOTS_MAX, SPANS_MAX, FOCUS_HOURS_MAX, FOCUS_FILE_MAX, SPAN_SOURCES, FOCUS_WHY, NO_RULE } from '../src/time-contract.mjs';
import { decide, ruleFor } from '../src/signin-roles.mjs';
import { claimOf, defineModule } from '../src/modules/contract.mjs';
import { ROUTES as LIST } from './sgn-t2-routes.mjs';

const file = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), P = '/api/my-time/slots';
test('MYT-T26 s1 the contract lists route 9: POST /api/my-time/slots, person+agent, local; the nine numbers are 1 to 9', () => {
  assert.deepEqual(CONTRACT.map((r) => r.n), [1, 2, 3, 4, 5, 6, 7, 8, 9]); const r = CONTRACT.find((x) => x.n === 9); assert.deepEqual([r.method, r.path, r.who, r.doors], ['POST', P, 'person+agent', 'local']);
  assert.deepEqual(CONTRACT.filter((x) => x.doors === 'local').map((x) => x.n), [8, 9]); assert.equal(new Set(CONTRACT.map((x) => `${x.method} ${x.path}`)).size, 9);
});
test('MYT-T26 s2 signin-roles: a row for /slots, local, for an admin and an agent, never a view user; nothing wider', () => {
  const rule = ruleFor('POST', P); assert.ok(rule, 'a row'); assert.equal(rule.doors, 'local'); assert.equal(rule.change, true); assert.deepEqual([...rule.allow].sort(), ['admin', 'agent']);
  assert.equal(decide({ kind: 'admin', method: 'POST', path: P }).ok, true); assert.equal(decide({ kind: 'agent', method: 'POST', path: P }).ok, true); assert.equal(decide({ kind: 'view', method: 'POST', path: P }).status, 403); assert.equal(decide({ kind: 'admin', method: 'POST', path: P, publicMode: true }).status, 404, 'not on the public door');
  for (const [m, p] of [['GET', P], ['POST', `${P}/x`], ['POST', `${P}x`], ['POST', '/api/my-time/slot'], ['PUT', P]]) assert.equal(ruleFor(m, p), null, `${m} ${p} has no row`);
  assert.deepEqual([...ruleFor('POST', '/api/my-time/moment').allow].sort(), ['admin', 'agent'], 'the row of round 1 is as it was'); assert.equal(decide({ kind: 'agent', method: 'POST', path: '/api/my-time/groups' }).status, 403, 'an agent may still not change the setup');
});
test('MYT-T26 s3 the list of sgn-t2-routes.mjs has the row: POST /api/my-time/slots local, admin and agent, a change', () => {
  const r = LIST.filter((x) => x.path === P); assert.equal(r.length, 1); assert.deepEqual([r[0].method, r[0].doors, r[0].kinds, r[0].change, r[0].own], ['POST', 'local', ['admin', 'agent'], true, false]);
  assert.equal(LIST.filter((x) => x.path.startsWith('/api/my-time')).length, 9, 'the eight routes of round 1 and this one');
});
test('MYT-T26 s4 the module pattern of mytime takes /slots as a change and the claim is the module\'s; no neighbour is taken', async () => {
  const def = (await import('../src/modules/mytime/index.mjs')).default, d = defineModule(def); assert.deepEqual(claimOf([d], 'POST', P), { kind: 'mytime', off: null });
  for (const [m, p] of [['GET', P], ['POST', `${P}/x`], ['POST', '/api/my-time/slot'], ['POST', '/api/my-time/slotsx']]) assert.equal(claimOf([d], m, p), null, `${m} ${p}`);
  for (const p of ['groups', 'timer', 'beat', 'dismiss', 'delete', 'moment']) assert.deepEqual(claimOf([d], 'POST', `/api/my-time/${p}`), { kind: 'mytime', off: null }, p);
});
test('MYT-T26 s5 the usage line of the desk command names page, exactly; the top of cli.mjs says it too', () => {
  const src = file('src/cli.mjs'); assert.ok(src.includes('usage: desk time | desk time answer T-n [iso time with its zone] | desk time page T-n <slot>:<beats> ...'), 'the line'); assert.match(src, /desk time page T-0001 \S+:\d/, 'the help at the top');
  assert.ok(src.includes('/api/my-time/slots'), 'the route it calls');
});
test('MYT-T26 s6 the fixed numbers of the contract', () => {
  assert.deepEqual([SLOT_MS, SLOT_BEATS, SLOT_KEEP_H, SLOTS_MAX, SPANS_MAX, FOCUS_HOURS_MAX, FOCUS_FILE_MAX], [300000, 10, 168, 288, 20000, 72, 2097152]); assert.deepEqual([...SPAN_SOURCES], ['mac-focus', 'page']); assert.deepEqual([...FOCUS_WHY], ['file', 'windows', 'titles', 'away', 'window']); assert.equal(NO_RULE, '(no rule)');
});
test('MYT-T26 s7 docs/my-time.md names the order of the sources and the four limits', () => {
  const doc = file('docs/my-time.md'), lines = doc.split('\n');
  assert.ok(lines.some((l) => /timer/i.test(l) && /focus/i.test(l) && /(slot|our page|page)/i.test(l) && /message/i.test(l) && l.search(/timer/i) < l.search(/focus/i) && l.search(/focus/i) < l.search(/message/i)) || /timer[\s\S]{0,400}focus[\s\S]{0,400}(slot|our page)[\s\S]{0,400}message/i.test(doc), 'timer, then focus, then slots, then messages');
  const limits = { 'minutes by hand are not placed in time': /by hand/i, 'a slot stands at the start of its 5 minutes': /(start of (its|the|a) (5|five)|slot[^.\n]{0,80}start|4\.5)/i, 'a partly lost store cannot be seen': /(lost|reset|partly)[^.\n]{0,80}(store|data)/i, 'every person who opens the page counts as him': /(every person|everyone|anybody|any person|who opens)/i };
  for (const [what, re] of Object.entries(limits)) assert.ok(re.test(doc.slice(doc.indexOf('focus'))), `not said in the docs: ${what}`);
  assert.ok(/\/api\/my-time\/slots/.test(doc), 'the route is in the table'); assert.ok(/\.focus/.test(doc), 'the file is named'); assert.ok(!/ZQ-CANARY|wage list/.test(doc));
});
