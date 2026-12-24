// DOC-T7 [sev:high] Dev Desk T-0241: DRIFT between the model table of the chain skill and the desk's own table (public/chainflow.js).
// Owner words (2026-12-24, verbatim): "I want you to add doc section in dev desk with UML like diagram for all MD file and links and the strcuture of mdeium , advnce mode as UML diagram"
// DOC-T7 s1 a table rendered from the desk's table: zero findings.
// DOC-T7 s2 any one changed cell: exactly one finding for each role of its row, with both models; a changed desk table and a row that went away too.
// DOC-T7 s3 LOCAL ONLY, with DESK_DOCS_SKILL=<path of the real skill file>: the real table against public/chainflow.js. It prints
//        line numbers and counts, never text or the path. Not set = skipped, and it says so.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SET_FLOWS, allStageModels, expectedEffort } from '../public/chainflow.js';
import { ROWS, cellOf, flowModel, skillText } from './fixtures/docs/chain.mjs';

const drift = (m) => m.findings.filter((f) => f.kind === 'desk-table');
const where = (f) => `${f.flow} ${f.role} ${f.variant ?? '-'}`;

test('DOC-T7 s1 the table of the desk against itself: no finding', () => {
  const m = flowModel(); assert.equal(m.levels.filter((l) => !l.retired).flatMap((l) => l.steps).filter((s) => s.model).length, 44, 'the table was read');
  assert.deepEqual(drift(m), []);
});

test('DOC-T7 s2 each of the 36 cells: another model is found, and only there', () => {
  let cells = 0;
  for (const [key, , roles] of ROWS) for (const f of SET_FLOWS) {
    const got = drift(flowModel({ skill: skillText({ cells: { [`${key}/${f}`]: cellOf(f, roles[0]).replace(/^[a-z]+/, 'othermodel') } }) })); cells += 1;
    assert.deepEqual(got.map(where).sort(), roles.map(([role, variant]) => `${f} ${role} ${variant ?? '-'}`).sort(), `${key}/${f}`);
    for (const g of got) { assert.match(String(g.skill), /^othermodel/); const [, , k] = roles.find((r) => r[0] === g.role); assert.ok(String(g.desk).startsWith(allStageModels()[f][k]), `${key}/${f} names the model of the desk`); }
  }
  assert.equal(cells, 36);
});

test('DOC-T7 s2 a changed effort is found, and a changed desk table too', () => {
  assert.deepEqual(drift(flowModel({ skill: skillText({ cells: { 'rewrite/advanced': 'opus' } }) })).map(where), ['advanced rewrite -'], 'an effort that went away');
  assert.deepEqual(drift(flowModel({ skill: skillText({ cells: { 'run/medium': 'haiku, effort high' } }) })).map(where), ['medium run -'], 'an effort that came');
  const mine = allStageModels(); mine.advanced = { ...mine.advanced, review: 'haiku' };
  const got = drift(flowModel({ stageModels: mine })); assert.deepEqual(got.map(where), ['advanced review -']); assert.match(String(got[0].desk), /^haiku/);
  assert.deepEqual(drift(flowModel({ effortOf: (f, r) => (f === 'advanced2' && r === 'test' ? 'low' : expectedEffort(f, r)) })).map(where), ['advanced2 test -']);
});

test('DOC-T7 s2 a row that went away is found at each level', () => {
  for (const [key, , roles] of ROWS) assert.deepEqual([...new Set(drift(flowModel({ skill: skillText({ drop: [key] }) })).map((f) => `${f.flow} ${f.role}`))].sort(),
    SET_FLOWS.flatMap((f) => roles.map(([role]) => `${f} ${role}`)).sort(), `row ${key}`);
});

const REAL = process.env.DESK_DOCS_SKILL;
test('DOC-T7 s3 the real table against the table of the desk (local only)', { skip: REAL ? false : 'DESK_DOCS_SKILL is not set: the real skill file was NOT compared' }, (t) => {
  let skill; try { skill = readFileSync(REAL, 'utf8'); } catch (e) { assert.fail(`DESK_DOCS_SKILL cannot be read: ${e.code}`); }
  const m = flowModel({ skill, guard: null, rules: null }); const steps = m.levels.filter((l) => !l.retired).flatMap((l) => l.steps);
  const guards = ['revise', 'need-context', 'ready', 'red', 'green', 'rework', 'clear'];
  t.diagnostic(`steps ${steps.length}, unread ${steps.filter((s) => !s.model).length}, findings ${drift(m).length}`);
  t.diagnostic(`said lines: ${guards.map((g) => `${g} ${m.edges.find((e) => e.guard === g)?.said?.line ?? 'none'}`).join(', ')}`);
  for (const f of SET_FLOWS) assert.ok(steps.length > 0 && m.levels.find((l) => l.flow === f)?.steps.length > 0, `${f} has steps`);
  assert.equal(steps.filter((s) => !s.model).length, 0, 'every step was read');
  assert.deepEqual(drift(m).map((f) => `${where(f)}: skill ${f.skill}, desk ${f.desk}`), []);
});
