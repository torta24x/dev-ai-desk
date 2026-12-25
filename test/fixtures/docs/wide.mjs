// The wide made-up home of DFM-T9 (T-0251): as many files, links and folders as a real desk had on 2026-12-25. Every name and text is made up; nothing real is read.
//   makeWide(root, { flows }) -> { docs, expect }   root = the made-up HOME folder; flows = { skill, guard, rules } texts, as in homes.mjs
// 840 files in 43 folders of 14 homes (3 homes have no file), 3,003 link rows, headings 0 to 99, 16 anchors. The same numbers on each run: a fixed seed, no clock.
//   ship/docs/02-next holds 339 (187, 137, 7, 5, 2 in subfolders and 1 right in it), mill/docs/ledger 142, memo 132 with the hub (112 neighbours), mill/docs/tides 28.
// expect: counts; ids of the files and folders with a role: hub, focus (its neighbours stand in one window), far and farthest (they do not), dead (3 links to nothing), plain (one heading row to double click), late (a file of a subfolder).
import { mkdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileId, makeSecret, pkgId, write } from './homes.mjs';

const WORDS = 'tide lamp rope harbour gull mast oar shell reef buoy crane barge net pier sail drift moss kelp plank deck'.split(' ');
const pad = (n, w = 3) => String(n).padStart(w, '0');
// home: [id, label, kind, folders [path below the home, files, more], config]
const REPO = { include: ['*.md', 'docs/**/*.md'], groups: [{ under: 'docs', depth: 2 }], archive: ['docs/03-archive'] };
const docs = (...sizes) => sizes.map(([name, n]) => [name && `docs/${name}`, n]);
const HOMES = [
  ['rules', 'Rules', 'rule', [['', 9]], { include: ['*.md'] }], ['memo', 'Memory', 'memory', [['', 132]], { include: ['*.md'] }], ['notes', 'Notes', 'memory', [['', 12]], { include: ['*.md'] }],
  ['skills', 'Skills', 'skill', [['', 22]], { include: ['*/SKILL.md'], groups: [{ under: '', depth: 0 }] }], ['kit', 'Kit', 'kit', [['', 11], ['guide', 4], ['parts', 3]], { include: ['**/*.md'], copies: true }],
  ['ship', 'Ship', 'repo', docs(['', 1], ['02-next', 339], ['03-archive', 13], ['01-built', 9], ['reference', 8], ['runbooks', 7], ['plans', 6], ['calls', 5], ['maps', 4], ['crew', 3], ['cargo', 2], ['log', 2]), REPO],
  ['mill', 'Mill', 'repo', docs(['', 2], ['ledger', 142], ['tides', 28], ['wheels', 8], ['grain', 5], ['water', 4]), REPO], ['farm', 'Farm', 'repo', docs(['', 2], ['fields', 7], ['barns', 4], ['seeds', 3], ['tools', 3]), REPO],
  ['yard', 'Yard', 'repo', docs(['', 1], ['walls', 6], ['gates', 4], ['paths', 3], ['trees', 3]), REPO], ['pond', 'Pond', 'repo', docs(['', 2], ['fish', 5], ['reeds', 4], ['boats', 2]), REPO], ['barn', 'Barn', 'repo', docs(['', 1], ['hay', 4], ['owls', 3], ['ropes', 2]), REPO],
  ['dock', 'Dock', 'repo', [], REPO], ['loft', 'Loft', 'memory', [], { include: ['*.md'] }], ['well', 'Well', 'repo', [], REPO], // dock is empty, loft holds no md file, well is not there
];
const BIG = [['aft', 187], ['bow', 137], ['cabin', 7], ['deck', 5], ['engine', 2], ['', 1]];
export const LINKS = 3003, PAIRS = 61, INSIDE_BIG = 2013, ANCHORS = 16;

export function makeWide(root, { flows = {} } = {}) {
  let seed = 20251225; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647; const from = (a, b) => a + Math.floor(rnd() * (b - a + 1)); const word = () => WORDS[from(0, WORDS.length - 1)];
  const files = [], folders = [];
  // ---- the files, in the order of their paths ----
  for (const [home, , kind, groups] of HOMES) for (const [path, n] of groups) {
    const g = { home, path, id: pkgId(home, path), files: [] }; folders.push(g);
    const parts = home === 'ship' && path === 'docs/02-next' ? BIG : [['', n]];
    for (const [sub, many] of parts) for (let i = 0; i < many; i++) {
      const name = home === 'skills' ? (i === 0 ? 'chain' : `${WORDS[i % WORDS.length]}-steps-${pad(i, 2)}`) : `${pad(i)}-${word()}-${word()}`; const base = home === 'skills' ? `${name}/SKILL.md` : path === '' && REPO === HOMES.find((h) => h[0] === home)[4] && i === 0 ? 'CLAUDE.md' : `${name}.md`;
      const heads = rnd() < 0.23 ? 0 : rnd() < 0.8 ? from(1, 12) : from(13, 41); const f = { home, kind, g, name, path: [path, sub, base].filter(Boolean).join('/'), heads, links: [], extra: '' }; files.push(f); g.files.push(f);
    }
  }
  const folder = (home, path) => folders.find((g) => g.home === home && g.path === path); const memo = folder('memo', '').files, tides = folder('mill', 'docs/tides').files, ledger = folder('mill', 'docs/ledger').files, big = folder('ship', 'docs/02-next').files;
  // ---- files with a role; they get no link by chance ----
  const hub = memo[0], focus = tides[1], far = ledger[0], dead = folder('notes', '').files[1]; const set = new Set([hub, focus, far, dead]);
  hub.heads = 40; focus.heads = 6; far.heads = 5; dead.heads = 2; big[20].heads = 99; for (const i of [0, 2, 3, 4, 5, 6]) tides[i].heads = 3; const chain = folder('skills', '').files[0]; chain.heads = flows.skill ? 0 : 2;
  const used = new Set(); let rows = 0, anchors = 0;
  // one link row: the same two files once only; head 0 = above the first heading
  const link = (a, b, { head = a.heads && rnd() < 0.7 ? from(1, Math.min(a.heads, 6)) : 0, times = 1, kind = null, anchor = 0 } = {}) => {
    const key = `${files.indexOf(a)}:${files.indexOf(b)}`; if (a === b || used.has(key) || rows >= LINKS || a === chain || b === chain) return false; used.add(key); rows++; if (anchor) anchors++;
    a.links.push({ to: b, head, times, anchor, kind: kind ?? (a.kind === 'memory' && a.home === b.home ? 'memory' : a.home === 'rules' && b.home === 'rules' ? 'import' : b.home === 'skills' ? 'skill' : rnd() < 0.15 ? 'path' : 'link') }); return true;
  };
  const free = (g) => g.files.filter((f) => !set.has(f)); const one = (list) => list[from(0, list.length - 1)];
  for (const f of memo.slice(1, 81)) link(hub, f, { head: from(1, 40) }); for (const f of memo.slice(81, 113)) link(f, hub, { head: 0 });
  link(focus, tides[0], { head: 1, kind: 'link', times: 2 }); link(focus, tides[2], { head: 3, kind: 'link', anchor: 2 }); link(focus, tides[3], { head: 5, kind: 'link' }); link(tides[4], focus, { head: 2, kind: 'link' });
  link(far, ledger[141], { head: 1, kind: 'link' }); link(far, ledger[100], { head: 2, kind: 'link' }); link(ledger[141], ledger[70], { head: 0, kind: 'link' });
  // 61 pairs of folders
  const pairs = new Set(); while (pairs.size < PAIRS) { const a = one(folders), b = rnd() < 0.4 ? one(folders.filter((g) => g.files.length > 130)) : one(folders); const key = [a, b].map((g) => folders.indexOf(g)).sort((x, y) => x - y).join(); if (a === b || pairs.has(key)) continue;
    let made = 0; for (let k = from(1, 9); k > 0; k--) made += link(one(free(a)), one(free(b))) ? 1 : 0; if (made) pairs.add(key); }
  // the big folder, with a few files that many name; then the others, by their size, until 3,003 stand
  const inside = (g, want) => { const list = free(g), top = list.slice(0, Math.max(1, Math.floor(list.length / 12))); for (let n = 0, tries = 0; n < want && tries < want * 40; tries++) if (link(one(list), rnd() < 0.45 ? one(top) : one(list))) n++; };
  const start = rows; for (const f of folder('ship', 'docs/02-next').files.slice(0, ANCHORS - anchors)) { const to = big.find((x) => x !== f && x.heads > 2 && !used.has(`${files.indexOf(f)}:${files.indexOf(x)}`)); link(f, to, { kind: 'link', anchor: 2 }); }
  inside(folder('ship', 'docs/02-next'), INSIDE_BIG - (rows - start)); const others = folders.filter((g) => g.files.length > 3 && g.files !== big); for (let turn = 0; rows < LINKS && turn < 400; turn++) for (const g of others) inside(g, Math.ceil(g.files.length / 12));
  // ---- the texts ----
  const title = (f, n) => `${WORDS[(files.indexOf(f) + n) % WORDS.length].replace(/^./, (c) => c.toUpperCase())} ${WORDS[(n * 7) % WORDS.length]} ${n}`; const slug = (f, n) => title(f, n).toLowerCase().replaceAll(' ', '-');
  const at = (f) => join(root, f.home, f.path);
  const say = (f, { to, kind, anchor }) => (kind === 'memory' ? `Then [[${to.name}]] too.` : kind === 'import' ? `@${relative(dirname(at(f)), at(to)).replace(/^(?!\.)/, './')}` : kind === 'skill' ? `Run \`${to.name}\` here.` : kind === 'path' ? `The place is ~/${to.home}/${to.path} now.` : `See [${to.name}](${relative(dirname(at(f)), at(to))}${anchor ? `#${slug(to, anchor)}` : ''}).`);
  const secret = makeSecret(root); dead.extra = '\nSee [one](lost-lamp.md), [two](lost-rope.md) and [three](lost-oar.md).\n'; const shut = folder('notes', '').files[5]; shut.extra = `\n${secret.text}\n## Password\n\n### ${secret.password}\n`;
  for (const f of files) {
    const own = (n) => f.links.filter((l) => l.head === n).flatMap((l) => Array(l.times).fill(say(f, l))); const lines = [];
    if (f.home === 'skills') lines.push('---', `name: ${f.name}`, `description: Made-up steps of the ${f.name.replaceAll('-', ' ')}`, '---'); lines.push(`# ${f.name}`, '', `About the ${f.name.replaceAll('-', ' ')}.`, ...own(0));
    for (let n = 1; n <= f.heads; n++) lines.push('', `${n % 3 === 0 ? '###' : '##'} ${title(f, n)}`, '', 'A calm line of the day.', ...own(n));
    write(root, `${f.home}/${f.path}`, f === chain && flows.skill ? flows.skill : `${lines.join('\n')}\n${f.extra}${f === files[0] ? flows.rules ?? '' : ''}`);
  }
  mkdirSync(join(root, 'dock/docs'), { recursive: true }); write(root, 'loft/list.txt', 'No md file here.\n');
  const homes = HOMES.map(([id, label, kind, , more]) => ({ id, label, kind, root: join(root, id), ...more })); const id = (f) => fileId(f.home, f.path);
  return {
    docs: { enabled: true, refreshMs: 10000, homes, flows: { skill: flows.skill ? join(root, 'skills/chain/SKILL.md') : null, guard: flows.guard ? write(root, 'hooks/guard.py', flows.guard) : null, rules: flows.rules ? join(root, 'rules', files[0].path) : null } },
    expect: { files: files.length, links: rows, homes: homes.length, folders: folders.length, pairs: pairs.size, anchors, headings: [Math.min(...files.map((f) => f.heads)), Math.max(...files.map((f) => f.heads))], perHome: Object.fromEntries(homes.map((h) => [h.id, files.filter((f) => f.home === h.id).length])),
      folder: { big: folder('ship', 'docs/02-next').id, ledger: folder('mill', 'docs/ledger').id, tides: folder('mill', 'docs/tides').id, memo: folder('memo', '').id, skills: folder('skills', '').id }, sub: Object.fromEntries(BIG.filter(([s]) => s).map(([s, n]) => [s, n])),
      hub: id(hub), hubNeighbours: 112, focus: { id: id(focus), out: [0, 2, 3].map((i) => id(tides[i])), in: [id(tides[4])], heads: focus.heads, anchorTo: id(tides[2]), path: focus.path, title: title(focus, 3) }, far: id(far), farthest: id(ledger[141]), dead: id(dead), late: id(big[186 + 60]), lateName: big[186 + 60].name, changed: join(root, tides[10].home, tides[10].path), changedId: id(tides[10]), secretFile: id(shut), secret },
  };
}
