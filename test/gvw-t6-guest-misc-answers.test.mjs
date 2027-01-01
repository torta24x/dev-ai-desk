// GVW-T6 [sev:high] Dev Desk T-0256: what a guest gets of system, pipeline, reports, usage, accounts and chain flow.
// Lead (not owner words): "a guest (public listener today; a VIEW user of T-0269 on both listeners later) gets nothing
// of private projects and no folder path, command or machine address, in any answer. It must be live before the sign-in
// of T-0269 is switched on."
// Owner (12-25, T-0247 H4): "there will be two different kind of user. One is a view user who cannot make any change,
// gather with the admin".
// GVW-T6 s1 system: machines are "Machine n" with numbers only; no host, process, command, mount, card name or hidden ticket.
// GVW-T6 s2 system: a marker in every leaf, or in a field added later, never comes out; an off or empty body is no error.
// GVW-T6 s3 system usage: the body of a desk with no Claude usage, always.
// GVW-T6 s4 pipeline: the two graphs without note, does, inputs, outputs, command, links; no item, run or red; no error text.
// GVW-T6 s5 reports: rows with share exactly 'public', seven known fields.
// GVW-T6 s6 usage and accounts: the off shape and the empty list.
// GVW-T6 s7 through the door (guestSee): each route has its filter; POST /api/system/refresh is refused (lead, review of W3); chain flow is scrubbed only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openSystem, createPending, systemRoute } from '../src/system-api.mjs';
import { GRAPHS, emptyState, pipelineView, readState, setItem } from '../src/pipeline.mjs';
import { readReports } from '../src/reports.mjs';
import { createUsage } from '../src/usage.mjs';
import { createClaudeUsage } from '../src/claude-usage.mjs';
import { chainFlowRoute } from '../src/chainflow-api.mjs';

// Loaded per case, so a missing file is one red for each case and not one for the whole file.
const misc = () => import('../src/guest-misc.mjs');
const door = () => import('../src/guest-view.mjs');

const NOW = 1_800_000_000_000;
const MARK = 'zzmk-'; // every made-up private text holds this
const MAIL = `zzmk-mail${'@'}example.com`;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const raw = (v) => JSON.stringify(v);
// The world of the filters: every project and ticket is hidden.
const SEE = Object.freeze({ guest: true, open: () => false, ticketOpen: () => false, keyOpen: () => false, rowOpen: () => false, runOpen: () => false, openTickets: () => [], scrub: (v) => v });

// A field nobody knows yet, in every object of the body, at every depth.
function later(v, path = 'top') {
  if (Array.isArray(v)) return v.map((x, i) => later(x, `${path}-${i}`));
  if (!isObj(v)) return v;
  return { ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, later(x, `${path}-${k}`)])), zzLater: `${MARK}later-${path}`, zzLaterList: [{ deep: `${MARK}deep-${path}` }] };
}
// Every leaf becomes its own marker, whatever its type was.
function allMarked(v, path = 'leaf') {
  if (Array.isArray(v)) return v.map((x, i) => allMarked(x, `${path}-${i}`));
  if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, allMarked(x, `${path}-${k}`)]));
  return `${MARK}${path}`;
}
const marksIn = (text) => [...new Set(text.match(/zz(?:mk-[\w.@-]*|Later\w*)/g) ?? [])];
const noMarks = (v, what) => assert.deepEqual(marksIn(raw(v)), [], `${what}: private text in the answer`);
const freeze = (v) => { if (v !== null && typeof v === 'object') { Object.values(v).forEach(freeze); Object.freeze(v); } return v; };
// Runs a filter on a frozen body: a write into the desk's shared body throws.
const ask = (filter, body) => { const before = raw(body); const out = filter(freeze(body), SEE); assert.equal(raw(body), before, 'the desk body is unchanged'); return out; };
const folder = (t) => { const d = mkdtempSync(join(tmpdir(), 'zzmk-gvw6-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };

const SAMPLE = (n) => ({ at: NOW, cpu: 10 + n, cores: 8 * n, mem: { used: 3000 * n, total: 9000 * n }, load: [1.5 * n, 2.5 * n, 3.5 * n],
  perCore: [5 * n, 6 * n], swap: { used: 70 * n, total: 700 * n }, uptime: 86400 * n, tasks: 400 + n, net: { rx: 1100 * n, tx: 2200 * n }, pressure: 4 * n,
  disk: [{ mount: `/zzmk-mount${n}`, used: 50 * n, total: 500 * n }], gpu: [{ name: `zzmk-card${n}`, util: 33 * n, memUsed: 40 * n, memTotal: 400 * n, temp: 60 + n }],
  top: [{ pid: 7654321, cpu: 77.7, mem: 6.6, cmd: `zzmk-topcmd${n}` }],
  procs: [{ pid: 7654322, user: `zzmk-user${n}`, state: 'S', cpu: 71.7, mem: 5.5, rss: 7654323, time: 7654324, cmd: `zzmk-proccmd${n}` }],
  groups: { node: { n: 3, cpu: 5, mem: 2 } } });

// The desk's own answer: this machine, one that reports numbers (and has an open refresh ask), one with a name only.
async function systemBody(t) {
  const inbox = folder(t);
  writeFileSync(join(inbox, 'zzmk-macone.sys'), JSON.stringify({ machine: 'zzmk-macone', system: SAMPLE(2), usage: [] }));
  const pending = createPending({ now: () => NOW, ci: { list: async () => ({ runs: [{ state: 'queued' }, { state: 'queued' }, { state: 'queued' }] }) },
    tickets: () => [{ key: 'T-0901', name: 'zzmk-ticketname', status: 'building', fields: { blocker: 'load is high' } }] });
  const system = openSystem({ config: { system: { name: 'zzmk-host', machines: ['zzmk-macone', 'zzmk-mactwo'], refreshMs: 10000 }, ci: { loadLimit: 18 } }, inboxDir: inbox,
    sampler: { sample: async () => SAMPLE(1) }, now: () => NOW, stat: () => ({ mtimeMs: NOW - 5000 }), readFile: (p) => (p.endsWith('refresh-zzmk-macone') ? `${NOW - 1000}\n` : p.endsWith('.sys') ? JSON.stringify({ system: SAMPLE(2) }) : 'no'), pending });
  const body = await systemRoute({ method: 'GET', path: '/api/system', system });
  // The input is what this file says it is: else a clean answer would prove nothing.
  for (const m of ['zzmk-host', 'zzmk-macone', 'zzmk-mactwo', 'zzmk-topcmd1', 'zzmk-proccmd2', 'zzmk-user1', '/zzmk-mount1', 'zzmk-card2', 'zzmk-ticketname', 'T-0901', '7654321', '7654324']) assert.ok(raw(body).includes(m), `the desk body holds ${m}`);
  assert.equal(body.machines.length, 3); assert.equal(body.pending.total, 4);
  return body;
}
const PRIVATE_NUMBERS = /765432\d|77\.7|71\.7/;

test('GVW-T6 s1 system: machine names are Machine 1, 2, 3 and no private text or process number is there', async (t) => {
  const { guestSystem } = await misc(); const out = ask(guestSystem, await systemBody(t));
  assert.deepEqual(out.machines.map((m) => m.name), ['Machine 1', 'Machine 2', 'Machine 3']);
  noMarks(out, 'system'); assert.doesNotMatch(raw(out), PRIVATE_NUMBERS); assert.doesNotMatch(raw(out), /T-0901/);
  for (const m of out.machines) { assert.equal(m.top?.length ?? 0, 0); assert.equal(m.procs?.length ?? 0, 0); }
});

test('GVW-T6 s1 system: the numbers of each machine stay as they are', async (t) => {
  const { guestSystem } = await misc(); const [one, two] = ask(guestSystem, await systemBody(t)).machines;
  const numbers = ({ cpu, cores, mem, load, perCore, swap, uptime, tasks, net, pressure }) => ({ cpu, cores, mem, load, perCore, swap, uptime, tasks, net, pressure });
  assert.deepEqual(numbers(one), { cpu: 11, cores: 8, mem: { used: 3000, total: 9000 }, load: [1.5, 2.5, 3.5], perCore: [5, 6], swap: { used: 70, total: 700 }, uptime: 86400, tasks: 401, net: { rx: 1100, tx: 2200 }, pressure: 4 });
  assert.deepEqual(numbers(two), { cpu: 12, cores: 16, mem: { used: 6000, total: 18000 }, load: [3, 5, 7], perCore: [10, 12], swap: { used: 140, total: 1400 }, uptime: 172800, tasks: 402, net: { rx: 2200, tx: 4400 }, pressure: 8 });
  assert.deepEqual([one.disk[0].used, one.disk[0].total, two.gpu[0].util, two.gpu[0].memTotal], [50, 500, 66, 800]);
});

test('GVW-T6 s1 system: the page keeps its clock and the open refresh ask of a machine', async (t) => {
  const { guestSystem } = await misc(); const out = ask(guestSystem, await systemBody(t));
  assert.deepEqual([out.refreshMs, out.now], [10000, 1_800_000_000_000]);
  assert.deepEqual(out.machines.map((m) => m.stale), [false, false, false]);
  assert.deepEqual(out.machines.map((m) => m.refresh ?? null), [null, { askedAt: 1_799_999_999_000, pending: true, timedOut: false }, null]);
});

test('GVW-T6 s1 system: the pending strip counts no hidden ticket and no run of a hidden project', async (t) => {
  const { guestSystem } = await misc(); const { pending } = ask(guestSystem, await systemBody(t));
  assert.deepEqual([pending?.total ?? 0, pending?.ticketN ?? 0, pending?.ci?.queued ?? 0, pending?.tickets?.length ?? 0], [0, 0, 0, 0]);
});

test('GVW-T6 s1 system: a ticket the guest can see stays in the pending strip, and only it is counted', async (t) => {
  const { guestSystem } = await misc(); const body = await systemBody(t);
  body.pending = { total: 5, ci: { queued: 3 }, tickets: [{ key: 'T-0901', name: 'zzmk-ticketname' }, { key: 'T-0902', name: 'Open ticket' }], ticketN: 2 };
  const { pending } = guestSystem(freeze(body), { ...SEE, keyOpen: (key) => key === 'T-0902' });
  assert.deepEqual([pending.total, pending.ticketN, pending.tickets], [1, 1, [{ key: 'T-0902', name: 'Open ticket' }]]);
});

test('GVW-T6 s1 system: a cut list of held tickets gives no count, never a number that is too low', async (t) => {
  const { guestSystem } = await misc(); const body = await systemBody(t);
  const held = [...Array.from({ length: 20 }, (_, i) => ({ key: `T-08${String(i + 10)}`, name: 'zzmk-held' })), { key: 'T-0902', name: 'Open ticket' }]
    .map((x) => ({ ...x, status: 'building', fields: { blocker: 'load is high' } }));
  const strip = async (tickets) => { const p = createPending({ now: () => NOW, tickets: () => tickets }); await p.refresh(); return p.view(); };
  const ofGuest = async (tickets) => guestSystem(freeze({ ...body, pending: await strip(tickets) }), { ...SEE, keyOpen: (key) => key === 'T-0902' }).pending;
  assert.deepEqual(await ofGuest(held), { total: null, ci: null, tickets: [], ticketN: null });
  assert.deepEqual(await ofGuest(held.slice(1)), { total: 1, ci: null, tickets: [{ key: 'T-0902', name: 'Open ticket' }], ticketN: 1 }); // 20 rows, not cut
});

test('GVW-T6 s1 system: the state, times and limits of the page stay', async (t) => {
  const { guestSystem } = await misc(); const out = ask(guestSystem, await systemBody(t));
  assert.deepEqual([out.procN, out.loadLimit, out.watching], [25, 18, true]);
  assert.deepEqual(out.machines.map((m) => [m.state, m.local, m.seenAt, m.ceiling]),
    [['live', true, NOW, 18], ['live', false, NOW - 5000, 16], ['live', false, NOW - 5000, 16]]);
  assert.deepEqual(out.machines.slice(0, 2).map((m) => m.gpu[0].temp), [61, 62]);
  const states = ['live', 'waiting', 'offline', 'noSystem']; assert.deepEqual(ask(guestSystem, { machines: states.map((state) => ({ state, noSystem: true })) }).machines.map((m) => [m.state, m.noSystem]), states.map((x) => [x, true]));
});

test('GVW-T6 s2 system: a field added later, at any depth, never comes out', async (t) => {
  const { guestSystem } = await misc(); const body = later(await systemBody(t));
  assert.ok(marksIn(raw(body)).length > 30); noMarks(ask(guestSystem, body), 'system with later fields');
});

test('GVW-T6 s2 system: a text where a number or a state word belongs never comes out', async (t) => {
  const { guestSystem } = await misc(); const out = ask(guestSystem, allMarked(await systemBody(t)));
  noMarks(out, 'system, every leaf marked'); assert.deepEqual(out.machines.map((m) => m.name), ['Machine 1', 'Machine 2', 'Machine 3']);
});

test('GVW-T6 s2 system: system off, no machine, or a machine row that is no object gives an answer, not an error', async () => {
  const { guestSystem } = await misc(); const off = ask(guestSystem, await systemRoute({ method: 'GET', path: '/api/system', system: null }));
  assert.equal(off.off, true); assert.deepEqual(off.machines, []);
  assert.deepEqual(ask(guestSystem, { refreshMs: 10000, machines: [] }).machines, []);
  assert.deepEqual(ask(guestSystem, {}).machines ?? [], []);
  noMarks(ask(guestSystem, { machines: [null, 'zzmk-text', { name: 'zzmk-x', mem: 'zzmk-mem', load: 'zzmk-load', disk: 'zzmk-disk', gpu: [null, 'zzmk-gpu'], refresh: 'zzmk-ref' }] }), 'odd rows');
});

test('GVW-T6 s3 system usage: a guest gets the body of a desk with no Claude usage', async () => {
  const { guestSystemUsage } = await misc();
  const usage = createClaudeUsage({ now: () => NOW, label: 'zzmk-label', machine: 'zzmk-host', remoteAccounts: () => [{ label: 'zzmk-acct', machine: 'zzmk-mac', at: NOW, fiveHour: { pct: 50, resetsAt: NOW }, week: null }] }).view();
  const rows = [{ id: 'zzmk-session', label: 'zzmk-lead', tokens: 7654321, agent: 'zzmk-agent', ticket: 'T-0901' }];
  const body = later({ ...usage, top: { h5: { session: rows, ticket: rows, repo: rows, model: rows }, d7: { session: rows, ticket: [], repo: [], model: [] } }, macShare: { pct: 44, at: 'zzmk-at' }, error: 'cannot read /zz/zzmk-credentials' });
  assert.match(raw(body), /zzmk-acct/);
  assert.deepEqual(ask(guestSystemUsage, body), { off: true, accounts: [] });
  assert.deepEqual(await systemRoute({ method: 'GET', path: '/api/system/usage', claudeUsage: null }), { off: true, accounts: [] }); // the same words as the route
  assert.deepEqual(ask(guestSystemUsage, { off: true, accounts: [] }), { off: true, accounts: [] });
});

// The two graphs, written by hand: id, label, col, row, owner, then jump or red.
const DEV = [
  { id: 'ask', label: 'Owner ask', col: 0, row: 0, owner: 'owner' }, { id: 'brief', label: 'Brief', col: 1, row: 0, owner: 'manager' },
  { id: 'plan', label: 'Plan and split', col: 2, row: 0, owner: 'manager' }, { id: 'build', label: 'Builders, test first', col: 3, row: 0, owner: 'builder' },
  { id: 'review', label: 'Reviews', col: 4, row: 0, owner: 'builder' }, { id: 'ready', label: 'Feature ready', col: 5, row: 0, owner: 'manager', jump: 'gate' }];
const DEV_EDGES = [{ from: 'ask', to: 'brief' }, { from: 'brief', to: 'plan' }, { from: 'plan', to: 'build' }, { from: 'build', to: 'review' }, { from: 'review', to: 'ready' },
  { from: 'review', to: 'build', back: true, label: 'findings' }];
const DEP_LAST = { id: 'redlogs', label: 'Fix loop (red.md)', col: 5, row: 0.5, owner: 'release-loop', red: true };
const DEP_RED = { from: 'redlogs', to: 'build', red: true, cross: true, label: 'back to the builders' };
const NODE_KEYS = ['id', 'label', 'col', 'row', 'owner', 'jump', 'red'];

function pipelineBody() {
  let s = setItem(emptyState(), { item: 'zzmk-item', chunk: 'zzmk-chunk', ticket: 'T-0901', branch: 'zzmk-branch', sha: 'zzmk-sha', node: 'ci', state: 'red', links: { log: '/zz/zzmk-red.md', pr: 'https://example.com/zzmk-pr' } }, '2026-12-25T10:00:00Z');
  s = setItem(s, { item: 'zzmk-item2', chunk: 'zzmk-chunk2', node: 'build', state: 'running' }, '2026-12-25T10:01:00Z');
  const view = pipelineView({ ...s, error: '/zz/zzmk-state.json is not JSON' });
  // The texts of the real graphs are the desk's own words; a marker beside each shows a leak of the field itself.
  const graphs = view.graphs.map((g) => ({ ...g, note: `${MARK}note ${g.note}`, nodes: g.nodes.map((n) => ({ ...n, does: `${MARK}does ${n.does}`, inputs: `${MARK}inputs`, outputs: `${MARK}outputs`, command: `${MARK}command ${n.command}`, links: { ...n.links, x: `~/${MARK}link` } })) }));
  return { ...view, graphs };
}
const emptyWork = (out) => { assert.deepEqual(out.items, []); assert.deepEqual(out.runs, {}); assert.deepEqual(out.red, { nodes: [], edges: [] }); assert.ok(!('error' in out), 'no error text'); };

test('GVW-T6 s4 pipeline: the graphs keep place, label, owner, jump and red, and nothing else', async () => {
  const { guestPipeline } = await misc(); const [dev, dep] = ask(guestPipeline, pipelineBody()).graphs;
  assert.deepEqual([dev.id, dep.id], ['development', 'deployment']); assert.deepEqual([dev.title, dep.title], ['Development', 'Deployment']); // the page draws the title
  assert.deepEqual(dev.nodes, DEV); assert.deepEqual(dev.edges, DEV_EDGES);
  assert.deepEqual(dep.nodes.map((n) => n.id), ['gate', 'push', 'pr', 'ci', 'merge', 'devci', 'image', 'deploy', 'checks', 'live', 'redlogs']);
  assert.deepEqual(dep.nodes.at(-1), DEP_LAST); assert.deepEqual(dep.edges.at(-1), DEP_RED); assert.equal(dep.edges.length, 13);
  for (const n of [...dev.nodes, ...dep.nodes]) assert.deepEqual(Object.keys(n).filter((k) => !NODE_KEYS.includes(k)), [], n.id);
});

test('GVW-T6 s4 pipeline: no item, run, red path, note, command, link or error of the state comes out', async () => {
  const { guestPipeline } = await misc(); const body = pipelineBody();
  for (const m of ['item', 'chunk', 'branch', 'sha', 'red.md', 'pr', 'note', 'does', 'inputs', 'outputs', 'command', 'link', 'state.json']) assert.ok(raw(body).includes(MARK + m), `the desk body holds ${m}`);
  assert.deepEqual(body.red.nodes, ['ci']);
  const out = ask(guestPipeline, body); emptyWork(out); noMarks(out, 'pipeline');
  assert.doesNotMatch(raw(out), /T-0901|~\/|https?:|gh run|preflight/);
});

test('GVW-T6 s4 pipeline: the time of the last hidden step does not come out', async () => {
  const { guestPipeline } = await misc(); assert.doesNotMatch(raw(ask(guestPipeline, pipelineBody())), /2026-12-25T10/);
});

test('GVW-T6 s4 pipeline: a field added later, at any depth, never comes out', async () => {
  const { guestPipeline } = await misc(); const out = ask(guestPipeline, later(pipelineBody()));
  noMarks(out, 'pipeline with later fields'); emptyWork(out);
});

test('GVW-T6 s4 pipeline: a state file that is not JSON gives the graphs and no path', async (t) => {
  const { guestPipeline } = await misc(); const file = join(folder(t), 'pipeline-state.json'); writeFileSync(file, '{ not json');
  const body = pipelineView(readState(file)); assert.ok(raw(body).includes(file), 'the desk body names the file');
  const out = ask(guestPipeline, body); emptyWork(out); noMarks(out, 'bad state file'); assert.ok(!raw(out).includes('pipeline-state')); assert.equal(out.graphs.length, 2);
  emptyWork(ask(guestPipeline, pipelineView(readState(join(tmpdir(), 'zzmk-no-such-file')))));
  assert.equal(raw(GRAPHS).includes(MARK), false); // the desk's own graphs are as before
});

const PUBLIC_ROW = { id: 'open-report', name: 'Open report', what: 'Shown to all', url: 'https://example.com/open', schedule: 'each day', lastPublished: '2026-12-24', share: 'public' };
test('GVW-T6 s5 reports: only a row with share public, with its seven fields', async (t) => {
  const { guestReports } = await misc(); const file = join(folder(t), 'reports.json');
  const hidden = (id, more) => ({ id: `zzmk-${id}`, name: `zzmk-name-${id}`, what: `zzmk-what-${id}`, url: `https://example.com/zzmk-url-${id}`, schedule: `zzmk-plan-${id}`, lastPublished: '2026-12-25', ...more });
  writeFileSync(file, JSON.stringify({ reports: [hidden('owner', { share: 'owner' }), { ...PUBLIC_ROW, job: '/zz/zzmk-job.sh', note: 'zzmk-note' }, hidden('none', {}), hidden('odd', { share: 'Public' })] }));
  const body = readReports(file); assert.equal(body.reports.length, 4); assert.match(raw(body), /zzmk-name-owner/);
  assert.deepEqual(ask(guestReports, body), { reports: [PUBLIC_ROW] });
});

test('GVW-T6 s5 reports: other share words, later fields and an empty list', async () => {
  const { guestReports } = await misc();
  const rows = ['owner', null, undefined, true, 1, 'PUBLIC', 'public ', ['public'], { public: true }].map((share, i) => ({ ...PUBLIC_ROW, id: `zzmk-${i}`, share }));
  assert.deepEqual(ask(guestReports, { reports: rows }).reports, []);
  assert.deepEqual(ask(guestReports, later({ reports: [PUBLIC_ROW], total: 9 })), { reports: [PUBLIC_ROW] });
  assert.deepEqual(ask(guestReports, { reports: [] }), { reports: [] });
});

test('GVW-T6 s5 reports: a public report on a machine address stays, without the address', async () => {
  const { guestReports } = await misc();
  for (const url of ['http://192.0.2.5:8080/r', 'https://192.0.2.5/r', 'http://zzmk-host:4780/r', 'https://zzmk-host.local/r']) {
    const out = ask(guestReports, { reports: [{ ...PUBLIC_ROW, url }] }); assert.equal(out.reports[0].name, 'Open report'); assert.doesNotMatch(raw(out), /192\.0\.2\.5|zzmk-host/, url);
  }
});

test('GVW-T6 s5 reports: an address of a private network gives no link, a public name keeps it', async () => {
  const { guestReports } = await misc(); const urlOf = (url) => ask(guestReports, { reports: [{ ...PUBLIC_ROW, url }] }).reports[0].url;
  const inside = ['zzbox.zznet.ts.net', 'ZZBOX.ZZNET.TS.NET', 'zzbox.ts.net.', 'zzbox.home.arpa', '7.2.0.192.in-addr.arpa', 'zzbox.corp', 'zzbox.home', 'zzbox.lan', 'zzbox.internal', 'zzbox.local', 'zzbox', 'zzbox:4780',
    'localhost', 'localhost:4780', 'zz.localhost', '[2001:db8::7]', '[::1]:4780', '192.0.2.5'];
  assert.deepEqual(inside.filter((h) => urlOf(`https://${h}/r`) !== null), []);
  for (const url of ['https://example.com/open', 'https://ts.example.net/r', 'https://home.example.org/r', 'https://corp.example.com:8443/r']) assert.equal(urlOf(url), url);
});

test('GVW-T6 s6 usage: a guest gets the off shape, also when the database gave an error', async () => {
  const { guestLimits } = await misc(); for (const body of [{ off: true }, { stopped: 3, step: 2, sessions: [{ pane: '%12' }] }, null]) assert.deepEqual(ask(guestLimits, body), { off: true }); // T-0248
  const { guestUsage } = await misc();
  const org = { orgId: 'zzmk-org', company: 'zzmk-company', emails: [MAIL], people: 7654321, signIns: 4, daily: [{ day: 'zzmk-day', signIns: 1, actions: 1, views: 1 }] };
  const make = (run) => createUsage({ run, now: () => new Date(NOW), setTimer: () => null, clearTimer: () => {} });
  const good = await make(async () => `${JSON.stringify([org])}\n`).refresh(); assert.match(raw(good), /zzmk-company/); assert.ok(raw(good).includes(MAIL));
  const bad = await make(async () => { throw new Error('no such file /zz/zzmk-usage.env on zzmk-dbhost'); }).refresh(); assert.match(raw(bad), /zzmk-usage\.env/);
  for (const body of [good, bad, later(good), { off: true, orgs: [] }]) assert.deepEqual(ask(guestUsage, body), { off: true, orgs: [] });
});

test('GVW-T6 s6 accounts: a guest gets an empty list', async () => {
  const { guestAccounts } = await misc();
  const row = { name: 'zzmk-slot', active: true, plan: 'zzmk-plan', email: MAIL, addedAt: 'zzmk-added', signedIn: true }; // the shape of accounts.list()
  assert.deepEqual(ask(guestAccounts, later([row, { ...row, active: false }])), []); assert.deepEqual(ask(guestAccounts, []), []);
});

const CONFIG = { owners: ['own1'], users: ['own1', 'guest1'], branches: { repos: [{ name: 'zz-open', dir: '/zz/zz-open', private: false }, { name: 'zz-closed', dir: '/zz/zz-closed' }] } };
const guest = async () => (await door()).guestSee(CONFIG, { who: 'guest1', publicMode: true, tickets: () => [] });

test('GVW-T6 s7 the door: GET system goes through its filter, status kept', async (t) => {
  const see = await guest(); const out = see.answer('GET', '/api/system', 200, await systemBody(t));
  assert.equal(out.status, 200); noMarks(out.body, 'GET system'); assert.deepEqual(out.body.machines.map((m) => m.name), ['Machine 1', 'Machine 2', 'Machine 3']); assert.equal(out.body.machines[0].cpu, 11);
});

test('GVW-T6 s7 the door: a guest may not refresh a machine, and the answer tells nothing', async (t) => {
  const see = await guest(); assert.equal(see.closed('POST', '/api/system/refresh'), true); // refused before the route runs
  assert.deepEqual(see.answer('POST', '/api/system/refresh', 200, await systemBody(t)), { status: 404, body: { error: 'not_found' } });
});

test('GVW-T6 s7 the door: pipeline, reports, usage, system usage and accounts each go through their filter', async () => {
  const see = await guest(); const get = (path, body) => { const r = see.answer('GET', path, 200, body); assert.equal(r.status, 200, path); return r.body; };
  const pipe = get('/api/pipeline', pipelineBody()); emptyWork(pipe); noMarks(pipe, 'pipeline'); assert.deepEqual(pipe.graphs[0].nodes, DEV);
  const report = { ...PUBLIC_ROW, what: 'Made from /home/zzmk-user/reports by the job' };
  const { reports } = get('/api/reports', { reports: [report, { ...report, id: 'zzmk-hidden', share: 'owner' }] });
  assert.deepEqual(reports, [{ ...PUBLIC_ROW, what: 'Made from [path] by the job' }]);
  assert.deepEqual(get('/api/usage', { orgs: [{ company: 'zzmk-company' }] }), { off: true, orgs: [] });
  assert.deepEqual(get('/api/system/usage', { accounts: [{ label: 'zzmk-acct' }] }), { off: true, accounts: [] });
  assert.deepEqual(get('/api/accounts', [{ name: 'zzmk-slot', email: MAIL }]), []);
  assert.equal(see.closed('POST', '/api/usage/refresh'), true); // K3: it never reads the customer database for a guest
});

test('GVW-T6 s7 the door: chain flow keeps every field, only private text goes', async () => {
  const see = await guest();
  const chainFlow = { current: () => ({ flow: 'advanced2', source: 'file', since: NOW }), mac: () => ({ flow: 'advanced2', at: NOW, synced: true, stale: false }) };
  const body = chainFlowRoute({ method: 'GET', path: '/api/chainflow', who: 'guest1', owners: ['own1'], chainFlow });
  assert.ok(Object.keys(body.models).length > 0);
  assert.deepEqual(see.answer('GET', '/api/chainflow', 200, body), { status: 200, body });
  const out = see.answer('GET', '/api/chainflow', 200, { ...body, note: `file /home/zzmk-user/chain-flow by ${MAIL} at 198.51.100.7:4780 for zz-closed` });
  assert.equal(out.body.note, 'file [path] by [email] at [address] for [project]'); assert.equal(out.body.flow, 'advanced2');
});

test('GVW-T6 s7 the door: an owner gets the same objects back', async (t) => {
  const { guestSee } = await door(); const see = guestSee(CONFIG, { who: 'own1', publicMode: true, tickets: () => { throw new Error('not read for an owner'); } });
  for (const [path, body] of [['/api/system', await systemBody(t)], ['/api/pipeline', pipelineBody()], ['/api/reports', { reports: [] }], ['/api/usage', { orgs: [] }], ['/api/accounts', []]]) assert.equal(see.answer('GET', path, 200, body).body, body, path);
});
