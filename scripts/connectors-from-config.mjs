#!/usr/bin/env node
// T-0425 (A27): a desk that was set up by hand in its config.json gets its connectors on the page, once.
//   node scripts/connectors-from-config.mjs --config <file> > desk-connectors.json     then: desk connector import desk-connectors.json
// It reads that one file, prints, and changes nothing. No secret is in it: a token says "set later". A value of config.json wins over a connector, so each
// of these connectors is marked "from config.json" on the page and no answer of the desk changes. What cannot be a connector is said on stderr.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { LATER, VERSION, checkConnector, checkFile, overlay, sameName } from '../src/connectors-contract.mjs';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v), list = (v) => (Array.isArray(v) ? v.filter(isObj) : []);
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));
// -> { file, left: ['<kind> <place in the config>: <code>'] }; left names no value of the config.
export function connectorsFrom(config) {
  const out = [], left = [];
  const add = (c, place) => { const row = clean(c), fault = checkConnector(row)[0]; if (fault) { left.push(`${row.kind} ${place}: ${fault.code}`); return null; } out.push(row); return row; };
  const free = (kind, name) => { let n = name, i = 1; while (out.some((c) => c.kind === kind && sameName(c.name, n))) n = `${name} ${++i}`; return n; };
  // Without paths.claudeDir a connector would put the key into the config: the desk reads the default folder as before.
  if (typeof config?.paths?.claudeDir === 'string') add({ kind: 'claude', name: 'Claude', configDir: config.paths.claudeDir, accountsDir: config.paths.accountsDir }, 'paths');
  // The same for a config that never said branches.enabled: a repo connector would switch the tab on.
  const repos = typeof config?.branches?.enabled === 'boolean' ? list(config.branches.repos) : [], servers = [];
  repos.forEach(({ deploy: d }, i) => { if (d?.kind !== 'ssh' || servers.some((s) => s.host === d.host && s.deployFile === d.path)) return;
    const row = add({ kind: 'server', name: free('server', String(d.host ?? '').slice(0, 50)), host: d.host, port: d.port, user: d.user, keyPath: d.keyPath, deployFile: d.path }, i + 1); if (row) servers.push(row); });
  const logins = [...list(config?.githubSync?.accounts).map((a) => [a.login, a.dir]), ...repos.filter((r) => r.ghDir != null).map((r) => [String(r.github ?? '').split('/')[0], r.ghDir])];
  logins.forEach(([login, dir], i) => { if (!out.some((c) => c.kind === 'github' && sameName(c.login, login))) add({ kind: 'github', name: login, login, configDir: dir, token: LATER }, i + 1); });
  repos.forEach((r, i) => add({ kind: 'repo', name: r.name, path: r.dir, remote: r.remote, github: r.github, dev: r.dev, main: r.main, ci: r.ci,
    server: r.deploy?.kind === 'ssh' ? servers.find((s) => s.host === r.deploy.host && s.deployFile === r.deploy.path)?.name : undefined, private: r.private !== false }, i + 1));
  return { file: { version: VERSION, connectors: out }, left };
}

function main(args) {
  if (args.length !== 2 || args[0] !== '--config') { console.error('usage: connectors-from-config.mjs --config <file>'); return 2; }
  let config; try { config = JSON.parse(readFileSync(resolve(args[1]), 'utf8')); } catch (e) { console.error(`the config cannot be read: ${e.code ?? 'it is not JSON'}`); return 2; }
  const { file, left } = connectorsFrom(config); for (const l of left) console.error(`left out: ${l}`);
  const faults = checkFile(file).faults; if (faults.length || overlay(config, file.connectors) !== config) { console.error(`not printed: ${faults.map((f) => `${f.at} ${f.code}`).join(', ') || 'these connectors would change the config'}`); return 1; }
  console.log(JSON.stringify(file, null, 2)); return 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
