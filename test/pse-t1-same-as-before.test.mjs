// PSE-T1 [sev:critical] Dev Desk T-0237: the collector that keeps unchanged records gives what the old one gave, value by value.
// Owner words: none (a session finding: the desk paused 0.3 to 0.9 s every 30 s). Lead's rule: a stale value is worse than a pause.
// Each check runs one round of the frozen collector (c1e6cff, nothing kept) and one of the new (one instance for the whole
// test) on the same files, same `now`, own databases, and compares collect(), all columns of flow_agent, flow_task and
// flow_snapshot, listAgents, listTasks, buildFlow, the bare parse() and the Mac reporter's snapshot().
// §1 chat files · §2 a file put back with the old time · §3 meta files · §4 leads and helpers · §5 limits and since
// §6 tickets · §7 a flow switch · §8 branch and processes · §9 the clock · §10 restart · §11 other machines · §12 masking
// §13 what is handed out · §14 pages of the list · §15 a long random walk
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renameSync } from 'node:fs';
import { join } from 'node:path';
import { world, same, oldCollector, dump, rowsOf, user, said, failed, title, ticket, macAgent, macFile, SECRETS, NOW, S, MIN, HOUR, L1, L2, L3, P1, P2, P3, H1, H2, H3, H4, H5 } from './helpers/pse-fixture.mjs';

const T = NOW - HOUR;
const warm = async (t, o) => { const w = await world(t, o); await w.check('first'); w.now += 30 * S; await w.check('quiet'); w.now += 30 * S; return w; }; // from here everything that can be kept is kept

test('PSE-T1 §1 a chat file grows, shrinks, gets a new time, goes and comes back', async (t) => {
  const w = await warm(t); assert.equal(rowsOf(w.dbs[1], 'flow_agent').length, 9, 'the tree is really read: 7 here, 2 on the Mac; a helper whose lead has no file is not looked for'); assert.equal(rowsOf(w.dbs[1], 'flow_task').length, 1);
  w.add(P1, [said('m9', T, { text: 'a new word', input: 77, tool: ['Edit', { file_path: 'zz/new.txt' }] })], w.now - S); await w.check('grew');
  assert.match(w.row(L1).doing, /new\.txt/); w.now += 30 * S;
  w.add(P1, [said('m9', T, { text: 'same reply again', input: 90 })], w.now - S); await w.check('grew with the same reply id'); w.now += 30 * S;
  w.write(P1, w.lines(P1).slice(0, 2), w.now - S); await w.check('shrank'); w.now += 30 * S;
  w.touch(P1, w.now - 10 * MIN); await w.check('same bytes, new time: ended'); w.now += 30 * S;
  w.touch(P1, w.now - S); await w.check('same bytes, new time: active'); w.now += 30 * S;
  w.write(P1, w.lines(P1).map((l) => l.replace('do the first job', 'do the other job')), w.now - S); await w.check('same size, new time'); assert.match(w.row(L1).prompt, /other/); w.now += 30 * S;
  w.gone(H1); await w.check('vanished'); w.now += 30 * S; await w.check('still gone'); w.now += 30 * S;
  w.write(H1, [user('build T-0102 of it', T), said('hx', T, { text: 'another life' })], w.now - S); await w.check('came back, other text'); assert.match(w.row('h1').prompt, /T-0102/); w.now += 30 * S;
  w.add(P2, [said('m10', T, { text: 'fine again' })], w.now - S); await w.check('no error any more'); assert.equal(w.row(L2).blocked, null); w.now += 30 * S;
  w.add(P2, [failed(T, 'broke again')], w.now - S); await w.check('an error'); assert.equal(w.row(L2).blocked, 'broke again'); w.now += 30 * S;
  w.write(P3, '', w.now - S); await w.check('empty file'); w.now += 30 * S;
  w.gone(`-work-alpha`); await w.check('a whole folder gone'); w.now += 30 * S;
  w.write('-work-new/55555555-zzzz-4bbb-8ccc-000000000005.jsonl', ['not json', user('a new one', T), '{"half":'], w.now - S); await w.check('a new project');
});

test('PSE-T1 §1b a chat file moved away and back, and two files that change places', async (t) => {
  const w = await warm(t);
  w.move(H1, 'aside.txt'); await w.check('moved away'); w.now += 30 * S; w.move('aside.txt', H1); await w.check('moved back'); w.now += 30 * S;
  renameSync(w.path(H1), w.path('x.txt')); renameSync(w.path(H4), w.path(H1)); renameSync(w.path('x.txt'), w.path(H4)); await w.check('changed places'); assert.match(w.row('h1').prompt, /small thing/);
});

for (const how of ['write', 'swap']) test(`PSE-T1 §2 same size, old time put back, new text (${how})`, async (t) => {
  const w = await warm(t);
  w.sneak(w.path(P1), 'do the first job', 'do the FIRST job', { how }); await w.check('a lead'); assert.match(w.row(L1).prompt, /FIRST/); w.now += 30 * S;
  w.sneak(w.path(H1), 'half way', 'all done', { how }); await w.check('a helper'); assert.equal(w.row('h1').result, 'all done'); w.now += 30 * S;
  w.sneak(w.path(H1.replace('.jsonl', '.meta.json')), 'build T-0101: one', 'build T-0102: two', { how }); await w.check('a meta'); assert.match(w.row('h1').description, /two/); w.now += 30 * S;
  w.sneak(w.path(H2.replace('.jsonl', '.meta.json')), '"finished":true', '"finished":0   ', { how }); await w.check('a meta, no longer finished'); w.now += 30 * S;
  w.sneak(w.path(P3), '"input_tokens":10', '"input_tokens":99', { how }); await w.check('only a token figure'); w.now += 30 * S;
  w.sneakInbox('mac.json', 'the whole prompt of m-a', 'the WHOLE prompt of m-a'); await w.check('a machine file'); assert.match(w.row('mac-m-a').prompt, /WHOLE/);
});

test('PSE-T1 §3 meta files: finished, gone, broken, new, renamed; the chat file never changes', async (t) => {
  const w = await warm(t); const next = async (label) => { await w.check(label); w.now += 30 * S; };
  w.meta(H1, { name: 'build one', description: 'build T-0101: one', finished: true }, w.now); await next('finished, chat file quiet'); 
  w.now += 2 * MIN; await next('finished and ended: a done task'); assert.ok(rowsOf(w.dbs[1], 'flow_task').some((r) => r.id === 'h1'));
  w.meta(H1, { name: 'build one', description: 'build T-0101: one' }, w.now); await next('not finished after all');
  w.gone(H1.replace('.jsonl', '.meta.json')); await next('meta gone'); assert.equal(w.row('h1').name, 'h1');
  w.meta(H1, '{"name":"half', w.now); await next('meta broken'); w.meta(H1, '"text"', w.now); await next('meta no object');
  w.meta(H1, { name: 'back', parentAgentId: 'h3' }, w.now); await next('meta back, other parent'); assert.equal(w.row('h1').parent, 'h3');
  w.meta(H1, { name: 'back', parentAgentId: 7 }, w.now); await next('parent no text'); assert.equal(w.row('h1').parent, L1);
  w.meta(H5, { name: 'orphan', description: 'new words' }, w.now); await next('meta of a helper without a lead file');
});

test('PSE-T1 §4 the lead changes and its helper file does not', async (t) => {
  const w = await warm(t); const gamma = w.folder('gamma'); const next = async (label) => { await w.check(label); w.now += 30 * S; };
  assert.equal(w.row('h2').cwd, w.alpha, 'a helper without a folder takes the lead\'s');
  w.add(P1, [user('go on', T, { cwd: gamma, branch: 'feature/zz-one' })], w.now - S); await next('new folder of the lead'); assert.equal(w.row('h2').cwd, gamma);
  w.add(P1, [title('lead with T-0102')], w.now - S); await next('new title of the lead'); assert.equal(w.row('h2').ticket, 'T-0102');
  w.repos = [w.alpha]; await next('repos: the old folder only'); w.repos = [gamma]; await next('repos: the new folder only'); assert.ok(w.row('h2'));
  w.add(P1, [user('back', T, { cwd: w.alpha })], w.now - S); await next('the lead left the repos: the helper is not seen, its old row stays'); assert.deepEqual([w.row('h2').cwd, w.row('h2').seen_at], [gamma, w.now - 60 * S]);
  w.repos = null; await next('repos off');
  w.gone(P1); await next('lead file gone, its helpers are not looked for'); w.write(P1, [title('lead alpha'), user('new life', T, { cwd: w.beta })], w.now - S); await next('lead file back');
  w.write(`-work-gone/44444444-zzzz-4bbb-8ccc-000000000004.jsonl`, [user('late lead', T, { cwd: gamma })], w.now - S); await next('the orphan gets a lead'); assert.equal(w.row('h5').name, 'orphan');
});

test('PSE-T1 §5 two sets of limits in turn, since, and a file that crosses the limit', async (t) => {
  const w = await world(t); const long = 'q'.repeat(3000);
  const big = [title('big one'), user('head prompt', T), ...Array.from({ length: 12 }, (_, i) => said(`b${i}`, T + i * S, { text: `${i} ${long}`, input: 100 + i })), user('tail', T + MIN), said('last', T + MIN, { text: 'tail words' })];
  w.write(P3, big, w.now - S); await w.check('first');
  const small = { maxFileBytes: 10_000, edgeBytes: 4_000 }, other = { maxFileBytes: 10_000, edgeBytes: 9_000 };
  const partly = await w.checkParse('small', small); assert.equal(partly.warnings.length, 1); const whole = await w.checkParse('whole');
  const sum = (r) => r.agents.find((a) => a.id === L3).tokens.input; assert.ok(sum(partly) < sum(whole), 'the limit really cuts');
  for (const [label, o] of [['small again', small], ['other edges', other], ['small', small], ['whole', {}], ['small, second time', small], ['same limits, second time', small], ['whole again', {}]]) await w.checkParse(label, o);
  w.write(P3, big.slice(0, 3), w.now); await w.checkParse('now under the limit', small); w.write(P3, big, w.now); await w.checkParse('over it again', small); await w.checkParse('whole', {});
  const since = { since: w.now - 10 * MIN }; const day = await w.checkParse('since', since); assert.ok(day.agents.length < 9);
  await w.checkParse('since again', since); await w.checkParse('all again', {}); w.touch(H2, w.now); await w.checkParse('an old file comes back into since', since); await w.checkParse('since moved', { since: w.now - HOUR });
  await w.checkParse('activeMs', { activeMs: 1 }); await w.checkParse('activeMs, long', { activeMs: 9 * HOUR }); await w.check('a round after all of it');
});

test('PSE-T1 §5b two trees in one process do not mix', async (t) => {
  const a = await warm(t), b = await world(t); b.nu = a.nu;
  b.write(P1, [user('the other tree', T)], b.now - S); await b.checkParse('tree b'); await a.checkParse('tree a'); await b.checkParse('tree b again'); await a.check('tree a, a round');
});

test('PSE-T1 §6 tickets: renamed, other agent, other branch, moved, gone, back; no file changes', async (t) => {
  const w = await warm(t); const base = w.tickets; const next = async (label) => { await w.check(label); w.now += 30 * S; };
  assert.equal(w.row('h4').ticket, 'T-0103'); assert.equal(w.row('h1').ticket, 'T-0101'); assert.equal(w.row(L1).ticket, 'T-0102');
  const put = (key, more) => base.map((x) => (x.key === key ? { ...x, ...more } : x));
  w.tickets = put('T-0103', { key: 'T-0203' }); await next('renamed: found by agent'); assert.equal(w.row('h4').ticket, 'T-0203');
  w.tickets = put('T-0101', { key: 'T-0201' }); await next('renamed: found by key in a name'); w.tickets = base; await next('names back');
  w.tickets = put('T-0102', { key: 'T-0202' }); await next('renamed: found by branch'); assert.equal(w.row(L1).ticket, 'T-0202');
  w.tickets = put('T-0103', { agent: 'nobody' }); await next('other agent'); w.tickets = put('T-0103', { agent: 'build one' }); await next('agent of another ticket');
  w.tickets = put('T-0102', { branch: 'feature/zz-two' }); await next('other branch'); w.tickets = put('T-0104', { branch: 'feature/zz-one' }); await next('two tickets on one branch'); assert.equal(w.row(L1).ticket, 'T-0102');
  w.tickets = [...put('T-0104', { branch: 'feature/zz-one' })].reverse(); await next('the same two, other order'); assert.equal(w.row(L1).ticket, 'T-0104');
  w.tickets = put('T-0104', { agent: 'lead alpha' }); await next('agent match after a branch match'); assert.equal(w.row(L1).ticket, 'T-0102', 'the first in the list wins, by branch or by agent');
  w.tickets = [...put('T-0104', { agent: 'lead alpha' })].reverse(); await next('agent match before a branch match'); assert.equal(w.row(L1).ticket, 'T-0104');
  w.tickets = base.slice(1); await next('one ticket gone'); w.tickets = []; await next('no tickets: any key counts'); w.tickets = [...base, ticket('T-0999')]; await next('one more');
  w.tickets = [...base, ticket('T-0103', { agent: 'build one', branch: 'feature/zz-one' })]; await next('one key twice'); w.tickets = put('T-0101', { key: 't-0101' }); await next('a key in small letters');
  w.tickets = put('T-0102', { status: 'done', name: 'x' }); await next('only status and name'); w.tickets = [ticket('T-0777', { agent: '' }), ...base]; await next('an empty agent');
  // A stored ticket stays when nothing is found, so each of these must lead to ANOTHER ticket to show.
  w.tickets = [...base].reverse(); await next('turned round'); assert.equal(w.row(L1).ticket, 'T-0102'); w.tickets = w.tickets.map((x) => (x.key === 'T-0104' ? { ...x, branch: 'feature/zz-one' } : x)); await next('only a branch, no order, no agent'); assert.equal(w.row(L1).ticket, 'T-0104');
  assert.equal(w.row('h4').ticket, 'T-0103'); w.write(H4, w.lines(H4).map((l) => l.replace('small thing', 'small T-0101')), w.now); await next('only the prompt names another ticket'); assert.equal(w.row('h4').ticket, 'T-0101');
});

test('PSE-T1 §6b an ended child that did not change follows its parent\'s ticket', async (t) => {
  const w = await warm(t); const lone = H4.replace('agent-h4', 'agent-kid'); w.write(lone, [user('no key here', T), said('k', T)], w.now - 3 * HOUR); w.meta(lone, { name: 'kid', parentAgentId: 'h4' });
  const all = w.tickets; w.tickets = all.filter((x) => x.key !== 'T-0103'); for (const d of w.dbs) d.exec("UPDATE flow_agent SET ticket = NULL WHERE id IN ('h4', 'kid')"); await w.check('a child of a parent without a ticket'); assert.equal(w.row('kid').ticket, null); w.now += 30 * S;
  w.tickets = all; await w.check('the parent gets one'); assert.equal(w.row('kid').ticket, 'T-0103'); w.now += 30 * S;
  w.tickets = all.map((x) => (x.key === 'T-0103' ? { ...x, key: 'T-0105' } : x)); await w.check('the parent\'s ticket is another'); assert.equal(w.row('h4').ticket, 'T-0105'); w.now += 30 * S;
  w.meta(H4, { name: 'T-0101 now' }, w.now); await w.check('the parent has another name'); assert.equal(w.row('h4').ticket, 'T-0101'); w.now += 30 * S;
  w.gone(H4); await w.check('the parent is gone');
});

test('PSE-T1 §6c a ticket on a shared branch: kept until its agent holds it', async (t) => {
  const w = await warm(t); const next = async (label) => { await w.check(label); w.now += 30 * S; }; const set = (more) => { w.tickets = w.tickets.map((x) => (x.key === 'T-0104' ? { ...x, ...more } : x)); };
  assert.equal(w.row(L3).ticket, 'T-0104', 'by its name'); set({ agent: 'late holder' }); await next('handed to an agent that is not there yet'); assert.equal(w.row(L3).ticket, 'T-0104');
  w.add(P2, [title('late holder')], w.now - S); await next('that agent comes'); assert.equal(w.row(L2).ticket, 'T-0104'); assert.equal(w.row(L3).ticket, null, 'held now: the old link goes, though its own file did not change');
  set({ agent: 'third' }); await next('handed back'); assert.equal(w.row(L3).ticket, 'T-0104'); set({ branch: null, agent: 'nobody' }); await next('no branch any more');
});

test('PSE-T1 §7 a flow switch changes the graph and nothing that is stored', async (t) => {
  const w = await warm(t); w.write(H1, [user('build T-0101 of it', w.now - 20 * MIN), said('f', w.now - 10 * MIN, { model: 'claude-sonnet-zz' })], w.now - S); w.meta(H1, { name: 'build', description: 'build T-0101: one' }, w.now); await w.check('a chain agent');
  const graph = () => JSON.stringify(w.nu.buildFlow(w.dbs[1], { config: w.config, now: w.now, tickets: w.tickets, chainFlow: { flowAt: () => w.chainFlow.word } }).nodes);
  const before = graph(); w.now += 30 * S; w.chainFlow = { word: 'medium', log: [{ at: 0, flow: 'medium' }] }; await w.check('switched to medium'); assert.notEqual(graph(), before, 'the switch shows in the graph');
  w.now += 30 * S; w.chainFlow = { word: 'advanced', log: [{ at: 0, flow: 'medium' }, { at: w.now, flow: 'advanced' }] }; await w.check('switched back, the old stretch stays medium');
});

test('PSE-T1 §8 the live branch and the processes change, no file does', async (t) => {
  const w = await warm(t); const next = async (label) => { await w.check(label); w.now += 5 * S; };
  w.branches = { [w.alpha]: 'feature/T-0103-live' }; await next('a live branch with a key'); assert.equal(w.row(L1).ticket, 'T-0103'); assert.equal(w.row(L1).branch, 'feature/T-0103-live');
  w.branches = { [w.alpha]: 'HEAD' }; await next('no branch: the file\'s own counts again'); assert.equal(w.row(L1).branch, 'feature/zz-one'); w.branches = { [w.alpha]: new Error('zz') }; await next('git fails');
  w.branches = { [w.alpha]: 'feature/zz-one', [w.beta]: 'feature/T-0101-b' }; await next('two folders');
  w.now += 5 * MIN; await next('ended: the ticket of the live branch stays');
  w.touch(P1, w.now); w.touch(P2, w.now); w.pid(100, { comm: 'claude', kb: 900, argv: ['claude', '--resume', L1] }); await next('less memory, the peak stays'); assert.deepEqual([w.row(L1).mem_kb, w.row(L1).peak_mem_kb], [1600, 5700]);
  assert.equal(w.row(L2).mem_kb, 3000, 'found by folder'); w.pid(102, { ppid: 101, kb: 40 }); w.pid(103, { ppid: 102, comm: 'claude', kb: 9999, argv: ['claude'], cwd: w.beta }); await next('a child of a child, and a nested one');
  w.kill(200); await next('a process gone'); w.kill(100); await next('the top gone'); for (let i = 1000; i < 1300; i++) w.pid(i, { ppid: i === 1000 ? 1 : i - 1, kb: 1, ...(i === 1000 ? { comm: 'claude', argv: ['claude', L1] } : {}) });
  await next('300 processes under one'); assert.equal(w.row(L1).mem_kb, 300, 'none of them is left out');
});

test('PSE-T1 §9 only the clock moves: +91 s, +31 min, twice the same, back', async (t) => {
  const w = await warm(t); const state = () => w.row(L1).state; assert.equal(state(), 'active');
  w.now = NOW + 91 * S; await w.check('+91 s'); assert.equal(state(), 'ended'); assert.equal(w.row('mac-m-a').state, 'active'); await w.check('the same now again');
  w.now = NOW + 4 * MIN; await w.check('+4 min'); assert.equal(w.row('mac-m-a').state, 'ended', 'the machine file is old by the clock alone');
  w.now = NOW + 31 * MIN; await w.check('+31 min'); assert.ok(rowsOf(w.dbs[1], 'flow_task').some((r) => r.id === 'h1'), 'quiet for 30 min = a done task');
  w.now = NOW; await w.check('the clock goes back'); assert.equal(state(), 'active'); w.now = NOW - 10 * MIN; await w.check('and before the files'); w.now = NOW + HOUR; await w.check('and on');
});

test('PSE-T1 §10 a restart on a filled database', async (t) => {
  const w = await warm(t, { onDisk: true }); const tasks = rowsOf(w.dbs[1], 'flow_task').length; assert.ok(tasks);
  w.gone(P1); w.gone(H1); w.kill(100); w.pid(200, { comm: 'claude', kb: 10, argv: ['claude'], cwd: w.beta }); w.tickets = w.tickets.map((x) => (x.key === 'T-0104' ? { ...x, agent: 'nobody' } : x));
  await w.restart(); await w.check('first round after it'); assert.equal(w.row(L1).state, 'ended'); assert.equal(w.row(L2).peak_mem_kb, 3000); assert.equal(rowsOf(w.dbs[1], 'flow_task').length, tasks); w.now += 30 * S; await w.check('second round');
  w.touch(P2, w.now); await w.restart(); w.now += 30 * S; await w.check('again');
  for (const d of w.dbs) d.exec("DELETE FROM flow_agent WHERE id = 'h4'"); w.now += 30 * S; await w.check('a row lost behind its back is written again'); assert.ok(w.row('h4'));
  for (const d of w.dbs) d.exec("UPDATE flow_agent SET doing = 'zz wrong', ticket = 'T-0101' WHERE id = 'h4'"); w.now += 30 * S; await w.check('a row changed behind its back is right again'); assert.deepEqual([w.row('h4').doing, w.row('h4').ticket], ['working', 'T-0103']);
});

test('PSE-T1 §11 other machines: one prompt changes while the rest stays, asks, batches, 450 agents', async (t) => {
  const w = await warm(t); const next = async (label) => { await w.check(label); w.now += 5 * S; }; const send = (list, m = 'mac') => w.inbox(`${m}.json`, macFile(list, m), w.now);
  const list = Array.from({ length: 450 }, (_, i) => macAgent(`q${i}`, { title: i % 50 ? `job ${i}` : `T-0101 job ${i}`, prompt: `prompt ${i} ${'w'.repeat(300)}` }));
  send(list); await next('450 agents'); send(list); await next('sent again, the same'); assert.equal(rowsOf(w.dbs[1], 'flow_agent').filter((r) => r.machine === 'mac').length, 452);
  list[7] = { ...list[7], prompt: `PROMPT 7 ${'w'.repeat(300)}` }; send(list); await next('one prompt is new'); assert.match(w.row('mac-q7').prompt, /^PROMPT 7/); assert.match(w.row('mac-q8').prompt, /^prompt 8/);
  list[7] = { ...list[7], prompt: `Prompt 7 ${'w'.repeat(300)}` }; w.inbox('mac.json', macFile(list), w.now - 5 * S); await next('the same length, the time of the last file'); assert.match(w.row('mac-q7').prompt, /^Prompt 7/);
  [list[10].prompt, list[11].prompt] = [list[11].prompt, list[10].prompt]; send(list); await next('two prompts change places'); assert.match(w.row('mac-q10').prompt, /^prompt 11 /);
  for (const [k, v] of [['title', 'other title'], ['title', null], ['state', 'ended'], ['project', 'eta'], ['project', 5], ['model', 'claude-sonnet-zz'], ['last', w.now], ['started', null], ['parent', 'q50'], ['kind', 'helper']]) { list[12] = { ...list[12], [k]: v }; send(list); await next(`same prompt, new ${k}`); }
  assert.equal(w.row('mac-q12').ticket, 'T-0101', 'by its parent');
  list[13] = macAgent('q13', { prompt: undefined }); send(list); await next('ask only after a whole prompt'); assert.match(w.row('mac-q13').prompt, /^prompt 13/); list[13] = macAgent('q13', { prompt: null, ask: 'x' }); send(list); await next('prompt null');
  list[13] = macAgent('q13', { prompt: 'short' }); send(list); await next('a whole short prompt again'); assert.equal(w.row('mac-q13').prompt, 'short'); list[13] = macAgent('q13', { prompt: '' }); send(list); await next('a whole empty prompt');
  const out = list.splice(20, 1)[0]; send(list); await next('one agent left out'); list.push({ ...out, prompt: 'back with new words' }); send(list); await next('it comes back with a new prompt'); assert.match(w.row('mac-q20').prompt, /^back/);
  send([macAgent('q8', { prompt: 'of the other machine' })], 'lap'); await next('the same id on another machine'); assert.match(w.row('mac-q8').prompt, /^prompt 8/); assert.match(w.row('lap-q8').prompt, /^of the other/);
  w.inbox('mac.bf-77-1.json', macFile([macAgent('q9', { prompt: 'an older prompt' }), macAgent('old1', { prompt: 'backfilled' })])); await next('a batch with an id of the machine file'); assert.equal(w.row('mac-old1').prompt, 'backfilled'); assert.match(w.row('mac-q9').prompt, /^prompt 9/);
  await next('the batch is gone'); w.tickets = w.tickets.map((x) => (x.key === 'T-0101' ? { ...x, key: 'T-0301' } : x)); await next('the ticket of the machine\'s agents is renamed');
  w.inbox('mac.json', '{"agents":[', w.now); await next('half a file'); w.inbox('mac.json', '{"agents":7}', w.now); await next('no list'); send(list.slice(0, 3)); await next('a short list'); w.inboxGone('mac.json'); await next('no file');
  send(list); await next('the file is back'); w.inbox('reports.json', '{}'); w.inbox('Bad Name.json', '{}'); w.inbox('qserver.json', macFile([macAgent('no')])); await next('files that are no machine');
});

test('PSE-T1 §12 no secret is stored, first time or after a change, also on the edge of the cut', async (t) => {
  const w = await world(t); const { key, mail, pass, mac } = SECRETS; const bad = `a ${key} b ${mail} c password=${pass} d`; const edge = (at, s) => 'e'.repeat(at - 1) + ' ' + s;
  const none = (label) => { const all = dump(w.dbs[1]); for (const [k, v] of Object.entries({ key, mail, pass, mac })) assert.ok(!all.includes(v), `${label}: ${k} is stored`); };
  const lines = (n) => [title(`${bad} ${n}`), user(`${bad} ${n}`, T), said(`s${n}`, T, { text: bad, tool: ['Bash', { command: `echo ${bad}` }] }), said(`r${n}`, T, { text: `${n} ${bad}` }), failed(T, bad)];
  w.write(P1, lines(1), w.now); w.write(H1, lines(1), w.now); w.meta(H1, { name: bad, description: `d ${bad}` }, w.now);
  w.inbox('mac.json', macFile([macAgent('s1', { title: bad, prompt: `${bad} /Us${'ers'}/${mac}/x` }), macAgent('s2', { prompt: undefined, ask: `${bad} /Us${'ers'}/${mac}/x` })]), w.now);
  await w.check('first'); none('first'); w.now += S; await w.check('quiet'); none('quiet'); assert.match(w.row(L1).prompt, /\[secret\]/);
  w.write(P1, lines(2), w.now); w.write(H1, lines(2), w.now); w.meta(H1, { name: `2 ${bad}`, description: bad }, w.now); w.inbox('mac.json', macFile([macAgent('s1', { title: `2 ${bad}`, prompt: `2 ${bad} /Us${'ers'}/${mac}/y` })]), w.now); await w.check('worked out again'); none('worked out again');
  for (const at of [19_975, 19_990, 19_999, 20_000, 20_240, 20_250, 20_255, 20_256]) for (const s of [key, mail, `token=${pass}`]) {
    w.now += S; w.write(P1, [user(edge(at, s), T)], w.now); w.inbox('mac.json', macFile([macAgent('s1', { prompt: edge(at, s) })]), w.now); await w.check(`${s.slice(0, 3)} at ${at}`);
    if (at < 20_000 || at > 20_100) none(`at ${at}`);
  }
});

test('PSE-T1 §13 a caller that changes what it got changes nothing for the next one', async (t) => {
  const w = await warm(t); const got = (await w.nu.parse(w.projects, w.now)).agents; const tryIt = (f) => { try { f(); } catch { /* frozen is fine */ } };
  for (const a of got) { for (const k of Object.keys(a)) tryIt(() => { if (a[k] && typeof a[k] === 'object') { if (Array.isArray(a[k])) a[k].push('zz'); else { a[k].input = -1; a[k].zz = { input: 1 }; } } }); for (const k of Object.keys(a)) tryIt(() => { a[k] = 'zz'; }); tryIt(() => { a.ticket = 'zz'; }); }
  await w.checkParse('after a caller wrote in it'); await w.check('a round after it');
  const box = w.nu.readInbox(w.boxes[1], w.now).agents; for (const a of box) for (const k of Object.keys(a)) tryIt(() => { a[k] = 'zz'; }); 
  same('readInbox after a caller wrote in it', (await oldCollector()).readInbox(w.boxes[1], w.now), w.nu.readInbox(w.boxes[1], w.now)); w.now += S; await w.check('and a round');
});

test('PSE-T1 §14 listAgentsPage gives every row once, as listAgents does', async (t) => {
  const w = await warm(t); assert.equal(typeof w.nu.listAgentsPage, 'function', 'collector.mjs exports listAgentsPage'); const old = await oldCollector();
  for (const limit of [1, 3, 400]) { const all = []; let after = 0; for (let k = 0; k < 50; k++) { const { rows, last } = w.nu.listAgentsPage(w.dbs[1], { after, limit, config: w.config }); if (!rows.length) break; assert.ok(rows.length <= limit); all.push(...rows); after = last; }
    const by = (x, y) => (x.id < y.id ? -1 : 1); same(`pages of ${limit}`, [...old.listAgents(w.dbs[0], { config: w.config })].sort(by), all.sort(by)); }
});

// Every step changes one to three things picked by a fixed seed; the label names the seed and the step, so a red repeats.
const seeded = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
for (const seed of [1, 2, 3]) test(`PSE-T1 §15 a random walk of 60 rounds (seed ${seed})`, async (t) => {
  const w = await warm(t); const r = seeded(seed), int = (k) => Math.floor(r() * k), pick = (l) => l[int(l.length)]; const files = [P1, P2, P3, H1, H2, H3, H4, H5]; const { existsSync } = await import('node:fs');
  const names = ['third', 'helper four', 'late', 'T-0103 x', 'lead alpha', null], keys = ['T-0101', 'T-0102', 'T-0103', 'T-0104', 'T-0105'], branches = ['main', 'feature/zz-one', 'feature/T-0102-x', 'dev', null], list = [macAgent('m-a'), macAgent('m-b'), macAgent('m-c')]; let c = 0;
  const lines = () => [title(pick(names) ?? 'plain'), user(`words ${pick(keys)} ${c++}`, T + int(1e6), { cwd: pick([w.alpha, w.beta]), branch: pick(branches) ?? 'HEAD' }), said(`w${c}`, T + int(2e6), { text: `t${c}`, input: int(99), cwd: pick([w.alpha, w.beta]) })];
  const here = () => files.filter((f) => existsSync(w.path(f)));
  const moves = {
    grow: () => { const f = pick(here()); if (f) w.add(f, lines(), w.now - int(200) * S); }, renew: () => w.write(pick(files), lines(), w.now - int(3000) * S), drop: () => { const f = pick(here()); if (f) w.gone(f); },
    touch: () => { const f = pick(here()); if (f) w.touch(f, w.now - int(200) * S); }, meta: () => w.meta(pick([H1, H2, H3, H4, H5]), { name: pick(names) ?? undefined, description: `d ${pick(keys)}`, finished: r() < 0.3, parentAgentId: pick(['h1', 'h3', 'h4', null]) }, w.now),
    sneak: () => { const f = here().find((x) => w.lines(x).some((l) => l.includes('"input_tokens":10,'))); if (f) w.sneak(w.path(f), '"input_tokens":10,', '"input_tokens":77,'); },
    ticket: () => { const k = pick(w.tickets); if (k) w.tickets = w.tickets.map((x) => (x === k ? { ...x, [pick(['agent', 'branch', 'key'])]: null, ...(r() < 0.5 ? { agent: pick(names) } : { branch: pick(branches) }), key: r() < 0.3 ? pick(keys) : x.key } : x)); }, order: () => { w.tickets = [...w.tickets].sort(() => r() - 0.5); },
    newTicket: () => { w.tickets = r() < 0.5 ? w.tickets.slice(1) : [...w.tickets, ticket(pick(keys), { agent: pick(names), branch: pick(branches) })]; }, branch: () => { w.branches = { [w.alpha]: pick(branches), [w.beta]: pick(branches) }; },
    proc: () => { if (r() < 0.3) w.kill(pick([100, 101, 200])); else w.pid(pick([100, 200]), { comm: 'claude', kb: int(9000), argv: ['claude', ...(r() < 0.5 ? [pick([L1, L2, L3])] : [])], cwd: pick([w.alpha, w.beta]) }); },
    mac: () => { const i = int(3); list[i] = { ...list[i], prompt: pick([`p${c++}`, undefined, `T-0101 ${c++}`]), title: pick(names), parent: pick(['m-a', null]) }; w.inbox('mac.json', macFile(list), w.now - int(300) * S); },
    flow: () => { const word = pick(['medium', 'advanced', 'advanced2']); w.chainFlow = { word, log: [...w.chainFlow.log, { at: w.now, flow: word }] }; }, repos: () => { w.repos = pick([null, null, [w.alpha], [w.alpha, w.beta]]); }, clock: () => { w.now += pick([0, 91 * S, 31 * MIN, -20 * S]); },
  };
  for (let i = 1; i <= 60; i++) { const did = Array.from({ length: 1 + int(3) }, () => pick(Object.keys(moves))); for (const m of did) moves[m](); await w.check(`seed ${seed}, round ${i}: ${did.join(', ')}`); w.now += int(40) * S; }
});
