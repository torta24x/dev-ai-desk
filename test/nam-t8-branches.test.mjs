// NAM-T8 [sev:high] Dev Desk T-0389 (D13): the Branches page tells its agent steps by the one table of letters and shows the agent's name on a step line.
// Owner words (12-29, verbatim): "In the whole graph system where we're doing the agents definition, let's have them named. So a reviewer will
// have its own name, right? But have an initial. So R is for review, D for development, T is for testing, something of that sort,
// and have a generic name to them, agent, so that it is very clearly understandable."
// Lead's reading, not owner words: one set of letters everywhere; Branches keep their plain words ("Plan", "Build", "Fixes") and their colours.
// Earlier ask it holds (12-22 "more confusion", BRN-T24 s6 and BRN-T39 s4): each kind of step can be told apart: now by word and colour.
// NAM-T8 s1 the letters come from letterOf: PCXWDTTRRD, no letter written in branch-graph.js · s2 10 words and 10 colour values differ
// NAM-T8 s3 steps of 6 values with the name, and of 5 values without flow_name, no error line · s4 the step line and the point card say the name
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { newCollector, NOW } from './helpers/pse-fixture.mjs';
import { openDb, putAgent } from './fixtures/pse/flow-rows.mjs';
import { openBranchSteps } from '../src/branch-steps.mjs';
import { SHAPES, STAGES } from './brn-shapes.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), read = (f) => readFileSync(join(ROOT, f), 'utf8');
const G = await import('../public/branch-graph.js'), CF = await import('../public/chainflow.js');
const ROLES = ['plan', 'check', 'context', 'rewrite', 'build', 'test', 'run', 'review', 'final', 'rework'];

test('NAM-T8 s1 the letter of a step is the letter of its agent: letterOf, in this order, and none is written in branch-graph.js', () => {
  assert.equal(typeof CF.letterOf, 'function'); assert.deepEqual(Object.keys(G.STEP_ROLES), ROLES);
  for (const k of ROLES) assert.equal(G.STEP_ROLES[k].letter, CF.letterOf(k), k);
  assert.equal(Object.values(G.STEP_ROLES).map((r) => r.letter).join(''), 'PCXWDTTRRD');
  assert.equal(G.STEP_ROLES.test.letter, G.STEP_ROLES.run.letter); assert.equal(G.STEP_ROLES.build.letter, G.STEP_ROLES.rework.letter); assert.equal(G.STEP_ROLES.review.letter, G.STEP_ROLES.final.letter);
  const src = read('public/branch-graph.js'); assert.match(src, /import\s*\{[^}]*\bletterOf\b[^}]*\}\s*from\s*'\.\/chainflow\.js'/, 'branch-graph.js imports letterOf from chainflow.js');
  assert.equal(/\bletter\s*:\s*'[A-Z]'/.test(src), false, 'no letter literal in branch-graph.js');
  assert.ok(Object.keys(G.STEP_ROLES).every((k) => !/^[A-Z]$/.test(k)));
});

test('NAM-T8 s2 two tags with one letter differ by word and by colour: 10 words, 10 colour values in the style sheet', () => {
  const words = Object.values(G.STEP_ROLES).map((r) => r.word); assert.equal(new Set(words).size, 10);
  const sheet = read('public/branch-graph.css'), val = (v) => new RegExp(`${v}:\\s*(light-dark\\([^;]*?\\))\\s*;`).exec(sheet)?.[1];
  const colours = Object.values(G.STEP_ROLES).map((r) => val(r.colour)); assert.ok(colours.every(Boolean), `a value for each of ${Object.values(G.STEP_ROLES).map((r) => r.colour)}`);
  assert.equal(new Set(colours).size, 10, 'ten colours, ten different values');
  assert.equal(new Set(Object.values(G.STEP_ROLES).map((r) => r.colour)).size, 10, 'ten variable names');
  assert.match(read('public/branch-graph.js'), /the letter says which agent, the word and the\s*\n?\s*\/?\/?\s*colour say which step/i, 'the comment above STEP_ROLES says why');
});

const put = (db, id, desc, at) => putAgent(db, { id, kind: 'helper', session: 's', parent: 's', state: 'ended', description: desc, ticket: 'T-0108', branch: 'feature/zz-names', repo: 'zz-open', started: NOW - at * 60_000, last: NOW - at * 60_000 + 120_000, seen_at: NOW });
const TICKETS = () => [{ key: 'T-0108', name: 'made-up job', branch: 'feature/zz-names', repo: 'zz-open', status: 'building', fields: {} }];
const ROW = { id: 'row1', branch: 'feature/zz-names', repo: 'zz-open', ticket: { key: 'T-0108' }, cells: { local: { s: 'work' } }, tipAt: 1 };
async function rig({ named }) {
  const db = openDb(), nu = await newCollector();
  put(db, 'zb2', 'build T-0108: W2 amend', 50); put(db, 'zt1', 'test T-0108: W2 made-up tests', 40); put(db, 'zr1', 'review T-0108: made-up review', 30); put(db, 'zo1', 'ops: tidy made-up notes', 20);
  if (named) { assert.equal(typeof nu.listNames, 'function'); nu.listNames(db); assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name='flow_name'").get(), 'listNames makes the table (ensureTables)');
    const ins = db.prepare('INSERT INTO flow_name (id, ticket, letter, n, role, at) VALUES (?,?,?,?,?,?)');
    ins.run('zb2', 'T-0108', 'D', 2, 'build', NOW); ins.run('zt1', 'T-0108', 'T', 1, 'test', NOW); ins.run('zr1', 'T-0108', 'R', 1, 'review', NOW); }
  return openBranchSteps({ db, tickets: TICKETS, repos: ['zz-open'], now: () => NOW }).forRows([ROW]).get('row1');
}
test('NAM-T8 s3 a step has 6 values with the agent\'s long name when flow_name names it, 5 when it does not, and the table may be missing without a word', async () => {
  const errors = []; const was = console.error; console.error = (...a) => errors.push(a.join(' '));
  try {
    const named = await rig({ named: true }); assert.ok(named, 'steps for the row'); assert.deepEqual(named.steps.map((s) => s[0]), ['build', 'test', 'review'], 'plain helpers are no steps');
    assert.deepEqual(named.steps.map((s) => s.length), [6, 6, 6]); assert.deepEqual(named.steps.map((s) => s[5]), ['D2 Dev agent', 'T1 Test agent, writer', 'R1 Review agent']);
    const plain = await rig({ named: false }); assert.deepEqual(plain.steps.map((s) => s[0]), ['build', 'test', 'review']); assert.deepEqual(plain.steps.map((s) => s.length), [5, 5, 5], 'no flow_name: 5 values');
    assert.deepEqual(errors, [], 'no error line');
  } finally { console.error = was; }
  const db = openDb(), nu = await newCollector(); nu.listNames(db); put(db, 'zq', 'build T-0108: W1 made-up', 50); // a table with no row for this agent
  const none = openBranchSteps({ db, tickets: TICKETS, repos: ['zz-open'], now: () => NOW }).forRows([ROW]).get('row1'); assert.deepEqual(none.steps.map((s) => s.length), [5], 'a table with no name for the agent: 5 values');
  // the words of the agent moved to another role: the name no longer fits, so it is not told
  const moved = openDb(); put(moved, 'zb2', 'review T-0108: words moved to another role', 50); nu.listNames(moved); moved.prepare('INSERT INTO flow_name (id, ticket, letter, n, role, at) VALUES (?,?,?,?,?,?)').run('zb2', 'T-0108', 'D', 2, 'build', NOW);
  assert.deepEqual(openBranchSteps({ db: moved, tickets: TICKETS, repos: ['zz-open'], now: () => NOW }).forRows([ROW]).get('row1').steps.map((s) => s.length), [5]);
});

test('NAM-T8 s4 the step line says "D2 Dev agent, 2 m"; the line of a step with no name says what it said before', () => {
  const s = SHAPES(), S = (h) => Math.floor((NOW - h * 3_600_000) / 1000);
  const rows = (steps) => G.graphRows({ row: { ...s.pushedOnly, trail: { git: [['cut', S(30)], ['commit', S(20)], ['push', S(10)]], steps, more: { git: 0, steps: 0 } } }, stages: STAGES }).filter((r) => r.step);
  const named = rows([['build', S(18), 120_000, 'done', 'sonnet 5.5', 'D2 Dev agent'], ['test', S(17), null, 'running', 'sonnet 5.5', 'T1 Test agent, writer']]);
  assert.deepEqual(named.map((r) => [r.word, r.note]), [['Build', 'D2 Dev agent, 2 m'], ['Tests written', 'T1 Test agent, writer, running']]);
  const old = rows([['build', S(18), 120_000, 'done', 'sonnet 5.5']]); assert.deepEqual(old.map((r) => [r.word, r.note]), [['Build', '2 m']]);
  assert.doesNotMatch(named.map((r) => r.note).join(' '), /sonnet/i, 'a step line says no model');
});

test('NAM-T8 s5 the point card of a work-lane step says the name first (pointWords, branches.js)', async () => {
  // Review of T-0389, 12-29: s4 reads the step line (graphRows); the card of an opened point is made by pointWords and had no test of its own.
  const { pointWords } = await import('../public/branches.js'); const at = Math.floor((NOW - 3_600_000) / 1000);
  const trail = { git: [], steps: [['build', at, 120_000, 'done', 'sonnet 5.5', 'D2 Dev agent'], ['test', at + 60, null, 'running', 'sonnet 5.5', 'T1 Test agent, writer'], ['review', at + 120, 60_000, 'done', 'opus 5.5']] };
  const card = (i, kind) => pointWords(trail, { lane: 'work', i, kind }, NOW);
  assert.equal(card(0, 'build').word, 'Build'); assert.equal(card(0, 'build').note, 'D2 Dev agent, done, sonnet 5.5, 2 m', 'the name first, then the state, model and time');
  assert.match(card(1, 'test').note, /^T1 Test agent, writer, running, sonnet 5\.5, /);
  assert.equal(card(2, 'review').note, 'done, opus 5.5, 1 m', 'a step with no name says what it said before');
});
