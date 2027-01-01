// MOD-T14 [sev:critical] Dev Desk T-0425: who may reach the addresses of the modules when the sign-in is on, and what a guest gets.
// Owner words (1 Jan 2027, verbatim): "every outside link of the desk is a module behind one interface; connect and disconnect on the page"
// s1 each address of the module family has its own row, for an admin on both doors; a view user, an agent and nobody are refused
// s2 the two generic rows cover each new module (/api/m/<kind>/..), a read and a change, and no address beside it
// s3 a guest: each of them is kept for the guard of the route itself (own), with the test that proves it; the next address has no row
// s4 the page of a view user sends none of them and hides the tab of a new module
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, ruleFor } from '../src/signin-roles.mjs';
import { routeOf } from '../src/guest-view.mjs';
import { applyViewer, closedTo } from '../public/viewer.js';
import { browserPage } from './helpers/bab-dom.mjs';

const FAMILY = [['modules', 'GET', '/api/modules'], ['module-connect', 'POST', '/api/modules/ci/connect'], ['module-disconnect', 'POST', '/api/modules/github-sync/disconnect'], ['module-test', 'POST', '/api/modules/ci/test'],
  ['module-secret', 'POST', '/api/modules/chat/secret'], ['module-delete-data', 'POST', '/api/modules/ci/delete-data'], ['m-read', 'GET', '/api/m/mytime/days'], ['m-change', 'POST', '/api/m/mytime/days/2027-01-01']];
const said = (d) => (d.ok ? 'ok' : `${d.status} ${d.code}`);

test('MOD-T14 s1 each address has its own row, for an admin only, on both doors', () => {
  for (const [id, method, path] of FAMILY) {
    const r = ruleFor(method, path); assert.equal(r?.id, id, `${method} ${path}`); assert.deepEqual([...r.allow], ['admin'], id); assert.equal(r.change, method === 'POST', id);
    for (const publicMode of [false, true]) assert.deepEqual(['admin', 'view', 'agent', null].map((kind) => said(decide({ kind, method, path, publicMode }))), ['ok', '403 view_only', '403 agent_scope', '401 not_signed_in'], `${method} ${path}`);
  }
});
test('MOD-T14 s2 the rows are no wider than the family', () => {
  for (const path of ['/api/modules', '/api/modules/ci', '/api/modules/ci/made-up', '/api/modules/ci/connect/x', '/api/modules/CI/connect', '/api/m', '/api/m/', '/api/m/Mytime/x', '/api/mytime/x', '/api/m/mytime/a b', `/api/m/mytime/${'a'.repeat(201)}`]) assert.equal(ruleFor('POST', path), null, `POST ${path}`);
  for (const path of ['/api/m/mytime', '/api/m/mytime/', '/api/m/new-one/a/b.json']) { assert.equal(ruleFor('GET', path)?.id, 'm-read', path); assert.equal(ruleFor('POST', path)?.id, 'm-change', path); }
});
test('MOD-T14 s3 a guest meets the guard of the route; the address beside it has no row', () => {
  for (const [, method, path] of FAMILY) { const r = routeOf(method, path); assert.equal(r?.how, 'own', `${method} ${path}`); assert.match(r.proof, /^test\/mod-t6[\w-]*\.test\.mjs$/); }
  for (const [method, path] of [['GET', '/api/modules/ci/connect'], ['POST', '/api/modules'], ['POST', '/api/modules/ci/made-up'], ['GET', '/api/mx/x'], ['GET', '/api/m'], ['PATCH', '/api/m/mytime/x']]) assert.equal(routeOf(method, path), null, `${method} ${path}`);
});
test('MOD-T14 s4 the page of a view user asks for none of them and shows no tab of a new module', () => {
  const view = { kind: 'view' }; for (const [, , path] of FAMILY) { assert.equal(closedTo(view, path), true, path); assert.equal(closedTo({ kind: 'admin' }, path), false, path); }
  for (const path of ['/api/board', '/api/reports', '/api/made-up', '/api/modulesx']) assert.equal(closedTo(view, path), false, path);
  const p = browserPage(); const head = p.el('head'); Object.defineProperty(p.doc, 'head', { value: head }); applyViewer(view, p.doc);
  assert.match(head.kids.map((k) => k.textContent).join(''), /\[data-viewer="view"\] \[data-mod-new\]/);
});
