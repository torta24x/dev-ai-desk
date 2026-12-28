// The made-up world of both halves of DFM-T6 (T-0251): a page with the raw overlay rule, and a small map in the payload shape of plan section 4
// (a last link column `at` = [[fromHead, toHead, n, line], ...], and `heads` = [total, [n, level, text], ...] beside the files). All names are made up.
import { readFileSync } from 'node:fs';
import { makeDocument } from '../../fake-dom.mjs';

const OVERLAY = readFileSync(new URL('../../../public/overlay.js', import.meta.url), 'utf8');
export const F = (n) => `f_${n.toString(16).padStart(12, '0')}`;

export function sideMap() {
  const file = (id, name, lines) => [F(id), 0, name, `guides/${name}`, `About ${name}`, lines, 900, 'r_00000001', 0, 0, 0, 0, 0, 0, 0];
  return { on: true, stamp: 's_00000001', kinds: ['import', 'memory', 'link', 'skill', 'path'],
    homes: [{ id: 'guides', label: 'Guides', kind: 'repo', files: 4, found: true }], packages: [{ id: 'p_000000000001', home: 0, path: 'guides', label: 'guides', archive: false, files: 4 }],
    fileCols: ['id', 'pkg', 'name', 'path', 'purpose', 'lines', 'bytes', 'rev', 'big', 'in', 'out', 'missing', 'ambiguous', 'outside', 'notHere'],
    files: [file(1, 'harbour.md', 500), file(2, 'tide.md', 20), file(3, 'rope.md', 20), file(4, 'lamp.md', 20)],
    heads: [[3, [1, 2, 'Morning round'], [2, 3, 'Knots'], [3, 2, '[hidden]']], [1, [1, 2, 'High water']], [0], [2, [1, 2, 'Oil'], [2, 2, 'Wick']]],
    linkCols: ['from', 'to', 'kind', 'n', 'line', 'at'],
    links: [
      [0, 1, 2, 3, 12, [[1, 1, 2, 12], [2, 0, 1, 44]]], // harbour -> tide: twice under Morning round, once under Knots
      [0, 1, 4, 1, 13, [[1, 0, 1, 13]]], // the same two files, another kind, the same heading
      [0, 2, 2, 1, 3, [[0, 0, 1, 3]]], // harbour -> rope: above the first heading
      [0, 3, 2, 1, 460, [[3, 2, 1, 460]]], // harbour -> lamp: under a heading that is hidden
      [3, 0, 3, 1, 7, [[2, 1, 1, 7]]], // lamp -> harbour: under Wick of lamp
    ] };
}
export const LINES = 500;
export const fileText = (tail = '') => Array.from({ length: LINES }, (_, i) => `row ${i + 1};${tail}`).join('\n');
export const detailOf = (more = {}) => ({ on: true, id: F(1), rev: 'r_00000001', bytes: 9000, shownBytes: 9000, lines: LINES, mtime: 1_797_000_000_000, cut: false, text: fileText(),
  heads: [[1, 2, 10, 'Morning round'], [2, 3, 40, 'Knots'], [3, 2, 455, '[hidden]']], unresolved: [{ kind: 'link', why: 'missing', want: 'gone.md', line: 20, n: 1 }], ...more });

export const walk = (n) => [...n.children].flatMap((k) => (k.tagName === '#TEXT' ? [] : [k, ...walk(k)]));
export function sidePage(t, { width = 1920, height = 1080 } = {}) {
  const document = makeDocument(); document.defaultView = { innerWidth: width, innerHeight: height, document };
  const win = { document }; new Function('globalThis', OVERLAY)(win); const before = globalThis.DeskOverlay; globalThis.DeskOverlay = win.DeskOverlay; t.after(() => { globalThis.DeskOverlay = before; });
  const host = document.createElement('div'); const outside = document.createElement('button'); document.body.append(host, outside);
  const shown = (n) => { for (let y = n; y && y !== document; y = y.parentNode) if (y.hidden) return false; return true; };
  const x = { document, host, outside, overlay: win.DeskOverlay,
    all: (id) => walk(document.body).filter((n) => n.dataset.testid === id), seen: (id) => x.all(id).filter(shown),
    press: async (n) => { await document.fire(n, 'mousedown', { button: 0 }); n.focus(); await document.fire(n, 'click', { button: 0, detail: 1 }); },
    key: (key) => document.fire(document.activeElement ?? document.body, 'keydown', { key }) };
  return x;
}
