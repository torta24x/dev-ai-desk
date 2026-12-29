// NAM-T1 [sev:high] Dev Desk T-0389 (D13, parent T-0325): the words of an agent's name: letter + number per ticket + role word + "agent".
// Owner words (12-29, verbatim): "In the whole graph system where we're doing the agents definition, let's have them named. So a reviewer will
// have its own name, right? But have an initial. So R is for review, D for development, T is for testing, something of that sort,
// and have a generic name to them, agent, so that it is very clearly understandable."
// Lead's reading (not owner words): name = letter + number per ticket + role word + "agent"; W stays for Rewrite (owner rule), so the desk
// writes "part W2" for a part of the work.
// NAM-T1 s1 the 7 letters and the table · s2 letterOf of the 10 roles · s3 agentWho: the 4 rows, away, no text, unknown letter
// NAM-T1 s4 bottomName at 6.6 px a character · s5 whoOf: a name goes out only while the words still fit it, refused texts give null
// NAM-T1 s6 "part" in the sentence, the stage card and the hover row
// Written from the acceptance (names-plan-r2.md sections 1, 4, 12). All names and texts are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as CF from '../public/chainflow.js';
import * as FC from '../src/flow-chain.mjs';

const need = (from, name) => { assert.equal(typeof from[name], 'function', `${name} is exported`); return from[name]; };

test('NAM-T1 s1 seven letters, one table, W stays for Rewrite', () => {
  assert.ok(Array.isArray(CF.AGENT_LETTERS), 'chainflow.js exports AGENT_LETTERS');
  assert.deepEqual(CF.AGENT_LETTERS.map((a) => [a.letter, a.word, [...a.roles]]), [
    ['W', 'Rewrite', ['rewrite']], ['P', 'Plan', ['plan']], ['C', 'Check', ['check']], ['X', 'Context', ['context']],
    ['D', 'Dev', ['build', 'rework']], ['T', 'Test', ['test', 'run']], ['R', 'Review', ['review', 'final']]]);
  assert.ok(Object.isFrozen(CF.AGENT_LETTERS), 'the table is frozen');
  assert.equal(CF.NAME_PX, 6.6);
  assert.deepEqual(FC.AGENT_LETTERS, CF.AGENT_LETTERS, 'flow-chain.mjs gives the same table (one table only)');
  assert.equal(FC.letterOf, CF.letterOf); assert.equal(FC.agentWho, CF.agentWho);
});

test('NAM-T1 s2 letterOf: the 10 roles, and nothing else', () => {
  const letterOf = need(CF, 'letterOf');
  const want = { rewrite: 'W', plan: 'P', check: 'C', context: 'X', build: 'D', rework: 'D', test: 'T', run: 'T', review: 'R', final: 'R' };
  assert.equal(Object.keys(want).length, 10);
  for (const [role, letter] of Object.entries(want)) assert.equal(letterOf(role), letter, `letterOf(${role})`);
  for (const bad of ['ops', 'explore', '', null, undefined, 'done', 'Build']) assert.equal(letterOf(bad), null, `letterOf(${bad})`);
});

test('NAM-T1 s3 agentWho: the four rows of the plan, away, no text, an unknown letter', () => {
  const agentWho = need(CF, 'agentWho');
  const rows = [
    [{ letter: 'T', n: 7, role: 'run', ticket: 'T-0108' }, 'run T-0108 r1: server vitest', 'T7', 'T7 Test agent, runner', 'T7 Test agent, runner T-0108 r1: server vitest'],
    [{ letter: 'D', n: 2, role: 'build', ticket: 'T-0108', module: 'W2' }, 'build T-0108: W2 amend', 'D2', 'D2 Dev agent', 'D2 Dev agent T-0108: part W2 amend'],
    [{ letter: 'P', n: 2, role: 'plan', ticket: 'T-0108' }, 'plan T-0108 r2: x', 'P2', 'P2 Plan agent', 'P2 Plan agent T-0108 r2: x'],
    [{ letter: 'D', n: 1, role: 'build', ticket: 'T-0108', module: 'W3' }, 'build T-0108 W3 x', 'D1', 'D1 Dev agent', 'D1 Dev agent T-0108 part W3 x'],
  ];
  for (const [who, text, id, long, row] of rows) { const w = agentWho(who, { text }); assert.deepEqual([w?.id, w?.long, w?.row], [id, long, row], text); }
  const t = agentWho(rows[0][0], { text: rows[0][1] }); assert.ok(t, 'a who object');
  assert.equal(t.name, 'T7 Test agent'); assert.deepEqual(t.fit, ['T7 Test agent', 'T7 Test']); assert.equal(t.ticket, 'T-0108'); assert.ok(!('away' in t) || !t.away);
  const w = agentWho({ letter: 'T', n: 3, role: 'test', ticket: 'T-0108' }, { text: 'test T-0108: W1 made-up tests' }); assert.ok(w, 'a who object');
  assert.equal(w.long, 'T3 Test agent, writer'); assert.equal(w.name, 'T3 Test agent');
  const away = agentWho(rows[1][0], { text: rows[1][1], away: true }); assert.ok(away, 'a who object');
  assert.equal(away.away, true); assert.deepEqual(away.fit, ['D2 Dev agent T-0108', 'D2 Dev T-0108', 'D2 Dev']);
  assert.equal(agentWho({ letter: 'R', n: 1, role: 'review', ticket: 'T-0108' }).row, 'R1 Review agent T-0108', 'no text: the long name and the ticket');
  assert.equal(agentWho({ letter: 'Q', n: 1, role: 'build', ticket: 'T-0108' }, { text: 'x' }), null, 'an unknown letter gives null');
  assert.equal(agentWho({ letter: 'X', n: 10, role: 'context', ticket: 'T-0108' }).id, 'X10');
});

test('NAM-T1 s4 bottomName: the full name while it fits at 6.6 px a character, then the short one', () => {
  const [agentWho, bottomName] = [need(CF, 'agentWho'), need(CF, 'bottomName')];
  const n = { who: agentWho({ letter: 'R', n: 1, role: 'review', ticket: 'T-0108' }) };
  assert.equal(bottomName(n, 200), 'R1 Review agent'); assert.equal(bottomName(n, 15 * 6.6), 'R1 Review agent', 'exactly 99 px fits');
  assert.equal(bottomName(n, 98.5), 'R1 Review'); assert.equal(bottomName(n, 60), 'R1 Review', 'even short does not fit: still short, never cut');
  assert.equal(bottomName({ who: agentWho({ letter: 'C', n: 10, role: 'check', ticket: 'T-0108' }) }, 96.8), 'C10 Check', '15 characters need 99 px');
  const a = { who: agentWho({ letter: 'D', n: 3, role: 'build', ticket: 'T-0326' }, { away: true }) };
  assert.equal(bottomName(a, 300), 'D3 Dev agent T-0326'); assert.equal(bottomName(a, 100), 'D3 Dev T-0326'); assert.equal(bottomName(a, 10), 'D3 Dev');
});

const NAME = { ticket: 'T-0108', letter: 'D', n: 2 };
test('NAM-T1 s5 whoOf: goes out only while the words still fit the stored name', () => {
  const whoOf = need(FC, 'whoOf');
  const a = { description: 'build T-0108: W2 amend', name: 'build T-0108: W2 amend' };
  const w = whoOf(NAME, a); assert.ok(w, 'a name goes out while the words fit'); assert.deepEqual([w.id, w.long, w.row, w.ticket], ['D2', 'D2 Dev agent', 'D2 Dev agent T-0108: part W2 amend', 'T-0108']); assert.ok(!w.away);
  assert.equal(whoOf(NAME, a, 'T-0108')?.away ?? false, false, 'drawn in its own chain: not away');
  const away = whoOf(NAME, a, 'T-0326'); assert.ok(away, 'away: still a name'); assert.equal(away.away, true); assert.equal(away.fit[0], 'D2 Dev agent T-0108');
  assert.equal(whoOf(NAME, { description: null, name: 'build T-0108: W2 amend' })?.id, 'D2', 'the name words count when the description has none');
  assert.equal(whoOf(null, a), null, 'no row, no who');
  assert.equal(whoOf(NAME, { description: 'build T-0326: W2 amend', name: 'x' }), null, 'another ticket now');
  assert.equal(whoOf(NAME, { description: 'review T-0108: W2 amend', name: 'x' }), null, 'another letter now');
  assert.equal(whoOf({ ...NAME, letter: 'R' }, a), null, 'the row says R, the words say D');
  assert.equal(whoOf(NAME, { description: 'rework T-0108 r1: shortclose', name: 'x' })?.id, 'D2', 'build and rework are both D');
  for (const text of ['ops: tidy made-up notes', 'explore: map the made-up code', 'run T-0248 r3b: made-up suite', 'build T-205: short ticket', 'a plain lead job', '']) {
    assert.equal(whoOf(NAME, { description: text, name: text }), null, `refused words: "${text}"`);
  }
  assert.equal(whoOf({ ...NAME, ticket: 'T-0248', letter: 'T', n: 1 }, { description: 'run T-0248 r3b: x', name: 'x' }), null, 'r3b is no round');
});

const node = (extra = {}) => ({ id: 'n1', kind: 'helper', ticket: 'T-0108', agentId: 'n1', label: 'build T-0108: W2 amend', loop: { role: 'build', round: null, module: 'W2' }, state: 'active', blocked: false, model: 'claude-sonnet-zz', ...extra });
test('NAM-T1 s6 "part W2": the sentence, the stage card and the hover row say part', () => {
  const [storyOf, hoverRows, agentWho] = [need(CF, 'storyOf'), need(CF, 'hoverRows'), need(CF, 'agentWho')];
  const g = { nodes: [], edges: [] };
  assert.equal(storyOf(node(), g), 'Building part W2 amend');
  assert.equal(storyOf(node({ state: 'ended', doing: 'ended' }), g), 'Finished building part W2 amend');
  assert.equal(storyOf(node({ loop: { role: 'build', round: null } , label: 'build T-0108: amend the made-up form' }), g), 'Building amend the made-up form', 'no module: no part');
  assert.equal(storyOf(node({ label: 'build T-0108: made-up text only', loop: { role: 'build', round: null, module: 'W2' } }), g), 'Building made-up text only', 'text that does not start with the module is left alone');
  const stage = { id: 's1', kind: 'stage', ticket: 'T-0108', loop: { role: 'build', round: null, module: 'W1' }, stage: { state: 'pending' }, label: 'build: pending' };
  assert.equal(storyOf(stage, { nodes: [stage], edges: [] }), 'Build part W1 has not started');
  const test3 = { ...stage, id: 's3', loop: { role: 'test', round: null, module: 'W3' } };
  assert.equal(storyOf(test3, { nodes: [test3], edges: [] }), 'Test writing part W3 has not started');
  const mod = (x) => ({ modelLabel: () => 'Sonnet 4.6', now: 1e12, ...x });
  const who = agentWho({ letter: 'D', n: 2, role: 'build', ticket: 'T-0108', module: 'W2' }, { text: 'build T-0108: W2 amend' });
  const row = (n, o) => hoverRows(n, g, o).find((r) => r.k === 'Who')?.v;
  assert.equal(row(node({ who }), mod()), 'D2 Dev agent, part W2, Sonnet 4.6');
  assert.equal(row(node(), mod()), 'Build part W2, Sonnet 4.6', 'no who: today row, with part');
  const run = node({ loop: { role: 'run', round: 1 }, label: 'run T-0108 r1: server vitest', who: agentWho({ letter: 'T', n: 7, role: 'run', ticket: 'T-0108' }, { text: 'run T-0108 r1: server vitest' }) });
  assert.equal(row(run, mod()), 'T7 Test agent, runner, round 1, Sonnet 4.6');
  const far = node({ who: agentWho({ letter: 'D', n: 2, role: 'build', ticket: 'T-0326', module: 'W2' }, { text: 'build T-0326: W2 amend', away: true }) });
  assert.equal(row(far, mod()), 'D2 Dev agent, part W2, of T-0326, Sonnet 4.6');
});
