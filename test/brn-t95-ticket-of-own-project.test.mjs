// BRN-T95 [sev:high] Dev Desk T-0246 point 5: a ticket number in a branch name or a commit links only a ticket of this project.
// Owner words: none (a review point of 24 December).
// BRN-T95 s1 a number in the name that belongs to a ticket of another project: no ticket, title, kind, feature or needed picture of it.
// BRN-T95 s2 pin: each spelling of the own project, and a ticket with no project, links.
// BRN-T95 s3 a number in a commit subject that belongs to another project adds no feature and no picture.
// BRN-T95 s4 pin: the Branch field with the full name links a ticket of any project: a person wrote it.
// BRN-T95 s5 pin: ticketOf with two arguments asks no project (src/branch-steps.mjs calls it so).
// BRN-T95 s6 pin: a project word that is no configured project ("qserver") links as before, by name and by commit.
// BRN-T95 s7 a ticket of another configured project does not link, however that project is spelled.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { ticketOf } from '../src/branch-stages.mjs';
import { gitBox, reader, ticket } from './fixtures/branches/t0246/git-box.mjs';

const REPOS = ['my_llm', 'AC_ERP', 'dev-desk'];
// made: [project, branch, [[subject, file], ...]]
async function rowsOf(t, tickets, made) {
  const x = gitBox(t, 'brn-t95-'); for (const r of REPOS) x.init(r);
  for (const [p, branch, commits] of made) { x.cut(p, branch); for (const [s, f] of commits) x.commit(p, s, f); x.leave(p); }
  const r = reader(x, REPOS.map((name) => ({ name, dir: join(x.top, name), main: 'main' })), { tickets }); await r.read(); return r.row;
}
const linked = (r) => [r.ticket?.key ?? null, r.ticket?.by ?? null, r.features];

test('BRN-T95 s1 a number in the name of another project\'s ticket brings nothing of that ticket', async (t) => {
  const name = 'feature/t-150-epicycle-playground';
  const row = await rowsOf(t, [ticket('T-0150', { name: 'Testing docs', category: 'docs', repo: 'AC_ERP' })], [['my_llm', name, [['circles that draw', null]]]]);
  const r = row(name, 'my_llm');
  assert.deepEqual(linked(r), [null, null, []]);
  assert.equal(r.title, 'circles that draw', 'the title is its own subject');
  assert.equal(r.kind, 'feature', 'the kind comes from its name, not from the category docs');
  assert.deepEqual([r.shots.want, r.shots.need], ['screens', 1], 'the pictures of a feature, not of a docs ticket');
});

test('BRN-T95 s2 pin: each spelling of the own project links, and a ticket with none', async (t) => {
  const words = ['AC ERP', 'AC_ERP', 'owner1/AC_ERP', '', null], tickets = words.map((repo, i) => ticket(`T-016${i}`, { repo, name: `ticket ${i}` }));
  const row = await rowsOf(t, tickets, words.map((_, i) => ['AC_ERP', `feature/t-16${i}-words`, [[`T-016${i} step`, null]]]));
  for (const [i, w] of words.entries()) { const r = row(`feature/t-16${i}-words`, 'AC_ERP'); assert.deepEqual([...linked(r), r.title], [`T-016${i}`, 'name', [`T-016${i}`], `ticket ${i}`], `repo ${JSON.stringify(w)}`); }
});

test('BRN-T95 s3 a commit subject that names tickets of another project adds no feature', async (t) => {
  const tickets = [ticket('T-0152', { repo: 'AC_ERP' }), ticket('T-0153', { repo: 'AC ERP' }), ticket('T-0154', { repo: 'my_llm' })];
  const row = await rowsOf(t, tickets, [['my_llm', 'work/curves', [['T-0152 T-0153 the look', 'web/look.css'], ['T-0154 the curve', 'web/curve.css']]]]);
  const r = row('work/curves', 'my_llm');
  assert.deepEqual(r.features, ['T-0154'], 'only its own'); assert.deepEqual([r.shots.want, r.shots.need], ['screens', 1], 'one picture, not three');
});

test('BRN-T95 s4 pin: the Branch field links, whatever the project of the ticket', async (t) => {
  const a = 'feature/t-155-shared-work', b = 'work/no-number';
  const row = await rowsOf(t, [ticket('T-0155', { repo: 'AC_ERP', branch: a, name: 'Shared work' }), ticket('T-0156', { repo: 'dev-desk', branch: b })], [['my_llm', a, [['one', null]]], ['my_llm', b, [['two', null]]]]);
  assert.deepEqual([...linked(row(a, 'my_llm')), row(a, 'my_llm').title], ['T-0155', 'branch', ['T-0155'], 'Shared work']);
  assert.deepEqual(linked(row(b, 'my_llm')), ['T-0156', 'branch', ['T-0156']]);
});

test('BRN-T95 s5 pin: ticketOf with two arguments answers as before', () => {
  const ANY_KEY = { byBranch: new Map(), byKey: { get: (key) => ({ key }) } }; // the shape of src/branch-steps.mjs
  assert.deepEqual(ticketOf('feature/t-150-epicycle-playground', ANY_KEY), { key: 'T-0150', by: 'name', name: '', category: '' });
  assert.equal(ticketOf('feature/no-number', ANY_KEY), null);
  assert.deepEqual(ticketOf('feature/t-150-x', [ticket('T-0150', { repo: 'AC_ERP', name: 'Testing docs' })]), { key: 'T-0150', by: 'name', name: 'Testing docs', category: 'feature' });
});

test('BRN-T95 s6 pin: a project word that names no configured project links as before', async (t) => {
  const tickets = [ticket('T-0170', { repo: 'qserver', name: 'Disk room' }), ticket('T-0172', { repo: 'skills' })];
  const row = await rowsOf(t, tickets, [['dev-desk', 'feature/t-170-disk-room', [['T-0172 a step', null]]]]);
  const r = row('feature/t-170-disk-room', 'dev-desk'); assert.deepEqual([...linked(r), r.title], ['T-0170', 'name', ['T-0170', 'T-0172'], 'Disk room']);
});

test('BRN-T95 s7 a ticket of another configured project does not link, however it is spelled', async (t) => {
  const words = ['dev-desk', 'Dev Desk', 'owner1/dev-desk'];
  const row = await rowsOf(t, words.map((repo, i) => ticket(`T-018${i}`, { repo })), words.map((_, i) => ['AC_ERP', `feature/t-18${i}-other`, [[`T-018${i} step`, null]]]));
  for (const [i, w] of words.entries()) assert.deepEqual(linked(row(`feature/t-18${i}-other`, 'AC_ERP')), [null, null, []], `repo ${w}`);
});
