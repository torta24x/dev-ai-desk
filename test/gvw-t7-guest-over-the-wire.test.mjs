// GVW-T7 [sev:critical] Dev Desk T-0256: what a guest gets over the wire, on both real listeners, with the sign-in of T-0269 off and on.
// Lead (not owner words): "a guest (public listener today; a VIEW user of T-0269 on both listeners later) gets nothing of private projects and
// no folder path, command or machine address, in any answer. It must be live before the sign-in of T-0269 is switched on."
// Owner (12-25, T-0247 H4): "there will be two different kind of user. One is a view user who cannot make any change, gather with the admin"
// The raw text is searched for marks (test/fixtures/guest-desk.mjs); s2 proves that each mark is really served to somebody else.
// GVW-T7 s1 each read, each guest: no mark, and the open project is there. s2 owner, agent, relay and local person still get the marks.
// GVW-T7 s3 a hidden ticket reads and refuses byte for byte as a key that is not there; nothing is written. s4 an open ticket: each verb works.
// GVW-T7 s5 the pause move: no prompt and no pause folder for a guest, the whole prompt for owner and agent. s6 free text and old history (K6).
// GVW-T7 s7 a new ticket, and one that leaves the open projects. s8 refused changes never run (K3). s9 a hidden agent reads as an unknown id (K1).
// GVW-T7 s10 a question with a hidden word is answered as one with a word that is nowhere. s11 the board tells a view user who he is.
// GVW-T7 s13 an agent of a private project that carries the number of an open ticket: not in the board's numbers and not in the Flow answers.
// GVW-T7 s14 (security review) a hidden ticket or project named in the body; machine names and folders in the text of an open ticket.
// GVW-T7 s12 a guest gets words, not errors, while the logs are read, when reading failed, and with none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROUTES } from './sgn-t2-routes.mjs';
import { ADDRESS, ATTIC, BOX, KEYLESS, HIDDEN_KEYS, HIDDEN_RUNS, HOME, MARKS, OPEN, OPEN_WORDS, SECRET, SHOWN, UNKNOWN_KEY, VAULT, found, guestDesk } from './fixtures/guest-desk.mjs';

const KEYS = ['T-0001', ...HIDDEN_KEYS, 'T-0006', 'T-0007', 'T-0008'], AGENTS = ['zz-open-lead', 'zz-open-build', 'zz-hid-vault', 'zz-hid-kid', 'zz-hid-attic', 'zz-hid-none', 'zz-hid-lone', 'zz-hid-lost', 'zz-hid-guest'];
// Every GET the code knows (the list that SGN-T2 holds against src), and the same with the words that open more.
const READS = [...new Set([...ROUTES.filter((r) => r.method === 'GET' && r.path.startsWith('/api/')).map((r) => r.path), ...KEYS.flatMap((k) => [`/api/tickets/${k}`, `/api/tickets/${k}/moves`]), ...AGENTS.map((id) => `/api/flow/agents/${id}`),
  '/api/similar?q=zzmark-vault-name%20zzmark-vault-words', '/api/similar?q=Bright%20lamp%20for%20the%20hall', '/api/flow?window=48h', '/api/flow?window=48h&q=zz', '/api/flow/agents?state=all&limit=1000', '/api/flow/agents?state=all&repo=', `/api/flow/agents?state=all&repo=${VAULT}`,
  '/api/flow/tasks?window=48h', `/api/flow/tasks?repo=${VAULT}`, '/api/flow/tasks?ticket=T-0002', '/api/system?peek=1', '/api/system', `/api/branches?repo=${VAULT}`, `/api/branches?repo=${VAULT}&all=1`, `/api/branches/events?id=${SECRET}`, `/api/branches/run?id=${SECRET}&key=ci:1:1`, `/api/branches/shot?id=${SECRET}&n=0`,
  '/api/ci/runs?days=90&state=all', ...['r-open', 'r-free', ...HIDDEN_RUNS].flatMap((id) => [`/api/ci/runs/${id}`, `/api/ci/runs/${id}/log?job=a`, `/api/ci/runs/${id}/log/download`, `/api/ci/runs/${id}/log/download?job=a`]), '/api/accounts/live?fresh=1', '/api/docs/graph?id=ship'])];
const HAS = { '/api/board': OPEN_WORDS, '/api/tickets/T-0001': OPEN_WORDS, '/api/tickets/T-0006': 'Lamp that moved in', '/api/similar?q=Bright%20lamp%20for%20the%20hall': 'T-0001', '/api/activity': '1111', '/api/flow?window=48h': 'zz-open-lead', '/api/flow/agents?state=all&limit=1000': 'zz-open-build',
  '/api/flow/tasks?window=48h': 'open task done', '/api/flow/agents/zz-open-lead': 'zz-open-lead', '/api/system?peek=1': 'Machine 1', '/api/pipeline': 'Local gate', '/api/reports': 'Open report', '/api/chainflow': 'advanced', '/api/branches': 'feature/open-lamp', '/api/ci/runs?days=90&state=all': 'r-open', '/api/ci/runs/r-open': 'r-open' };
// Changed 1 Jan 2027 (the owner's answer to S1: "Open projects only: board, tickets, activity, reports"): a VIEW user no longer reads these; the refusal is checked. The guest of the public door without the sign-in still does.
const SHUT = /^\/api\/(?:branches|ci|system|pipeline)(?:[/?]|$)/;
const said = (r) => `${r.status} ${r.text.slice(0, 160)}`;
const all = (r) => `${r.text}\n${JSON.stringify(r.headers)}`;
const plain = (r) => { const { date: _d, 'content-length': _l, ...headers } = r.headers; return JSON.stringify([r.status, headers, r.text]); };
const none = (wrong, what) => assert.equal(wrong.length, 0, `${what} (${wrong.length}):\n${wrong.slice(0, 40).join('\n')}`);
const both = (name, fn) => { for (const signIn of [false, true]) test(`GVW-T7 ${name}, sign-in ${signIn ? 'on' : 'off'}`, async (t) => fn(t, await guestDesk(t, { signIn }), signIn)); };

both('s1 no mark in any read of a guest, and the open project is there', async (t, d, signIn) => {
  const wrong = []; assert.ok(READS.length > 90 && Object.keys(MARKS).length > 80);
  for (const who of d.guests) for (const path of READS) {
    const r = await d.callers[who]('GET', path); const hits = found(all(r)); if (hits.length) wrong.push(`${who} GET ${path} (${r.status}): ${hits.join(', ')}`);
    if (r.status >= 500) wrong.push(`${who} GET ${path}: ${said(r)}`);
    if (signIn && SHUT.test(path)) { if (r.status !== 403 || r.json?.error !== 'view_only') wrong.push(`${who} GET ${path}: not refused: ${said(r)}`); continue; }
    if (HAS[path] && !(r.status === 200 && r.text.includes(HAS[path]))) wrong.push(`${who} GET ${path} has not "${HAS[path]}": ${said(r)}`);
  }
  none(wrong, 'reads of a guest');
});

both('s2 owner, agent, relay and local person: the marks are served', async (t, d) => {
  const seen = new Set(), few = [];
  for (const who of d.others) { const own = new Set(); for (const path of READS) for (const h of found(all(await d.callers[who]('GET', path)))) { own.add(h); seen.add(h); } if (own.size < 60) few.push(`${who}: ${own.size} marks`); }
  none(few, 'a caller who is no guest lost marks');
  const later = ['pause-folder']; // served by a move: s5
  none(found(Object.values(MARKS).join(' ')).filter((h) => !seen.has(h) && !later.some((l) => h.startsWith(l))), 'marks that nobody is served: s1 proves nothing for them');
});

const CHANGES = [['PATCH', '', { name: 'zz renamed' }], ['PATCH', '', { finalBranch: 'feature/zz' }], ['PATCH', '', { repo: OPEN }], ['POST', '/move', { to: 'review' }], ['POST', '/move', { to: 'zz-nowhere' }], ['POST', '/claim', { paths: ['src/zz.mjs'] }], ['POST', '/claim', { paths: [] }], ['POST', '/autofill', { taskType: 'chore' }], ['PATCH', '', 'no JSON {']];
both('s3 a hidden ticket is byte for byte a key that is not there, and nothing is written', async (t, d, signIn) => {
  const wrong = [], before = d.state();
  for (const who of d.guests) for (const [method, tail, body] of [['GET', '', null], ['GET', '/moves', null], ...CHANGES]) {
    const none1 = await d.callers[who](method, `/api/tickets/${UNKNOWN_KEY}${tail}`, { body });
    if (!signIn || method === 'GET') assert.deepEqual([none1.status, none1.json?.error], [404, 'not_found'], `${who} ${method} unknown${tail}: ${said(none1)}`); else assert.equal(none1.status, 403);
    for (const key of [...HIDDEN_KEYS, 'T-2', 'T-000002']) { const r = await d.callers[who](method, `/api/tickets/${key}${tail}`, { body }); if (plain(r) !== plain(none1)) wrong.push(`${who} ${method} ${key}${tail} ${JSON.stringify(body)}: ${said(r)}\n    unknown: ${said(none1)}`); }
  }
  none(wrong, 'a hidden ticket can be told from one that is not there'); assert.equal(d.state(), before, 'the store is as before');
});

test('GVW-T7 s4 an open ticket: a guest of today reads and changes it, with no action prompt and no word of a hidden one', async (t) => {
  const d = await guestDesk(t), guest = d.callers['public guest']; const at = '/api/tickets/T-0001', clean = (r, what) => { none(found(all(r)), what); return r; };
  const moves = await guest('GET', `${at}/moves`); assert.equal(moves.status, 200); assert.equal(moves.json.review.ok, true); assert.deepEqual(moves.json.building, { ok: false, reason: 'Already here', code: 'same' });
  const named = clean(await guest('PATCH', at, { body: { priority: 'high' } }), 'PATCH'); assert.deepEqual([named.status, named.json.priority], [200, 'high']);
  for (const path of ['src/lamp.mjs', 'src/zzmark-vault-claim.mjs']) { const r = await guest('POST', `${at}/claim`, { body: { paths: [path] } }); assert.deepEqual([r.status, r.json], [404, { error: 'not_found' }], 'claims are made by agents: a clash would tell of a hidden ticket'); }
  assert.deepEqual(d.store.get('T-0001').claims, []);
  const own = await guest('PATCH', at, { body: { finalBranch: 'feature/x' } }); assert.deepEqual([own.status, own.json.error], [403, 'owner_only'], 'the owner rule holds on a ticket he sees');
  const fill = await guest('POST', `${at}/autofill`, { body: { taskType: 'chore' } }); assert.deepEqual([fill.status, fill.json.error], [403, 'agent_only']);
  const moved = clean(await guest('POST', `${at}/move`, { body: { to: 'review' } }), 'move'); assert.deepEqual([moved.status, moved.json.status], [200, 'review']); assert.ok(!('prompt' in (moved.json.action ?? {})), said(moved));
  assert.equal(d.store.get('T-0001').status, 'review'); assert.equal(d.store.get('T-0001').history.at(-1).who, 'viewer1');
  const read = clean(await guest('GET', at), 'GET'); for (const h of read.json.history) assert.ok(!('prompt' in (h.detail ?? {})), JSON.stringify(h)); assert.ok(read.json.history.some((h) => h.action === 'moved'), 'the rows are there'); assert.equal(read.json.prompt, `Build ${OPEN_WORDS}`, 'the ticket prompt stays (star A)');
});

test('GVW-T7 s5 the pause move: no prompt and no pause folder for a guest; owner and agent get the full path', async (t) => {
  for (const who of ['public guest', 'public owner', 'local agent', 'local owner']) {
    const d = await guestDesk(t), call = d.callers[who], guest = who === 'public guest'; const path = `/api/tickets/T-0008`;
    const paused = await call('POST', `${path}/move`, { body: { to: 'paused' } }); assert.deepEqual([paused.status, paused.json.status], [200, 'paused'], `${who}: ${said(paused)}`);
    const back = await call('POST', `${path}/move`, { body: { to: 'building' } }); assert.deepEqual([back.status, back.json.status], [200, 'building'], `${who}: ${said(back)}`);
    const claim = await call('POST', `${path}/claim`, { body: { paths: ['src/waits.mjs'] } }), read = await call('GET', path); assert.deepEqual([claim.status, read.status], [guest ? 404 : 200, 200], who);
    const fields = ['pauseFile', 'lastPauseFile', 'pauseFiles', 'pauseLine'];
    if (guest) for (const [what, r] of Object.entries({ paused, back, claim, read, board: await call('GET', '/api/board') })) { none(found(all(r)), what); assert.ok(!/data\/pause\/T-|T-0008-one/.test(r.text), `${what}: ${r.text.match(/.{60}(?:data\/pause\/T-|T-0008-one).{30}/)?.[0]}`); assert.ok(!('prompt' in (r.json.action ?? {})), what); for (const f of fields) assert.ok(!(f in (r.json.fields ?? {})), `${what}: ${f}`); }
    if (guest) { assert.ok(back.json.action?.label, 'the move still says what it did'); assert.ok(d.store.get('T-0008').history.some((h) => h.detail.prompt?.includes(d.pauseDir)), 'the desk keeps the whole prompt'); }
    if (!guest) { assert.ok(back.json.action.prompt.includes(`${d.pauseDir}/T-0008-one.md`), `${who}: ${back.json.action.prompt}`); assert.ok(read.text.includes(d.pauseDir), `${who}: the history holds the prompt`); assert.ok(read.json.fields.lastPauseFile, who); }
  }
});

both('s6 what an open ticket says of hidden things goes, the rest of its text stays', async (t, d) => {
  for (const who of d.guests) {
    const story = await d.callers[who]('GET', '/api/tickets/T-0007'); assert.equal(story.status, 200); none(found(all(story)), who);
    assert.ok(!/T-0*[23]\b/.test(story.text), `${who} reads a hidden key: ${story.text}`); assert.match(story.json.ownerWords, /^as in \[project\] and T-\[hidden\], folder \[path\],? desk at \[address\] and \[address\], https:\/\/example\.test\/open stays$/); assert.match(story.json.fields.note, /\[project\]/);
    const moved = await d.callers[who]('GET', '/api/tickets/T-0006'); assert.equal(moved.json.history.length, 2, `${who}: the row that named the project and the one after it`); none(found(all(moved)), who);
    const board = await d.callers[who]('GET', '/api/board'); assert.deepEqual(board.json.tickets.map((x) => x.key), ['T-0001', 'T-0006', 'T-0007', 'T-0008'], who); assert.ok(!/T-0*[2345]\b/.test(board.text.replace(/T-\[hidden\]/g, '')), who);
    assert.deepEqual(board.json.levels.map((l) => l.name).sort(), ['House', 'Lamps', 'Version one'], who); assert.equal(board.json.activity.agentsRunning, 2, 'the agents of open tickets, in open folders'); assert.equal(board.json.tickets[0].running, 2, who); assert.ok(board.json.tickets.every((x) => x.tokensSpent === null), who);
  }
  const owner = await d.callers[d.owners[0]]('GET', '/api/tickets/T-0007'); assert.ok(owner.text.includes(HOME) && owner.text.includes(ADDRESS) && owner.text.includes('T-0002') && owner.text.includes(VAULT), 'the owner reads it whole');
});

test('GVW-T7 s7 a guest makes a ticket: whole when its project is open, key and status only without one, refused in any other; and he moves none away to a project he cannot see', async (t) => {
  const d = await guestDesk(t), guest = d.callers['public guest']; const make = (body) => guest('POST', '/api/tickets', { body });
  const open = await make({ name: 'zz one', repo: OPEN }); assert.deepEqual([open.status, open.json.name, open.json.repo], [201, 'zz one', OPEN]);
  for (const repo of [VAULT, ATTIC, KEYLESS, `personal-${VAULT}`, 'zz-nowhere']) { const before = d.state(), r = await make({ name: 'zz two', repo }); assert.deepEqual([r.status, r.json], [404, { error: 'not_found', message: 'no such project', reason: 'No such project' }], repo); assert.equal(d.state(), before, 'nothing is made'); }
  for (const repo of [undefined, null]) { const r = await make({ name: 'zz two', repo }); assert.equal(r.status, 201); assert.deepEqual(Object.keys(r.json).sort(), ['key', 'status'], said(r)); assert.match(r.json.key, /^T-\d{4}$/); assert.equal((await guest('GET', `/api/tickets/${r.json.key}`)).status, 404); }
  for (const repo of [VAULT, 'zz-nowhere']) { const before = d.state(), away = await guest('PATCH', '/api/tickets/T-0007', { body: { repo } }); assert.deepEqual([away.status, away.json], [404, { error: 'not_found', message: 'no such project', reason: 'No such project' }], repo); assert.equal(d.state(), before, 'nothing is moved'); }
});

both('s8 a change that is not for a guest is refused before it runs', async (t, d, signIn) => {
  for (const who of d.guests) for (const [path, body] of [['/api/usage/refresh', {}], ['/api/system/refresh', { machine: 'zz-box7' }], ['/api/system/refresh', { machine: 'zz-nowhere' }], ['/api/accounts/login', { name: 'zz' }], ['/api/accounts/zz/use', {}], ['/api/accounts/restart-sessions', {}]]) {
    const r = await d.callers[who]('POST', path, { body }); if (signIn) assert.deepEqual([r.status, r.json.error], [403, 'view_only'], `${who} ${path}`); else assert.deepEqual([r.status, r.json], [404, { error: 'not_found' }], `${who} ${path}: the same words for all`);
  }
  assert.deepEqual([d.calls, d.inboxFiles()], [{ usage: 0, login: 0 }, []], 'nothing ran');
  for (const [i, who] of d.owners.entries()) { const r = await d.callers[who]('POST', '/api/usage/refresh'); assert.equal(r.status, 200, who); assert.equal(d.calls.usage, i + 1, `${who}: it runs`); assert.equal((await d.callers[who]('POST', '/api/system/refresh', { body: { machine: 'zz-box7' } })).status, 200, who); }
  assert.deepEqual(d.inboxFiles(), ['refresh-zz-box7']);
});

for (const cache of [false, true]) test(`GVW-T7 s9 a hidden agent reads as an id that is not there${cache ? ', with the kept Flow list' : ''}; so does a hidden CI run`, async (t) => {
  for (const signIn of [false, true]) {
    const d = await guestDesk(t, { signIn, cache });
    for (const who of d.guests) {
      const nobody = await d.callers[who]('GET', '/api/flow/agents/zz-nobody'); assert.deepEqual([nobody.status, nobody.json.error, nobody.json.message], [404, 'not_found', 'no such agent'], said(nobody));
      for (const id of AGENTS.filter((x) => x.startsWith('zz-hid-'))) assert.equal(plain(await d.callers[who]('GET', `/api/flow/agents/${id}`)), plain(nobody), `${who} ${id}`);
      const lead = await d.callers[who]('GET', '/api/flow/agents/zz-open-lead'); assert.equal(lead.status, 200); assert.equal(lead.json.prompt, 'Read [path] at [address], then T-[hidden]'); for (const k of ['cwd', 'files', 'machine', 'session']) assert.ok(!(k in lead.json), k);
      for (const tail of ['', '/log?job=a', '/log/download', '/log/download?job=a']) { const gone = await d.callers[who]('GET', `/api/ci/runs/r-zz-nobody${tail}`); assert.ok([403, 404].includes(gone.status), said(gone)); for (const id of HIDDEN_RUNS) assert.equal(plain(await d.callers[who]('GET', `/api/ci/runs/${id}${tail}`)), plain(gone), `${who} ${id}${tail}`); }
    }
  }
});

both('s10 a question with a hidden word is answered as one with a word that is nowhere', async (t, d) => {
  const still = (r) => { const j = structuredClone(r.json); if (j && !Array.isArray(j)) { delete j.at; delete j.collector; } return JSON.stringify([r.status, j]); }; const wrong = [];
  const pairs = [...['zzmark-flow-vault-agent-prompt', 'zzmark-flow-vault-result', 'zz-hid-vault', 'T-0002', 'zzmark-flow-guest-doing', HOME].map((w) => [`/api/flow?window=48h&q=${encodeURIComponent(w)}`, '/api/flow?window=48h&q=zz-word-that-is-nowhere']), ['/api/flow/agents?state=all&ticket=T-0002', '/api/flow/agents?state=all&ticket=T-0999'],
    [`/api/flow/agents?state=all&repo=${VAULT}`, '/api/flow/agents?state=all&repo=zz-nowhere'], ['/api/flow/agents?state=all&model=zzmark-flow-vault-model', '/api/flow/agents?state=all&model=zz-nowhere'], ['/api/flow/agents?state=all&machine=zz-box7', '/api/flow/agents?state=all&machine=zz-nowhere'],
    [`/api/flow/tasks?repo=${VAULT}`, '/api/flow/tasks?repo=zz-nowhere'], ['/api/flow/tasks?ticket=T-0002', '/api/flow/tasks?ticket=T-0999'], ['/api/similar?q=zzmark-vault-name', '/api/similar?q=zzz-nowhere'], [`/api/branches?repo=${VAULT}`, '/api/branches?repo=zz-nowhere'], ['/api/ci/runs?q=zzmark-ci-r-vault-name', '/api/ci/runs?q=zz-nowhere'], ['/api/ci/runs?q=T-0002', '/api/ci/runs?q=T-0999'], [`/api/ci/runs?q=${VAULT}`, '/api/ci/runs?q=zz-nowhere']];
  for (const who of d.guests) for (const [hidden, nowhere] of pairs) { const [a, b] = [await d.callers[who]('GET', hidden), await d.callers[who]('GET', nowhere)]; if (still(a) !== still(b)) wrong.push(`${who} ${hidden}: ${said(a)}\n    nowhere: ${said(b)}`); }
  none(wrong, 'a guest can ask for a hidden thing and see that it is there');
});

test('GVW-T7 s11 with the sign-in on, the board tells a view user who he is and that he is a guest', async (t) => {
  const d = await guestDesk(t, { signIn: true });
  for (const who of d.guests) { const { json } = await d.callers[who]('GET', '/api/board'); assert.deepEqual(json.viewer, { name: 'viewer1', kind: 'view', guest: true }, `${who}: the page hides the change buttons by it`); assert.equal(json.me, 'viewer1'); assert.deepEqual(json.bases, ['zz-open-trunk'], who); }
  for (const who of d.owners) { const { json } = await d.callers[who]('GET', '/api/board'); assert.deepEqual(json.viewer, { name: 'owner1', kind: 'admin', guest: false }, who); assert.equal(json.tickets.length, 8, who); }
});

test('GVW-T7 s12 logs still being read, reading failed, no logs, no collector: a guest gets 200 and no number that is not known', async (t) => {
  const { createDeskServer } = await import('../src/server.mjs'), { ask, PASS } = await import('./fixtures/guest-desk.mjs'); const d = await guestDesk(t);
  const passcodes = { check: (who, p) => who === 'viewer1' && p === PASS('viewer1'), has: () => true, stamp: () => 's' }; const reader = (failed) => ({ activity: () => null, status: () => ({ stale: false, at: null, failed }) });
  for (const [name, more] of Object.entries({ reading: { activityReader: reader(false) }, failed: { activityReader: reader(true) }, none: {} })) {
    const s = createDeskServer(d.store, { publicMode: true, passcodes, ...more }); await new Promise((r) => s.listen(0, '127.0.0.1', r)); t.after(() => { s.closeAllConnections(); s.close(); }); const port = s.address().port;
    const cookie = (await ask(port, 'POST', '/login', {}, { user: 'viewer1', passcode: PASS('viewer1') })).headers['set-cookie'][0].split(';')[0];
    const a = await ask(port, 'GET', '/api/activity', { cookie }), b = await ask(port, 'GET', '/api/board', { cookie }); assert.deepEqual([a.status, b.status], [200, 200], name);
    assert.deepEqual([a.json.summary, a.json.sessions], [null, []], name); assert.equal(b.json.activity.agentsRunning, null, `${name}: not known is not 0`); if (name !== 'none') assert.equal(b.json.activity.reading, true); assert.equal(Boolean(b.json.activity.failed), name === 'failed'); assert.equal(b.json.tickets.length, 4, name); none(found(a.text + b.text), name);
  }
});

for (const signIn of [false, true]) for (const cache of [false, true]) test(`GVW-T7 s13 an agent of a private project on an open ticket is not counted and not shown, sign-in ${signIn ? 'on' : 'off'}${cache ? ', kept Flow list' : ''}`, async (t) => {
  const d = await guestDesk(t, { signIn, cache }); const look = async (who) => {
    const get = async (path) => { const r = await d.callers[who]('GET', path); assert.equal(r.status, 200, `${who} ${path}`); return r; };
    const board = (await get('/api/board')).json; return { onTicket: board.tickets.find((x) => x.key === 'T-0001').running, figure: board.activity.figure.byTicket['T-0001'], sum: board.activity.figure.agents, running: board.activity.agentsRunning,
      shown: await Promise.all(['/api/flow?window=48h', '/api/flow/agents?state=all&limit=1000', '/api/flow/agents?ticket=T-0001', '/api/flow/tasks?window=48h', '/api/flow/tasks?ticket=T-0001'].map(async (p) => (await get(p)).text.includes('zz-hid-guest'))) }; };
  for (const who of d.guests) assert.deepEqual(await look(who), { onTicket: 2, figure: 2, sum: 2, running: 2, shown: Array(5).fill(false) }, who);
  for (const who of d.others) assert.deepEqual(await look(who), { onTicket: 3, figure: 3, sum: 9, running: 9, shown: Array(5).fill(true) }, `${who} sees it everywhere`);
});

test('GVW-T7 s14 a hidden ticket named in the body answers as one that is not there, and nothing is changed', async (t) => {
  const d = await guestDesk(t), guest = d.callers['public guest'], before = d.state();
  const sent = (key) => [['POST', '/api/tickets/T-0007/move', { to: 'duplicate', duplicateOf: key }], ['POST', '/api/tickets/T-0001/move', { to: 'zz-nowhere', duplicateOf: key }], ['PATCH', '/api/tickets/T-0007', { duplicateOf: key }], ['PATCH', '/api/tickets/T-0007', { name: 'zz new', fields: { related: [key] } }], ['POST', '/api/tickets', { name: 'zz made', repo: OPEN, fields: { blockedBy: key } }]];
  for (const [i, [method, path, body]] of sent(UNKNOWN_KEY).entries()) { const gone = await guest(method, path, { body }); assert.equal(gone.status, 404, said(gone)); assert.deepEqual(gone.json, { error: 'not_found', message: 'no ticket T-[hidden]', reason: 'No such ticket' });
    for (const key of [...HIDDEN_KEYS, 'T-2']) { const [m, p, b] = sent(key)[i]; assert.equal(plain(await guest(m, p, { body: b })), plain(gone), `${m} ${p} ${key}`); } }
  assert.equal(d.state(), before);
  const dup = await guest('POST', '/api/tickets/T-0007/move', { body: { to: 'duplicate', duplicateOf: 'T-0001' } }); assert.deepEqual([dup.status, dup.json.duplicateOf], [200, 'T-0001'], 'an open one is named as before');
  const own = await d.callers['public owner']('POST', '/api/tickets/T-0006/move', { body: { to: 'duplicate', duplicateOf: 'T-0002' } }); assert.equal(own.status, 409, 'an owner reaches the rule of the move');
});

both('s15 machines and folders that only this desk knows leave the text of an open ticket', async (t, d) => {
  const { hostname } = await import('node:os'); const text = `on ${BOX.toUpperCase()} and ${hostname()}, ${d.pauseDir}/x, ${d.dir}/zz-logs/y, zzname@zzfarbox, https://zzfarbox.lan:4780/z, GET /api/flow`;
  d.store.update('T-0001', { acceptance: text }, 'owner1');
  for (const who of d.guests) assert.equal((await d.callers[who]('GET', '/api/tickets/T-0001')).json.acceptance.replace(/,? /g, ' '), 'on [machine] and [machine] [path] [path] [address] [address] GET /api/flow', who);
  for (const who of d.owners) assert.equal((await d.callers[who]('GET', '/api/tickets/T-0001')).json.acceptance, text, who);
});
