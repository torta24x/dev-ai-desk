// WLK-T2 [sev:high] Dev Desk T-0448: callsOf, the calls of the Connect window in the order they are sent (public/connect-walk.js, pure).
// Owner words (2027-01-02, verbatim): "connect and have a sub window and a sub window that keeps the process sequential. Rather than showing it like this. And even if you want to show it like this after it has been connected, I would want it to be side by side, not one on the left corner and the other on the right corner. That doesn't make a lot of sense. It's very difficult to correlate whether a module has been linked or not."
// s1 module: secrets first ("connect starts it"), then save only when dirty, then test
// s2 connector: save when dirty, then the secrets, then module when asked, then test
// s3 dirty false drops save; no secrets drops the secret calls; module false drops module; test is always last and always there
// s4 the secret call names its key ("secret:<key>"), in the order of the keys given
// Red first: public/connect-walk.js does not exist on main (import fails).
// Mutants for the run agent: "connect before the secret" (s1 puts save first); "module before the secret" (s2 puts module before secret).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/walk-kit.mjs';

const { callsOf } = await import('../public/connect-walk.js');
test('WLK-T2 s1 a module: the secret goes before the connect, the test last', () => {
  assert.deepEqual(callsOf({ type: 'module', dirty: true, secrets: ['hook'] }), ['secret:hook', 'save', 'test']); assert.deepEqual(callsOf({ type: 'module', dirty: true, secrets: ['a', 'b'] }), ['secret:a', 'secret:b', 'save', 'test']);
});
test('WLK-T2 s2 a connector: save, secrets, module, test', () => {
  assert.deepEqual(callsOf({ type: 'connector', dirty: true, secrets: ['token'], module: true }), ['save', 'secret:token', 'module', 'test']); assert.deepEqual(callsOf({ type: 'connector', dirty: true, secrets: ['a', 'b'], module: true }), ['save', 'secret:a', 'secret:b', 'module', 'test']);
});
test('WLK-T2 s3 what is not needed is not called; the test stays', () => {
  assert.deepEqual(callsOf({ type: 'module', dirty: false }), ['test']); assert.deepEqual(callsOf({ type: 'module', dirty: false, secrets: ['k'] }), ['secret:k', 'test']); assert.deepEqual(callsOf({ type: 'module', dirty: true }), ['save', 'test']);
  assert.deepEqual(callsOf({ type: 'connector', dirty: false }), ['test']); assert.deepEqual(callsOf({ type: 'connector', dirty: true }), ['save', 'test']); assert.deepEqual(callsOf({ type: 'connector', dirty: false, module: true }), ['module', 'test']); assert.deepEqual(callsOf({ type: 'connector', dirty: false, secrets: ['t'] }), ['secret:t', 'test']);
});
test('WLK-T2 s4 a connector that is dirty with only its module to do, and a module has no module call', () => {
  assert.deepEqual(callsOf({ type: 'connector', dirty: true, module: true }), ['save', 'module', 'test']); assert.deepEqual(callsOf({ type: 'module', dirty: true, secrets: ['k'], module: true }), ['secret:k', 'save', 'test'], '`module` is a call of a connector only');
  const given = Object.freeze(['k']); assert.deepEqual(callsOf({ type: 'module', dirty: true, secrets: given }), ['secret:k', 'save', 'test']);
});
