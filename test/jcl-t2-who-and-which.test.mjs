// JCL-T2 [sev:high] Dev Desk T-0393 (D17): who may close, and which ticket. None of these may pass.
// Owner words (2026-12-29, verbatim): "add a close path for answered junior issues"
// Kept (owner 2026-11-19): "the final branch and the pull request are the owner's record, never an agent's."
// JCL-T2 s1 a normal ticket with an answer, in each column · s2 a ticket whose category was changed to Junior issue, by edit and by autofill · s3 a junior issue with no objective or no blocker
// JCL-T2 s4 an agent, the auto-move user, a name on both lists, an unknown name · s5 no answer, or a field that is no answer · s6 closers: a person closes a junior issue only
// JCL-T2 s9 mayClose on its own, for a name that is no user
// JCL-T2 s7 the config check of closers · s8 Waiting on you with no answer: the rule of today, and with the door word the new refusal
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG, OPEN_COLUMNS, at, fresh, json, junior, need, normal, refusal, refused } from './helpers/jcl-kit.mjs';
import * as config from '../src/config.mjs';
import * as storeMod from '../src/store.mjs';

const ANSWER = { answer: 'B (design review)' };
const LINE = { ownerWords: 'The lamp is dim\nOwner answer 12-29: A' };
const NOT_STEP = refusal('bad_move', 'Not a next step');
const none = (s, key, who, extra) => { for (const to of ['done']) refused(s, key, who, to, () => true, extra); };

test('JCL-T2 s1 a normal ticket with an answer is refused in every column: the words of today, with and without the door word', () => {
  for (const status of OPEN_COLUMNS.filter((c) => c !== 'waiting_owner')) for (const extra of [{}, { door: 'close' }]) {
    const s = fresh(); const t = normal(s, ANSWER, LINE); at(s, t.key, status);
    refused(s, t.key, 'owner', 'done', extra.door ? refusal('not_door', 'No close path') : NOT_STEP, extra);
    if (!extra.door) assert.deepEqual(json(s.movesFor(t.key, 'owner').done), { ok: false, reason: 'Not a next step', code: 'bad_move' }, status);
  }
  // From Waiting on you the rule of today decides: no pull request, no Done
  for (const fields of [ANSWER, { designPick: 'A' }, { live: '3f9c2ab' }]) {
    const s = fresh(); const t = normal(s, fields, LINE); at(s, t.key, 'waiting_owner');
    refused(s, t.key, 'owner', 'done', refusal('no_proof', 'No PR or branch'));
    refused(s, t.key, 'manager', 'done', refusal('not_door', 'No close path'), { door: 'close' }); assert.equal(s.move(t.key, 'done', 'owner', { door: 'close' }).status, 'done', 'the owner with the word (31 Dec, JCL-T10)');
  }
});

test('JCL-T2 s2 a ticket whose category was changed to Junior issue is refused, by an edit and by an autofill, even to the same name', () => {
  const edited = (s, name) => { const t = s.createTicket({ version: 'V', category: name, feature: 'F', name: 'Lamp shelf', ownerWords: 'A shelf', prompt: 'Build the shelf.', fields: { objective: 'Find why', blocker: 'No access', ...ANSWER } }, 'owner'); return t; };
  for (const [how, make] of [
    ['edit', (s) => { const t = edited(s, 'Rooms'); s.update(t.key, { category: 'Junior issue' }, 'owner'); return t; }],
    ['edit to the same name', (s) => { const t = edited(s, 'Junior issue'); s.update(t.key, { category: 'Junior issue' }, 'owner'); return t; }],
    ['edit by the manager', (s) => { const t = edited(s, 'Rooms'); s.update(t.key, { category: 'Junior issue' }, 'manager'); return t; }],
    ['autofill', (s) => { const t = s.createTicket({ ownerWords: 'The lamp is dim', fields: { objective: 'Find why', blocker: 'No access', ...ANSWER } }, 'owner'); s.autofill(t.key, { category: 'Junior issue' }, 'manager'); return t; }],
  ]) {
    const s = fresh(); const t = make(s); assert.equal(s.get(t.key).category, 'Junior issue', how);
    refused(s, t.key, 'owner', 'done', NOT_STEP, {}); // inbox to Done: not a next step, as today
    assert.deepEqual(json(s.movesFor(t.key, 'owner').done), { ok: false, reason: 'Not a next step', code: 'bad_move' }, how);
    refused(s, t.key, 'owner', 'done', refusal('not_door', 'No close path'), { door: 'close' });
    // in each other column too
    for (const status of ['ready', 'building', 'review']) {
      const s2 = fresh(); const t2 = make(s2); at(s2, t2.key, status);
      assert.notEqual(json(s2.movesFor(t2.key, 'owner').done).door, 'close', `${how} ${status}`); refused(s2, t2.key, 'owner', 'done', NOT_STEP, {});
    }
  }
  // the one move of today that is allowed there: Waiting on you with its pull request, no closedBy written
  const s = fresh(); const t = edited(s, 'Rooms'); s.update(t.key, { category: 'Junior issue' }, 'owner'); at(s, t.key, 'waiting_owner', { pr: true });
  const done = s.move(t.key, 'done', 'owner'); assert.equal(done.status, 'done'); assert.equal(done.fields.closedBy, undefined);
});

test('JCL-T2 s3 a junior issue with no objective or no blocker is no junior issue for this door', () => {
  for (const fields of [{ objective: '' }, { objective: '   ' }, { blocker: '' }, { objective: undefined }, { blocker: undefined }]) {
    const s = fresh(); const t = junior(s, { ...ANSWER, ...fields }); at(s, t.key, 'ready');
    assert.notEqual(json(s.movesFor(t.key, 'owner').done).door, 'close', JSON.stringify(fields)); refused(s, t.key, 'owner', 'done', NOT_STEP);
    refused(s, t.key, 'owner', 'done', refusal('not_door', 'No close path'), { door: 'close' });
  }
});

test('JCL-T2 s4 an agent, the auto-move user, a name on both lists and an unknown name never close; nothing is written', () => {
  for (const who of ['manager', 'builder-1', 'auto', 'both', 'lead', 'pat']) for (const status of ['inbox', 'review']) {
    const s = fresh(); const t = junior(s, ANSWER); at(s, t.key, status);
    refused(s, t.key, who, 'done', refusal('owner_only', 'Owner closes tickets'), { door: 'close' });
    assert.deepEqual(json(s.movesFor(t.key, who).done), { ok: false, reason: 'Owner closes tickets', code: 'owner_only' }, `${who} ${status}`);
  }
  const s = fresh(); const t = junior(s, ANSWER);
  assert.throws(() => s.move(t.key, 'done', 'zed', { door: 'close' }), refusal('unknown_user', 'Unknown user')); assert.throws(() => s.movesFor(t.key, 'zed'), refusal('unknown_user', 'Unknown user'));
  assert.equal(s.get(t.key).status, 'inbox'); assert.equal(s.get(t.key).fields.closedBy, undefined);
  // an owner on the user list who is the auto-move user is no closer either
  const r = fresh({ users: ['owner', 'robot', 'manager'], owners: ['owner', 'robot'], agents: ['manager'], autoMove: { user: 'robot' } }); const u = junior(r, ANSWER);
  refused(r, u.key, 'robot', 'done', refusal('owner_only', 'Owner closes tickets'), { door: 'close' }); assert.equal(r.move(u.key, 'done', 'owner', { door: 'close' }).status, 'done');
});

test('JCL-T2 s5 no answer, or a field that is no answer, is refused with the words No answer recorded; nothing is written', () => {
  const nots = [{}, { verdict: 'B' }, { resolution: 'B' }, { state: 'B' }, { fixState: 'live' }, { result: 'B' }, { fixBranch: 'feature/lamp' }, { answer: '   ' }, { answer: '' }, { designPick: ' ' },
    { live: 'abc123' }, { live: 'pending' }, { live: 'g'.repeat(8) }, { live: 'a'.repeat(41) }, { live: '3f9c2ab and more' }, { deployed: 'yes' }, { live: 12345678 }, { answer: 7 }, { answer: true }];
  for (const fields of nots) for (const status of ['inbox', 'building']) {
    const s = fresh(); const t = junior(s, fields); at(s, t.key, status);
    refused(s, t.key, 'owner', 'done', refusal('no_answer', 'No answer recorded'), { door: 'close' });
    assert.deepEqual(json(s.movesFor(t.key, 'owner').done), { ok: false, reason: 'No answer recorded', code: 'no_answer' }, `${JSON.stringify(fields)} ${status}`);
  }
  // each unanswered junior issue also stays out of the plain move, in the columns that are not Waiting on you
  const s = fresh(); const t = junior(s, { verdict: 'B' }); at(s, t.key, 'review'); refused(s, t.key, 'owner', 'done', refusal('no_answer', 'No answer recorded'));
});

test('JCL-T2 s6 a name in closers closes a junior issue and is refused on a normal ticket', () => {
  const s = fresh({ closers: ['lead'] }); const t = junior(s, ANSWER); at(s, t.key, 'review');
  assert.equal(json(s.movesFor(t.key, 'lead').done).door, 'close'); const done = s.move(t.key, 'done', 'lead', { door: 'close' }); assert.equal(done.fields.closedBy, 'lead');
  assert.equal(s.get(t.key).history.filter((h) => h.action === 'moved').at(-1).who, 'lead');
  assert.equal(s.move(t.key, 'inbox', 'lead', { door: 'reopen' }).status, 'inbox', 'a closer reopens too');
  refused(s, t.key, 'pat', 'done', refusal('owner_only', 'Owner closes tickets'), { door: 'close' }); // pat is a person who is not in closers
  const n = normal(s, ANSWER, LINE); at(s, n.key, 'waiting_owner', { pr: true });
  refused(s, n.key, 'lead', 'done', refusal('owner_only', 'Owner closes tickets')); assert.equal(s.get(n.key).status, 'waiting_owner');
  assert.deepEqual(json(s.movesFor(n.key, 'lead').done), { ok: false, reason: 'Owner closes tickets', code: 'owner_only' });
  // a closer does not take over another door
  refused(s, n.key, 'lead', 'done', refusal('not_door', 'No close path'), { door: 'close' }); assert.equal(s.move(n.key, 'done', 'owner').status, 'done');
  // manager in closers: the store refuses it all the same
  const m = fresh({ closers: ['manager', 'auto', 'both'] }); const u = junior(m, ANSWER);
  for (const who of ['manager', 'auto']) refused(m, u.key, who, 'done', refusal('owner_only', 'Owner closes tickets'), { door: 'close' });
  refused(m, u.key, 'both', 'done', refusal('owner_only', 'Owner closes tickets'), { door: 'close' }); // also on owners and agents
  // a closer cannot be the one of a name that is no user
  const g = fresh({ closers: ['ghost'] }); const v = junior(g, ANSWER); assert.throws(() => g.move(v.key, 'done', 'ghost', { door: 'close' }), refusal('unknown_user', 'Unknown user'));
});

test('JCL-T2 s7 checkClosers: a list of names that are people; an agent, the auto-move user or an unknown name stops the desk', () => {
  need(config, 'checkClosers'); const { checkClosers } = config; const base = { users: ['owner', 'lead', 'manager', 'auto'], agents: ['manager'], owners: ['owner'] };
  for (const closers of [undefined, [], ['lead']]) { const cfg = { ...base, ...(closers === undefined ? {} : { closers }) }; assert.equal(checkClosers(cfg), cfg); }
  for (const [closers, name] of [[['manager'], 'manager'], [['lead', 'ghost'], 'ghost'], [['auto'], 'auto']]) {
    assert.throws(() => checkClosers({ ...base, closers }), (e) => e.code === 'bad_config' && e.message === `config key closers must name a person, not an agent: ${name}`, JSON.stringify(closers));
  }
  assert.throws(() => checkClosers({ ...base, autoMove: { user: 'lead' }, closers: ['lead'] }), /closers must name a person, not an agent: lead/);
  for (const closers of ['lead', [1], { lead: true }, null]) assert.throws(() => checkClosers({ ...base, closers }), (e) => e.code === 'bad_config' && /config key closers must/.test(e.message), JSON.stringify(closers));
  assert.throws(() => checkClosers({ ...base, agents: undefined, closers: ['ghost'] }), /closers must name a person/); // agents that is no list counts as empty
  assert.doesNotThrow(() => checkClosers({ users: 'x', closers: [] }), 'a bad users list is the business of the other checks');
});

test('JCL-T2 s8 Waiting on you with no answer: the rule of today decides; the door word gets the new refusal', () => {
  const s = fresh(); const t = junior(s, {}); at(s, t.key, 'waiting_owner', { pr: true });
  assert.deepEqual(json(s.movesFor(t.key, 'owner').done), { ok: true }, 'no door: today\'s move');
  refused(s, t.key, 'owner', 'done', refusal('no_answer', 'No answer recorded'), { door: 'close' });
  const done = s.move(t.key, 'done', 'owner'); assert.equal(done.status, 'done'); assert.equal(done.fields.closedBy, undefined, 'not closed by the door');
  const u = junior(s, {}); at(s, u.key, 'waiting_owner'); refused(s, u.key, 'owner', 'done', refusal('no_proof', 'No PR or branch'));
  none(s, u.key, 'manager', {});
});

test('JCL-T2 s9 mayClose on its own: an owner, a closer who is a person; never an agent, the auto-move user, or a name that is no user', () => {
  need(storeMod, 'mayClose'); const { mayClose } = storeMod; const c = (over = {}) => CONFIG(over);
  assert.equal(mayClose(c(), 'owner'), true); assert.equal(mayClose(c(), 'lead'), false); assert.equal(mayClose(c({ closers: ['lead'] }), 'lead'), true); assert.equal(mayClose(c({ closers: ['lead'] }), 'pat'), false);
  for (const who of ['manager', 'builder-1', 'auto', 'both']) assert.equal(mayClose(c({ closers: [who] }), who), false, who);
  assert.equal(mayClose(c({ closers: ['ghost'] }), 'ghost'), false, 'a name that is no user is no person');
  assert.equal(mayClose(c({ owners: ['owner', 'robot'], users: ['owner', 'robot'], agents: [], autoMove: { user: 'robot' } }), 'robot'), false);
  assert.equal(mayClose(c({ closers: undefined }), 'lead'), false); assert.equal(mayClose(c({ closers: 'lead' }), 'lead'), false);
});
