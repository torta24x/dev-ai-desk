// The kept answers of "our desk before T-0425" (PRT-T4 s1). No test in here. One scratch home with made-up data, and the answers of the board config,
// the flow, the branches, the CI tab, the system tab, the pipeline, the chain flow, the sign-in page and the words of the page files.
// Recorded once, on the code before T-0425 (test/fixtures/prt-t4-before.json, by test/prt-t4-record.mjs); PRT-T4 asks the same again with the pins
// (test/fixtures/pins-t0425.json) in the config. The modules are asked, not the server: the server only hands the config on (SGN-T9 holds that).
import { cpSync, mkdirSync, readFileSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { box, H, MIN, NOW } from './helpers/bwn-box.mjs';
import { FLOW_CONFIG, openDb, putAgent, putTask } from './fixtures/pse/flow-rows.mjs';
import { makeDocument } from './fake-dom.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, '..'), BEFORE = join(HERE, 'fixtures', 'prt-t4-before.json');
const example = () => JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8'));
const CI_NOW = Date.parse('2026-12-09T00:00:00Z');

// Times, and the folder of this run. Ages in words come from fixed clocks, so they stay.
const masked = (v, dir) => JSON.parse(JSON.stringify(v ?? null).split(dir).join('<dir>'), (k, x) => (typeof x === 'number' && x >= 1e12 ? '<ms>' : typeof x === 'string' ? x.replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z/g, '<time>') : x));
const textOf = (n) => (n == null ? '' : n.children?.length ? [...n.children].map(textOf).join('|') : String(n.textContent ?? ''));

// The files where the old defaults look for them, under the scratch home.
function ciFiles(home) {
  const FIX = join(HERE, 'fixtures', 'ci'), put = (from, to) => { mkdirSync(dirname(join(home, to)), { recursive: true }); cpSync(join(FIX, from), join(home, to), { recursive: true }); };
  put('runs', 'code/my-ops/ci-runs'); put('nightly', 'code/my-ops/dev-nightly/logs'); put('replay-home', '.cache/ag-ci-replay'); put('proc', 'proc');
  put('roots/a/testing/reports/ci', 'code/AC_ERP/testing/reports/ci'); put('roots/b/testing/reports/ci', 'code/my-ops/worktrees/zz-tree/testing/reports/ci');
  const last = join(home, '.cache/ag-ci-replay/last.json'); writeFileSync(last, readFileSync(last, 'utf8').replaceAll('__FIXTURE_ROOT__/roots/a', join(home, 'code/AC_ERP')));
  const logs = join(home, 'code/my-ops/dev-nightly/logs'), old = new Date(CI_NOW - 3 * H); for (const n of readdirSync(logs)) utimesSync(join(logs, n), old, old);
}

// config: laid over the made-up base. -> { <name>: answer }
export async function recordAnswers(t, { config: over = {} } = {}) {
  const src = (f) => import(`../src/${f}`), page = (f) => import(`../public/${f}`);
  const x = box(t, 'prt-t4-'), home = join(x.top, 'home'), dataDir = join(x.top, 'data'), inbox = join(x.top, 'inbox'), out = {}; mkdirSync(inbox);
  const repos = [{ name: 'my-app', dir: join(x.top, 'my-app'), main: 'main', proof: true }];
  const config = { users: ['owner', 'someone'], owners: ['owner'], ...over, flow: { ...FLOW_CONFIG().flow, localMachine: undefined, machines: undefined, ...(over.flow ?? {}) }, branches: { enabled: true, repos, ...(over.branches ?? {}) } };
  const site = await src('connectors-contract.mjs').then((m) => m.siteOf(config, { home, zone: 'UTC' }), () => undefined); // not there before T-0425

  // the board config, without the one new key, which the pages read
  const board = (await src('board-config.mjs')).boardConfig(config), { site: labels = null, title, ...rest } = board; out.board = rest;
  const was = globalThis.DeskSite; globalThis.DeskSite = labels; t.after(() => { if (was === undefined) delete globalThis.DeskSite; else globalThis.DeskSite = was; });

  // machines that report, one of them with the flow word; agents of this machine, of both, and one row that says "qserver" itself
  const now = Date.now(), file = (name, body, age = 0) => { const f = join(inbox, name); writeFileSync(f, JSON.stringify(body)); const at = new Date(now - age); utimesSync(f, at, at); };
  file('mac.json', { machine: 'mac', at: now, agents: [], chainFlow: 'advanced' }); file('agbox.json', { machine: 'agbox', at: now, agents: [] }, H); file('qserver.json', { machine: 'qserver', at: now, agents: [] }); file('reports.json', { reports: [] });
  const sample = { cpu: 5, cores: 4, mem: { used: 1e9, total: 8e9 }, load: [0.5, 0.6, 0.7], top: [] }; file('mac.sys', { machine: 'mac', at: now, system: sample, usage: [] }); file('agbox.sys', { machine: 'agbox', at: now, system: sample, usage: [] });
  const db = openDb(); t.after(() => db.close()); const at = (min) => now - min * MIN, agent = (id, more) => putAgent(db, { id, session: id, state: 'active', started: at(40), last: at(more.n), branch: 'feature/one', ...more });
  agent('zz-here', { n: 1, ticket: 'T-0001', name: 'build T-0001: one' }); agent('zz-mac', { n: 2, machine: 'mac' }); agent('zz-box', { n: 3, machine: 'agbox', ticket: 'T-0001' }); agent('zz-ended', { n: 4, state: 'ended' }); putTask(db, { id: 'zz-ended', finished: at(5), ticket: 'T-0001' });
  const collector = await src('collector.mjs'), { openFlowCache, flowRoute } = await src('flowapi.mjs');
  out['listAgents'] = Object.fromEntries([['all', {}], ['qserver', { machine: 'qserver' }], ['mac', { machine: 'mac' }], ['nobody', { machine: 'nobody' }]].map(([k, q]) => [k, collector.listAgents(db, { ...q, config }).map((a) => [a.id, a.machine])]));
  out['inbox machines'] = collector.inboxMachines(inbox, now, collector.hereNames ? { here: collector.hereNames(config) } : {}).map(({ name, stale }) => [name, stale]);
  const { openDeskChainFlow, chainFlowRoute } = await src('chainflow-api.mjs'); mkdirSync(join(home, '.claude', 'hooks'), { recursive: true }); writeFileSync(join(home, '.claude', 'hooks', 'chain-flow'), 'advanced\n');
  const chainFlow = openDeskChainFlow({ config, home, dataDir, inboxDir: inbox }); out.chainflow = chainFlowRoute({ method: 'GET', path: '/api/chainflow', who: 'owner', owners: ['owner'], chainFlow });
  const cache = openFlowCache({ db, config }); await cache.refresh(); const flow = { db, config, inboxDir: inbox, chainFlow, cache, tickets: () => [], status: () => ({ runs: 1, lastAt: now, running: false }) };
  const see = { guest: null }; for (const path of ['/api/flow', '/api/flow/agents?state=all', '/api/flow/agents?state=all&machine=mac', '/api/flow/agents?state=all&machine=qserver', '/api/flow/tasks', '/api/flow/agents/zz-here']) { const u = new URL(path, 'http://x'); out[path] = structuredClone(await flowRoute(flow, u.pathname, u.searchParams, { see: undefined, stamp: true })); } void see;

  // system: this machine and the two that report
  const { openSystem, systemRoute } = await src('system-api.mjs'); const system = openSystem({ config, inboxDir: inbox, hostname: () => 'zz-host', now: () => now, sampler: { sample: async () => ({ at: now, ...sample }) } });
  out['/api/system'] = await systemRoute({ method: 'GET', path: '/api/system', system });

  // the pipeline: the state file where the release loop writes it
  const stateFile = join(home, 'code/my-ops/scratch/release/pipeline-state.json'), pl = await src('pipeline.mjs'); mkdirSync(dirname(stateFile), { recursive: true });
  writeFileSync(stateFile, JSON.stringify(pl.setItem(pl.emptyState(), { item: 'zz-item', node: 'ci', state: 'red', ticket: 'T-0001', branch: 'feature/one' }, '2026-12-25T10:00:00Z')));
  out['/api/pipeline'] = pl.openPipeline ? pl.openPipeline({ config, dataDir, home }).answer() : pl.pipelineView(pl.readState(stateFile), config.pipelineNames ?? null);

  // CI: every source in its old place
  ciFiles(home); const { openCi } = await src('ci.mjs'), { ciRoute } = await src('ciapi.mjs'); const ci = openCi({ ...(example().ci ?? {}), ...(over.ci ?? {}), enabled: true }, { home, site, now: () => CI_NOW, procRoot: join(home, 'proc'), dataDir, loadavg: () => [1, 1, 1], threads: () => 4 });
  const ciGet = async (path, o) => { const r = await ciRoute(ci, { method: 'GET', headers: {} }, new URL(path, 'http://x'), { isOwner: true, ...o }); return { status: r.status, body: r.body }; };
  out['/api/ci/runs'] = await ciGet('/api/ci/runs?days=90'); for (const r of out['/api/ci/runs'].body.runs) out[`/api/ci/runs/${r.id}`] = await ciGet(`/api/ci/runs/${r.id}`);
  ci.config.publicLogs = false; const one = out['/api/ci/runs'].body.runs[0]?.id ?? 'zz-none'; out['a log for the public'] = await ciGet(`/api/ci/runs/${one}/log?job=x`, { publicMode: true });

  // branches: NOW is 01:30 in the old zone, so "today" began an hour and a half ago there, and 20 hours ago in UTC
  x.init('my-app'); for (const [name, ago] of [['feature/after-midnight', H], ['feature/before-midnight', 3 * H], ['feature/long-ago', 40 * H]]) { x.cut('my-app', name, 'main', NOW - ago); x.commit('my-app', `work on ${name}`, NOW - ago); x.leave('my-app', NOW - ago); }
  const green = join(home, '.cache/ag-ci-replay/green'), proof = x.sha('my-app', 'feature/after-midnight'); mkdirSync(green, { recursive: true }); writeFileSync(join(green, `${proof}.json`), JSON.stringify({ sha: proof, at: '2026-12-30T19:30:00Z', ok: true })); utimesSync(join(green, `${proof}.json`), new Date(NOW - 30 * MIN), new Date(NOW - 30 * MIN));
  const { openBranches } = await src('branches.mjs'); let clock = NOW; const b = openBranches({ config, example: example(), dataDir, home, env: x.env, now: () => clock }); await b.watch(); for (let i = 0; i < 6000 && b.view().reading; i++) await new Promise((r) => setTimeout(r, 5));
  const rows = (v) => ({ machines: v.machines, repos: v.repos.map((r) => ({ name: r.name, counts: r.counts, read: r.read, rows: [...r.rows, ...r.done].map(({ tip, tipAt, movedAt, id, runs, trail, ...row }) => ({ ...row, runs: JSON.parse(JSON.stringify(runs ?? null)?.replaceAll(proof, '<sha>') ?? 'null'), branch: row.branch })) })) });
  out['/api/branches'] = rows(b.view()); out['/api/branches today'] = (await b.windowed('today')).repos.map((r) => r.rows.map((y) => y.branch).sort()); clock = NOW;

  // the words of the page files
  const F = await page('flow.js'), agents = out.listAgents.all.map(([id, machine]) => ({ id, machine, state: 'active' }));
  out['machine labels'] = [null, 'mac', 'agbox'].map((m) => F.machineLabel(m)); out['this machine by its stored name'] = F.machineLabel(agents.find((a) => a.id === 'zz-here').machine);
  out['machine chips'] = F.machineChips(agents, [{ name: 'mac', seenAt: now, stale: false }, { name: 'agbox', seenAt: now - H, stale: true }], now);
  const word = []; for (const mac of [{ synced: true, flow: 'advanced' }, { synced: false, flow: null }, { synced: false, flow: 'medium' }]) { const document = makeDocument(), el = document.createElement('div'), sw = (await page('flowswitch.js')).mountFlowSwitch({ document, el, call: async () => ({ flow: 'advanced', canSwitch: true, mac }), schedule: () => () => {} }); await sw.refresh(); /* T-0449: the note of the other machine stands in the opened menu */ await document.fire(el.querySelector('[data-flow-chip]'), 'click', { button: 0 }); word.push(document.getElementById('flowMenu').querySelector('[data-flow-mac]').textContent); }
  out['the flow switch'] = word;
  const org = { orgId: 'zz-org', company: 'Made-up Company', emails: [], endsAt: '2026-12-31T00:00:00Z', signIns: 1, created: 0, edited: 0, viewed: 0, clicks: 'not tracked', lastSignIn: '2026-12-30T20:00:00Z', lastActivity: null, daily: [{ day: '2026-12-29', signIns: 1, actions: 0, views: 0 }] };
  out['the usage tab'] = textOf((await page('usage.js')).usageView(makeDocument(), { orgs: [org], readAt: '2026-12-30T20:00:00Z', refreshMinutes: 180 }, { now: NOW }));
  const us = await src('usage.mjs'); let sent = ''; const usage = us.createUsage({ run: async (s) => { sent = s; return '[]'; }, ...(site ? { tz: site.timeZone } : {}), setTimer: () => null }); await usage.refresh(); out['the usage question'] = sent;
  // the sign-in page, as both listeners name it
  const html = readFileSync(join(ROOT, 'public', 'login.html'), 'utf8'), { namedPage } = await src('signin.mjs'); out['the sign-in page'] = (namedPage ? namedPage(html, config) : html).replace(/<style>[\s\S]*<\/style>|<script>[\s\S]*<\/script>|<link[^>]*>/g, '');
  return masked(out, x.top);
}
