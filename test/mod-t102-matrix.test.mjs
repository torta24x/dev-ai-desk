// MOD-T102 [sev:critical] Dev Desk T-0425: each module goes off and on again on a running desk, and nobody else notices.
// Owner words (2027-01-01, verbatim): "as of now the dev desk is ... in hard way connected to our Q server, our Mac, our login IDs ... anyone can start using it"
// The measure: after a disconnect, the board and the main read of every kind equal those of a desk started without that kind; connected again, those of the start.
// s1 the harness on a made-up desk of toy kinds (one alone, one that uses another, one that needs another): no fault
// s2 the harness bites: a module that keeps what it had, one that holds a part of a stopped one, a read that falls over, one that nobody reads, one that does not come back
// The run on the real desk comes with the last merge (W9's last pass): it needs the registry and all kinds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeCtx, leftAfter, nothingLeft, openModules } from './mod-kit.mjs';
import { matrix, say } from './mod-t102-kit.mjs';

const good = async () => ({ ok: true }), on = () => ({ on: true, values: {} });
// Three toys with the names of real kinds: repos stands alone, ci uses repos, chat needs sessions.
function toys(broken = {}) {
  const defs = [
    { kind: 'repos', label: 'Toy repos', start: async () => ({ stop: async () => {}, status: good, part: { branchesHold: { names: () => ['my-app'] }, reopen: null } }) },
    { kind: 'ci', label: 'Toy CI', uses: ['repos'], start: async (ctx) => { const repos = ctx.part('repos')?.branchesHold; ctx.every('look', 60_000, () => {}); return { stop: async () => {}, status: good, part: { ci: { runs: () => (repos?.names() ?? []).map((n) => `${n} 1`) } } }; } },
    { kind: 'sessions', label: 'Toy sessions', start: async () => ({ stop: async () => {}, status: good, part: { flow: { agents: () => 2 } } }) },
    { kind: 'chat', label: 'Toy chat', needs: ['sessions'], start: async (ctx) => { const flow = ctx.part('sessions').flow; return { stop: async () => {}, status: good, part: { chat: { list: () => flow.agents() } } }; } }];
  return defs.map((d) => ({ legacy: on, test: good, ...d, ...broken[d.kind] }));
}
const READS = ['board', 'repos', 'ci', 'chat'];
const answers = { board: (p) => ({ tickets: 3, running: p.flow?.agents() ?? null }), repos: (p) => p.branchesHold?.names() ?? [], ci: (p) => (p.ci ? { on: true, runs: p.ci.runs() } : { on: false }), chat: (p) => (p.chat ? p.chat.list() : 'chat_off') };
const opener = (broken, read = answers) => async ({ off }) => {
  const mods = openModules({ defs: toys(broken), base: fakeCtx(), want: Object.fromEntries(off.map((k) => [k, false])) }); await mods.startAll();
  return { read: async (name) => read[name](mods.parts()), disconnect: (kind) => mods.disconnect(kind, { withDependents: true }), connect: (kind) => mods.connect(kind), close: () => mods.stopAll() };
};
const run = (broken, more = {}) => matrix({ kinds: ['repos', 'ci', 'sessions', 'chat'], reads: READS, open: opener(broken, more.read), ...more.args });
const steps = (faults) => [...new Set(faults.map((f) => `${f.kind} ${f.step}`))];

test('MOD-T102 s1 toy kinds: off as if it never was, on as at the start, and nothing is left', async () => {
  let faults = null; const left = await leftAfter(async () => { faults = await run({}); }); assert.deepEqual(say(faults), []); assert.equal(nothingLeft(left), null);
});

test('MOD-T102 s2 the harness finds each way to do it wrong', async () => {
  let starts = 0; const counts = { repos: { start: async () => { starts++; const n = starts; return { stop: async () => {}, status: good, part: { branchesHold: { names: () => [`my-app ${n}`] } } }; } } };
  assert.ok(steps(await run(counts, { args: { kinds: ['repos'] } })).includes('repos on'), 'a second start that answers otherwise');
  const keeps = async (o) => { const d = await opener({})(o); let last = null; return { ...d, read: async (name) => { const a = await d.read(name); if (name !== 'board') return a; last = a.running ?? last; return { ...a, running: last }; } }; };
  assert.deepEqual(steps(await run({}, { args: { kinds: ['sessions'], open: keeps } })), ['sessions off'], 'a figure of the stopped module stays on the board');
  const falls = { ...answers, board: (p) => ({ running: p.flow.agents() }) }; assert.deepEqual(steps(await run({}, { read: falls, args: { kinds: ['sessions'] } })), ['sessions off'], 'it falls over, in both desks alike');
  const unread = await run({}, { args: { kinds: ['sessions'], reads: ['repos'] } }); assert.deepEqual(steps(unread), ['sessions change']);
  let first = true; const once = { ci: { start: async (ctx) => { if (!first) throw new Error('no second start'); first = false; return { stop: async () => {}, status: good, part: { ci: { runs: () => [] } } }; } } };
  assert.ok(steps(await run(once, { args: { kinds: ['ci'] } })).includes('ci connect'));
  const shut = await run({}, { args: { kinds: ['repos'], open: async (o) => ({ ...(await opener({})(o)), disconnect: async () => ({ ok: false, code: 'held' }) }) } }); assert.deepEqual(steps(shut), ['repos disconnect']);
});
