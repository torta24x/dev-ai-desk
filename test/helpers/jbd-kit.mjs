// Helpers of JBD-T1 to JBD-T7 (T-0396, the Board like Jira). No test in here. Every ticket is made up.
// Loads public/panel.js, board-card.js, board-move.js and overlay.js into a vm context around a document of the test's own.
// JBD_BASE=1 runs the same tests against the folder of base 9799140, where those two new files do not exist: the kit then puts in an inert
// stand-in that does what the base does (the tile of today, no settings, no motion), so a test goes red on a missing BEHAVIOUR, not on a missing file.
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PUBLIC = join(ROOT, 'public');
export const BASE = process.env.JBD_BASE === '1';
export const pub = (f) => readFileSync(join(PUBLIC, f), 'utf8');
export const has = (f) => existsSync(join(PUBLIC, f));

const BASE_CARD = `(function (root) { root.DeskCard = { FIELDS: [], DEFAULTS: { density: 'compact', fields: [] }, keyFor: () => '', load: () => ({ density: 'compact', fields: [] }), save() {},
  priorityOf: (w) => ({ level: null, label: String(w ?? '') }), typeOf: () => null, agentsOf: () => new Map(), avatarOf: () => null,
  view: (t, o = {}) => root.DeskPanel.tileView(t, o.now, o.guest), card: (d, t, o = {}) => root.DeskPanel.tile(d, t, o), patchAgents: () => 0, mountBar: () => ({ sync() {} }) }; })(globalThis);`;
const BASE_MOVE = `(function (root) { root.DeskMove = { create: () => ({ plan: () => null, play() {}, cancel() {} }) }; })(globalThis);`;

// document: the stand-in the test uses. win: extra window parts (matchMedia, Element ...). scripts: the files to run, in order.
export function loadDesk({ document, win = {}, scripts = ['panel.js', 'board-card.js'], extra = {} }) {
  const ctx = { document, console, setTimeout, clearTimeout, ...win, ...extra }; ctx.window = ctx.window ?? ctx; vm.createContext(ctx);
  for (const f of scripts) {
    const src = BASE && f === 'board-card.js' ? BASE_CARD : BASE && f === 'board-move.js' ? BASE_MOVE : pub(f);
    vm.runInContext(src, ctx, { filename: f });
  }
  return { ctx, P: ctx.DeskPanel, D: ctx.DeskCard, M: ctx.DeskMove, O: ctx.DeskOverlay };
}
export const plainOf = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v))); // objects of the vm have another prototype

// ---- the CSS of public/board.css as a list of rules: [selector, body, media] (one level of @media), as CRD-T7 reads it ----
export function rulesOf(css) {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/url\("[^"]*"\)/g, 'url(x)'); const out = []; let media = ''; let depth = 0;
  for (const m of plain.matchAll(/([^{};]+)\{|([^{}]*)\}/g)) {
    if (m[1] !== undefined) { const s = m[1].trim(); if (s.startsWith('@')) { media = s; depth = 1; } else out.push([s.replace(/\s+/g, ' '), null, media]); }
    else if (out.length && out.at(-1)[1] === null) out.at(-1)[1] = m[2].trim(); else if (depth) { media = ''; depth = 0; }
  }
  return out;
}
export const tight = (s) => s.replace(/\s*([>,:;(),])\s*/g, '$1').replace(/\s+/g, ' ');

// ---- the DOM of a card, as the strict stand-in of CRD-T2 draws it ----
export const walkAll = (n, pred = () => true, out = []) => { if (n && typeof n === 'object') { if (pred(n)) out.push(n); for (const c of n.children ?? n.kids ?? []) walkAll(c, pred, out); } return out; };
export const hasClass = (n, c) => String(n?.className ?? '').split(/\s+/).includes(c);
export const byCls = (n, c) => walkAll(n, (x) => hasClass(x, c));
export const textOf = (n) => (typeof n !== 'object' ? String(n) : n.textContent ?? '');
