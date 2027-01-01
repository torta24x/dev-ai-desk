// GVW-T8 [sev:critical] Dev Desk T-0256: conditional reads of a guest, and the CI answers (K5).
// Lead (not owner words): "a guest gets nothing of private projects and no folder path, command or machine address, in any answer."
// An ETag is an answer too: a guest whose tag moves with a private change learns of it, and a 304 to the owner's tag gives him the owner's page.
// GVW-T8 s1 the owner's tag from a guest: 200 and the guest's own body; the guest's own tag: 304 with no body.
// GVW-T8 s2 a private change (ticket, agent, session, CI run) leaves board, activity, flow and CI of a guest as they were; an open one moves them.
// GVW-T8 s3 gzip on and off: the same text and tag. s4 the owner's answers and tags are the same after a guest has asked.
// GVW-T8 s5 the CI list, one run, its log and its download. s6 (K7) one guest answer on 275 tickets and 2,000 agents, in milliseconds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { putAgent } from './fixtures/pse/flow-rows.mjs';
import { HIDDEN_RUNS, MARKS, OPEN, VAULT, found, guestDesk } from './fixtures/guest-desk.mjs';

const TAGGED = ['/api/board', '/api/flow', '/api/flow?window=48h', '/api/flow/agents?state=all', '/api/flow/tasks', '/api/flow/usage', '/api/ci/runs', '/api/ci/runs/r-open'];
// Changed 1 Jan 2027 (the owner's answer to S1: "Open projects only: board, tickets, activity, reports"): a VIEW user no longer reads these; the refusal is checked. The guest of the public door without the sign-in still does.
const shut = (who, path) => who.startsWith('view user') && /^\/api\/(?:branches|ci|system|pipeline)(?:[/?]|$)/.test(path);
const refused = async (d, who, path) => { const r = await d.callers[who]('GET', path); assert.deepEqual([r.status, r.json?.error, r.headers.etag], [403, 'view_only', undefined], `${who} ${path}`); };
const said = (r) => `${r.status} ${r.headers.etag} ${r.text.slice(0, 120)}`;
const rigs = (name, fn) => { for (const [signIn, cache] of [[false, false], [false, true], [true, true]]) test(`GVW-T8 ${name}, sign-in ${signIn ? 'on' : 'off'}${cache ? ', kept Flow list' : ''}`, async (t) => fn(t, await guestDesk(t, { signIn, cache }))); };

rigs("s1 the owner's tag gives a guest his own body, never a 304", async (t, d) => {
  const wrong = [];
  for (const who of d.guests) for (const path of TAGGED) {
    if (shut(who, path)) { await refused(d, who, path); continue; }
    const g = await d.callers[who]('GET', path); assert.ok(g.headers.etag, `${who} ${path}: a tag`);
    for (const owner of d.owners) {
      const o = await d.callers[owner]('GET', path); assert.ok(o.headers.etag);
      const r = await d.callers[who]('GET', path, { headers: { 'if-none-match': o.headers.etag } }); if (r.status !== 200 || r.headers.etag === o.headers.etag || found(r.text).length) wrong.push(`${who} ${path} with the tag of ${owner}: ${said(r)} ${found(r.text).slice(0, 5)}`);
      if ((await d.callers[owner]('GET', path, { headers: { 'if-none-match': g.headers.etag } })).status !== 200) wrong.push(`${owner} ${path} with the tag of ${who}: 304`);
    }
    const again = await d.callers[who]('GET', path, { headers: { 'if-none-match': g.headers.etag } }); if (again.status !== 304 || again.text !== '') wrong.push(`${who} ${path} with his own tag: ${said(again)}`);
  }
  assert.equal(wrong.length, 0, wrong.join('\n'));
});

// What a guest's page can compare from one poll to the next. The two clocks of the Flow answer are not in its tag.
const WATCHED = ['/api/board', '/api/activity', '/api/flow', '/api/flow?window=48h', '/api/flow/agents?state=all', '/api/flow/tasks', '/api/ci/runs', '/api/tickets/T-0001', '/api/similar?q=lamp%20bright%20hall%20the%20for', '/api/system?peek=1', '/api/pipeline', '/api/reports'];
const still = async (d, who) => Object.fromEntries(await Promise.all(WATCHED.map(async (p) => { if (shut(who, p)) { await refused(d, who, p); return [p, 'refused']; } const r = await d.callers[who]('GET', p); assert.equal(r.status, 200, `${who} ${p}: ${said(r)}`); const j = structuredClone(r.json); if (p.startsWith('/api/flow') && !Array.isArray(j)) { delete j.at; delete j.collector; } if (p.startsWith('/api/system')) delete j.now; return [p, `${r.headers.etag ?? ''} ${JSON.stringify(j)}`]; })));
const moved = (a, b) => WATCHED.filter((p) => a[p] !== b[p]);
const PRIVATE = {
  'a private ticket is renamed': [(d) => d.store.update('T-0002', { name: 'zz another name' }, 'owner1'), '/api/board'],
  'a private ticket moves': [(d) => d.store.move('T-0002', 'review', 'agent1'), '/api/board'],
  'a private ticket is made': [(d) => d.store.createTicket({ version: 'zz-v', category: 'zz-c', feature: 'zz-f', name: 'bright lamp hall for the zz', repo: VAULT }, 'owner1'), '/api/board'],
  'a private ticket waits on the owner': [(d) => d.store.update('T-0003', { fields: { blocker: 'zz stop' } }, 'owner1'), '/api/flow'],
  'a private agent ends': [(d) => d.db.prepare("UPDATE flow_agent SET state = 'ended', last = last + 5000, tokens = '{\"input\":77}' WHERE id = 'zz-hid-vault'").run(), '/api/flow'],
  'a private agent starts': [(d) => putAgent(d.db, { id: 'zz-hid-new', session: 'zz-hid-new', ticket: 'T-0002', repo: VAULT, cwd: `${d.folder}/${VAULT}`, state: 'active', started: d.now, last: d.now, model: 'zz-model' }), '/api/flow/agents?state=all'],
  'a private agent starts on an open ticket': [(d) => putAgent(d.db, { id: 'zz-hid-new2', session: 'zz-hid-new2', ticket: 'T-0001', repo: VAULT, cwd: `${d.folder}/${VAULT}`, state: 'active', started: d.now, last: d.now }), '/api/board'],
  'a private session goes on': [(d) => d.session(VAULT, { id: MARKS['session-vault'], branch: 'feature/open-lamp', tokens: 8181899 }), '/api/activity'],
  'a private CI run ends': [(d) => { d.ci.runs.find((r) => r.id === 'r-vault').state = 'failed'; }, '/api/ci/runs'],
};
const OPEN_ONES = {
  'an open ticket is renamed': [(d) => d.store.update('T-0001', { name: 'Brighter lamp for the hall' }, 'owner1'), '/api/board'],
  'an open agent ends': [(d) => d.db.prepare("UPDATE flow_agent SET state = 'ended' WHERE id = 'zz-open-build'").run(), '/api/flow'],
  'an open session goes on': [(d) => d.session(OPEN, { id: 'zz-session-open', branch: 'feature/open-lamp', tokens: 2222 }), '/api/activity'],
  'an open CI run ends': [(d) => { d.ci.runs.find((r) => r.id === 'r-open').state = 'passed'; }, '/api/ci/runs'],
};
rigs('s2 a private change moves nothing that a guest gets, an open one does', async (t, d) => {
  const owner = d.others.includes('local owner') ? 'local owner' : 'admin, local door'; const wrong = [];
  for (const [list, open] of [[PRIVATE, false], [OPEN_ONES, true]]) for (const [what, [change, where]] of Object.entries(list)) {
    const before = Object.fromEntries(await Promise.all([owner, ...d.guests].map(async (who) => [who, await still(d, who)]))); change(d); await d.kept?.refresh();
    const seen = moved(before[owner], await still(d, owner)); if (!seen.includes(where)) wrong.push(`${what}: the owner's ${where} did not move (${seen}), so this case proves nothing`);
    for (const who of d.guests) { const got = moved(before[who], await still(d, who)); if (open ? !got.includes(where) && !shut(who, where) : got.length) wrong.push(`${what}: ${who} sees ${got.length ? got.join(', ') : 'nothing'} move`); }
  }
  assert.equal(wrong.length, 0, wrong.join('\n'));
});

rigs('s3 packed or not, a guest gets the same text and tag', async (t, d) => {
  for (const who of d.guests) for (const path of TAGGED) {
    const [a, b] = [await d.callers[who]('GET', path), await d.callers[who]('GET', path, { headers: { 'accept-encoding': 'gzip' } })]; const strip = (r) => { const j = structuredClone(r.json); if (path.startsWith('/api/flow') && !Array.isArray(j)) delete j.at; return JSON.stringify(j); };
    assert.equal(a.packed, false); if (path === '/api/board') assert.equal(b.packed, true, 'a long answer is packed'); assert.equal(strip(a), strip(b), `${who} ${path}`); assert.equal(a.headers.etag, b.headers.etag, `${who} ${path}`); assert.deepEqual(found(b.text), [], `${who} ${path}, packed`);
    if (path === '/api/board') assert.equal((await d.callers[who]('GET', path, { headers: { 'accept-encoding': 'gzip', 'if-none-match': a.headers.etag } })).status, 304);
  }
});

rigs("s4 a guest who asks in between changes nothing of the owner's answer", async (t, d) => {
  const owner = d.owners.at(-1);
  for (const path of TAGGED) { const one = await d.callers[owner]('GET', path); for (const who of d.guests) await d.callers[who]('GET', path); const two = await d.callers[owner]('GET', path);
    assert.equal(one.headers.etag, two.headers.etag, path); const strip = (r) => { const j = structuredClone(r.json); if (!Array.isArray(j)) delete j.at; return j; }; assert.deepEqual(strip(two), strip(one), path); }
});

rigs('s5 CI: runs of open projects only, no log, no number of the machine', async (t, d) => {
  for (const who of d.guests) {
    if (shut(who, '/api/ci/runs')) { for (const p of ['/api/ci/runs', '/api/ci/runs/r-open', '/api/ci/runs/r-open/log?job=a', `/api/ci/runs/${HIDDEN_RUNS[0]}`]) await refused(d, who, p); continue; }
    const get = (p) => d.callers[who]('GET', p); const list = (await get('/api/ci/runs')).json;
    assert.deepEqual(list.runs.map((r) => r.id).sort(), ['r-free', 'r-open'], who); assert.deepEqual([list.running, list.queued, list.logs], [1, 0, false], `${who}: the counts are of the runs he gets`);
    for (const k of ['load', 'threads', 'loadLimit', 'skipped', 'timings']) assert.equal(list[k] ?? null, null, `${who} ${k}`);
    assert.equal(list.runs.find((r) => r.id === 'r-open').note, 'after T-[hidden] in [path]'); assert.deepEqual((await get('/api/ci/runs?state=queued')).json.runs, []);
    const run = await get('/api/ci/runs/r-open'); assert.deepEqual([run.status, run.json.logs, run.json.note, run.json.repo], [200, false, 'after T-[hidden] in [path]', OPEN]); for (const k of ['command', 'cwd', 'host', 'pid']) assert.ok(!(k in run.json), k);
    for (const id of ['r-open', ...HIDDEN_RUNS, 'r-zz-nobody']) for (const tail of ['/log?job=a', '/log/download', '/log/download?job=a']) { const r = await get(`/api/ci/runs/${id}${tail}`); assert.deepEqual([r.status, r.json?.error], [403, 'local_only'], `${who} ${id}${tail}: ${said(r)}`); }
    for (const id of HIDDEN_RUNS) assert.deepEqual([(await get(`/api/ci/runs/${id}`)).status, (await get(`/api/ci/runs/${id}`)).json], [404, { error: 'not_found' }], `${who} ${id}`);
  }
  for (const who of d.owners) { const list = (await d.callers[who]('GET', '/api/ci/runs')).json; assert.equal(list.runs.length, 7, who); assert.deepEqual([list.running, list.queued, list.load, list.threads], [2, 4, [7.7, 7.7, 7.7], 24], who); const log = await d.callers[who]('GET', '/api/ci/runs/r-vault/log/download?job=a'); assert.equal(log.status, 200, who); assert.ok(log.text.includes(MARKS['ci-log']), who); }
});

test('GVW-T8 s6 (K7) the cost of one guest answer on 275 tickets and 2,000 agents', async (t) => {
  const d = await guestDesk(t, { cache: true }); const now = Date.now();
  for (let i = 9; i <= 275; i++) d.store.createTicket({ version: 'Version one', category: 'House', feature: 'Lamps', name: `Lamp ${i}`, repo: i % 2 ? OPEN : VAULT, ownerWords: `words of ${VAULT} ${i} and T-0002 `.repeat(8), prompt: 'Read /home/zz-maker/x and do it. '.repeat(40) }, 'owner1');
  d.db.exec('BEGIN'); for (let i = 0; i < 2000; i++) { const key = `T-${String(1 + (i % 275)).padStart(4, '0')}`; putAgent(d.db, { id: `zz-many-${i}`, session: `zz-many-${i - (i % 8)}`, parent: i % 8 ? `zz-many-${i - (i % 8)}` : null, kind: i % 8 ? 'helper' : 'lead', name: `build ${key}: W${i}`, ticket: key, repo: i % 2 ? OPEN : VAULT, cwd: null, state: i % 20 ? 'ended' : 'active', started: now - 60 * 60000, last: now - i * 1000, prompt: 'x'.repeat(2000), result: `${i} passed, 0 failed in /home/zz-maker/x`.repeat(5) }); } d.db.exec('COMMIT'); await d.kept.refresh();
  const time = async (who, path) => { const all = []; for (let i = 0; i < 7; i++) { const t0 = performance.now(); const r = await d.callers[who]('GET', path); all.push(performance.now() - t0); assert.equal(r.status, 200); if (who === 'public guest') assert.deepEqual(found(r.text), [], path); } return Math.round(all.sort((a, b) => a - b)[3] * 10) / 10; };
  for (const path of ['/api/board', '/api/flow', '/api/flow?window=48h', '/api/flow/agents?state=all', '/api/activity']) { const [o, g] = [await time('public owner', path), await time('public guest', path)]; t.diagnostic(`${path}: owner ${o} ms, guest ${g} ms, the door adds ${Math.round((g - o) * 10) / 10} ms (median of 7, over the wire)`); }
});
