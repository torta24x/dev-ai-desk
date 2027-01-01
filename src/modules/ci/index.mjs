// The module "CI runs" (T-0425 W2): the CI tab. It reads the run files of this machine and, with Repos on, the GitHub Actions runs of those repos.
// src/ci.mjs does the work; here are the words of the config, the check, the start and the stop. Read only: it starts no run and changes none.
import { accessSync, constants, statSync } from 'node:fs';
import { execFile as nodeExecFile } from 'node:child_process';
import { isAbsolute, join } from 'node:path';
import { openCi } from '../../ci.mjs';
import { makeRun } from '../../branch-read.mjs';
import { secretRun } from '../../connectors.mjs';
import { defineModule } from '../contract.mjs';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const FOLDERS = ['runsDir', 'replayHome', 'nightlyDir'], PLAIN = ['runsDir', 'replayRoots', 'replayHome', 'nightlyDir', 'project', 'days', 'limit', 'loadLimit', 'publicLogs'];
const OFF_WORDS = [false, 'false', 'off', '0', 0];

// What the config file says, by the key of the field; a key that it does not hold stays undefined, so the page may give it.
function fromFile(config) {
  const c = isObj(config?.ci) ? config.ci : {}, g = c.github, out = {};
  for (const key of PLAIN) out[key] = c[key] ?? undefined;
  out.github = g === false ? false : isObj(g) ? g.enabled ?? undefined : undefined;
  out.perHour = isObj(g) ? g.perHour ?? undefined : undefined;
  return out;
}
// The very block that openCi got before there were modules: the example, then the file, then the values, in which the registry let the file win over the page.
function blockOf({ config, example, values }) {
  const c = { ...(example?.ci ?? {}), ...(config?.ci ?? {}) };
  for (const key of PLAIN) if (values[key] != null) c[key] = values[key];
  for (const [key, name] of [['github', 'enabled'], ['perHour', 'perHour']]) if (values[key] != null && c.github !== false) c.github = { ...(isObj(c.github) ? c.github : {}), [name]: values[key] };
  return c;
}

const hubOf = (ctx) => ctx.part('repos')?.branchesHold?.now().branches?.hub?.() ?? null;
// The children of this module are its own, so stop() can end them while the reader of the repos goes on. A gh call in the folder of a repo gets
// the token of its GitHub connector, as in the reader. Not ctx.child: a call lives for seconds, and the registry keeps what it was given until the stop.
function ownRun(connectors) {
  const kids = new Set(); let over = false;
  const execFile = (...a) => {
    if (over) throw Object.assign(new Error('the module is off'), { why: 'off' });
    const kid = nodeExecFile(...a), gone = new Promise((r) => { kid.once('close', r); kid.once('error', r); }), row = { kid, gone }; kids.add(row); gone.then(() => kids.delete(row)); return kid;
  };
  const plain = makeRun({ execFile });
  return {
    over: (hub) => hub && { ...hub, run: (file, args, opts) => (connectors?.count?.() ? secretRun(plain, { secrets: connectors.secrets, tokenFor: connectors.tokenFor, gh: hub.gh }) : plain)(file, args, opts) },
    async end() { over = true; const all = [...kids]; for (const { kid } of all) kid.kill('SIGKILL'); await Promise.all(all.map((x) => x.gone)); },
  };
}

const open = (dir) => { try { accessSync(dir, constants.R_OK | constants.X_OK); return statSync(dir).isDirectory(); } catch { return false; } };
const label = (key) => def.fields.find((f) => f.key === key).label;

const def = {
  kind: 'ci', label: 'CI runs', about: 'The runs of your checks, with their steps and logs: from this machine and from GitHub Actions',
  uses: ['repos'],
  fields: [
    { key: 'runsDir', label: 'Folder of the run records', type: 'path', configKey: 'ci.runsDir' },
    { key: 'replayRoots', label: 'Folders with replay reports', type: 'list', configKey: 'ci.replayRoots' },
    { key: 'replayHome', label: 'Home of the replay program', type: 'path', configKey: 'ci.replayHome' },
    { key: 'nightlyDir', label: 'Folder of the nightly logs', type: 'path', configKey: 'ci.nightlyDir' },
    { key: 'project', label: 'Project of the nightly and replay runs', type: 'text', configKey: 'ci.project' },
    { key: 'days', label: 'Days shown', type: 'number', fallback: 14, configKey: 'ci.days' },
    { key: 'limit', label: 'Runs shown', type: 'number', fallback: 200, configKey: 'ci.limit' },
    { key: 'loadLimit', label: 'Load limit shown', type: 'number', fallback: 18, configKey: 'ci.loadLimit' },
    { key: 'publicLogs', label: 'Logs on the public address', type: 'bool', fallback: false, configKey: 'ci.publicLogs' },
    { key: 'github', label: 'Runs of GitHub Actions', type: 'bool', fallback: true, configKey: 'ci.github.enabled' },
    { key: 'perHour', label: 'GitHub calls in an hour, at most', type: 'number', fallback: 300, configKey: 'ci.github.perHour' },
  ],
  routes: [{ method: 'GET', path: /^\/api\/ci(?:\/.*)?$/, off: 'pass' }],
  tabs: [{ id: 'ciTab', view: 'ci', label: 'CI' }],
  data: ['ci-github.json'],
  legacy: (config) => ({ on: config?.ci?.enabled === true, values: fromFile(config) }),

  async test(values, ctx) {
    const full = (p) => (p === '~' || p.startsWith('~/') ? join(ctx.home, p.slice(1)) : p), named = [];
    for (const key of FOLDERS) if (values[key]) named.push([label(key), values[key]]);
    // A `*` stands for every folder there: what is in front of it has to be there.
    for (const root of Array.isArray(values.replayRoots) ? values.replayRoots : []) named.push([label('replayRoots'), String(root).split(/\/\*(?:\/|$)/)[0] || '/']);
    for (const [what, p] of named) if (typeof p !== 'string' || !isAbsolute(full(p)) || !open(full(p))) return { ok: false, why: `${what}: ${p} is not a folder that the desk can read`, fix: 'give the full path of a folder, or leave the field empty' };
    const hub = OFF_WORDS.includes(values.github) ? null : hubOf(ctx), repo = hub?.repos?.find((r) => r.github && !(ctx.connectors?.count?.() && ctx.connectors.tokenFor(r.dir))); // one with a token was checked as a GitHub connector
    if (repo) { const r = await ctx.exec(hub.gh, ['api', 'rate_limit'], { env: repo.env ?? hub.env }); if (r.code !== 0) return { ok: false, why: r.code === 127 ? 'the GitHub program gh is not on this machine' : 'gh has no answer from GitHub', fix: 'install gh and run "gh auth login", or switch the runs of GitHub Actions off' }; }
    return { ok: true };
  },

  start(ctx) {
    const own = ownRun(ctx.connectors);
    const ci = openCi(blockOf(ctx), { home: ctx.home, site: ctx.site, tickets: () => ctx.store.kept(), hub: () => own.over(hubOf(ctx)), dataDir: ctx.dataDir });
    return {
      part: { ci },
      status() { const g = ci.github?.state(); return ['failed', 'paused'].includes(g?.state) ? { ok: false, why: `GitHub: ${g.why ?? g.state}`, fix: 'the runs of this machine are shown; GitHub is asked again by itself' } : { ok: true, note: !g || g.state === 'off' ? 'runs of this machine' : 'runs of this machine and of GitHub' }; },
      // First closed to new work, then the children end, then the reads that waited for them have said so.
      async stop() { const done = ci.stop(); await own.end(); await done; },
    };
  },
};
export default defineModule(def);
