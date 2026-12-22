// BMV-T9 [sev:critical] Dev Desk T-0214: which running agent may start a ticket.
// Owner words (2026-12-22, verbatim): "major ambigity , there are 18 agnt running in activity but in barod there is only 1 task in review , are we failing to add task while wortking /retro"
// BMV-T9 s1 a key only in the prompt, or an agent named on the ticket, is no start. s2 plan, check, context, rewrite, review,
// final and ops agents, or a key later in the text, are no start. s3 a helper under a build agent is. s4 the branch alone
// only when the ticket holds the same one. s5 a Mac agent by its name only. s6 the key is read as the collector reads it.
// BMV-T9 s7 an agent in a repo of skipRepos is no start: that repo has its own ticket numbers (lead's ruling 12-22). A session
// folder in any other repo does not matter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { rig, load, addAgent } from './fixtures/bmv/desk.mjs';
import { getAgent, collect } from '../src/collector.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const no = async (t, what, add) => { const g = await rig(t); const key = g.ticket(); add(g, key); g.round(); const x = g.get(key); assert.equal(x.status, 'inbox', what); assert.deepEqual(g.moves(key), [], what); assert.equal(x.fields.autoMove, undefined, `${what}: no mark`); assert.equal(x.agent, null, what); return g; };
test('BMV-T9 s1 a weak tag moves nothing', async (t) => {
  await no(t, 'the key is only in the prompt', (g, k) => g.agent('sunny otter', { prompt: `build ${k} now`, ticket: k, branch: 'work/x' }));
  await no(t, 'the build agent of another ticket', (g, k) => g.agent('build T-9999', { prompt: `see ${k}`, ticket: k }));
  const g = await rig(t); const key = g.at('ready', { agent: 'sunny otter', branch: 'work/mine' }); g.agent('sunny otter', { ticket: key, branch: 'work/x' }); g.round(); g.still(key, 'ready');
});
test('BMV-T9 s2 agents that do not build move nothing', async (t) => {
  for (const w of ['plan', 'check', 'context', 'rewrite', 'review', 'final']) await no(t, w, (g, k) => g.agent(`${w} ${k} r1: words`, { ticket: k, branch: 'work/x' }));
  for (const f of [(k) => `ops: deploy ${k}`, (k) => `fix the build of ${k}`, (k) => `rebuild ${k}`, (k) => `ops: run ${k}`]) await no(t, f('T-n'), (g, k) => g.agent('helper', { id: 'h', description: f(k), ticket: k, branch: 'work/x' }));
});
test('BMV-T9 s3 the description counts, and a helper under a build agent; one under a plan agent does not', async (t) => {
  const g = await rig(t); const a = g.ticket(); const b = g.ticket(); g.agent('sunny otter', { description: `build ${a}: words`, branch: 'work/a' }); g.agent(`build ${b}`, { id: 'p', state: 'ended', branch: 'work/b' }); g.agent('reader', { parent: 'p', branch: 'work/b', ticket: b }); g.round(); // the collector hands a parent's ticket down
  assert.equal(g.status(a), 'building'); assert.equal(g.status(b), 'building');
  await no(t, 'under a plan agent', (r, k) => { r.agent(`plan ${k} r1`, { id: 'p', ticket: k }); r.agent('reader', { parent: 'p', ticket: k }); });
});
test('BMV-T9 s3 parents in a ring end', async (t) => { await no(t, 'a ring', (g) => { g.agent('one', { parent: 'two' }); g.agent('two', { parent: 'one' }); }); });
test('BMV-T9 s4 the branch alone starts only the ticket that holds it', async (t) => {
  await no(t, 'the key in a branch name', (g, k) => g.agent('sunny otter', { branch: `feature/${k}-words`, ticket: k }));
  const g = await rig(t); const key = g.at('ready', { branch: 'work/mine' }); g.agent('sunny otter', { branch: 'work/mine', ticket: key }); g.round(); assert.equal(g.status(key), 'building');
  const s = await rig(t); const shared = s.at('ready', { branch: 'dev' }); s.agent('sunny otter', { branch: 'dev' }); s.round(); s.still(shared, 'ready');
});
test('BMV-T9 s5 a Mac agent: its name counts, its description and branch do not', async (t) => {
  const g = await rig(t); const key = g.at('ready'); g.agent(`build ${key}`, { machine: 'mac' }); g.round(); assert.equal(g.status(key), 'building');
  await no(t, 'description', (r, k) => r.agent('sunny otter', { machine: 'mac', description: `build ${k}`, ticket: k, branch: 'work/x' }));
  const b = await rig(t); const held = b.at('ready', { branch: 'work/mine' }); b.agent('sunny otter', { machine: 'mac', branch: 'work/mine' }); b.round(); b.still(held, 'ready');
});
test('BMV-T9 s6 the same samples give the same key as the collector finds', async (t) => {
  const { STRONG_KEY } = await load(); const { tempDir } = await import('./fixtures/bmv/desk.mjs'); const dir = tempDir(t); const S = ['build T-0187', 'BUILD t-0187: x', 'feature/T-12345-x', 'xT-0187', 'T-018', 'T0187', 'T-0187b', 'T-0187_b', '(T-0187)', 'no key']; const db = new DatabaseSync(':memory:');
  mkdirSync(join(dir, 'projects', 'p'), { recursive: true });
  for (const [i, name] of S.entries()) writeFileSync(join(dir, 'projects', 'p', `00000000-0000-4000-8000-00000000000${i}.jsonl`), [{ type: 'custom-title', customTitle: name }, { type: 'user', timestamp: new Date().toISOString(), message: { role: 'user', content: 'hello' } }].map((x) => JSON.stringify(x)).join('\n') + '\n');
  await collect({ db, claudeProjectsDir: join(dir, 'projects'), procRoot: join(dir, 'none'), runGit: async () => null });
  for (const [i, name] of S.entries()) { const m = STRONG_KEY.exec(name); assert.equal(m ? `T-${m[1]}` : null, getAgent(db, `00000000-0000-4000-8000-00000000000${i}`).ticket, name); }
  assert.ok(STRONG_KEY.test(S[0])); assert.ok(!STRONG_KEY.test('T-018'));
});
test('BMV-T9 s7 a skipped repo: no move, no mark; any other session folder is allowed', async (t) => {
  const s = await rig(t, { auto: { skipRepos: ['Beta Two'] } }); const skip = s.ticket(); const go = s.ticket(); s.agent(`build ${skip}`, { repo: 'beta_two', branch: 'work/x' }); s.agent(`build ${go}`, { repo: 'gamma', branch: 'work/y' }); s.round(); s.still(skip, 'inbox'); assert.equal(s.status(go), 'building');
  const g = await rig(t); const a = g.ticket(); const b = g.ticket({ repo: undefined }); g.agent(`build ${a}`, { repo: null, branch: 'work/a' }); g.agent(`build ${b}`, { repo: 'beta', branch: 'work/b' }); g.round(); assert.equal(g.status(a), 'building'); assert.equal(g.status(b), 'building');
});
test('BMV-T9 s6 a key that names no ticket is nothing', async (t) => { const g = await rig(t); addAgent(g.db, { name: 'build T-9999' }); const r = g.round(); assert.equal(r.moved, 0); assert.deepEqual(g.said, []); });
