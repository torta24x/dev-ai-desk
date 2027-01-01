// PRT-T4 [sev:critical] Dev Desk T-0425: our own desk, with the pins in its config, answers exactly as before the literals left the code.
// Owner words (2027-01-01, verbatim): "as of now the dev desk is ... in hard way connected to our Q server, our Mac, our login IDs. So I want dev desk
// in the future to be improved in such a way that anyone can start using it".
// §1 with test/fixtures/pins-t0425.json in the config: board, flow, branches, CI, system, pipeline, sign-in page and page words equal the recording of ec4380c
// §2 without the pins the same data names nothing of ours; a row stored as "qserver" reads as this machine, whatever this machine is called
// §3 scripts/pin-config.mjs: names only, only absent keys, a copy of before, and a second run adds nothing
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PINNED_SITE, PINS, PINS_FILE, withPins } from './fixtures/pins.mjs';
import { BEFORE, ROOT, recordAnswers } from './prt-t4-kit.mjs';
import { openDb, putAgent } from './fixtures/pse/flow-rows.mjs';
import { listAgents, getAgent } from '../src/collector.mjs';
import { boardConfig } from '../src/board-config.mjs';
import { strongTicket } from '../src/auto-move.mjs';

// The names that the rows of an old desk carry are its own config too: with none, a row stored under such a name is another machine.
const OLD_NAMES = { flow: { oldNames: PINS.flow.oldNames } };
// 2027-01-01 (T-0425): the example graph names no cloud any more; the words of our own graph are a file of our own, named by the config.
const OUR_GRAPH = join(ROOT, 'test', 'fixtures', 'prt-t4-graph.json');
test('PRT-T4 §1 with the pins every answer is the one of before', { timeout: 120000 }, async (t) => {
  const was = JSON.parse(readFileSync(BEFORE, 'utf8')).answers, now = await recordAnswers(t, { config: withPins({ pipelineGraphFile: OUR_GRAPH }) });
  assert.deepEqual(Object.keys(now).sort(), Object.keys(was).sort()); assert.ok(Object.keys(was).length >= 40);
  for (const [name, answer] of Object.entries(was)) assert.deepEqual(now[name], answer, name);
});
test('PRT-T4 §1 the one new key of the board answer holds the names, and a guest gets no machine', () => {
  const config = withPins({ users: ['owner'], owners: ['owner'] }); assert.deepEqual(boardConfig(config).site, PINNED_SITE);
  const guest = boardConfig(config, { guest: true }).site; assert.deepEqual(guest, { timeZone: PINS.timeZone, locale: PINS.locale });
});

test('PRT-T4 §2 without the pins the same data names nothing of ours', { timeout: 120000 }, async (t) => {
  const now = await recordAnswers(t, { config: OLD_NAMES }); assert.deepEqual(now['/api/pipeline'], { off: true });
  assert.deepEqual(now['/api/branches'].machines.map(({ name, label, state }) => [name, label, state]), [['local', 'This machine', 'live']]);
  assert.deepEqual(now['/api/ci/runs'].body.runs, [], 'no folder of ours is read'); assert.ok(now['/api/branches'].repos[0].rows.every((r) => r.cells.proof.s !== 'green'), 'no replay stamp of ours is read'); assert.deepEqual(now['machine labels'].slice(0, 1), ['This machine']);
  assert.deepEqual(now.listAgents.all.map(([, m]) => m), ['local', 'mac', 'agbox', 'local']); assert.deepEqual(now['the flow switch'], ['', '', '']);
  assert.match(now['the sign-in page'], /<title>Dev-orch - sign in<\/title>[\s\S]*<h1>Dev-orch<\/h1>[\s\S]*Tickets, agents and activity\./); assert.doesNotMatch(now['the sign-in page'], /\{\{/);
  const { ['the flow switch']: _, ...rest } = now; assert.doesNotMatch(JSON.stringify(rest), /QServer|Maple|AC_ERP|my-ops|Asia\/Kolkata|"Mac /);
});
test('PRT-T4 §2 a CI folder that the config names, with no project: a run has the name of its own folder, or none', { timeout: 120000 }, async (t) => {
  const { nightlyDir, replayRoots, runsDir } = PINS.ci, now = await recordAnswers(t, { config: { ci: { nightlyDir, replayRoots, runsDir } } }), runs = now['/api/ci/runs'].body.runs, of = (id) => runs.find((r) => r.id.startsWith(id));
  assert.deepEqual([of('nightly-').repo, of('replay-20261207-232458-2').repo, now[`/api/ci/runs/${of('nightly-').id}`].body.source, now[`/api/ci/runs/${of('gate-').id}`].body.source], [null, 'zz-tree', 'local', 'local']);
});
test('PRT-T4 §2 a row stored as "qserver" is this machine, under the id local and under the id qserver', (t) => {
  const db = openDb(); t.after(() => db.close()); const row = (id, machine) => putAgent(db, { id, state: 'active', machine, branch: 'feature/one' });
  row('zz-null', null); row('zz-alias', 'qserver'); row('zz-id', 'local'); row('zz-other', 'mac');
  for (const [config, id, mine] of [[OLD_NAMES, 'local', ['zz-alias', 'zz-id', 'zz-null']], [withPins({}), 'qserver', ['zz-alias', 'zz-null']]]) {
    const all = Object.fromEntries(listAgents(db, { config }).map((a) => [a.id, a.machine])); assert.deepEqual([all['zz-null'], all['zz-alias'], all['zz-other']], [id, id, 'mac'], id);
    for (const asked of [id, 'qserver']) assert.deepEqual(listAgents(db, { machine: asked, config }).map((a) => a.id).sort(), mine, `${id} asked as ${asked}`);
    assert.deepEqual(listAgents(db, { machine: 'mac', config }).map((a) => a.id), ['zz-other']); assert.equal(getAgent(db, 'zz-alias', { config }).machine, id);
    const tickets = [{ key: 'T-0001', branch: 'feature/one', status: 'ready' }]; const ticketOf = (machine) => strongTicket({ id: 'x', name: 'x', branch: 'feature/one', machine }, new Map(), tickets, config);
    assert.deepEqual([null, 'qserver', id, 'mac'].map(ticketOf), ['T-0001', 'T-0001', 'T-0001', null], id);
  }
});

const run = (...args) => spawnSync(process.execPath, ['--no-warnings', join(ROOT, 'scripts', 'pin-config.mjs'), ...args, ...(args.length ? ['--pins', PINS_FILE] : [])], { encoding: 'utf8' });
test('PRT-T4 §2 with no old names in the config such a row is not this machine', (t) => {
  const db = openDb(); t.after(() => db.close()); putAgent(db, { id: 'zz-alias', state: 'active', machine: 'qserver', branch: 'feature/one' }); assert.equal(getAgent(db, 'zz-alias', { config: {} }).machine, 'qserver'); assert.deepEqual(listAgents(db, { machine: 'local', config: {} }), []);
});
test('PRT-T4 §3 pin-config: names only, absent keys only, a copy of before, and nothing the second time', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'prt-t4-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const file = join(dir, 'config.json');
  const mine = { users: ['owner'], title: 'Made-up Desk', locale: null, flow: { refreshMs: 5, localMachine: { id: 'zz-box', label: 'Box' } }, ci: false, paths: { claudeDir: '~/zz-private-folder' } }, text = JSON.stringify(mine); writeFileSync(file, text, { mode: 0o600 });
  const dry = run('--config', file); assert.equal(dry.status, 0, dry.stderr); assert.equal(readFileSync(file, 'utf8'), text); assert.deepEqual(readdirSync(dir), ['config.json']);
  const keys = Object.keys(JSON.parse(readFileSync(PINS_FILE, 'utf8')).config), ci = keys.filter((k) => k.startsWith('ci.')), absent = keys.filter((k) => !['title', 'locale', 'flow.localMachine', ...ci].includes(k));
  assert.equal(dry.stdout, `would add\n${absent.map((k) => `  ${k}\n`).join('')}cannot add, the key above it is no object\n${ci.map((k) => `  ${k}\n`).join('')}read from now on: check these\n  paths.claudeDir\n  locale\n`);
  for (const value of ['zz-private-folder', 'my-ops', 'Kolkata']) assert.ok(!dry.stdout.includes(value), value);
  const wrote = run('--config', file, '--write'); assert.equal(wrote.status, 0, wrote.stderr); assert.equal(readFileSync(`${file}.before-t0425`, 'utf8'), text);
  const after = JSON.parse(readFileSync(file, 'utf8')); assert.deepEqual(after, { ...withPins(mine), ci: false }); assert.equal(statSync(file).mode & 0o777, 0o600);
  const bytes = readFileSync(file, 'utf8'), again = run('--config', file, '--write'); assert.equal(again.status, 0); assert.match(again.stdout, /^nothing to add\n/); assert.equal(readFileSync(file, 'utf8'), bytes);
  assert.equal(run('--config', join(dir, 'none.json')).status, 2); assert.equal(run().status, 2); const bare = spawnSync(process.execPath, ['--no-warnings', join(ROOT, 'scripts', 'pin-config.mjs'), '--config', file], { encoding: 'utf8' }); assert.equal(bare.status, 2, 'with no list it does nothing'); assert.match(bare.stderr, /--pins <list>/);
});
test('PRT-T4 §3 each pin is a key that a file of the desk reads', () => {
  const src = execFileSync('grep', ['-rhoE', 'localMachine|oldNames|machines|tagline|title|timeZone|locale|dayZone|replayHome|runsDir|replayRoots|nightlyDir|project|pipelineFile|pipelineGraphFile', join(ROOT, 'src')], { encoding: 'utf8', maxBuffer: 1 << 24 }), words = new Set(src.split('\n'));
  for (const key of Object.keys(JSON.parse(readFileSync(PINS_FILE, 'utf8')).config)) assert.ok(words.has(key.split('.').pop()), key);
});

// §4 the one-time import (A27, the side of this script): a desk-connectors.json made from a config; with those connectors the config is the same object
const FULL = () => withPins({ users: ['owner'], owners: ['owner'], paths: { claudeDir: '~/.claude-work' }, usage: { envFile: '/srv/zz-secret/env' }, inbox: { tokenHashes: { buildbox: 'a'.repeat(64) } },
  branches: { enabled: true, repos: [{ name: 'my-app', dir: '/home/someone/my-app', remote: 'origin', github: 'someone/my-app', ghDir: '~/.config/gh-someone', dev: 'origin/main', ci: ['test'], deploy: { kind: 'ssh', host: 'server.example.com', path: '/srv/app/last-sha', from: 'dev' } },
    { name: 'my-site', dir: '/home/someone/my-site', github: 'someone/my-site', private: false, deploy: { kind: 'ssh', host: 'server.example.com', path: '/srv/site/last-sha' } }, { name: 'odd/name', dir: '/home/someone/odd' }] },
  githubSync: { enabled: false, accounts: [{ login: 'someone', dir: '~/.config/gh-someone' }, { login: 'other-one', dir: '~/.config/gh-other' }] } });
test('PRT-T4 §4 connectors-from-config: a good file, no secret, and the overlay gives the same config back', async (t) => {
  const { connectorsFrom } = await import('../scripts/connectors-from-config.mjs'), { checkFile, overlay } = await import('../src/connectors-contract.mjs');
  const config = FULL(), before = structuredClone(config), { file, left } = connectorsFrom(config); assert.deepEqual(config, before);
  assert.deepEqual(checkFile(file).faults, []); assert.deepEqual(left, ['repo 3: bad_name']); assert.equal(overlay(config, file.connectors), config, 'the same object');
  assert.deepEqual(file.connectors.map((c) => [c.kind, c.name]), [['claude', 'Claude'], ['server', 'server.example.com'], ['server', 'server.example.com 2'], ['github', 'someone'], ['github', 'other-one'], ['repo', 'my-app'], ['repo', 'my-site']]);
  assert.deepEqual(file.connectors[5], { kind: 'repo', name: 'my-app', path: '/home/someone/my-app', remote: 'origin', github: 'someone/my-app', dev: 'origin/main', ci: ['test'], server: 'server.example.com', private: true });
  assert.ok(file.connectors.filter((c) => c.kind === 'github').every((c) => c.token === 'set later')); assert.doesNotMatch(JSON.stringify(file), /zz-secret|aaaa/);
  const off = FULL(); delete off.branches.enabled; delete off.paths; const quiet = connectorsFrom(off); assert.equal(overlay(off, quiet.file.connectors), off); assert.ok(!quiet.file.connectors.some((c) => ['repo', 'claude'].includes(c.kind)));
  const dir = mkdtempSync(join(tmpdir(), 'prt-t4-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const path = join(dir, 'config.json'); writeFileSync(path, JSON.stringify(config));
  const said = spawnSync(process.execPath, ['--no-warnings', join(ROOT, 'scripts', 'connectors-from-config.mjs'), '--config', path], { encoding: 'utf8' }); assert.equal(said.status, 0, said.stderr); assert.deepEqual(JSON.parse(said.stdout), file); assert.match(said.stderr, /left out: repo 3: bad_name/);
});

// §5 the rules round the moved names: the inbox door, the machine whose flow word is read, the graph file, the end of a round, a zone that is none
test('PRT-T4 §5 the inbox door: the two old names stop the start as before, a new reserved name is left out with one line', async (t) => {
  const { openInbox } = await import('../src/inbox-api.mjs'), { siteOf } = await import('../src/connectors-contract.mjs'), dir = mkdtempSync(join(tmpdir(), 'prt-t4-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const hash = 'a'.repeat(64);
  for (const m of ['mac', 'qserver', 'reports']) assert.throws(() => openInbox({ dir, hashes: { [m]: hash }, old: siteOf(withPins({})).old }), /is reserved and is never written/, m);
  const said = [], door = openInbox({ dir, hashes: { local: hash, github: hash, zzbox: hash, other: hash }, local: 'zzbox', log: (l) => said.push(l) });
  assert.deepEqual(said, ['local', 'github', 'zzbox'].map((m) => `inbox.tokenHashes: ${m} is reserved, left out`)); assert.equal(door.on, true);
  assert.equal(openInbox({ dir, hashes: { zzbox: hash }, local: 'zzbox', log: () => {} }).on, false); assert.ok(!said.join().includes('aaaa'));
});
test('PRT-T4 §5 the flow word of the other machine: the first of flow.machines, none listed = none read', async (t) => {
  const { openDeskChainFlow } = await import('../src/chainflow-api.mjs'), home = mkdtempSync(join(tmpdir(), 'prt-t4-')); t.after(() => rmSync(home, { recursive: true, force: true }));
  for (const [f, word] of [['mac.json', 'medium'], ['laptop.json', 'advanced'], ['chain-word', 'advanced']]) writeFileSync(join(home, f), f.endsWith('json') ? JSON.stringify({ chainFlow: word }) : word);
  const mac = (flow) => openDeskChainFlow({ config: { chainFlowFile: join(home, 'chain-word'), flow }, home, dataDir: home, inboxDir: home }).mac();
  assert.deepEqual([mac({ machines: [{ id: 'laptop' }, { id: 'mac' }] }), mac({ machines: [{ id: 'mac' }] })].map(({ flow, synced }) => [flow, synced]), [['advanced', true], ['medium', false]]);
  assert.deepEqual(mac({}), { flow: null, at: null, synced: false }); assert.deepEqual(mac({ machines: [{ id: '../laptop' }] }), { flow: null, at: null, synced: false });
});
test('PRT-T4 §5 the pipeline: no graph file, a bad one, a relative one, and where the state file is', async (t) => {
  const { openPipeline, GRAPHS } = await import('../src/pipeline.mjs'), dir = mkdtempSync(join(tmpdir(), 'prt-t4-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const said = [], log = (l) => said.push(l), open = (config, more = {}) => openPipeline({ config, dataDir: dir, home: dir, log, ...more });
  assert.deepEqual(open({}).answer(), { off: true }); assert.deepEqual(said, []); assert.equal(open({}).file, join(dir, 'pipeline-state.json')); assert.equal(open({ pipelineFile: '~/x.json' }).file, join(dir, 'x.json')); assert.equal(open({ pipelineFile: '~/x.json' }, { file: '/zz/y.json' }).file, '/zz/y.json');
  writeFileSync(join(dir, 'bad.json'), '{"graphs":[{"id":"a","nodes":[{"id":"n"}],"edges":[{"from":"n","to":"gone"}]}]}');
  for (const f of ['~/none.json', '~/bad.json']) assert.deepEqual(open({ pipelineGraphFile: f }).answer(), { off: true }, f); assert.equal(said.length, 2); assert.match(said[1], /an edge names a node that is not there; the Deploy tab is off$/);
  const on = open({ pipelineGraphFile: 'examples/pipeline/graph.example.json' }); assert.deepEqual(on.answer().graphs, GRAPHS); assert.equal(on.answer().missing, true); assert.ok(GRAPHS.length === 2);
  const own = { graphs: [{ id: 'mine', title: 'Mine', nodes: [{ id: 'one', label: 'One' }], edges: [] }] }; writeFileSync(join(dir, 'own.json'), JSON.stringify(own)); writeFileSync(join(dir, 'pipeline-state.json'), JSON.stringify({ items: [{ item: 'a', node: 'one', state: 'red' }, { item: 'b', node: 'ci', state: 'red' }], runs: [] }));
  const mine = open({ pipelineGraphFile: '~/own.json' }).answer(); assert.deepEqual([mine.graphs, mine.items.map((i) => i.item), mine.red.nodes], [own.graphs, ['a'], ['one']], 'a row is kept when its node is on this graph');
});
test('PRT-T4 §5 idle() of the Branches reader ends when no round runs; dayZone wins over timeZone, and a word that is no zone over neither', async (t) => {
  const { box, NOW, H } = await import('./helpers/bwn-box.mjs'), { openBranches } = await import('../src/branches.mjs'); const x = box(t, 'prt-t4-'); x.init('my-app'); x.cut('my-app', 'feature/one', 'main', NOW - 3 * H); x.commit('my-app', 'one', NOW - 3 * H); x.leave('my-app');
  const open = (config) => openBranches({ config: { ...config, branches: { enabled: true, repos: [{ name: 'my-app', dir: join(x.top, 'my-app'), main: 'main' }], ...config.branches } }, example: {}, dataDir: join(x.top, 'data'), home: join(x.top, 'home'), env: x.env, now: () => NOW });
  const b = open({}); await b.idle(); b.look(); assert.equal(b.view().reading, true); await b.idle(); assert.equal(b.view().reading, false); assert.ok(b.view().repos[0].rows.length > 0);
  const today = async (config) => { const r = open(config); r.look(); await r.idle(); return (await r.windowed('today', { peek: true })).repos[0].rows.length; }; // NOW = 20:00 in UTC, 01:30 the next day in Kolkata; the work is 3 hours old
  assert.deepEqual([await today({ timeZone: 'UTC' }), await today({ timeZone: 'Asia/Kolkata' }), await today({ timeZone: 'UTC', branches: { dayZone: 'Asia/Kolkata' } }), await today({ timeZone: 'Asia/Kolkata', branches: { dayZone: 'No/Such' } })], [1, 0, 0, 0]);
});
