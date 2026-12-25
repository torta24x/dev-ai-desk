// The made-up home of the Docs tab tests (T-0241). Every name and text is made up; no test reads a real file.
//   makeHomes(root, { big, flows }) -> { docs, expect }
//   root = the made-up HOME folder: the desk under test must have it as its home, so that "~/notes/index.md" finds its file.
//   docs = the config block (full paths). flows = { skill, guard, rules } texts: skill is written as skills/chain/SKILL.md,
//   rules is added to the end of rules/main-rules.md, guard goes to hooks/guard.py; a text left out = null in the config.
//   expect.secret is made at run time, so no token stands in this file. Other keys: ids and paths of the files with a role.
import { createHash } from 'node:crypto';
import fs, { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { DOCS_LIMITS } from '../../../src/docs-scan.mjs';

const hash = (s, n) => createHash('sha256').update(s).digest('hex').slice(0, n);
export const fileId = (home, path) => `f_${hash(`${home}\0${path}`, 12)}`; // plan 2.2
export const pkgId = (home, group = '') => `p_${hash(`${home}\0${group}`, 12)}`;
export const write = (root, path, text = '# Page\n') => { const f = join(root, path); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, text); return f; };
const pad = (n, w = 3) => String(n).padStart(w, '0');
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

const SKILLS = ['chain', 'review', 'bake-bread', 'fold-paper', 'paint-fence', 'mend-boat', 'count-sheep', 'plant-trees', 'sort-shells', 'tune-piano', 'wash-windows', 'pack-boxes', 'draw-maps', 'read-tides', 'knit-scarf', 'stack-stones', 'fly-kites', 'carve-wood', 'brew-tea'];
const skill = (name, extra = '') => `---\nname: ${name}\ndescription: Made-up steps to ${name.replaceAll('-', ' ')}\n---\n# ${name}\n\nStep one, step two.\n${extra}`;

export function makeSecret(root) { // built here, never typed
  const name = basename(root), token = `${'gh' + 'p_'}${hash(`t${root}`, 36)}`, email = `kim.reed${'@'}mail.example.test`, password = `Zebra${hash(`p${root}`, 6)}Q7`;
  return { name, token, email, password, text: ['# Access list', '', `Deploy uses ${token} each night.`, `Write to ${email} first.`, `Plans are at /home/${name}/notes/plan.txt today.`, `Slug: -home-${name}-code-harbour here.`, `Shout: ${name.toUpperCase()} too.`, 'See docs/plans/north.txt as well.', '', '| Site | Password |', '|---|---|', `| harbour | ${password} |`, '', 'The end line.', '', `## Password: ${password}`, `### Ask ${email} of ${name}`, `### Use ${token}`, '## Harbour doors', ''].join('\n') }; // Delta 2026-12-25 (T-0251): secrets in headings
}

export function makeHomes(root, { big = false, flows = {} } = {}) {
  const w = (path, text) => write(root, path, text);
  // rules: 4 files; an import, a link and names of skills; a backup copy and a folder no include reaches
  w('rules/main-rules.md', `# Main rules\n\n@looks.md\n@pages.md\n\nTester: [the tester](agents/tester.md).\nUse \`chain\` for a task and \`bake-bread\` for a snack.\nThe harbour rules are at ~/alpha/CLAUDE.md now.\n${flows.rules ?? ''}`);
  w('rules/looks.md', '# Looks\n\nQuiet colours.\n'); w('rules/pages.md', '# Pages\n\nSee [looks](looks.md).\n');
  w('rules/agents/tester.md', '---\ndescription: Tries each door\n---\n# Tester\n'); w('rules/old-rules.bak.md', '# Old\n'); w('rules/drafts/idea.md', '# Idea\n');
  // skills: 19 folders and one linked folder whose real place is inside the home; one link leaves the home
  for (const s of SKILLS) w(`skills/${s}/SKILL.md`, s === 'chain' && flows.skill ? flows.skill : skill(s, s === 'chain' ? 'Colours: ~/rules/looks.md first.\n' : ''));
  w('skills/pool/linked/SKILL.md', skill('linked')); symlinkSync(join(root, 'skills/pool/linked'), join(root, 'skills/linked'));
  w('elsewhere/away/SKILL.md', skill('away', 'OUTSIDE-TEXT\n')); symlinkSync(join(root, 'elsewhere/away'), join(root, 'skills/away'));
  // notes: 141 files in one folder: index (the hub), open-items (3 dead marks), access-list (secrets), "site plan" and 137 topics
  const secret = makeSecret(root);
  w('notes/index.md', `# Index\n\n${range(1, 105).map((n) => `- [[topic-${pad(n)}]]`).join('\n')}\n`);
  w('notes/open-items.md', '# Open items\n\n[[lost-lamp]]\n[[lost-key]]\n[[lost-map]]\n'); w('notes/access-list.md', secret.text); w('notes/site plan.md', '# Site plan\n');
  for (const n of range(1, 137)) w(`notes/topic-${pad(n)}.md`, `---\ndescription: Topic ${n} of the harbour\n---\n${n > 97 ? 'Back to [[index]].\n' : ''}${n === 1 ? 'The [plan](site%20plan.md) is there.\n' : ''}${n === 2 ? 'Ask for a `review` now.\n' : ''}`);
  // kit: 6 files that are copies: a name here is never the target from another home
  w('kit/README.md', '# Kit\n\nStart with [one](guide/one.md).\n'); for (const n of ['one', 'two', 'three']) w(`kit/guide/${n}.md`, `# Guide ${n}\n`);
  w('kit/skills/review/SKILL.md', skill('review')); w('kit/skills/chain/SKILL.md', skill('chain'));
  // alpha: 340 files of a repo: 58 in small groups, 132 in docs/02-next, 150 in the archive (3 folders of 50)
  w('alpha/CLAUDE.md', '# Alpha\n\n[the docs](docs/README.md) and `paint-fence`.\n'); w('alpha/.claude/skills/review/SKILL.md', skill('review')); w('alpha/.claude/skills/deploy-alpha/SKILL.md', skill('deploy-alpha'));
  for (const n of range(1, 23)) w(`alpha/apps/part-${pad(n, 2)}/CLAUDE.md`, `# Part ${n}\n`);
  w('alpha/docs/README.md', '# Docs\n\nFirst [built](01-built/built-01.md).\nWas docs/gone/one.md and docs/gone/two.md once.\nRun ~/tools/run.sh then.\n');
  w('alpha/docs/glossary.md', `# Glossary\n${range(1, 6000).map((n) => `Word ${pad(n, 5)} is a word of the harbour, long and calm.`).join('\n')}\n`); w('alpha/docs/plan.md', '# Plan\n');
  for (const n of range(1, 29)) w(`alpha/docs/01-built/built-${pad(n, 2)}.md`, `# Built ${n}\n\n${n <= 26 ? 'Hub: ~/notes/index.md here.\n' : ''}`);
  for (const n of range(1, 132)) w(`alpha/docs/02-next/next-${pad(n)}.md`, `# Next ${n}\n\n${n > 1 ? `Before: [last](next-${pad(n - 1)}.md).\n` : ''}`);
  for (const f of ['calls', 'plans', 'reviews']) for (const n of range(1, 50)) w(`alpha/docs/03-archive/${f}/old-${pad(n, 2)}.md`, `# Old ${f} ${n}\n`);
  for (const f of ['node_modules/pack', '.git', 'worktrees/copy', 'scratch']) w(`alpha/${f}/CLAUDE.md`, '# SKIPPED-TEXT\n');
  const at = (id, label, kind, include, more = {}) => ({ id, label, kind, root: join(root, id), include, ...more });
  const homes = [at('rules', 'Rules', 'rule', ['*.md', 'agents/*.md']), at('skills', 'Skills', 'skill', ['*/SKILL.md']), at('notes', 'Notes', 'memory', ['*.md']), at('kit', 'Kit', 'kit', ['**/*.md'], { copies: true }),
    at('alpha', 'Alpha', 'repo', ['CLAUDE.md', '**/CLAUDE.md', '.claude/skills/*/SKILL.md', 'docs/**/*.md'], { groups: [{ under: 'docs', depth: 2 }], archive: ['docs/03-archive'] })];
  const perHome = { rules: 4, skills: 20, notes: 141, kit: 6, alpha: 340 };
  if (big) { // to 1000 files and 20 MB
    const n = 1000 - Object.values(perHome).reduce((a, b) => a + b, 0), line = 'A line of the long log with [a link](log-%.md) and `chain` and docs/some/other.txt in it.\n';
    for (const i of range(1, n)) w(`bulk/part-${pad(i % 20, 2)}/log-${pad(i)}.md`, `# Log ${i}\n${line.replace('%', pad(i > 20 ? i - 20 : i)).repeat(480)}`);
    homes.push(at('bulk', 'Bulk', 'repo', ['**/*.md'])); perHome.bulk = n;
  }
  const src = { skill: flows.skill ? join(root, 'skills/chain/SKILL.md') : null, guard: flows.guard ? w('hooks/guard.py', flows.guard) : null, rules: flows.rules ? join(root, 'rules/main-rules.md') : null };
  return {
    docs: { enabled: true, refreshMs: 10000, homes, flows: src },
    expect: { count: Object.values(perHome).reduce((a, b) => a + b, 0), perHome, hub: { id: fileId('notes', 'index.md'), out: 105, in: 66 }, linkedSkill: fileId('skills', 'linked/SKILL.md'), symlinkOut: 1, deadMemory: 3,
      percentLink: { from: fileId('notes', 'topic-001.md'), to: fileId('notes', 'site plan.md') }, ambiguous: 'review', notHere: 2, secretFile: fileId('notes', 'access-list.md'),
      // more than the plan names
      secret, bigFile: fileId('alpha', 'docs/glossary.md'), deadFile: fileId('notes', 'open-items.md'), ambiguousFile: fileId('notes', 'topic-002.md'), notHereFile: fileId('alpha', 'docs/README.md'), mainRules: fileId('rules', 'main-rules.md') } };
}
// The map as objects: files by "home/path", links as rows with words; for tests that read it.
export function readMap(text) {
  const map = typeof text === 'string' ? JSON.parse(text) : text; const row = (cols, r) => Object.fromEntries(cols.map((c, i) => [c, r[i]]));
  const files = map.files.map((r) => { const f = row(map.fileCols, r), p = map.packages[f.pkg]; return { ...f, home: map.homes[p.home].id, group: p.path, key: `${map.homes[p.home].id}/${f.path}` }; });
  const links = map.links.map((r) => { const l = row(map.linkCols, r); return { ...l, from: files[l.from].key, to: files[l.to].key, kind: map.kinds[l.kind] }; });
  if (map.heads) files.forEach((f, i) => { const [total, ...list] = map.heads[i]; f.headTotal = total; f.heads = list.map(([n, level, text]) => ({ n, level, text })); }); // T-0251
  return { map, files, links, file: (key) => files.find((f) => f.key === key), home: (id) => map.homes.find((h) => h.id === id), from: (key) => links.filter((l) => l.from === key).map((l) => `${l.kind} ${l.to} ${l.n} ${l.line}`), packages: map.packages.map((p) => ({ ...p, homeId: map.homes[p.home].id })) };
}

// ---- small trees for the scan tests ----
export const LIMITS = DOCS_LIMITS; // Delta 2026-12-25 (T-0246 point 11): the one place is src/docs-scan.mjs, no copy here; DOC-T16 and DOC-T5 s1 hold the values
export const load = async (file, ...names) => { let m; try { m = await import(`../../../src/${file}`); } catch (e) { throw new Error(`src/${file} must exist and load: ${e.message}`); } for (const n of names) if (typeof m[n] !== 'function') throw new Error(`src/${file} must export ${n}`); return m; };
// A temp HOME named "marlowe" with these files ({ path: text }); removed after the test.
export function homeOf(t, files = {}, name = 'marlowe') {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'doc-'))), root = join(top, name); mkdirSync(root); t.after(() => rmSync(top, { recursive: true, force: true }));
  for (const [p, text] of Object.entries(files)) write(root, p, text); return root;
}
// scanDocs with full defaults; homes = [[id, kind, include, more]] under root, or ready objects.
export async function scan(root, homes, { limits = {}, cache = new Map() } = {}) {
  const { scanDocs } = await load('docs-scan.mjs', 'scanDocs');
  const list = homes.map((h) => (Array.isArray(h) ? { id: h[0], label: h[0], kind: h[1], root: join(root, h[0]), include: h[2], groups: [], archive: [], copies: false, ...h[3] } : { groups: [], archive: [], copies: false, ...h }));
  const r = scanDocs({ homes: list, limits: { ...LIMITS, ...limits }, home: root, cache }); return { ...r, ...readMap(r.mapText), cache };
}
// Every path that node:fs is given while fn runs: [[function, path]]. Works for named imports too.
export async function spied(fn) {
  const seen = [], kept = {}; const names = ['readdirSync', 'opendirSync', 'readFileSync', 'openSync', 'lstatSync', 'statSync', 'realpathSync', 'existsSync', 'accessSync', 'readlinkSync'];
  for (const n of names) { kept[n] = fs[n]; const f = function (...a) { seen.push([n, String(a[0])]); return kept[n].apply(this, a); }; Object.assign(f, kept[n]); fs[n] = f; }
  syncBuiltinESMExports();
  try { return { value: await fn(), seen }; } finally { Object.assign(fs, kept); syncBuiltinESMExports(); }
}
