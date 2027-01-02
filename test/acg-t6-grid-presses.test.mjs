// ACG-T6 [sev:high] Dev Desk T-0447: a press on a cell, a list of agents, the lead name; by mouse and by Enter and Space.
// Owner words (2026-01-02, verbatim): "let's make the stages ... more columnar kind of a setup. Where the first is the repo and the second is the first ... if there is no agent or have worked on it, then it will pass on directly to the next one."
// §1 "1" opens that agent: the api is asked for exactly that id. Mutant: the press opens the chain.
// §2 "3" opens a list of exactly the ids of data-ids, newest first, with NO api call; a press in the list opens that agent. Mutants: list from the whole chain; the oldest opened.
// §3 Enter and Space do the same as a press. Mutant: Space ignored.
// §4 the lead name of a leadOnly row opens the lead. Mutant: the name is not pressable.
// Esc belongs to the shell overlay (the panel is handed to openPanel): not testable in this fake page, the browser spec ACG-T12 presses it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { worked, chains, withEdges, answer, gridPage, byTest, byData, dat, settle, walk } from './helpers/grid.mjs';

const three = () => withEdges(chains([{ id: 'Q1', ask: { repo: 'r', ticket: 'T-1', label: 'plans' },
  agents: [['pa', 'plan', { started: 100 }], ['pb', 'plan', { started: 300 }], ['pc', 'plan', { started: 200 }], ['bz', 'build', { started: 900 }]] }]));
const agentAsks = (p) => p.asked.filter((a) => a.startsWith('/api/flow/agents/'));
const lastPanel = (p) => p.opened.at(-1);
const listOf = (p) => byTest(lastPanel(p).el, 'grid-agents')[0];
const listIds = (l) => byData(l, 'agent').map((e) => dat(e, 'agent'));

test('ACG-T6 §1 a press on "1" asks for exactly that agent', async () => {
  const p = gridPage({ flow: answer(withEdges(worked())) }); await p.ready;
  const before = agentAsks(p).length;
  await p.press(p.cell('A1|build'));
  assert.deepEqual(agentAsks(p).slice(before), ['/api/flow/agents/b1']);
  assert.equal(p.opened.length, 1); assert.match(lastPanel(p).label, /b1/);
  p.a.destroy();
});

test('ACG-T6 §2 a press on "3" lists exactly the ids of data-ids, newest first, with no api call', async () => {
  const p = gridPage({ flow: answer(three()) }); await p.ready;
  const cell = p.cell('Q1|plan'); assert.equal(String(dat(cell, 'n')), '3');
  assert.deepEqual([...p.idsOf(cell)].sort(), ['pa', 'pb', 'pc']);
  const calls = p.asked.length;
  await p.press(cell);
  assert.equal(p.asked.length, calls, 'the list is made from the answer in hand');
  assert.equal(p.opened.length, 1);
  const list = listOf(p); assert.ok(list, 'a list with data-testid grid-agents');
  assert.deepEqual(listIds(list), ['pb', 'pc', 'pa']);
  const second = byData(list, 'agent').find((e) => dat(e, 'agent') === 'pc');
  await p.press(second);
  assert.deepEqual(agentAsks(p), ['/api/flow/agents/pc'], 'a press in the list opens that agent, not the oldest or the newest');
  p.a.destroy();
});

test('ACG-T6 §3 Enter and Space on a cell do the same as a press', async () => {
  for (const k of ['Enter', ' ']) {
    const one = gridPage({ flow: answer(withEdges(worked())) }); await one.ready;
    await one.key(one.cell('A1|build'), k);
    assert.deepEqual(agentAsks(one), ['/api/flow/agents/b1'], `key ${JSON.stringify(k)} on 1`);
    const many = gridPage({ flow: answer(three()) }); await many.ready;
    const calls = many.asked.length; await many.key(many.cell('Q1|plan'), k);
    assert.equal(many.asked.length, calls); assert.deepEqual(listIds(listOf(many)), ['pb', 'pc', 'pa'], `key ${JSON.stringify(k)} on 3`);
    one.a.destroy(); many.a.destroy();
  }
});

test('ACG-T6 §4 the lead name of a lead-only row opens the lead', async () => {
  const p = gridPage({ flow: answer(withEdges(worked())) }); await p.ready;
  const name = [...walk(p.svg())].find((e) => dat(e, 'agent') === 'L3');
  assert.ok(name, 'the lead name carries data-agent L3'); assert.equal(name.getAttribute('role'), 'button'); assert.equal(name.getAttribute('tabindex'), '0');
  await p.press(name);
  assert.deepEqual(agentAsks(p), ['/api/flow/agents/L3']);
  await settle(); p.a.destroy();
});
