// A real desk (node src/server.mjs) with every module on, for MOD-T101 and MOD-T102. A helper, not a test. Made-up data only, a port of its own, folders of its own.
// gh, ssh, docker and claude are programs of this folder that answer at once, so nothing of this machine is asked and nothing leaves it.
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PASS, gitFolder, startConnectorDesk } from './fixtures/connectors-desk.mjs';
import { KINDS } from '../src/modules/contract.mjs';

// public takes effect at the next start and signin is a setting: both have no "off" on a running desk. Every other kind has.
export const LIVE = KINDS.filter((k) => !['public', 'signin'].includes(k));
const CONNECTORS = { version: 1, connectors: [{ id: 'c_000000000001', kind: 'server', name: 'zz box', host: 'server.example.com', port: 22, user: 'someone', keyPath: '/home/someone/.ssh/zz' }] };
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(what, ask, ms = 60_000) { for (const end = Date.now() + ms; ;) { const got = await ask(); if (got) return got; if (Date.now() > end) throw new Error(`not in time: ${what}`); await nap(40); } }

// off: kinds that this desk starts without (modules.json says so, as the page writes it). env: more variables.
export async function everyModuleOn({ off = [], env = {} } = {}) {
  const d = await startConnectorDesk({ startIt: false, withPublic: false, connectorsFile: CONNECTORS, env });
  try {
    for (const tool of ['docker', 'claude']) { writeFileSync(join(d.fake.dir, tool), '#!/bin/sh\nexit 0\n'); chmodSync(join(d.fake.dir, tool), 0o755); }
    const repo = await gitFolder(join(d.home, 'my-app')), at = new Date(Date.now() - 3_600_000), log = join(d.home, '.claude', 'projects', '-zz-my-app'); mkdirSync(log, { recursive: true }); mkdirSync(join(d.home, 'docs'));
    writeFileSync(join(d.home, 'docs', 'a.md'), '# One page\n'); writeFileSync(join(d.home, 'zz.env'), 'DATABASE_URL=made-up\n');
    const file = join(log, 'aaaaaaaa-0000-4000-8000-000000000001.jsonl'); writeFileSync(file, `${JSON.stringify({ type: 'user', cwd: repo, message: { role: 'user', content: 'hello from a made-up session' }, timestamp: at.toISOString() })}\n`); utimesSync(file, at, at);
    mkdirSync(join(d.board, 'inbox'), { mode: 0o700 }); writeFileSync(join(d.board, 'inbox', 'reports.json'), JSON.stringify({ reports: [{ id: 'zz-trend', name: 'Trend', what: 'made up', url: 'https://example.com/', schedule: 'daily', lastPublished: '2026-12-22', share: 'owner' }] }));
    Object.assign(d.config, { pipelineGraphFile: 'examples/pipeline/graph.example.json', loginCommand: ['true'], limits: { on: true }, system: { claudeUsage: true, machines: [], name: 'Desk' }, ci: { enabled: true, runsDir: join(d.home, 'runs'), github: { enabled: false } },
      docs: { enabled: true, homes: [{ id: 'zz', label: 'ZZ', kind: 'repo', root: join(d.home, 'docs'), include: ['**/*.md'] }] }, prompt: { enabled: true }, tabs: { prompts: true }, chat: { enabled: true }, handover: { enabled: true }, branches: { enabled: true, repos: [{ name: 'my-app', dir: repo, main: 'main' }] },
      usage: { envFile: join(d.home, 'zz.env') }, githubSync: { enabled: true, mode: 'read', board: 'ZZ board', repos: ['someone/my-app'], newAfter: '2026-12-01', accounts: [{ login: 'someone' }] }, inbox: { tokenHashes: { buildbox: createHash('sha256').update('zz').digest('hex') } }, myTime: { enabled: true } });
    writeFileSync(d.configFile, JSON.stringify(d.config)); if (off.length) writeFileSync(join(d.board, 'modules.json'), JSON.stringify({ version: 1, modules: Object.fromEntries(off.map((k) => [k, { on: false }])) }), { mode: 0o600 });
    await d.start(); await settled(d); const rows = (await d.get('/api/modules')).json.modules, odd = rows.filter((r) => LIVE.includes(r.kind) && r.state !== 'on' && !off.includes(r.kind)); if (odd.length) throw new Error(`not on: ${odd.map((r) => `${r.kind} ${r.reason}`).join('; ')}`);
  } catch (e) { await d.stop(); throw e; }
  const act = async (kind, verb, more = {}) => { const r = await d.post(`/api/modules/${kind}/${verb}`, { passcode: PASS('owner1'), ...more }); if (r.status === 200) await settled(d); return r.json ?? { ok: false, status: r.status, text: r.text.slice(0, 200) }; };
  d.disconnect = (kind) => act(kind, 'disconnect', { withDependents: true }); d.connect = (kind) => act(kind, 'connect'); d.rows = async () => (await d.get('/api/modules')).json.modules; return d;
}
// The first reads are done: nothing says "reading". When that takes too long, the error names what still reads.
async function settled(d) {
  let open = []; const json = async (path) => (await d.get(path)).json ?? {};
  await until('the first reads', async () => {
    const on = Object.fromEntries((await json('/api/modules')).modules.map((r) => [r.kind, r.state])), is = (k) => on[k] === 'on', a = await json('/api/activity'), u = await json('/api/usage');
    const busy = { start: Object.values(on).includes('starting'), activity: a.reading || a.stale, flow: is('sessions') && (await json('/api/auto-move')).collectorMs === null, branches: (await json('/api/branches')).reading, docs: (await json('/api/docs')).reading,
      usage: is('usage') && !u.readAt && !u.error };
    open = Object.keys(busy).filter((k) => busy[k]); return !open.length;
  }).catch((e) => { throw new Error(`${e.message}: ${open.join(', ')}; ${d.log.slice(-600)}`); });
}
// The start of every desk of MOD-T101: what its process holds is written down at SIGUSR2. Used with node --import.
if (process.env.ZZ_LEFT && process.argv[1]?.endsWith('server.mjs')) {
  const { leftAfter } = await import('./mod-kit.mjs'); leftAfter(() => new Promise((r) => { process.once('SIGUSR2', r); }), { settleMs: 6000 }).then((left) => writeFileSync(process.env.ZZ_LEFT, JSON.stringify(left)));
}
export async function heldBy(d, file) { rmSync(file, { force: true }); d.child.kill('SIGUSR2'); return until('the list of what the desk holds', () => { try { return existsSync(file) && JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } }); }
