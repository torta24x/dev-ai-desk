// SGN-T1 [sev:critical] Dev Desk T-0269: which kind of user a name is (src/signin-roles.mjs personKind).
// Owner words: "there will be two different kind of user. One is a view user who cannot make any change, gather with the admin,
// the admin can make the changes of prompt and view change their."
// SGN-T1 s1 an owner is admin, any other person is view. s2 an agent has no kind here. s3 a name that is
// not on the list has no kind. s4 the config is read at each call, and a missing list is an empty one.
// SGN-T1 s5 a name in owners AND agents (ruling of the lead, 25 Dec): admin with the passcode. The token side is in SGN-T4.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const load = () => import('../src/signin-roles.mjs'); // in each case, so a missing file fails it by name
const config = (more = {}) => ({ users: ['owner1', 'owner2', 'viewer1', 'agent1', 'agent2'], owners: ['owner1', 'owner2', 'agent2'], agents: ['agent1', 'agent2'], ...more });

test('SGN-T1 s1 an owner is admin and any other person is view', async () => {
  const { KINDS, personKind } = await load();
  assert.deepEqual([...KINDS], ['admin', 'view', 'agent']);
  assert.deepEqual(['owner1', 'owner2', 'viewer1'].map((n) => personKind(config(), n)), ['admin', 'admin', 'view']);
});

test('SGN-T1 s2 an agent gets no kind from its name: that kind comes from a token only', async () => {
  const { personKind } = await load();
  assert.equal(personKind(config(), 'agent1'), null);
});

test('SGN-T1 s5 signed in with the passcode, an owner who is in agents too is admin: never locked out', async () => {
  const { personKind } = await load();
  assert.equal(personKind(config(), 'agent2'), 'admin');
  assert.equal(personKind(config({ users: ['agent1'] }), 'agent2'), null, 'but not when he is off the list');
});

test('SGN-T1 s3 a name that is not on the list has no kind', async () => {
  const { personKind } = await load();
  for (const n of ['nobody1', '', ' owner1', 'OWNER1', 'constructor', '__proto__', null, undefined, 1, {}, ['owner1']]) assert.equal(personKind(config(), n), null, `name ${JSON.stringify(n)}`);
});

test('SGN-T1 s4 the config is read at each call and a missing list is empty', async () => {
  const { personKind } = await load(); const c = config();
  assert.equal(personKind(c, 'owner1'), 'admin'); c.owners = ['owner2']; assert.equal(personKind(c, 'owner1'), 'view');
  c.users = ['owner2']; assert.equal(personKind(c, 'owner1'), null, 'off the list');
  assert.equal(personKind({ users: ['viewer1'], owners: ['owner1'] }, 'viewer1'), 'view', 'no agents list');
  assert.equal(personKind({ users: ['viewer1'], agents: [] }, 'viewer1'), 'view', 'no owners list: nobody is admin');
});
