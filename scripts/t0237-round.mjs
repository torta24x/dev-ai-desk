// T-0237: how long one collector round holds its thread, before and after, on chat files of the real size and number. Prints figures only.
//   node --no-warnings scripts/t0237-round.mjs <scratch folder> [copy of a projects folder] [--old <collector.mjs>] [--old-sync NORMAL] [--new <collector.mjs>] [--quiet 6] [--grown 4] [--svg <file>]
// With no projects folder it makes one up in the scratch folder: 346 leads and 3,749 helpers, 4 files over 50 MB, no real text. A given copy
// gets lines added to it: never give it the live folder. --old: the code before (its phases show when it has lastWork()); each code runs in its own process and
// database (old: synchronous FULL, new: NORMAL, as the desk opens it). /proc is the real one, read only.
import { spawnSync } from 'node:child_process';
import { appendFileSync, closeSync, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync, writeSync } from 'node:fs';
import { homedir, loadavg, setPriority } from 'node:os';
import { join, dirname, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'); const MB = 1024 * 1024, DAY = 86_400_000;
const args = process.argv.slice(2), opt = {}; const plain = [];
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i]; else plain.push(args[i]);
const [scratch, given] = plain; const usage = 'usage: t0237-round.mjs <scratch folder> [copy of a projects folder] [--old f] [--new f] [--quiet n] [--grown n] [--svg f]';
if (!scratch || !existsSync(scratch) || (given && !existsSync(given))) { console.error(usage); process.exit(2); }
const inside = (p, d) => { const a = realpathSync(p), b = existsSync(d) ? realpathSync(d) : resolve(d); return a === b || a.startsWith(b + sep) || b.startsWith(a + sep); };
if (given && inside(given, join(homedir(), '.claude'))) { console.error('this script adds lines to the files: give it a copy'); process.exit(2); }
const nap = (ms) => new Promise((r) => setTimeout(r, ms)); const r1 = (n) => (n == null ? null : Math.round(n * 10) / 10);
const line = (o) => JSON.stringify(o) + '\n';
const user = (at, cwd, text) => line({ type: 'user', timestamp: new Date(at).toISOString(), cwd, gitBranch: 'main', message: { role: 'user', content: text } });
const said = (at, id, text) => line({ type: 'assistant', timestamp: new Date(at).toISOString(), message: { id, model: 'claude-opus-zz', usage: { input_tokens: 9, output_tokens: 99, cache_read_input_tokens: 999, cache_creation_input_tokens: 9 }, content: [{ type: 'text', text }, { type: 'tool_use', name: 'Read', input: { file_path: `/work/zz/${id}` } }] } });
const words = (n) => 'made up words that name no one, key: zz and more. '.repeat(Math.ceil(n / 50)).slice(0, n);

function makeUp(dir) {
  let seed = 11; const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n; const now = Date.now(); let kids = 0;
  const put = (f, cwd, i, size) => { const at = now - DAY - rnd(20 * DAY); let s = user(at, cwd, words(200 + rnd(12_000))), n = 0; while (s.length < size) s += said(at + ++n * 1000, `m${i}-${n}`, words(300 + rnd(3000))); writeFileSync(f, s); utimesSync(f, at / 1000, at / 1000); };
  for (let i = 0; i < 346; i++) {
    const cwd = `/work/p${i % 40}`, id = `00000000-zzzz-4bbb-8ccc-${String(i).padStart(12, '0')}`, p = join(dir, `-work-p${i % 40}`), sub = join(p, id, 'subagents'); mkdirSync(sub, { recursive: true });
    put(join(p, `${id}.jsonl`), cwd, `l${i}`, 20_000 + rnd(300_000));
    for (let k = 0; k < 11 && kids < 3749; k++, kids++) { const h = `k${i}x${k}`; put(join(sub, `agent-${h}.jsonl`), cwd, h, 10_000 + rnd(120_000)); writeFileSync(join(sub, `agent-${h}.meta.json`), JSON.stringify({ name: `kid ${h}`, description: `part ${k} of T-${1000 + i % 300}`, finished: k % 3 === 0 })); }
  }
  [260, 145, 131, 60].forEach((mb, i) => { const f = join(dir, `-work-p${i}`, `00000000-zzzz-4bbb-8ccc-${String(i).padStart(12, '0')}.jsonl`); const fd = openSync(f, 'a'); const block = Array.from({ length: 400 }, (_, n) => said(now - DAY + n, `b${i}-${n}`, words(5000))).join(''); for (let s = 0; s < mb * MB; s += block.length) writeSync(fd, block); closeSync(fd); });
}
const chats = (dir) => readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.jsonl')).map((f) => join(dir, f));

// ---- one code in a process of its own: a JSON line for each round ----
if (opt.child) {
  setPriority(10); setTimeout(() => { console.error('stopped at the 15 minute cap'); process.exit(1); }, 15 * 60_000).unref();
  const C = await import(pathToFileURL(resolve(opt.child)).href); const work = mkdtempSync(join(scratch, 't0237-db-'));
  process.on('exit', () => rmSync(work, { recursive: true, force: true }));
  const db = new DatabaseSync(join(work, 'flow.sqlite'), { timeout: 5000 }); db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = ${opt.sync}`);
  const inbox = join(work, 'inbox'); mkdirSync(inbox); const other = (v) => writeFileSync(join(inbox, 'zz-box.json'), JSON.stringify({ machine: 'zz-box', at: Date.now(), agents: Array.from({ length: 400 }, (_, i) => ({ id: `q${i}`, session: `q${i - i % 10}`, title: `mac ${i}`, project: 'zz', prompt: `${i < 5 ? v : 0} ${words(8000)}`, state: 'active', started: 1, last: 2 })) })); other(0);
  const boardTickets = Array.from({ length: 237 }, (_, i) => ({ key: `T-${1000 + i}`, name: `job ${i}`, status: 'building', agent: i % 3 ? `kid k${i}x1` : null, branch: i % 2 ? `feature/zz-${i}` : 'main' }));
  // never grow a linked file: its other name may be the live one
  const files = chats(given).filter((f) => { const l = lstatSync(f); return l.isFile() && l.nlink === 1; }).sort((a, b) => statSync(b).size - statSync(a).size); const grow = files.slice(0, 4).concat(files.filter((_, i) => i > 4 && i % 150 === 0)).slice(0, 30);
  let last = performance.now(), longest = 0; setInterval(() => { const n = performance.now(); longest = Math.max(longest, n - last - 10); last = n; }, 10).unref(); const alive = setInterval(() => {}, 1000);
  const kinds = ['first', ...Array(Number(opt.quiet ?? 6)).fill('quiet'), ...Array(Number(opt.grown ?? 4)).fill('grown')];
  for (const [i, kind] of kinds.entries()) {
    if (kind === 'grown') { for (const f of grow) appendFileSync(f, said(Date.now(), `g${opt.name}-${i}`, words(110_000))); other(i); }
    await nap(300); longest = 0; last = performance.now(); await nap(500); const calm = longest; longest = 0; const t = performance.now();
    await C.collect({ db, claudeProjectsDir: given, inboxDir: inbox, boardTickets, runGit: async () => null }); const ms = performance.now() - t; await nap(30);
    console.log(JSON.stringify({ code: opt.name, kind, ms: r1(ms), longestBlockMs: r1(longest), calmMs: r1(calm), work: C.lastWork?.() ?? null, rssMb: Math.round(process.memoryUsage().rss / MB), load: loadavg()[0].toFixed(1), load5: loadavg()[1].toFixed(1) }));
  }
  clearInterval(alive); db.close(); process.exit(0);
}

// ---- both codes in turn, then the table and the picture ----
const work = mkdtempSync(join(scratch, 't0237-')); const clean = () => rmSync(work, { recursive: true, force: true }); process.on('exit', clean);
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1));
let projects = given; if (!projects) { projects = join(work, 'projects'); mkdirSync(projects); makeUp(projects); }
const sizes = chats(projects).map((f) => statSync(f).size); console.log(`${sizes.length} chat files, ${Math.round(sizes.reduce((a, b) => a + b, 0) / MB)} MB`);
const frozen = join(ROOT, 'test', 'fixtures', 'pse', 'collector-cbcd13b.mjs'); const codes = [['old', opt.old ?? (existsSync(frozen) ? frozen : null), opt['old-sync'] ?? 'FULL'], ['new', opt.new ?? join(ROOT, 'src', 'collector.mjs'), 'NORMAL']].filter(([, f]) => f);
const rows = [];
for (const [name, file, sync] of codes) {
  const r = spawnSync(process.execPath, ['--no-warnings', fileURLToPath(import.meta.url), scratch, projects, '--child', file, '--name', name, '--sync', sync, '--quiet', opt.quiet ?? '6', '--grown', opt.grown ?? '4'], { encoding: 'utf8', maxBuffer: 64 * MB });
  if (r.status !== 0) { console.error(r.stderr); process.exit(1); } rows.push(...r.stdout.trim().split('\n').map((l) => JSON.parse(l)));
}
const PHASES = ['sweep', 'inbox', 'proc', 'tickets', 'store'];
for (const x of rows) { const w = x.work; console.log([x.code, x.kind.padEnd(5), `round ${x.ms}`, `block ${x.longestBlockMs}`, `quiet window ${x.calmMs}`, w ? `cpu slice ${r1(w.longestCpuMs)}` : '',
  w ? PHASES.map((p) => `${p} ${r1(w.phases[p].ms)}/${r1(w.phases[p].longest)}`).join(' ') : '', w ? `commit ${r1(w.longestCommitMs)} checkpoint ${r1(w.checkpointMs)} log ${r1(w.walBytes / MB)} MB txns ${w.txns} rows a part ${w.maxRowsPerTxn} written ${w.rowsWritten ?? 'all'} read ${w.read} masked ${w.masked} metas ${w.metas} inbox ${w.inboxRead}` : '', `rss ${x.rssMb}`, `load ${x.load}/${x.load5}`].filter(Boolean).join(' | ')); }
if (opt.svg) { writeFileSync(opt.svg, picture(rows)); console.log(`picture: ${opt.svg}`); }

// One bar per round = the longest block, a line at 100 ms, the time of each phase under it, and the two flows. Figures and fixed words only.
function picture(all) {
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]); const out = []; const W = 1920, laneH = 470;
  const text = (x, y, s, size = 14, more = '') => out.push(`<text x="${x}" y="${y}" font-size="${size}" ${more}>${esc(s)}</text>`); const colour = { sweep: '#0969dd', inbox: '#8250df', proc: '#1a7f37', tickets: '#9a6700', store: '#cf222e' };
  const top = Math.max(200, ...all.map((x) => x.longestBlockMs)), steps = { old: ['look at all files', 'mask and add up all', 'processes in one block', 'a ticket table per agent', 'one transaction, disk wait'], new: ['look at all files, in slices', 'read and mask what changed', 'processes in slices', 'one ticket table', 'parts of 200 rows, one checkpoint'] };
  ['old', 'new'].forEach((code, k) => { const list = all.filter((x) => x.code === code); if (!list.length) return; const y0 = 60 + k * laneH, h = 230, bw = Math.min(80, 1700 / list.length); const y = (ms) => y0 + 40 + h - ms / top * h;
    text(40, y0, code === 'old' ? 'Before: longest block of each round, ms' : 'After: longest block of each round, ms', 20, 'font-weight="600"');
    list.forEach((x, i) => { const bx = 90 + i * bw; out.push(`<rect x="${bx}" y="${y(x.longestBlockMs)}" width="${bw - 8}" height="${x.longestBlockMs / top * h}" fill="${x.longestBlockMs > 100 ? '#cf222e' : '#1a7f37'}"/>`); text(bx, y(x.longestBlockMs) - 5, Math.round(x.longestBlockMs), 13); text(bx, y0 + 56 + h, x.kind, 12);
      let py = y0 + 66 + h; if (x.work) { const sum = PHASES.reduce((n, p) => n + x.work.phases[p].ms, 0) || 1; for (const p of PHASES) { const ph = x.work.phases[p].ms / sum * 50; out.push(`<rect x="${bx}" y="${py}" width="${bw - 8}" height="${ph}" fill="${colour[p]}"/>`); py += ph; } } });
    out.push(`<line x1="80" x2="${W - 60}" y1="${y(100)}" y2="${y(100)}" stroke="#1f2328" stroke-dasharray="6 4"/>`); text(30, y(100) + 4, '100 ms', 12);
    steps[code].forEach((s, i) => { const bx = 90 + i * 350, by = y0 + 74 + h + 50; out.push(`<rect x="${bx}" y="${by}" width="310" height="36" rx="6" fill="#fff" stroke="#8c959f"/>`); text(bx + 12, by + 23, s); if (i) text(bx - 28, by + 24, '→', 18); }); });
  PHASES.forEach((p, i) => { out.push(`<rect x="${90 + i * 130}" y="${70 + 2 * laneH}" width="14" height="14" fill="${colour[p]}"/>`); text(110 + i * 130, 82 + 2 * laneH, p); });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="1080" viewBox="0 0 ${W} 1080" font-family="IBM Plex Sans, sans-serif" fill="#1f2328"><rect width="${W}" height="1080" fill="#fff"/>${out.join('')}</svg>\n`;
}
