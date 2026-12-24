// The made-up page world of DOC-T12 and DOC-T13 (T-0241): a map, files and flows in the payload shapes of the plan (section 2), the fake
// document with real-looking boxes, a stopped clock and a stub of deskApi. Every name in it is made up.
import { readFileSync } from 'node:fs';
import { makeDocument } from '../../fake-dom.mjs';

const OVERLAY = readFileSync(new URL('../../../public/overlay.js', import.meta.url), 'utf8');
export const W = 1872; export const H = 972; const PANEL = 560; const TOP = 84;
const hex = (n) => n.toString(16).padStart(12, '0'); export const F = (n) => `f_${hex(n)}`; export const P = (n) => `p_${hex(n)}`;
export const LEFT = { notIncluded: 2, tooBig: 0, unreadable: 0, symlinkOut: 1, backup: 3, limit: 0, skippedFolders: 2, notFile: 0, rootMissing: 0, examples: 5, memoryMarkOutside: 0 };
const KINDS = ['import', 'memory', 'link', 'skill', 'path'];

// homes: rules 4, skills 20, notes 40, alpha 200 (docs/plans 30, docs/logs 100, docs/old 70 in the archive). The hub is skill 0.
export function docsMap({ stamp = 's_00000001' } = {}) {
  const homes = [['rules', 'Rules', 'rule'], ['skills', 'Skills', 'skill'], ['notes', 'Notes', 'memory'], ['alpha', 'Alpha', 'repo']].map(([id, label, kind]) => ({ id, label, kind, copies: false, files: 0, found: true, leftOut: { ...LEFT } }));
  const packages = []; const files = []; const pack = (home, path, label, archive = false) => { packages.push({ id: P(packages.length + 1), home, path, label, archive, files: 0, missing: 0, ambiguous: 0, outside: 0, notHere: 0 }); return packages.length - 1; };
  const add = (pkg, name, path, purpose) => { files.push([F(files.length + 1), pkg, name, path, purpose, 40 + files.length, 1000 + files.length, 'r_00000001', 0, 0, 0, 0, 0, 0, 0]); packages[pkg].files++; homes[packages[pkg].home].files++; return files.length - 1; };
  const [r, s, n, a] = homes.map((h, i) => pack(i, '', h.label)); const plans = pack(3, 'docs/plans', 'docs/plans'), logs = pack(3, 'docs/logs', 'docs/logs'), old = pack(3, 'docs/old', 'docs/old', true); void a;
  for (let i = 0; i < 4; i++) add(r, `rule-${i}.md`, `rule-${i}.md`, `Rule number ${i}`);
  for (let i = 0; i < 20; i++) add(s, `skill-${String(i).padStart(2, '0')}.md`, `skill-${String(i).padStart(2, '0')}/SKILL.md`, `Does task ${i}`);
  for (let i = 0; i < 40; i++) add(n, `note-${i}.md`, `note-${i}.md`, `Note ${i}`);
  for (let i = 0; i < 30; i++) add(plans, `plan-${i}.md`, `docs/plans/plan-${i}.md`, `Plan ${i}`);
  for (let i = 0; i < 100; i++) add(logs, `log-${i}.md`, `docs/logs/log-${i}.md`, `Log ${i}`);
  for (let i = 0; i < 70; i++) add(old, i === 69 ? 'buried-ledger.md' : `old-${i}.md`, i === 69 ? 'docs/old/buried-ledger.md' : `docs/old/old-${i}.md`, i === 69 ? 'Counting stones at night' : `Old ${i}`);
  const links = [[4, 5, 3, 2, 11], [4, 6, 3, 1, 12], [4, 0, 2, 1, 13], [7, 4, 3, 1, 9], [0, 4, 0, 1, 3], [24, 25, 1, 1, 2]];
  for (const [from, to] of links) { files[from][10]++; files[to][9]++; } files[4][11] = 1; files[4][12] = 1; files[4][13] = 1; files[4][14] = 1; Object.assign(packages[s], { missing: 1, ambiguous: 1, outside: 1, notHere: 1 });
  return { on: true, stamp, at: 1_798_100_000_000, ms: 41, partial: false, kinds: KINDS, homes, packages, linkCols: ['from', 'to', 'kind', 'n', 'line'], links, files,
    fileCols: ['id', 'pkg', 'name', 'path', 'purpose', 'lines', 'bytes', 'rev', 'big', 'in', 'out', 'missing', 'ambiguous', 'outside', 'notHere'] };
}
export const HUB = F(5); export const TOTAL = 264; export const PKG = { rules: P(1), skills: P(2), notes: P(3), alpha: P(4) }; export const BURIED = F(264);
export const UNRESOLVED = [{ kind: 'link', why: 'missing', want: 'gone.md', line: 20, n: 1 }, { kind: 'skill', why: 'ambiguous', want: 'review', line: 21, n: 1, candidates: [F(6), F(7)] },
  { kind: 'path', why: 'outside', want: '~/tools/run.sh', line: 22, n: 1, note: 'not an md file' }, { kind: 'path', why: 'notHere', want: 'docs/x/plan.md', line: 23, n: 1 }];
export const fileOf = (id, more = {}) => ({ on: true, id, rev: 'r_00000001', bytes: 1200, lines: 3, mtime: 1_797_000_000_000, cut: false, shownBytes: 1200, text: `# File ${id}\nline two\nline three`, unresolved: id === HUB ? UNRESOLVED : [], ...more });

const ROLES = ['rewrite', 'plan', 'check', 'context', 'build', 'test', 'run', 'review', 'final', 'rework'];
export function flowModel(flow = 'advanced2') {
  const src = { key: 'skill', line: 24 }; const steps = (m) => ROLES.flatMap((role) => (role === 'plan' ? ['r1', 'r2+'] : [null]).map((variant) => ({ role, variant, model: m[role] ?? 'opus', effort: null, src })));
  const L1 = { plan: 'fable', check: 'fable', run: 'sonnet' }; const L2 = { ...L1, review: 'fable', final: 'fable', context: 'fable' }; const L3 = Object.fromEntries(ROLES.map((r) => [r, 'fable'])); const desk = { key: 'desk' };
  const level = (word, label, m, more = {}) => ({ flow: word, label, retired: false, sameAs: null, steps: steps(m), ...more });
  const edge = (from, to, kind = 'forward', guard = null) => ({ from, to, kind, guard, src: desk, said: null });
  return { on: true, at: 1_798_100_000_000, inForce: flow ? { flow, found: true, source: 'file' } : { flow: null, found: false, source: 'default' },
    sources: [{ key: 'skill', name: 'SKILL.md', id: F(5), read: true, lines: 90 }, { key: 'guard', name: 'guard script', id: null, read: true, lines: 60 }, { key: 'rules', name: 'rules file', id: F(1), read: true, lines: 40 }, { key: 'desk', name: 'src/flow-chain.mjs', id: null, read: true }],
    levels: [level('medium', 'Medium', { plan: 'opus', build: 'sonnet', run: 'haiku' }), level('advanced', 'L1', L1), level('advanced2', 'L2', L2), level('advanced3', 'L3', L3), level('fable', 'Fable', L3, { retired: true, sameAs: 'advanced3' })],
    edges: [edge('start', 'rewrite'), edge('rewrite', 'plan'), edge('plan', 'check'), edge('check', 'plan', 'back', 'revise'), edge('check', 'context', 'back', 'need-context'), edge('context', 'plan'), edge('check', 'build', 'forward', 'ready'), edge('check', 'test', 'forward', 'ready'), edge('build', 'run'), edge('test', 'run'), edge('run', 'plan', 'back', 'red'), edge('run', 'review', 'forward', 'green'), edge('review', 'final'), edge('final', 'rework', 'rework', 'rework'), edge('rework', 'run', 'rework'), { ...edge('run', 'final', 'forward', 'green'), after: 'rework' }, edge('final', 'end', 'forward', 'clear')],
    order: { read: true, src: { key: 'guard', line: 9 }, rules: [], other: [] }, notes: [{ at: 'check', what: 'round stop', value: 4, said: src }], findings: [], unread: [], notDrawn: ['exceptions for single tickets'], notCompared: ['the model line of the agent files'] };
}

const px = (n, k) => parseFloat(n.style.getPropertyValue(k) || n.style[k]) || 0;
export const data = (n, k) => { const key = k.replace(/-(\w)/g, (_, c) => c.toUpperCase()); return n.dataset[key] ?? n.getAttribute(`data-${k}`) ?? undefined; };
export const walk = (n) => [...n.children].flatMap((k) => (k.tagName === '#TEXT' ? [] : [k, ...walk(k)]));
const flush = () => new Promise((r) => setImmediate(r));

// state: { peek, map, files (id -> payload), flows, watching }; each may be an Error. Nothing moves until settle() or tick(ms).
export async function docsWorld(t, load, { stored = [], width = W, height = H, ...given } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const document = makeDocument(); const state = { peek: { on: true, count: TOTAL, stamp: 's_00000001', reading: false, partial: false }, map: docsMap(), files: {}, flows: flowModel(), watching: true, ...given };
  // Boxes with a place: a node inside the zoom box stands where left, top and the transform of that box put it; the panel is on the right; the rest fills the stage.
  const rect = (n) => {
    const out = (l, top, w, h) => ({ left: l, top, right: l + w, bottom: top + h, width: w, height: h, x: l, y: top }); const box = n.closest('.brzbox');
    if (n.closest('.brzoom')) return out(0, 0, 0, 0); if (n.closest('[data-testid="docs-panel"]')) return out(24 + width - PANEL, TOP, PANEL, height); if (!box) return out(24, TOP, width, height);
    const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(box.style.getPropertyValue('transform')) ?? [0, 0, 0, 1]; let l = 0, top = 0; for (let x = n; x !== box; x = x.parentNode) { l += px(x, 'left'); top += px(x, 'top'); } const k = Number(m[3]);
    return out(24 + Number(m[1]) + l * k, TOP + Number(m[2]) + top * k, px(n, 'width') * k, px(n, 'height') * k);
  };
  for (const make of ['createElement', 'createElementNS']) { const old = document[make]; document[make] = (...a) => { const n = old(...a); n.getBoundingClientRect = () => rect(n); for (const [k, d] of [['clientWidth', 'width'], ['clientHeight', 'height'], ['offsetWidth', 'width'], ['offsetHeight', 'height']]) Object.defineProperty(n, k, { get: () => rect(n)[d], configurable: true }); Object.defineProperties(n, { getBoundingClientRect: { enumerable: false } }); return n; }; }
  const kept = new Map(stored); const heard = []; const location = { hash: '', pathname: '/', search: '' };
  const go = (_s, _t, url) => { location.hash = String(url).includes('#') ? String(url).slice(String(url).indexOf('#')) : ''; };
  const win = { document, location, history: { replaceState: go, pushState: go }, innerWidth: 1920, innerHeight: 1080, setTimeout: (...a) => setTimeout(...a), clearTimeout: (x) => clearTimeout(x), setInterval: (...a) => setInterval(...a), clearInterval: (x) => clearInterval(x),
    requestAnimationFrame: (f) => setTimeout(f, 1), cancelAnimationFrame: (x) => clearTimeout(x), addEventListener: (type, fn) => heard.push([type, fn]), removeEventListener: (type, fn) => { const i = heard.findIndex((x) => x[0] === type && x[1] === fn); if (i >= 0) heard.splice(i, 1); }, getComputedStyle: () => ({ getPropertyValue: () => '' }), matchMedia: () => ({ matches: false, addEventListener() {} }) };
  new Function('globalThis', OVERLAY)(win); const before = globalThis.DeskOverlay; globalThis.DeskOverlay = win.DeskOverlay; t.after(() => { globalThis.DeskOverlay = before; });
  const storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
  const root = document.createElement('main'), tab = document.createElement('button'), count = document.createElement('span'); root.setAttribute('id', 'docsMain'); tab.setAttribute('id', 'docsTab'); count.setAttribute('id', 'docsN'); tab.hidden = true; root.hidden = true; tab.append(count); document.body.append(tab, root);
  const calls = []; const refuse = (code, status) => Object.assign(new Error(code), { code, status }); const answer = (x) => { if (x instanceof Error) throw x; return JSON.parse(JSON.stringify(x)); };
  const api = async (method, path) => {
    calls.push(`${method} ${path}`); const url = new URL(path, 'http://desk'); if (method !== 'GET') throw refuse('not_found', 404); if (url.pathname === '/api/docs') return answer(state.peek); if (state.peek?.on !== true) throw refuse('docs_off', 404);
    if (url.pathname === '/api/docs/map') return !(state.map instanceof Error) && url.searchParams.get('have') === state.map.stamp ? { on: true, same: true, stamp: state.map.stamp } : answer(state.map);
    if (url.pathname === '/api/docs/flows') return answer(state.flows); if (url.pathname !== '/api/docs/file') throw refuse('not_found', 404);
    const id = url.searchParams.get('id'); if (!/^f_[0-9a-f]{12}$/.test(id)) throw refuse('bad_query', 400); if (state.files[id] === null || !state.map.files.some((f) => f[0] === id)) throw refuse('not_found', 404); return answer(state.files[id] ?? fileOf(id));
  };
  const page = load.mountDocs({ document, root, tab, count, api, watching: () => state.watching, storage, win });
  const tick = async (ms) => { await flush(); t.mock.timers.tick(ms); for (let i = 0; i < 4; i++) await flush(); }; const settle = async () => { for (let i = 0; i < 5; i++) await tick(1); };
  const x = { document, root, tab, count, api, calls, state, kept, win, location, page, tick, settle, rect,
    all: (id, from = root) => walk(from).filter((n) => data(n, 'testid') === id), one: (id, from = root) => x.all(id, from)[0] ?? null, seen: (id) => x.all(id).filter((n) => { for (let y = n; y && y !== document; y = y.parentNode) if (y.hidden) return false; return true; }),
    file: (id) => x.all('docs-file').find((n) => data(n, 'id') === id) ?? null, home: (id) => x.all('docs-home').find((n) => data(n, 'home') === id) ?? null, chip: (id) => x.all('docs-chip').find((n) => data(n, 'home') === id) ?? null, view: () => data(root, 'view'), panel: () => x.seen('docs-panel')[0] ?? null,
    pressed: () => x.all('docs-file').filter((n) => n.getAttribute('aria-pressed') === 'true').map((n) => data(n, 'id')), place: () => root.querySelector('.brzbox')?.style.getPropertyValue('transform') ?? null, asked: (re) => calls.filter((c) => re.test(c)).length,
    fire: async (n, type, init = {}) => { const p = document.fire(n, type, init); for (let i = 0; i < 3; i++) { await flush(); t.mock.timers.tick(1); } const ev = await p; await flush(); return ev; },
    // a press as a browser sends it; from and to: a drag
    press: async (n, { detail = 1, to = null } = {}) => { const at = { button: 0, buttons: 1, pointerId: 1, clientX: 100, clientY: 300, detail }; const end = { ...at, ...(to ? { clientX: to[0], clientY: to[1] } : {}) };
      await x.fire(n, 'pointerdown', at); await x.fire(n, 'mousedown', at); if (to) await x.fire(n, 'pointermove', end); await x.fire(n, 'pointerup', { ...end, buttons: 0 }); await x.fire(n, 'mouseup', { ...end, buttons: 0 }); if (n.focus && n.tagName === 'BUTTON') n.focus(); const ev = await x.fire(n, 'click', { ...end, buttons: 0 }); if (typeof n.onclick === 'function') n.onclick(ev); await x.settle(); },
    double: async (n) => { await x.press(n); const again = n.parentNode ? n : x.file(data(n, 'id')); await x.press(again, { detail: 2 }); await x.fire(x.file(data(n, 'id')) ?? again, 'dblclick', { button: 0, detail: 2 }); await x.settle(); },
    key: async (key) => { const a = document.activeElement; const at = a && document.body.contains(a) ? a : document.body; const ev = await x.fire(at, 'keydown', { key }); for (const [type, fn] of [...heard]) if (type === 'keydown') fn(ev); await x.settle(); return ev; },
    type: async (text) => { const i = x.one('docs-search'); i.focus(); i.value = text; await x.fire(i, 'input'); await x.tick(300); await x.settle(); },
    open: async (tail = '') => { await page.prime(); await x.settle(); root.hidden = false; const p = page.show(); await x.settle(); await p; if (tail) { const o = page.open(tail); await x.settle(); await o; await x.settle(); } },
    pack: async (id) => { await x.press(x.home(id)); } };
  t.after(() => { try { page.hide(); } catch { /* it never opened */ } });
  return x;
}
