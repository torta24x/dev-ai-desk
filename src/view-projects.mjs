// T-0269 (2027-01-01, the owner's answers to S1 and S5): which projects a view user sees. None until an owner ticks it on the Accounts page.
//   openViewProjects({ file, config, repos }) -> { list(), set(name, on, who), serve(config) }   serve: a desk server names the config object that it asks the door with   repos: () => the repos that the tickets name
// The ticks sit in one file of the data folder, with who changed what. A file that cannot be read opens nothing. The door itself is guest-view.mjs (tickOpen).
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tickOpen } from './guest-view.mjs';
import { repoName } from './repos.mjs';
import { DeskError } from './store.mjs';

const KEEP = 200; // changes kept
const same = (n) => n.toLowerCase().replace(/[\s_]+/g, '-');
export function openViewProjects({ file, config, repos = () => [], now = Date.now }) {
  let open = new Set(), changes = []; const served = new Set([config]);
  try { const was = JSON.parse(readFileSync(file, 'utf8')); if (Array.isArray(was?.open)) open = new Set(was.open.filter((n) => typeof n === 'string')); if (Array.isArray(was?.changes)) changes = was.changes; } catch { /* no file yet, or a broken one: nothing is open */ }
  // One project for each row of Branches and each repo of a ticket; AG ERP, AG_ERP and the folder of a row are one.
  function projects() {
    const out = [];
    const add = (name, names) => { const keys = names.map(same); let p = out.find((x) => keys.some((k) => x.keys.has(k))); if (!p) out.push(p = { name, names: new Set(), keys: new Set() }); for (const n of names) p.names.add(n); for (const k of keys) p.keys.add(k); };
    for (const r of Array.isArray(config.branches?.repos) ? config.branches.repos : []) { const names = [repoName(r?.name), repoName(r?.dir)].filter(Boolean); if (names.length) add(names[0], names); }
    for (const r of new Set(repos())) { const n = repoName(r); if (n && n.toLowerCase() !== 'none') add(n, [n]); } return out;
  }
  function apply() { const all = projects(); for (const c of served) tickOpen(c, { open: all.filter((p) => open.has(p.name)).flatMap((p) => [...p.names]), hidden: all.filter((p) => !open.has(p.name)).flatMap((p) => [...p.names]) }); return all; }
  const list = () => ({ projects: apply().map((p) => ({ name: p.name, open: open.has(p.name) })).sort((a, b) => a.name.localeCompare(b.name)) });
  function set(name, on, who) {
    if (typeof on !== 'boolean') throw new DeskError('bad_value', 'open is true or false'); const p = projects().find((x) => x.name === name); if (!p) throw new DeskError('bad_value', 'no such project', 'No such project');
    const next = new Set(open); if (on) next.add(p.name); else next.delete(p.name); const log = [...changes, { at: new Date(now()).toISOString(), who, project: p.name, open: on }].slice(-KEEP);
    const tmp = `${file}.new`; writeFileSync(tmp, `${JSON.stringify({ open: [...next].sort(), changes: log }, null, 1)}\n`, { mode: 0o600 }); renameSync(tmp, file); open = next; changes = log; return list(); // on the disk first: a tick that is not kept opens nothing
  }
  apply(); return { list, set, serve: (c) => { served.add(c); apply(); } };
}
