// T-0391 page tests (TSL-T6, T7, T8 page part, T9 page part): tickets the REAL desk made, shown to the page. Every ticket is made up.
// The sheet and the rounds go through store.update() as an agent (the real write path), so the page is held against the form the desk
// really stores, not against a form the test writer guessed. Delta 2026-12-29 (T-0391): written from the plan and rulings R1 to R13, not from the code.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { SHEET, rig } from './tsl-fixture.mjs';
import { all, byClass, cls, dom, drawer, one, plain, tick } from './crd-fixture.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const MARKUP = '<img src=x onerror=alert(1)>';
export const sheetOf = (n) => Array.from({ length: n }, (_, i) => ({ n: i + 1, expected: `Line ${i + 1} of the lamp list reads right` }));
const everyItem = (n, match) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, typeof match === 'function' ? match(i + 1) : match]));
export const full = (n, match = 'y') => everyItem(n, match);
export const miss = (n, ...bad) => everyItem(n, (i) => (bad.includes(i) ? 'n' : 'y'));

// A ticket of the real desk. rounds: one { item: 'y'|'n' } object a round. Returns the rig, the key and `now()`, the ticket as the page gets it.
export function made(t, { sheet = SHEET, rounds = [], extra = {}, before = null } = {}) {
  const g = rig(t); g.makePics(12, 24); const key = g.ticket(); if (before) g.store.update(key, { fields: { beforeAfter: [before] } }, 'zz-agent1'); g.sheet(key, sheet);
  for (const [i, r] of rounds.entries()) g.round(key, i + 1, r);
  const now = () => plain({ ...g.get(key), running: 0, ...extra });
  return { g, key, now, round: (round, m) => g.round(key, round, m), reword: (list) => g.sheet(key, list) };
}
// 3 rounds of the example ending in a stuck round 4 (line 2 fails in every round).
export const STUCK = [miss(3, 2), miss(3, 2), miss(3, 2), miss(3, 2)];

// The drawer of crd-fixture, a ticket opened in it.
export async function shown(ticket, o = {}) { const d = drawer(o); await d.open(plain(ticket)); await tick(5); return d; }
export const blockOrNone = (d) => one(d.el, (n) => n.dataset?.role === 'testing');
export const block = (d) => { const b = blockOrNone(d); assert.ok(b, 'no Testing block in the drawer'); return b; };
export const rowsOf = (b) => all(b, (n) => cls(n, 'tl-row'));
export const marks = (b) => rowsOf(b).map((r) => r.dataset.mark);
export const head = (b) => byClass(b, 'tl-head')[0]?.textContent;
export const badges = (n) => all(n, (x) => cls(x, 'tl-badge'));
export const foldsIn = (n) => all(n, (x) => x.tagName === 'DETAILS' && String(x.dataset?.fold ?? '').startsWith('tl:'));
export const sum = (f) => f.children[0]?.textContent;
export const foldBy = (n, text) => all(n, (x) => x.tagName === 'DETAILS' && sum(x) === text)[0];
export const readsText = (n) => [n.textContent, ...all(n, (x) => x.tagName === 'INPUT' || x.tagName === 'SELECT').map((x) => x.value)].join('\n');
export const inside = (n, root) => { for (let x = n; x; x = x.parent) if (x === root) return true; return false; };

// ---- the page of the base commit, to hold "as before" against ----
// The base is the commit this ticket's page work starts from. DESK_TSL_BASE=<sha> may name another; the files come from git, never from a copy.
export const BASE = process.env.DESK_TSL_BASE || 'be36a9b';
export const baseFile = (f) => execFileSync('git', ['-C', process.env.DESK_TSL_GIT || ROOT, 'show', `${BASE}:public/${f}`], { encoding: 'utf8', maxBuffer: 16_000_000 });
export function drawerWith(sources, ticket, { guest = false, owner = true, on = false } = {}) {
  const { document, fire } = dom(); const box = { document, confirm: () => false, setTimeout, clearTimeout };
  for (const s of sources) vm.runInNewContext(s, box); const P = box.DeskPanel; const MOVES = { inbox: ['ready'], ready: ['building', 'inbox'], building: ['review', 'ready', 'paused'], review: ['building', 'waiting_owner'], waiting_owner: ['done', 'building'] };
  const p = P.create({ document, api: async (m, path) => (/\/shot$/.test(path) ? { on, total: 60 } : plain(ticket)), moves: MOVES, isOwner: () => owner, readOnly: () => guest, guest: () => guest, live: () => null, confirm: () => false, onChange: () => {}, requestPause: () => {}, onOpen: () => {}, onClose: () => {} });
  document.body.append(p.el); return { P, p, document, fire, open: async () => { await p.open(plain(ticket)); await tick(5); return p.el; } };
}
export const headSources = (read) => ['overlay.js', 'panel.js'].map(read);
export const baseSources = () => ['overlay.js', 'panel.js'].map(baseFile);

// A table of odd seen texts, fed to BOTH rules (the desk's form check of a run row and the page's count of the badge). A test asks the desk to take
// each as the seen text of a y row; the page must then give the badge exactly when the desk took it, never a "does not add up" for a row the desk accepted.
export const ODD = ['✓', '✔️', '👍', '—', '...', '…', '!!!', '。。', '0', '1', 'x', 'ok', ' ok ', 'é', '日本', '€5', ' ', '   ', '​', '\t', '✓ ok', '<b>', '&amp;'];
