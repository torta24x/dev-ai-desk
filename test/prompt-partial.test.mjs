// PPT-T1 PPT-T2 [sev:medium] Dev Desk T-0105: agent detail says when a stored prompt is only its first part
// Owner words (T-0105, 2026-12-06): "prompts in dev desk nodes are not visibale , if they are ther but not visible then make them suraface to UI else identify the gap and fix this post that run /retro"
// Label text from dev-desk-work/T-0105/build-prompt.md (team 2 checker r1): heading "Prompt it was given (first part, N characters)" and a line under the prompt.
// PPT-T1: promptPartial true -> first-part heading, the note line once, Copy still there
// PPT-T2: promptPartial false, absent, or no prompt -> no note and the old heading
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import * as A from '../public/activity.js';

const NOTE = 'Only the first part reached the desk; the full prompt may be longer.';
const rows = ['P1', 'P2', 'P3', 'P4'].map((id) => ({ id, kind: 'lead', name: `${id} lead`, model: 'claude-opus-5-5', colour: 'green', state: 'active' }));
const details = {
  P1: { ...rows[0], prompt: 'p'.repeat(100), promptPartial: true, files: [], tokens: {} },
  P2: { ...rows[1], prompt: 'p'.repeat(100), promptPartial: false, files: [], tokens: {} },
  P3: { ...rows[2], prompt: 'q'.repeat(250), files: [], tokens: {} },
  P4: { ...rows[3], prompt: null, promptPartial: true, files: [], tokens: {} },
};
const graph = { nodes: [{ id: 'ask:P', kind: 'ask', label: 'asked' }, { id: 'L-P1', agentId: 'P1', kind: 'lead', label: 'P1 lead', model: 'claude-opus-5-5', colour: 'green', state: 'active' }, { id: 'next:P', kind: 'next', label: 'running' }],
  edges: [{ from: 'ask:P', to: 'L-P1' }, { from: 'L-P1', to: 'next:P' }], summary: {} };

async function open(id) {
  const doc = makeDocument(); const host = doc.createElement('div'); doc.body.append(host);
  const api = async (path) => {
    if (path === '/api/flow' || path.startsWith('/api/flow?')) return graph;
    if (path.startsWith('/api/flow/agents/')) return details[decodeURIComponent(path.split('/').pop())];
    if (path.startsWith('/api/flow/agents')) return rows;
    if (path.startsWith('/api/flow/tasks')) return [];
    if (path.startsWith('/api/flow/usage')) return { byModel: {}, bySource: {}, total: 0, cacheRead: 0, agents: 0, sessions: 0 };
    throw new Error(`unexpected ${path}`);
  };
  const a = A.createActivity({ document: doc, api, openPanel: async (panel) => { host.append(panel); return true; }, overlay: null, schedule: () => () => {}, now: () => 0 });
  const el = doc.createElement('div'); doc.body.append(el);
  await a.render(el);
  await doc.fire(doc.querySelectorAll('[data-agent-row]').find((r) => r.dataset.agentRow === id), 'click');
  await new Promise((r) => setTimeout(r, 20));
  const panel = host.querySelectorAll('.apanel').at(-1);
  const first = panel.querySelector('.pbody').querySelectorAll('.asec')[0];
  const noteCount = () => panel.querySelectorAll('div').filter((n) => n.textContent === NOTE).length;
  a.destroy();
  return { panel, first, noteCount };
}

test('PPT-T1 a partial prompt says so', async () => {
  const { first, noteCount } = await open('P1');
  assert.equal(noteCount(), 1);
  assert.equal(first.querySelector('.plabel').textContent, 'Prompt it was given (first part, 100 characters)');
  assert.ok(first.querySelectorAll('button').some((b) => b.textContent === 'Copy'));
});

test('PPT-T2 whole, unknown or missing prompts carry no note', async () => {
  for (const id of ['P2', 'P3', 'P4']) {
    const { noteCount, first } = await open(id);
    assert.equal(noteCount(), 0, id);
    assert.ok(!first.querySelector('.plabel').textContent.includes('first part'), id);
    if (id === 'P4') assert.match(first.textContent, /No prompt found in this agent's transcript\./);
  }
});
