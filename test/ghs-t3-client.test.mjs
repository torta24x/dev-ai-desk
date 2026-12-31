// GHS-T3 [sev:high] Dev Desk T-0406: how the sync talks to GitHub, with a made-up gh program.
// Owner words: as GHS-T1. GHS-T3 s1 the words go in over the pipe, never as an argument that a process list shows; each account has a folder of its own and nothing else of the desk's environment. s2 what a fault means: out, no permission, limit, failed; no fault holds text of GitHub.
// GHS-T3 s3 who is signed in and with which permissions, without a token. s4 long lists are read to the end, and a hidden card is left out. s5 the board gets the eight states and the key field; a word that is there keeps its id.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const C = await import('../src/gh-client.mjs').catch((e) => ({ missing: e.message }));
const rig = (answers) => { const seen = []; const run = async (args, input, env) => { seen.push({ args, input: input && JSON.parse(input), env }); const a = typeof answers === 'function' ? answers(seen.at(-1), seen.length) : answers.shift(); if (a instanceof Error) throw a; return typeof a === 'string' ? a : JSON.stringify(a); }; assert.equal(C.missing, undefined); return { seen, c: C.openGhClient({ login: 'ann', dir: '/x/gh-ann', run, env: { PATH: '/bin', HOME: '/h', SECRET: 'no' } }) }; };
const fault = (stderr, stdout = '') => Object.assign(new Error('x'), { code: 1, stderr, stdout });

test('GHS-T3 s1 words go in over the pipe', async () => {
  const { seen, c } = rig([{ data: { createIssue: { issue: { id: 'I1', number: 7, url: 'https://github.com/ann/a/issues/7', projectItems: { nodes: [{ id: 'P1', project: { id: 'B1' } }] } } } } }]); const r = await c.createIssue({ repo: 'R1', title: 'Private title', body: 'b', board: 'B1' }); assert.deepEqual(r, { issue: 'I1', number: 7, url: 'https://github.com/ann/a/issues/7', item: 'P1' });
  assert.doesNotMatch(JSON.stringify(seen[0].args), /Private title/); assert.equal(seen[0].input.variables.input.title, 'Private title'); assert.equal(seen[0].env.GH_CONFIG_DIR, '/x/gh-ann'); assert.equal(seen[0].env.SECRET, undefined);
});
test('GHS-T3 s2 what a fault means', async () => {
  const why = async (a) => { const { c } = rig([a]); try { await c.repos(); return 'fine'; } catch (e) { assert.doesNotMatch(String(e.message), /hush/); return e.why; } };
  assert.equal(await why(fault('To get started with GitHub CLI, please run:  gh auth login')), 'signed out'); assert.equal(await why(fault('HTTP 401: Bad credentials hush')), 'signed out'); assert.equal(await why(fault('', JSON.stringify({ errors: [{ type: 'INSUFFICIENT_SCOPES', message: 'hush' }] }))), 'no permission'); assert.equal(await why(fault('HTTP 403: You have exceeded a secondary rate limit')), 'limit'); assert.equal(await why({ errors: [{ type: 'RATE_LIMITED', message: 'hush' }] }), 'limit'); assert.equal(await why(fault('hush')), 'failed'); assert.equal(await why(Object.assign(new Error('x'), { killed: true })), 'timeout'); assert.equal(await why('not json'), 'bad answer');
});
test('GHS-T3 s3 who is signed in', async () => { const { c, seen } = rig(['HTTP/2.0 200 OK\r\nX-Oauth-Scopes: gist, project, repo\r\nSet-Cookie: hush\r\n\r\n{"login":"ann","id":5}']); assert.deepEqual(await c.whoami(), { login: 'ann', scopes: ['gist', 'project', 'repo'] }); assert.deepEqual(seen[0].args, ['api', '-i', 'user']); });
test('GHS-T3 s4 long lists', async () => {
  const card = (n, content) => ({ id: `P${n}`, fieldValueByName: { name: 'Ready' }, content }); const page = (nodes, next) => ({ data: { node: { items: { pageInfo: { hasNextPage: Boolean(next), endCursor: next ?? null }, nodes } } } });
  const { c, seen } = rig([page([card(1, { __typename: 'Issue', id: 'I1', number: 1, title: 'a', state: 'OPEN', url: 'u1', repository: { nameWithOwner: 'ann/a' } }), card(2, null)], 'next'), page([card(3, { __typename: 'Issue', id: 'I3', number: 3, title: 'c', state: 'CLOSED', url: 'u3', repository: { nameWithOwner: 'ann/a' } }), card(4, { __typename: 'PullRequest' })])]);
  assert.deepEqual(await c.items({ id: 'B1' }), [{ item: 'P1', issue: 'I1', repo: 'ann/a', number: 1, title: 'a', closed: false, status: 'Ready', url: 'u1' }, { item: 'P3', issue: 'I3', repo: 'ann/a', number: 3, title: 'c', closed: true, status: 'Ready', url: 'u3' }]); assert.equal(seen[1].input.variables.after, 'next');
});
test('GHS-T3 s5 the fields of the board', async () => {
  const words = ['Inbox', 'Ready', 'Done']; const fields = { data: { node: { fields: { nodes: [{ id: 'F1', name: 'Status', options: [{ id: 'o1', name: 'Todo', color: 'GRAY', description: '' }, { id: 'o3', name: 'Done', color: 'GREEN', description: 'd' }] }, {}] } } } };
  const { c, seen } = rig([fields, { data: { updateProjectV2Field: { projectV2Field: { id: 'F1', options: [{ id: 'n1', name: 'Inbox' }, { id: 'n2', name: 'Ready' }, { id: 'o3', name: 'Done' }] } } } }, { data: { createProjectV2Field: { projectV2Field: { id: 'F2' } } } }, { data: { a: {}, b: {} } }]);
  await c.prepare({ id: 'B1' }, words); assert.deepEqual(seen[1].input.variables.input.singleSelectOptions.map((o) => [o.name, o.id ?? null]), [['Inbox', null], ['Ready', null], ['Done', 'o3']]); await c.setCard({ id: 'B1' }, 'P1', { state: 'ready', key: 'T-0001' }); const v = seen[3].input; assert.match(v.query, /singleSelectOptionId/); assert.deepEqual([v.variables.option, v.variables.key, v.variables.status, v.variables.field], ['n2', 'T-0001', 'F1', 'F2']);
});
