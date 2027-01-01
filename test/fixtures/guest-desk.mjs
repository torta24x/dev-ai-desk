// Fixture for T-0256 (GVW-T7, T8, T9 and e2e/guest-view-page.mjs): one marked scratch desk behind its two real listeners on 127.0.0.1.
// Every name, folder and address is made up; nothing of the live desk is read. Projects: zzlamp is open; zzvault is private; zzattic is in
// no list; zzkeyless has a row without the word private. A mark (MARKS) stands in each thing that a guest may not get.
// Two ways in: signIn false = today's desk (x-desk-user on the local door), true = the sign-in of T-0269 on both doors (test/fixtures/signin-doors.mjs).
import { request } from 'node:http';
import { PINS } from './pins.mjs'; // T-0425: this test holds what OUR desk shows
import { gunzipSync } from 'node:zlib';
import { mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { FLOW_CONFIG, MIN, openDb, putAgent, putTask } from './pse/flow-rows.mjs';
import { PASS, ROOT, doorsDesk, signInConfig } from './signin-doors.mjs';

export { PASS, ROOT };
export const OPEN = 'zzlamp', VAULT = 'zzvault', ATTIC = 'zzattic', KEYLESS = 'zzkeyless';
export const OPEN_WORDS = 'Bright lamp for the hall';
export const UNKNOWN_KEY = 'T-0999', HIDDEN_KEYS = ['T-0002', 'T-0003', 'T-0004', 'T-0005'];
export const HOME = '/home/zz-maker/zz-folder', ADDRESS = '192.0.2.17:4780', BOX = 'zz-box7', HOST = 'zz-host-9';
const marks = {}; const m = (name) => (marks[name] = `zzmark-${name}`);
// label -> the text that must never be in an answer to a guest. The names of the projects, folders, machines and addresses are marks too.
export const MARKS = marks;
Object.assign(marks, { 'private project': VAULT, 'project in no list': ATTIC, 'project with no private key': KEYLESS, 'home folder': '/home/zz-maker', 'work folder': 'zz-checkouts', 'machine address': '192.0.2.17',
  'plain link': 'zz-inner.example.test', 'machine in the inbox': BOX, 'this machine': HOST, 'hidden agents': 'zz-hid-', 'private tokens': '8181818', 'tokens in no list': '9292929' });

export const guestConfig = (over = {}) => signInConfig({ signIn: undefined, title: 'Made-up Desk', pipelineGraphFile: PINS.pipelineGraphFile, branches: { enabled: true, repos: [
  { name: OPEN, dir: `${HOME}/${OPEN}`, private: false, dev: 'origin/zz-open-trunk', main: 'origin/main', remote: 'origin' },
  { name: VAULT, dir: `${HOME}/${VAULT}`, private: true, dev: `origin/${m('private-base')}`, main: 'origin/main', remote: 'origin' },
  { name: KEYLESS, dir: `${HOME}/${KEYLESS}`, dev: 'origin/dev', main: 'origin/main', remote: 'origin' }] }, ...over });

// The tickets, through the store's own calls. T-0001 open and running · T-0002 private · T-0003 in no list · T-0004 no project ·
// T-0005 no private key · T-0006 open now, private before · T-0007 open, with every hidden thing in its text · T-0008 open, with a pause file.
export function seedTickets(store, pauseDir) {
  const make = (words, repo, mark, more = {}) => { const t = store.createTicket({ version: mark ? m(`${mark}-version`) : 'Version one', category: mark ? m(`${mark}-category`) : 'House', feature: mark ? m(`${mark}-feature`) : 'Lamps', name: words, repo, ownerWords: words, prompt: `Build ${words}`, ...more }, 'owner1'); return t.key; };
  const build = (key, branch) => { store.update(key, { agent: 'agent1', model: 'opus', branch, fields: { repeatCheck: 'clear' } }, 'owner1'); store.move(key, 'ready', 'agent1'); store.move(key, 'building', 'agent1'); };
  const hidden = (mark, repo) => { const key = make(m(`${mark}-name`), repo, mark, { ownerWords: m(`${mark}-words`), prompt: m(`${mark}-prompt`), acceptance: m(`${mark}-acceptance`), fields: { snippet: m(`${mark}-field`) } });
    build(key, `feature/${m(`${mark}-branch`)}`); store.claim(key, [`src/${m(`${mark}-claim`)}.mjs`], 'agent1'); return key; };
  build(make(OPEN_WORDS, OPEN), 'feature/open-lamp');
  hidden('vault', VAULT); hidden('attic', ATTIC); hidden('norepo', null); hidden('keyless', KEYLESS);
  const moved = make(m('old-name'), VAULT, 'old', { ownerWords: 'first words', prompt: 'first prompt' });
  store.update(moved, { ownerWords: 'second words', prompt: 'second prompt', name: m('old-second-name') }, 'owner1'); store.move(store.update(moved, { fields: { repeatCheck: 'clear' } }, 'owner1').key, 'ready', 'agent1', { note: m('old-note') });
  store.update(moved, { repo: OPEN, name: 'Lamp that moved in', version: 'Version one', category: 'House', feature: 'Lamps' }, 'owner1'); store.update(moved, { priority: 'high' }, 'owner1');
  make('Lamp with a story', OPEN, null, { ownerWords: `as in ${VAULT} and T-0002, folder ${HOME}/notes, desk at http://zz-inner.example.test:9000/x and ${ADDRESS}, https://example.test/open stays`,
    fields: { note: `see T-0003 and personal-${VAULT}`, promptLoop: [{ step: 'plan', note: `read ${HOME}/plan.md of T-0002` }], asks: [{ n: 1, item: `ask of T-0002 in ${VAULT}`, who: 'agent', state: 'next' }] } });
  const paused = make('Lamp that waits', OPEN); build(paused, 'feature/lamp-that-waits');
  writeFileSync(join(pauseDir, `${paused}-one.md`), 'saved work'); writeFileSync(join(pauseDir, `${paused}-two.md`), 'saved work');
  store.update(paused, { fields: { pauseFile: `data/pause/${paused}-one.md` } }, 'agent1');
}

// The rows of the Flow collector. Ids of hidden agents begin with zz-hid-.
export function seedFlow(db, folder, now) {
  const cwd = (name) => join(folder, name), at = (min) => now - min * MIN;
  const row = (id, o) => putAgent(db, { id, session: id, state: 'active', started: at(40), last: at(1), branch: 'feature/open-lamp', files: [`${HOME}/a.txt`], ...o });
  const secret = (id, mark, o) => row(id, { description: m(`${mark}-agent-text`), doing: m(`${mark}-doing`), prompt: m(`${mark}-agent-prompt`), result: m(`${mark}-result`), blocked: m(`${mark}-blocked`), branch: m(`${mark}-agent-branch`), model: m(`${mark}-model`), ...o });
  row('zz-open-lead', { ticket: 'T-0001', repo: OPEN, cwd: cwd(OPEN), prompt: `Read ${HOME}/plan.md at ${ADDRESS}, then T-0002`, result: `wrote ${HOME}/a.txt` });
  row('zz-open-build', { session: 'zz-open-lead', parent: 'zz-open-lead', kind: 'helper', name: 'build T-0001: W1 lamp', ticket: 'T-0001', repo: OPEN, cwd: cwd(OPEN), machine: BOX });
  secret('zz-hid-vault', 'flow-vault', { ticket: 'T-0002', repo: VAULT, cwd: cwd(VAULT) });
  secret('zz-hid-kid', 'flow-kid', { session: 'zz-hid-vault', parent: 'zz-hid-vault', kind: 'helper', ticket: 'T-0002', repo: OPEN, cwd: cwd(OPEN) }); // the open folder, a private ticket
  secret('zz-hid-attic', 'flow-attic', { ticket: 'T-0003', repo: ATTIC, cwd: cwd(ATTIC) }); secret('zz-hid-none', 'flow-none', { ticket: 'T-0004', repo: OPEN, cwd: cwd(OPEN) });
  secret('zz-hid-lone', 'flow-lone', { repo: VAULT, cwd: cwd(VAULT) }); secret('zz-hid-lost', 'flow-lost', { repo: null, cwd: null });
  secret('zz-hid-guest', 'flow-guest', { ticket: 'T-0001', repo: VAULT, cwd: cwd(VAULT) }); // a private folder, an open ticket
  const task = (id, title, ticket) => { putTask(db, { id, finished: at(5), ticket }); db.prepare('UPDATE flow_task SET title = ?, result = ?, prompt = ? WHERE id = ?').run(title, title, title, id); };
  task('zz-open-build', 'open task done', 'T-0001'); task('zz-hid-vault', m('task-vault'), 'T-0002'); task('zz-hid-attic', m('task-attic'), 'T-0003'); task('zz-hid-lone', m('task-lone'), null); task('zz-hid-guest', m('task-guest'), 'T-0001');
}

// The session logs that the activity view reads: one session for each project, in a checkout of its own.
export function writeSession(dir, folder, name, { id, branch, tokens, ms, model = 'claude-opus-zz' }) {
  const p = join(dir, `-p-${name}`); mkdirSync(p, { recursive: true });
  writeFileSync(join(p, `${id}.jsonl`), JSON.stringify({ timestamp: new Date(ms).toISOString(), cwd: join(folder, name), gitBranch: branch, message: { id: `m-${id}`, model, usage: { input_tokens: tokens, output_tokens: 0 } } }) + '\n');
}

const CI_RUN = (id, over = {}) => ({ id, source: 'local', kind: 'replay', name: `run ${id}`, repo: OPEN, branch: 'feature/open-lamp', sha: 'abc1234', starter: { session: m('ci-session'), ticket: null }, ticketKey: null, state: 'running',
  startedAt: '2026-12-25T10:00:00.000Z', endedAt: null, seconds: 5, jobs: [], stamps: null, note: null, command: m('ci-command'), cwd: `${HOME}/ci`, host: HOST, pid: 77, ...over });
export const HIDDEN_RUNS = ['r-vault', 'r-attic', 'r-lent', 'r-started', 'r-nowhere'], OPEN_RUNS = ['r-open', 'r-free'], UNKNOWN_RUN = 'r-zz-nobody';
function fakeCi(dir) {
  const secret = (id, over) => CI_RUN(id, { name: m(`ci-${id}-name`), branch: m(`ci-${id}-branch`), note: m(`ci-${id}-note`), state: 'queued', ...over });
  const runs = [CI_RUN('r-open', { ticketKey: 'T-0001', starter: { session: 'zz-open-lead', ticket: 'T-0001' }, note: `after T-0002 in ${HOME}` }), CI_RUN('r-free', { name: `run after ${VAULT}`, state: 'passed', endedAt: '2026-12-25T10:05:00.000Z' }),
    secret('r-vault', { repo: VAULT, ticketKey: 'T-0002', state: 'running' }), secret('r-attic', { repo: ATTIC }), secret('r-lent', { ticketKey: 'T-0002' }), secret('r-started', { starter: { session: null, ticket: 'T-0003' } }), secret('r-nowhere', { repo: null })];
  const log = join(dir, 'job.log'); writeFileSync(log, `${m('ci-log')} in ${HOME}\n`); const of = (id) => runs.find((r) => r.id === id) ?? null;
  return { runs, config: { publicLogs: true, days: 14, limit: 200, listMs: 1000, runMs: 1000, tailMs: 1000, tailBytes: 4096, downloadMaxBytes: 1e6 }, now: () => Date.parse('2026-12-25T11:00:00Z'),
    list: async () => ({ runs: structuredClone(runs), skipped: 3 }), get: async (id) => structuredClone(of(id)), load: () => ({ load: [7.7, 7.7, 7.7], threads: 24, loadLimit: 18 }),
    jobKeys: async (id) => (of(id) ? ['a'] : null), openLog: async (id, key) => (of(id) && key === 'a' ? { fd: openSync(log, 'r'), size: statSync(log).size, key, name: 'a', running: false } : null) };
}
export const SHOWN = 'aaaaaaaaaaaaaaaa', SECRET = 'bbbbbbbbbbbbbbbb'; // two branch ids
function fakeBranches() {
  const row = (id, branch) => ({ id, branch, subject: `work on ${branch}`, shots: null, features: null, trail: null }); const view = () => ({ enabled: true, shots: true, repos: [{ name: OPEN, private: false, rows: [row(SHOWN, 'feature/open-lamp')] }, { name: VAULT, private: true, rows: [row(SECRET, m('branch-row'))] }] });
  return { enabled: true, view, watch: async () => view(), eventSource: (id) => (id === SECRET ? { name: VAULT } : id === SHOWN ? { name: OPEN } : null), shotSource: () => null };
}

// Everything createDeskServer is given beside the store and the sign-in. root: the code that is tested (a copy in GVW-T9 s4).
export async function deskParts(t, { root = ROOT, dir, cache = false } = {}) {
  const src = (f) => import(pathToFileURL(join(root, 'src', f)).href);
  const folder = join(dir, 'zz-checkouts'), logs = join(dir, 'zz-logs'), inbox = join(dir, 'inbox'), now = Date.now(); for (const d of [logs, inbox, ...[OPEN, VAULT, ATTIC, KEYLESS].map((n) => join(folder, n, '.git'))]) mkdirSync(d, { recursive: true });
  const session = (name, o) => writeSession(logs, folder, name, { ms: now - MIN, ...o });
  session(OPEN, { id: 'zz-session-open', branch: 'feature/open-lamp', tokens: 1111 }); session(VAULT, { id: m('session-vault'), branch: m('session-branch'), tokens: 8181818, model: m('session-model') }); session(ATTIC, { id: m('session-attic'), branch: 'feature/open-lamp', tokens: 9292929 });
  const db = openDb(); t.after(() => db.close()); seedFlow(db, folder, now);
  const sys = { cpu: 5, cores: 4, mem: { used: 1e9, total: 8e9 }, load: [0.5, 0.6, 0.7], top: [{ pid: 9, cpu: 3, mem: 1, cmd: m('process') }] };
  const put = (file, body) => { writeFileSync(join(inbox, file), JSON.stringify(body)); utimesSync(join(inbox, file), new Date(now), new Date(now)); }; put(`${BOX}.json`, { machine: BOX, at: now, agents: [] }); put(`${BOX}.sys`, { machine: BOX, at: now, system: sys, usage: [] });
  const { openFlowCache } = await src('flowapi.mjs'), { openChainFlow } = await src('chain-flow.mjs'), { openSystem } = await src('system-api.mjs');
  const word = join(dir, 'chain-flow'); writeFileSync(word, 'advanced\n'); const chainFlow = openChainFlow({ file: word, logFile: join(dir, 'chain-log.jsonl'), inboxDir: inbox }); chainFlow.current();
  const config = FLOW_CONFIG(); const kept = cache ? openFlowCache({ db, config }) : null; await kept?.refresh();
  const flow = { db, config, inboxDir: inbox, credentialsFile: join(dir, 'no-credentials.json'), chainFlow, status: () => ({ runs: 7, skipped: 2, lastError: `cannot open ${HOME}/x`, lastMs: 31, lastAt: now, running: false }), ...(kept ? { cache: kept } : {}) };
  const pending = { refresh: async () => {}, view: () => ({ total: 4, ci: 2, tickets: [{ key: 'T-0001', name: OPEN_WORDS }, { key: 'T-0002', name: m('pending-name') }], ticketN: 2 }) };
  const system = openSystem({ config: { system: { name: HOST, staleMs: 90000 } }, inboxDir: inbox, pending, sampler: { sample: async () => ({ at: now, ...sys }) } });
  const pipelineFile = join(dir, 'pipeline.json'), item = (state, name) => ({ item: name, node: 'ci', state, branch: name, note: `${HOME}/ci`, links: {} }); writeFileSync(pipelineFile, JSON.stringify({ updatedAt: '2026-12-25T10:00:00Z', items: [item('red', m('pipeline-item'))], runs: [item('red', m('pipeline-run'))] }));
  const reportsFile = join(dir, 'reports.json'); writeFileSync(reportsFile, JSON.stringify({ reports: [{ id: 'one', name: 'Open report', what: 'made up', url: 'https://example.test/r', share: 'public' }, { id: 'two', name: m('report-owner'), what: 'made up', url: 'https://example.test/s', share: 'owner' }, { id: 'three', name: m('report-unmarked'), what: 'made up' }] }));
  const calls = { usage: 0, login: 0 };
  const accounts = { list: () => [{ name: m('account'), email: `${m('account-mail')}@example.test`, live: true }], liveNow: async () => ({ state: 'ok', email: `${m('live-mail')}@example.test` }), startLogin: async () => { calls.login++; return { id: 'x' }; } };
  const usage = { view: () => ({ at: 1, orgs: [{ name: m('customer') }] }), refresh: async () => { calls.usage++; return { at: 2, orgs: [{ name: m('customer') }] }; } };
  const claudeUsage = { watch: async () => ({ accounts: [{ email: `${m('claude-mail')}@example.test` }], top: { rows: [{ repo: VAULT, tokens: 5 }] } }) };
  const ci = fakeCi(dir), branches = fakeBranches(), restarter = { scan: async () => ({ panes: [{ cwd: HOME, id: m('pane') }] }), restart: async () => { throw new Error('never'); } };
  return { more: { flow, activityDir: logs, system, claudeUsage, usage, accounts, restarter, ci, branches, pipelineFile, reportsFile }, db, kept, ci, calls, inbox, now, folder, logs, session };
}

// One request over the wire, no header but these, and the bytes as they came. -> { status, headers, text, json, packed }
export const ask = (port, method, path, headers = {}, body = null) => new Promise((ok, no) => {
  const data = body === null ? null : typeof body === 'string' ? body : JSON.stringify(body);
  const q = request({ agent: false, host: '127.0.0.1', port, method, path, headers: { host: `127.0.0.1:${port}`, ...(data === null ? {} : { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) }), ...headers } }, (r) => {
    const parts = []; r.on('data', (d) => parts.push(d)); r.on('end', () => { const raw = Buffer.concat(parts), packed = r.headers['content-encoding'] === 'gzip', text = (packed && raw.length ? gunzipSync(raw) : raw).toString('utf8');
      let json = null; try { json = JSON.parse(text); } catch { /* no JSON */ } ok({ status: r.statusCode, headers: r.headers, text, json, packed }); }); });
  q.on('error', (e) => no(new Error(`${method} ${path}: ${e.message}`))); q.end(data ?? undefined);
});
const rowsOf = (file) => { const db = new DatabaseSync(file, { readOnly: true }); try { return JSON.stringify(['levels', 'tickets', 'history', 'claims'].map((n) => db.prepare(`SELECT * FROM ${n}`).all())); } finally { db.close(); } };

// -> { callers: { name: call(method, path, { body, headers }) }, guests: [names], others: [names], store, state(), ... }
// person: a caller who is no owner and may change tickets as a guest (sign-in off only; a view user is refused each change by the sign-in).
export async function guestDesk(t, { signIn = false, root = ROOT, cache = false, over = {}, ticket = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'desk-gvw-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const pauseDir = join(dir, m('pause-folder')); mkdirSync(pauseDir);
  const callers = {}; let desk, parts, db; const out = { dir, pauseDir, callers };
  const on = (name, port, headers) => { callers[name] = (method, path, { body = null, headers: more = {} } = {}) => ask(port, method, path, { ...headers, ...(method === 'GET' ? {} : { origin: `http://127.0.0.1:${port}` }), ...more }, method === 'GET' ? null : body ?? {}); };
  if (signIn) {
    parts = await deskParts(t, { dir, cache });
    desk = await doorsDesk(t, { config: guestConfig({ signIn: { enabled: true }, pauseDir, ...over }), more: parts.more, ticket: false }); if (ticket) seedTickets(desk.store, pauseDir); db = desk.files.db;
    for (const door of ['local', 'public']) for (const [who, name] of [['viewer1', 'view user'], ['owner1', 'admin']]) on(`${name}, ${door} door`, desk.port[door], { cookie: await desk.cookieOf(door, who) });
    on('agent with its token', desk.port.local, { authorization: `Bearer ${desk.token('agent1')}` });
    Object.assign(out, { store: desk.store, port: desk.port, guests: ['view user, local door', 'view user, public door'], others: ['admin, local door', 'admin, public door', 'agent with its token'], owners: ['admin, local door', 'admin, public door'] });
  } else {
    const src = (f) => import(pathToFileURL(join(root, 'src', f)).href); const { openStore, withTransitions } = await src('store.mjs'), { createDeskServer } = await src('server.mjs'), { openPasscodes } = await src('auth.mjs');
    const example = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8')); const { signIn: _off, ...config } = guestConfig({ pauseDir, ...over });
    db = join(dir, 'desk.sqlite'); const store = openStore(db, withTransitions(config, example.transitions ?? [])); if (ticket) seedTickets(store, pauseDir);
    parts = await deskParts(t, { root, dir, cache }); const passcodes = openPasscodes(join(dir, 'passcodes.json')); for (const who of ['owner1', 'viewer1']) passcodes.set(who, PASS(who));
    const servers = [createDeskServer(store, parts.more), createDeskServer(store, { ...parts.more, publicMode: true, passcodes })]; for (const s of servers) await new Promise((r) => s.listen(0, '127.0.0.1', r));
    t.after(() => { for (const s of servers) { s.closeAllConnections(); s.close(); } store.close(); }); const [local, open] = servers.map((s) => s.address().port);
    const cookie = async (who) => { const r = await ask(open, 'POST', '/login', {}, { user: who, passcode: PASS(who) }); if (r.status !== 200) throw new Error(`${who}: ${r.status}`); return r.headers['set-cookie'][0].split(';')[0]; };
    on('public guest', open, { cookie: await cookie('viewer1') }); on('public owner', open, { cookie: await cookie('owner1') }); on('local owner', local, { 'x-desk-user': 'owner1' }); on('local agent', local, { 'x-desk-user': 'agent1' });
    on('local person', local, { 'x-desk-user': 'viewer1' }); on('local owner through a relay', local, { 'x-desk-user': 'owner1', 'x-forwarded-for': '198.51.100.7', 'cf-connecting-ip': '198.51.100.7', via: '1.1 made-up' });
    Object.assign(out, { store, port: { local, public: open }, guests: ['public guest'], others: Object.keys(callers).filter((n) => n !== 'public guest'), owners: ['public owner', 'local owner', 'local owner through a relay'] });
  }
  return Object.assign(out, { ...parts, state: () => rowsOf(db), inboxFiles: () => readdirSync(parts.inbox).filter((f) => f.startsWith('refresh-')) });
}
// Every mark that stands in the text, as "label (mark)".
export const found = (text, list = marks) => Object.entries(list).filter(([, mark]) => text.includes(mark)).map(([label, mark]) => (label === mark ? label : `${label} (${mark})`));
