// CHT-T11 [sev:high] Dev Desk T-0210: which session a row may open, and who may see it.
// Owner words (Q12 a): "the prompt goes to the session that owns the branch's ticket"; choice Q13 a: "a right panel"
// CHT-T11 s1 none, one, pick and ended; the pick is stored and written in the audit list.
// CHT-T11 s2 what ties a session to a row: the ticket, the worktree, the branch; nothing else does.
// CHT-T11 s3 a session file of a dead or reused process, of a session without tmux, or a broken one is not there.
// CHT-T11 s4 a denied folder wins over every tie, over a stored pick and over an owner, also through a link.
// CHT-T11 s5 a public non-owner: a private row is not there, and a session is his only inside a project marked not private.
// CHT-T11 s7 (12-22 lead) a session is tied through its helpers too: their ticket, or their folder in the worktree, 7 days back.
// CHT-T11 s8 (12-22 lead) running first, then the newest helper activity; an ended one is offered for reading, with no pane.
// CHT-T11 s9 (12-22 lead) "others", the rest of the running sessions, is for owners only; an owner's pick of one does not open it to a non-owner.
// CHT-T11 s10 (12-22 lead) a pick is stored for the ticket, else for the branch of that project.
// CHT-T11 s11 (brief 4.3, plan 10.1) two or more running sessions and no pick: a list to pick from, never a guess.
// CHT-T11 s6 the page gets six keys for each session; masking also on its name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { load } from './fixtures/chat/pane-sim.mjs';
import { ID, PRIVATE, lines, typed } from './fixtures/chat/rows.mjs';

const OWNER = { publicMode: false, isOwner: true, ownersOnly: true }; const GUEST = { publicMode: true, isOwner: false, ownersOnly: true }; const GUEST_ALL = { ...GUEST, ownersOnly: false };
const R = (n) => String(n).repeat(16);
async function finder(t, { deny = () => [] } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'cht-t11-'))); t.after(() => rmSync(top, { recursive: true, force: true })); for (const d of ['projects/p', 'sessions', 'open/src', 'wt/a/deep', 'wt/b', 'wt/ab', 'closed', 'life']) mkdirSync(join(top, d), { recursive: true });
  const db = new DatabaseSync(join(top, 'flow.sqlite')); db.exec('CREATE TABLE flow_agent (id TEXT PRIMARY KEY, session TEXT, parent TEXT, kind TEXT, name TEXT, description TEXT, ticket TEXT, model TEXT, state TEXT, blocked TEXT, doing TEXT, prompt TEXT, result TEXT, cwd TEXT, branch TEXT, files TEXT, tokens TEXT, by_model TEXT, context INTEGER, mem_kb INTEGER, peak_mem_kb INTEGER, started INTEGER, last INTEGER, seen_at INTEGER, repo TEXT, machine TEXT, prompt_full INTEGER)');
  const row = (id, branch, ticket = null) => ({ id, branch, ticket: ticket && { key: ticket } }); const repos = [{ name: 'open-one', private: false, rows: [row(R(1), 'work/a', 'T-0001'), row(R(2), 'work/b')] }, { name: 'closed-one', private: true, rows: [row(R(3), 'work/c', 'T-0003')] }]; const hidden = row(R(4), 'work/later', 'T-0004');
  const branches = { enabled: true, view: (w = {}) => ({ enabled: true, repos: repos.map((r) => (w.all && w.repo === r.name && r.name === 'open-one' ? { ...r, rows: [...r.rows, hidden] } : { ...r })) }), shotSource: (id) => ({ [R(1)]: { dir: join(top, 'wt/a') }, [R(2)]: { dir: join(top, 'wt/b') } }[id] ?? null) };
  const { openChatLog } = await load('src/chat-log.mjs'); const { openChatSessions } = await load('src/chat-sessions.mjs'); let at = 1_900_000_000_000; const log = openChatLog({ file: join(top, 'desk.sqlite'), now: () => at }); t.after(() => { log.close(); db.close(); });
  const starts = {}; const S = openChatSessions({ sessionsDir: join(top, 'sessions'), flowDb: db, branches, log, projects: [{ name: 'open-one', dir: join(top, 'open') }, { name: 'closed-one', dir: join(top, 'closed') }], denyFolders: deny(top), now: () => at, startOf: (pid) => starts[pid] ?? null });
  const put = (n, { cwd = 'life', status = 'idle', ticket = null, branch = null, repo = null, kind = 'lead', machine = null, statusAt = n, file = {}, start = `s${n}`, name = `sess${n}`, title = null } = {}) => { const pid = 100 + n; starts[pid] = start; writeFileSync(join(top, 'sessions', `${pid}.json`), JSON.stringify({ pid, sessionId: ID(n), cwd: join(top, cwd), procStart: `s${n}`, tmux: `${name}:@${n}.%${n}`, name, status, statusUpdatedAt: statusAt, version: '2.1.329', peerToken: 'PEER-TOKEN', messagingSocketPath: '/x/SOCK', bridgeSessionId: 'BRIDGE', ...file })); db.prepare('INSERT OR REPLACE INTO flow_agent (id, session, kind, ticket, branch, repo, cwd, machine, started, last, state, name) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(`a${n}`, ID(n), kind, ticket, branch, repo, join(top, cwd), machine, at - 5000, at - 1000, 'ended', title); chat(n, cwd); at += 3000; return n; };
  const chat = (n, cwd = 'open') => writeFileSync(join(top, 'projects/p', `${ID(n)}.jsonl`), lines(typed(`chat of ${n}`, { cwd: join(top, cwd), sessionId: ID(n) })));
  // a helper as Claude keeps it: <project>/<session>/subagents/agent-<id>.jsonl and its .meta.json; its last write is its activity
  const helper = (n, of, { ticket = null, cwd = 'open', last = 1000, words = null } = {}) => { const d = join(top, 'projects/p', ID(of), 'subagents'); mkdirSync(d, { recursive: true }); const f = join(d, `agent-a${n}.jsonl`); writeFileSync(f, lines(typed('made-up helper prompt', { isSidechain: true, cwd: join(top, cwd), sessionId: ID(of) }))); writeFileSync(f.replace('.jsonl', '.meta.json'), JSON.stringify({ agentType: 'general-purpose', description: words ?? (ticket ? `build ${ticket}: a part` : 'look at a part') })); utimesSync(f, new Date(at - last), new Date(at - last)); at += 31_000; };
  const end = (n) => { rmSync(join(top, 'sessions', `${100 + n}.json`)); at += 3000; };
  const names = (id, v = OWNER) => { const x = S.forRow(id, v); return x && [x.mode, ...x.sessions.map((s) => s.name)]; };
  const runs = (id, v = OWNER) => { const r = S.forRow(id, v); return r && r.sessions.filter((q) => q.state !== 'ended').map((q) => q.name); };
  return { runs, top, S, log, put, helper, end, names, db, later: (ms = 3000) => { at += ms; } };
}

test('CHT-T11 s1 none, one, pick, a stored pick, ended', async (t) => {
  const x = await finder(t); assert.deepEqual(x.names(R(1)), ['none']); x.put(1, { ticket: 'T-0001' }); assert.deepEqual(x.names(R(1)), ['one', 'sess1']); x.put(2, { ticket: 'T-0001' }); assert.deepEqual(x.names(R(1)).slice(1), ['sess2', 'sess1'], 'newest first');
  const refs = Object.fromEntries(x.S.forRow(R(1), OWNER).sessions.map((s) => [s.name, s.ref])); for (const r of Object.values(refs)) assert.match(r, /^[0-9a-f]{16}$/); const v = x.S.pick(R(1), refs.sess1, 'guest1', OWNER); assert.equal(v.mode, 'one'); assert.deepEqual(v.sessions.filter((s) => s.picked).map((s) => s.name), ['sess1']);
  x.put(5, { ticket: 'T-0001' }); assert.equal(x.names(R(1))[0], 'one', 'asked once: a new session does not change it'); assert.ok(x.log.audit(10).some((l) => l.action === 'chat_pick' && l.who === 'guest1')); x.end(1); const e = x.S.forRow(R(1), OWNER); assert.equal(e.mode, 'ended'); assert.equal(e.sessions.find((s) => s.picked).state, 'ended');
  assert.equal(x.S.forRow(R(9), OWNER), null, 'an unknown row'); for (const id of ['', '../x', R(1).slice(1), null, `${R(1)}0`]) assert.equal(x.S.forRow(id, OWNER), null); x.put(4, { ticket: 'T-0004' }); assert.deepEqual(x.names(R(4)), ['one', 'sess4'], 'a row behind "show all"');
});
test('CHT-T11 s2 what ties and what does not', async (t) => {
  const x = await finder(t); x.put(1, { cwd: 'wt/a/deep' }); assert.deepEqual(x.names(R(1)), ['one', 'sess1'], 'in the worktree'); x.end(1); x.put(2, { cwd: 'wt/ab' }); assert.deepEqual(x.runs(R(1)), [], 'a folder that only starts with the same letters'); x.put(3, { branch: 'work/a', repo: 'open-one' }); assert.deepEqual(x.runs(R(1)), ['sess3']); x.end(3);
  x.put(4, { branch: 'work/a', repo: 'closed-one' }); x.put(6, { ticket: 'T-0001', machine: 'mac' }); x.put(7, { ticket: 'T-00011' }); assert.deepEqual(x.runs(R(1)), [], 'another project, another machine, another ticket');
  x.put(8, { ticket: 'T-0003' }); const s = x.S.forRow(R(3), OWNER).sessions[0]; const person = { publicMode: false, isOwner: false, ownersOnly: true }; assert.equal(x.S.byRef(s.ref, person, R(1)), null, 'a session of another row'); assert.equal(x.S.pick(R(1), s.ref, 'guest1', person), null, 'cannot be picked for this one'); assert.equal(x.S.byRef(s.ref, OWNER, R(1))?.sessionId, ID(8), 'an owner may open it, as one of the others'); assert.equal(x.S.byRef('0'.repeat(16), OWNER, R(1)), null); assert.equal(x.S.byRef(s.ref, OWNER, R(3)).sessionId, ID(8));
});
test('CHT-T11 s3 only a live process with a tmux pane counts', async (t) => {
  for (const [name, o] of [['pid used again', { start: 'other' }], ['process gone', { start: null }], ['no start time', { file: { procStart: undefined } }], ['no tmux', { file: { tmux: undefined } }], ['a strange tmux', { file: { tmux: 'a;b:@1.%1' } }], ['a session id that is a path', { file: { sessionId: '../../x' } }], ['a pid that is not the file name', { file: { pid: 7 } }]]) { const x = await finder(t); x.put(1, { ticket: 'T-0001', ...o }); assert.deepEqual(x.runs(R(1)), [], name); }
  const x = await finder(t); writeFileSync(join(x.top, 'sessions', '7.json'), '{half'); x.put(1, { ticket: 'T-0001' }); assert.deepEqual(x.runs(R(1)), ['sess1']); for (const [n, status, more, want] of [[1, 'shell', {}, 'idle'], [1, 'busy', {}, 'busy'], [1, 'idle', { waitingFor: 'permission prompt' }, 'waiting'], [1, 'brand-new-word', {}, 'busy']]) { x.put(n, { ticket: 'T-0001', status, file: more }); assert.equal(x.S.forRow(R(1), OWNER).sessions[0].state, want, status); }
});
test('CHT-T11 s4 a denied folder wins', async (t) => {
  const x = await finder(t, { deny: (top) => [join(top, 'life')] }); x.put(1, { ticket: 'T-0001', cwd: 'life' }); assert.deepEqual(x.names(R(1)), ['none']); x.log.setPick('T-0001', ID(1), 'owner1'); assert.deepEqual(x.names(R(1)), ['none'], 'a pick does not open it'); x.end(1); assert.deepEqual(x.names(R(1)), ['none'], 'nor after it ended');
  const y = await finder(t, { deny: (top) => { symlinkSync(join(top, 'life'), join(top, 'link')); return [join(top, 'link')]; } }); y.put(1, { ticket: 'T-0001', cwd: 'life' }); assert.deepEqual(y.names(R(1)), ['none'], 'the setting names a link'); const z = await finder(t, { deny: (top) => { symlinkSync(join(top, 'life'), join(top, 'link')); return [join(top, 'life')]; } }); z.put(1, { ticket: 'T-0001', cwd: 'link' }); assert.deepEqual(z.names(R(1)), ['none'], 'the session sits behind a link');
});
test('CHT-T11 s5 a public non-owner', async (t) => {
  const x = await finder(t); x.put(1, { ticket: 'T-0001', cwd: 'life' }); x.put(2, { ticket: 'T-0001', cwd: 'open/src' }); x.put(3, { ticket: 'T-0001', cwd: 'closed' }); x.put(5, { ticket: 'T-0003', cwd: 'open' }); x.put(6, { ticket: 'T-0001', cwd: 'wt/a' });
  assert.deepEqual(x.names(R(1), OWNER).slice(1).sort(), ['sess1', 'sess2', 'sess3', 'sess6']); assert.deepEqual(x.names(R(1), GUEST).slice(1).sort(), ['sess2', 'sess6'], 'only inside a project marked not private'); assert.deepEqual(x.names(R(1), GUEST_ALL).slice(1).sort(), ['sess2', 'sess6'], 'also when private rows are open to everyone'); assert.equal(x.S.forRow(R(3), GUEST), null, 'the private row is not there');
  const ref = x.S.forRow(R(1), OWNER).sessions.find((s) => s.name === 'sess3').ref; assert.equal(x.S.byRef(ref, GUEST, R(1)), null, 'nor by its ref'); assert.equal(x.S.pick(R(1), ref, 'guest1', GUEST), null); x.S.pick(R(1), ref, 'owner1', OWNER); assert.ok(!JSON.stringify(x.S.forRow(R(1), GUEST)).includes('sess3'), 'an owner\'s pick does not open it to him'); assert.equal(x.S.byRef(ref, GUEST, R(1)), null);
});
test('CHT-T11 s6 what the page gets', async (t) => {
  const x = await finder(t); x.put(1, { ticket: 'T-0001', title: `made up ${PRIVATE.token} ${PRIVATE.home}` }); const v = x.S.forRow(R(1), OWNER); for (const k of Object.keys(v)) assert.ok(['mode', 'others', 'row', 'sessions'].includes(k), k); assert.deepEqual(v.row, { id: R(1), repo: 'open-one', branch: 'work/a', ticket: 'T-0001' }); for (const k of Object.keys(v.sessions[0])) assert.ok(['at', 'name', 'picked', 'ref', 'state', 'tied', 'ticket', 'title'].includes(k), `an unexpected key: ${k}`); const s = JSON.stringify(v); assert.doesNotMatch(s, /PEER-TOKEN|SOCK|BRIDGE|Abcd1234|secret-place|%1|@1/); assert.ok(!s.includes(ID(1)) && !s.includes(x.top));
});

const DAYS = 86_400_000; const others = (x, id, v = OWNER) => (x.S.forRow(id, v)?.others ?? []).map((s) => s.name);
test('CHT-T11 s7 tied through helpers', async (t) => {
  for (const [name, h] of [['ticket', { ticket: 'T-0001' }], ['in the worktree', { cwd: 'wt/a/deep' }]]) { const x = await finder(t); x.put(1); assert.deepEqual(x.names(R(1)), ['none'], 'not yet'); x.helper(1, 1, h); assert.deepEqual(x.names(R(1)), ['one', 'sess1'], name); const y = await finder(t); y.put(1); y.helper(1, 1, { ...h, last: 6.9 * DAYS }); assert.deepEqual(y.names(R(1)), ['one', 'sess1'], `${name}, 6.9 days ago`); const z = await finder(t); z.put(1); z.helper(1, 1, { ...h, last: 7.1 * DAYS }); assert.deepEqual(z.names(R(1)), ['none'], `${name}, 7.1 days ago`); }
  const x = await finder(t); x.put(1); x.helper(2, 1, { ticket: 'T-00011' }); x.helper(3, 1, { cwd: 'wt/ab' }); assert.deepEqual(x.names(R(1)), ['none'], 'another ticket, a folder with the same first letters'); const d = await finder(t, { deny: (top) => [join(top, 'life')] }); d.put(1); d.helper(1, 1, { cwd: 'wt/a' }); assert.deepEqual(d.names(R(1)), ['none'], 'a denied session is not opened by a helper elsewhere'); const g = await finder(t); g.put(1); g.helper(1, 1, { ticket: 'T-0001', cwd: 'life' }); assert.equal(g.names(R(1), GUEST).includes('sess1'), false, 'nor for a public non-owner outside his projects');
});
test('CHT-T11 s8 order, and ended ones', async (t) => {
  const x = await finder(t); x.put(1, { ticket: 'T-0001', cwd: 'open' }); x.put(2, { ticket: 'T-0001', cwd: 'open' }); x.put(3, { ticket: 'T-0001', cwd: 'open' }); x.helper(1, 1, { ticket: 'T-0001', last: 10 }); x.helper(2, 2, { ticket: 'T-0001', last: 5 * 3600_000 }); x.helper(3, 3, { ticket: 'T-0001', last: 3600_000 }); assert.deepEqual(x.names(R(1)).slice(1), ['sess1', 'sess3', 'sess2'], 'newest helper activity first'); x.end(1); const v = x.S.forRow(R(1), OWNER); assert.deepEqual(v.sessions.map((s) => s.state), ['idle', 'idle', 'ended'], 'running first, then the ended one, though its helper was the newest');
  const e = v.sessions[2]; const s = x.S.byRef(e.ref, OWNER, R(1)); assert.deepEqual([s.sessionId, s.state, s.pane ?? null], [ID(1), 'ended', null], 'to read, with no pane to type into'); x.end(2); x.end(3); assert.ok(x.S.forRow(R(1), OWNER).sessions.every((q) => q.state === 'ended')); assert.ok(x.S.forRow(R(1), OWNER).sessions.length >= 1);
});
test('CHT-T11 s9 the other running sessions', async (t) => {
  const x = await finder(t, { deny: (top) => [join(top, 'closed')] }); x.put(1, { ticket: 'T-0001', cwd: 'open' }); x.put(2, { cwd: 'open/src' }); x.put(3, { cwd: 'closed' }); x.put(4, { cwd: 'open' }); x.end(4); assert.deepEqual(others(x, R(1)), ['sess2'], 'running, not tied, not denied'); for (const v of [GUEST, GUEST_ALL, { ...GUEST, publicMode: false }]) { assert.deepEqual(others(x, R(1), v), []); assert.ok(!JSON.stringify(x.S.forRow(R(1), v)).includes('sess2')); }
  const ref = refOf(x, 'sess2'); for (const v of [GUEST, GUEST_ALL, { ...GUEST, publicMode: false }]) { assert.equal(x.S.byRef(ref, v, R(1)), null, 'not by its ref'); assert.equal(x.S.pick(R(1), ref, 'guest1', v), null, 'not by a pick'); } assert.equal(x.S.pick(R(1), ref, 'owner1', OWNER).mode, 'one'); assert.equal(x.S.byRef(ref, OWNER, R(1)).sessionId, ID(2)); for (const v of [GUEST, { ...GUEST, publicMode: false }]) assert.equal(x.S.byRef(ref, v, R(1)), null, 'an owner\'s pick does not open it to a non-owner');
});
const refOf = (x, name) => (x.S.forRow(R(1), OWNER).others ?? []).find((s) => s.name === name)?.ref;
test('CHT-T11 s11 two running and no pick', async (t) => {
  const x = await finder(t); x.put(1, { ticket: 'T-0001' }); x.put(2, { ticket: 'T-0001' }); assert.equal(x.names(R(1))[0], 'pick', 'the desk does not choose for the person'); x.put(3, { ticket: 'T-0003' }); assert.equal(x.names(R(3))[0], 'one');
});
test('CHT-T11 s10 where a pick is kept', async (t) => {
  const x = await finder(t); x.put(1, { cwd: 'wt/b' }); x.put(2, { cwd: 'wt/b' }); const ref = x.S.forRow(R(2), OWNER).sessions.find((s) => s.name === 'sess1').ref; x.S.pick(R(2), ref, 'owner1', OWNER); assert.equal(x.names(R(2))[0], 'one', 'a branch with no ticket'); assert.deepEqual(x.names(R(3)), ['none'], 'and no other branch'); x.put(3, { ticket: 'T-0001' }); x.put(4, { ticket: 'T-0001' }); x.S.pick(R(1), x.S.forRow(R(1), OWNER).sessions[0].ref, 'owner1', OWNER); assert.equal(x.log.pickOf('T-0001') !== null, true, 'by its ticket');
});
