// The Docs tab as a module (T-0425): src/docs-api.mjs behind the one interface. Its thread starts with the first look and ends in stop().
// Who may ask (owners, the local listener, a loopback address) stays with the server and partsOf.
// The team names that the docs give to the graph stay after a stop until the desk restarts (C16); the row says so.
import { statSync } from 'node:fs';
import { basename } from 'node:path';
import { DOCS_DEFAULTS, docsConfig, openDocs } from '../../docs-api.mjs';
import { setTeamNames } from '../../flow-chain.mjs';
import { defineModule } from '../contract.mjs';

const PLAIN = ['edit', 'refreshMs', 'maxFiles', 'maxFileBytes'];
const fix = 'open the fields of this module and give a folder that is there';
const isDir = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } };
const given = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));

// The config with the docs block that is in force: the values of this module over the file. The folders of the page count only when the file names none.
function configOf(values, config = {}) {
  const own = config.docs ?? {}, v = given(values ?? {}), folders = Array.isArray(v.folders) ? v.folders : [];
  const docs = { ...own, ...Object.fromEntries(PLAIN.filter((k) => k in v).map((k) => [k, v[k]])), enabled: true };
  if (v.graphs) docs.graphs = { ...(own.graphs ?? {}), dir: v.graphs };
  if (folders.length && !own.homes?.length) docs.homes = folders.map((root, i) => ({ id: `folder-${i + 1}`, label: basename(String(root)).slice(0, 40) || `Folder ${i + 1}`, kind: 'repo', root, include: ['**/*.md'] }));
  return { ...config, docs };
}

export default defineModule({
  kind: 'docs', label: 'Docs', about: 'Shows the MD files of the folders that you name. Owners only, on this machine only.',
  fields: [
    { key: 'folders', label: 'Folders to show', type: 'list' },
    { key: 'edit', label: 'Change files on the page', type: 'bool', fallback: false, configKey: 'docs.edit' },
    { key: 'graphs', label: 'Folder of diagrams', type: 'path', configKey: 'docs.graphs.dir' },
    { key: 'refreshMs', label: 'Look again after, ms', type: 'number', fallback: DOCS_DEFAULTS.refreshMs, configKey: 'docs.refreshMs' },
    { key: 'maxFiles', label: 'Files at most', type: 'number', fallback: DOCS_DEFAULTS.maxFiles, configKey: 'docs.maxFiles' },
    { key: 'maxFileBytes', label: 'Bytes of one file at most', type: 'number', fallback: DOCS_DEFAULTS.maxFileBytes, configKey: 'docs.maxFileBytes' },
  ],
  // The same answer as docsEnabled of server.mjs (MOD-T80 s2 holds the two together).
  legacy: (config) => ({ on: (config?.docs?.enabled ?? false) !== false, values: given({ ...Object.fromEntries(PLAIN.map((k) => [k, config?.docs?.[k]])), graphs: config?.docs?.graphs?.dir }) }),
  test(values, { config, example, home }) {
    let docs; try { docs = docsConfig(configOf(values, config), example, home); } catch (e) { return { ok: false, why: e.message, fix: 'change that value' }; }
    if (!docs.homes.length) return { ok: false, why: 'no folder is named', fix };
    return docs.homes.some((h) => isDir(h.root)) ? { ok: true } : { ok: false, why: 'none of the folders is there', fix };
  },
  start(ctx) {
    const docs = openDocs({ config: configOf(ctx.values, ctx.config), example: ctx.example, home: ctx.home, chainFlow: ctx.chainFlow, log: ctx.log, child: ctx.child });
    if (docs.names) setTeamNames(docs.names.of);
    return {
      stop: () => docs.close(),
      status: () => { const { failed } = docs.reader.status(); return failed ? { ok: false, why: `the last look at the files failed: ${failed}`, fix: 'open the Docs tab again in a minute' } : { ok: true, ...(docs.names ? { note: 'after a disconnect the team names stay until the desk restarts' } : {}) }; },
      part: { docs },
    };
  },
  routes: [
    { method: 'GET', path: /^\/api\/docs(?:\/(?:map|file|flows|graphs|graph|names))?$/, off: 'pass' },
    { method: 'POST', path: /^\/api\/docs\/(?:names|save)$/, off: 'pass' },
  ],
  tabs: [{ id: 'docsTab', view: 'docs', label: 'Docs' }],
});
