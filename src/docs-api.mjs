// The Docs tab on the server (T-0241): the config block, the GET routes and how their answers are written.
// Δ 2026-12-24 (T-0241): new file, loaded only when docs.enabled is true. It serves the LOCAL listener only: server.mjs
// never hands it to the public one, and route() refuses publicMode once more. Owners only. The browser asks by id, never by path.
import { basename, isAbsolute, join, normalize } from 'node:path';
import { writeAnswer } from './compress.mjs';
import { createDocsReader } from './docs-reader.mjs';
import { DOCS_LIMITS } from './docs-scan.mjs';
import { DeskError } from './store.mjs';
import { openTeamNames } from './team-names.mjs'; // D24 (T-0405)

// Delta 2026-12-25 (T-0246): the four limits of the scan are no second copy here, they come from src/docs-scan.mjs (only the values: the scan still runs in the worker).
export const DOCS_DEFAULTS = { enabled: false, edit: false, refreshMs: 60_000, ...DOCS_LIMITS, homes: [], flows: { skill: null, guard: null, rules: null }, graphs: { dir: null, crontab: 'crontab' } };
const WHOLE = { refreshMs: [10_000, 3_600_000], maxFileBytes: [4096, 4_194_304], maxFiles: [100, 20_000] };
const KINDS = ['rule', 'memory', 'skill', 'kit', 'repo'], HOME_ID = /^[a-z0-9][a-z0-9-]{0,39}$/, FILE_ID = /^f_[0-9a-f]{12}$/, GRAPH_ID = /^[a-z][a-z0-9-]{0,30}$/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/, REPO_NAME = /^[A-Za-z0-9._ -]{1,40}$/; // the project names src/branches.mjs takes
const isRef = (v) => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/.test(v) && !v.includes('..');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v, max = 400) => typeof v === 'string' && v.trim() !== '' && v.length <= max && !CONTROL.test(v);
// Below a root only: no full path, no ~, no step up.
const isBelow = (v) => isText(v) && !v.startsWith('/') && !v.startsWith('~') && !v.includes('\\') && !v.split('/').includes('..');

// The checked docs block, folders expanded. A bad value stops the start: the message names the key, never the value.
export function docsConfig(config = {}, example = {}, home = process.env.HOME) {
  const bad = (key, what) => { throw new Error(`config key docs${key ? `.${key}` : ''} must ${what}`); };
  if (config.docs !== undefined && !isObj(config.docs)) bad('', 'be an object');
  const own = config.docs ?? {}; const c = { ...DOCS_DEFAULTS, ...(example?.docs ?? {}), ...own };
  const full = (v) => { const p = v === '~' ? home : typeof v === 'string' && v.startsWith('~/') ? join(home, v.slice(2)) : v; return isText(p, 4096) && isAbsolute(p) ? normalize(p).replace(/(.)\/+$/, '$1') : null; };
  if (typeof c.enabled !== 'boolean') bad('enabled', 'be true or false');
  if (typeof c.edit !== 'boolean') bad('edit', 'be true or false'); // D27 (T-0408): the owner may change MD files from the page
  for (const [k, [min, max]] of Object.entries(WHOLE)) if (!Number.isInteger(c[k]) || c[k] < min || c[k] > max) bad(k, `be a whole number from ${min} to ${max}`);
  for (const [k, what] of [['skipFolders', 'folder names'], ['skipFiles', 'file name patterns']])
    if (!Array.isArray(c[k]) || !c[k].every((x) => isText(x, 100) && !x.includes('/'))) bad(k, `be a list of ${what} without a slash`);
  if (!isObj(c.flows)) bad('flows', 'be an object');
  const flows = {};
  for (const k of ['skill', 'guard', 'rules']) { const v = c.flows[k] ?? null; flows[k] = v === null ? null : full(v); if (v !== null && !flows[k]) bad(`flows.${k}`, 'be a full path, a ~ path or null'); }

  // Δ 2026-12-25 (T-0252): the folder of the diagrams, and the one command that lists the timed jobs (never with arguments)
  if (!isObj(c.graphs)) bad('graphs', 'be an object');
  const graphs = { dir: null, crontab: c.graphs.crontab === undefined ? DOCS_DEFAULTS.graphs.crontab : c.graphs.crontab }; if ((c.graphs.dir ?? null) !== null && !(graphs.dir = full(c.graphs.dir))) bad('graphs.dir', 'be a full path, a ~ path or null');
  if (graphs.crontab !== 'crontab' && !(isText(graphs.crontab, 4096) && isAbsolute(graphs.crontab) && !/\s/.test(graphs.crontab))) bad('graphs.crontab', 'be the word crontab or a full path, without arguments');
  if (!Array.isArray(c.homes)) bad('homes', 'be a list');
  const homes = [], ids = new Set(), seen = new Set();
  const add = (at, h) => {
    const same = JSON.stringify([h.root, [...h.include].sort()]);
    if (seen.has(same)) bad(at, 'not repeat a root with the same include'); seen.add(same); homes.push(h);
  };
  c.homes.forEach((h, i) => {
    const at = `homes[${i}]`; if (!isObj(h)) bad(at, 'be an object');
    if (h.repos !== undefined && typeof h.repos !== 'boolean') bad(`${at}.repos`, 'be true or false');
    if (!KINDS.includes(h.kind)) bad(`${at}.kind`, `be ${KINDS.slice(0, -1).join(', ')} or ${KINDS.at(-1)}`);
    if (!Array.isArray(h.include) || !h.include.length || !h.include.every(isBelow)) bad(`${at}.include`, 'be a list of patterns below the root');
    const groups = h.groups ?? [];
    if (!Array.isArray(groups) || !groups.every((g) => isObj(g) && (g.under === '' || isBelow(g.under)) && Number.isInteger(g.depth) && g.depth >= 0 && g.depth <= 8)) bad(`${at}.groups`, 'be a list of { under, depth from 0 to 8 }');
    const archive = h.archive ?? []; if (!Array.isArray(archive) || !archive.every(isBelow)) bad(`${at}.archive`, 'be a list of folders below the root');
    if (h.copies !== undefined && typeof h.copies !== 'boolean') bad(`${at}.copies`, 'be true or false');
    const rest = { kind: h.kind, include: [...h.include], groups: groups.map(({ under, depth }) => ({ under, depth })), archive: [...archive], copies: h.copies === true };
    if (h.repos === true) {
      if (h.root !== undefined) bad(`${at}.root`, 'be left out when repos is true');
      const list = config.branches?.repos ?? example?.branches?.repos;
      for (const r of Array.isArray(list) ? list : []) {
        const root = full(r?.dir); if (typeof r?.name !== 'string' || !REPO_NAME.test(r.name) || !root) continue; // the Branches reader leaves it out too
        const own = basename(home ?? '').toLowerCase(); // the id goes to the browser, so it holds no home name; the label is masked by the scan
        const slug = (own ? r.name.toLowerCase().replaceAll(own, 'home') : r.name.toLowerCase()).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'x';
        let id = `repo-${slug}`; for (let n = 2; ids.has(id); n++) id = `repo-${slug}-${n}`;
        ids.add(id); add(at, { id, label: r.name, root, ...rest, ...(c.edit ? { base: isRef(r.dev) ? r.dev : isRef(r.main) ? r.main : null } : {}) }); // base = where the docs work branch starts
      }
      return;
    }
    if (typeof h.id !== 'string' || !HOME_ID.test(h.id)) bad(`${at}.id`, 'match a-z, 0-9, dash (1 to 40), first a letter or number');
    if (ids.has(h.id)) bad(`${at}.id`, 'be used once'); ids.add(h.id);
    if (!isText(h.label, 40)) bad(`${at}.label`, 'be one line of 1 to 40 characters');
    const root = full(h.root); if (!root) bad(`${at}.root`, 'be a full path or a ~ path');
    add(at, { id: h.id, label: h.label, root, ...rest });
  });
  return { enabled: c.enabled, ...(c.edit ? { edit: true } : {}), refreshMs: c.refreshMs, maxFileBytes: c.maxFileBytes, maxFiles: c.maxFiles, skipFolders: [...c.skipFolders], skipFiles: [...c.skipFiles], homes, flows, graphs };
}

// The word file as the page needs it. "default" = the desk fell back, so the word was not read.
export function inForceOf(chainFlow) {
  try { const c = chainFlow?.current(); if (c && c.source !== 'default') return { flow: c.flow, found: true, source: c.source }; } catch { /* below */ }
  return { flow: null, found: false };
}

// JSON text as it is: private, so no ETag, nothing kept by a browser or a proxy, never taken for a page.
export function writeDocs(res, status, text) {
  return writeAnswer(res.req, res, status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }, text);
}

const off = () => new DeskError('docs_off', 'the docs are off here'); // one wording for off, not an owner, and the public side
export function openDocs({ config, example = {}, home = process.env.HOME, chainFlow = null, log = console.error, ...parts } = {}) {
  const docs = docsConfig(config, example, home);
  const reader = createDocsReader({ docs, home, log, inForce: () => inForceOf(chainFlow).flow, ...parts });
  const atlas = docs.homes.find((h) => h.id === 'atlas'), names = atlas ? openTeamNames({ dir: atlas.root }) : null;
  const textOf = (r) => r.text ?? JSON.stringify(r);
  // -> { status, text } for writeDocs, or a DeskError that server.mjs turns into its status
  async function route({ method, path, query, isOwner = false, publicMode = false, ownPage = false, readBody = null }) {
    if (method === 'POST' && path === '/api/docs/names') { // a team gets another name
      if (publicMode || isOwner !== true) throw off(); if (ownPage !== true) throw new DeskError('bad_origin', 'refused'); if (!names) throw new DeskError('not_found', 'no such team');
      const b = await readBody?.(); return { status: 200, text: JSON.stringify(names.rename(String(b?.role ?? ''), b?.name)) };
    }
    if (method === 'POST' && path === '/api/docs/save' && docs.edit) { // D27: the text of one MD file, by its id
      if (publicMode || isOwner !== true) throw off(); if (ownPage !== true) throw new DeskError('bad_origin', 'refused');
      const b = await readBody?.(); if (!FILE_ID.test(String(b?.id ?? '')) || !/^r_[0-9a-f]{8}$/.test(String(b?.rev ?? '')) || typeof b?.text !== 'string' || b.text.includes('\0')) throw new DeskError('bad_input', 'the file, its version and its text are needed');
      const words = typeof b.words === 'string' ? b.words.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').trim().slice(0, 300) : ''; return { status: 200, text: await reader.save(b.id, { rev: b.rev, text: b.text, words: words || 'Docs changed on the Docs page' }) };
    }
    if (method !== 'GET') throw new DeskError('not_found', 'no such route');
    if (path === '/api/docs') return { status: 200, text: JSON.stringify(publicMode ? { on: false, why: 'address' } : isOwner !== true ? { on: false, why: 'owner' } : reader.peek()) };
    if (publicMode || isOwner !== true) throw off();
    if (path === '/api/docs/names') return { status: 200, text: JSON.stringify(names ? { names: names.all(), sections: names.sections().sections, ...(names.sections().note ? { sectionsNote: names.sections().note } : {}) } : { names: {} }) };
    if (path === '/api/docs/map') return { status: 200, text: textOf(reader.map(query.get('have'))) };
    if (path === '/api/docs/flows') {
      const r = reader.flows(); if (r.text === undefined) return { status: 200, text: JSON.stringify(r) };
      return { status: 200, text: `{"inForce":${JSON.stringify(inForceOf(chainFlow))},${r.text.slice(1)}` };
    }
    if (path === '/api/docs/graphs') return { status: 200, text: textOf(reader.graphs()) }; // Δ 2026-12-25 (T-0252)
    if (path === '/api/docs/graph') {
      const id = query.getAll('id'); if (id.length !== 1 || !GRAPH_ID.test(id[0])) throw new DeskError('bad_query', 'unknown value in the address');
      return { status: 200, text: textOf(reader.graph(id[0])) };
    }
    if (path === '/api/docs/file') {
      const id = query.getAll('id'); if (id.length !== 1 || !FILE_ID.test(id[0])) throw new DeskError('bad_query', 'unknown value in the address');
      return { status: 200, text: await reader.file(id[0]) };
    }
    throw new DeskError('not_found', 'no such route');
  }
  return { names, route, write: (res, r) => writeDocs(res, r.status, r.text), reader, close: () => reader.stop() };
}
