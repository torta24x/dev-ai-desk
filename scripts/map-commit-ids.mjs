// Delta 2026-12-31 (T-0413): turns each old short commit id written in test/, e2e/ and scripts/ into the id of the same commit in the clean history.
// Run: node scripts/map-commit-ids.mjs --map <commit-map> [--repo <dir>] [--paths test e2e scripts] [--dry]
// The map has lines "old new" of two full ids (git filter-repo writes it); any other line is skipped. A new id of 40 zeros = that commit is gone.
// A token of 7 to 40 hex characters with no hex character before or after it counts when it is the start of exactly ONE old id. It is left alone, and counted, when:
//   two-old (it starts more than one old id), gone (the new id is gone), also-new (it also starts a new id: this makes a second run safe),
//   file-name (it stands in the name of a tracked file, as in an import of that file). No file is renamed. No history is rewritten.
// Exit 0; exit 1 when a new short id does not give exactly one commit in the repo (not-one); exit 2 on bad usage.
import { execFileSync } from 'node:child_process';
import { chmodSync, lstatSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const usage = (why) => { console.error(`map-commit-ids: ${why}\nusage: node scripts/map-commit-ids.mjs --map <commit-map> [--repo <dir>] [--paths <dir>...] [--dry]`); process.exit(2); };
const args = process.argv.slice(2); const opt = { map: null, repo: process.cwd(), paths: [], dry: false };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--dry') opt.dry = true;
  else if (a === '--map' || a === '--repo') { if (!args[i + 1] || args[i + 1].startsWith('--')) usage(`${a} needs a value`); opt[a.slice(2)] = args[++i]; }
  else if (a === '--paths') { while (args[i + 1] && !args[i + 1].startsWith('--')) opt.paths.push(args[++i]); if (!opt.paths.length) usage('--paths needs a folder'); }
  else usage(`unknown option ${a}`);
}
if (!opt.map) usage('--map is needed'); if (!opt.paths.length) opt.paths = ['test', 'e2e', 'scripts'];
let mapText; try { mapText = readFileSync(opt.map, 'utf8'); } catch { usage('the map cannot be read'); }
const git = (...a) => execFileSync('git', ['-C', opt.repo, ...a], { encoding: 'buffer', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });

const ID = /^[0-9a-f]{40}$/, ZERO = '0'.repeat(40); const map = new Map();
for (const line of mapText.split('\n')) { const [o, n, ...rest] = line.trim().split(/\s+/); if (ID.test(o ?? '') && ID.test(n ?? '') && !rest.length) map.set(o, n); }
if (!map.size) usage('the map has no id lines');
const olds = [...map.keys()], news = [...new Set(map.values())].filter((n) => n !== ZERO);
const startsOf = (list, tok) => list.filter((x) => x.startsWith(tok));

let tracked; try { tracked = git('ls-files', '-z').toString('latin1').split('\0').filter(Boolean); } catch { usage('the repo cannot be read'); }
const bases = new Set(tracked.map((f) => basename(f)));
let files; try { files = git('ls-files', '-z', '--', ...opt.paths).toString('latin1').split('\0').filter(Boolean); } catch { usage('the paths cannot be read'); }

const reasons = { 'two-old': 0, gone: 0, 'also-new': 0, 'file-name': 0, 'not-id': 0 }; const table = new Map(); let changed = 0, places = 0;
const WORD = /[A-Za-z0-9._\/-]/;
for (const rel of files) {
  const full = join(opt.repo, rel); let st; try { st = lstatSync(full); } catch { continue; } if (!st.isFile()) continue; // links and missing files
  const buf = readFileSync(full); if (buf.includes(0)) continue; const text = buf.toString('latin1'); // latin1: every byte comes back as it was
  const out = text.replace(/(?<![0-9a-f])[0-9a-f]{7,40}(?![0-9a-f])/g, (tok, at) => {
    const hit = startsOf(olds, tok); if (!hit.length) { reasons['not-id']++; return tok; }
    if (hit.length > 1) { reasons['two-old']++; return tok; }
    const to = map.get(hit[0]); if (to === ZERO) { reasons.gone++; return tok; }
    if (startsOf(news, tok).length) { reasons['also-new']++; return tok; }
    let a = at, b = at + tok.length; while (a > 0 && WORD.test(text[a - 1])) a--; while (b < text.length && WORD.test(text[b])) b++;
    const word = text.slice(a, b), tail = word.split('/').pop(); const tails = new Set([tail, tail.replace(/[.\-_]+$/, '')]);
    if ([...tails].some((x) => x.includes(tok) && bases.has(x))) { reasons['file-name']++; return tok; }
    const short = to.slice(0, tok.length), key = `${tok} -> ${short}`; table.set(key, { n: (table.get(key)?.n ?? 0) + 1, short }); places++; return short;
  });
  if (out === text) continue; changed++;
  if (!opt.dry) { const tmp = `${full}.map-${process.pid}.tmp`; writeFileSync(tmp, Buffer.from(out, 'latin1')); chmodSync(tmp, st.mode & 0o7777); renameSync(tmp, full); }
}

// Each new short id that was used must give exactly one commit.
const notOne = [];
for (const key of table.keys()) { const short = table.get(key).short; try { const got = git('rev-parse', '--verify', '--quiet', `${short}^{commit}`).toString().trim(); if (!/^[0-9a-f]{40}$/.test(got)) throw new Error('no'); } catch { notOne.push(short); } }

console.log('old -> new | places');
for (const [key, v] of [...table].sort((x, y) => (x[0] < y[0] ? -1 : 1))) console.log(`${key} | ${v.n}`);
console.log(`places: ${places}\nfiles changed: ${changed}`);
for (const [k, v] of Object.entries(reasons)) console.log(`${k}: ${v}`);
console.log(`not-one: ${notOne.length}`); for (const s of notOne) console.log(`not-one id ${s}`);
process.exit(notOne.length ? 1 : 0);
