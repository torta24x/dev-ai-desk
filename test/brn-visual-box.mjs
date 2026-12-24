// Shared by BRN-T79 to BRN-T81 (T-0236): a small real git project in a temporary folder whose commits have real files, and whole-page PNG files. No test in here.
// The files are what the rule reads, so nothing of git is made up; only `fail` can stop one git call, as a slow disk or a broken copy would.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { openBranches } from '../src/branches.mjs';
import { makeRun } from '../src/branch-read.mjs';

export const H = 3600_000; export const MIN = 60_000; export const S = '.playwright-mcp/';
export const nap = (ms) => new Promise((r) => setTimeout(r, ms));
export const ticket = (n, category, branch = null, name = 'plain') => ({ key: `T-${n}`, category, branch, name });
const pixels = new Map();
export function png(w = 1920, h = 1080, mark = 'x', pad = 24 * 1024) {
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body)); return Buffer.concat([len, body, crc]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; const key = `${w}x${h}`; if (!pixels.has(key)) pixels.set(key, deflateSync(Buffer.alloc((w + 1) * h)));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('tEXt', Buffer.from(`mark\0${mark}${'.'.repeat(pad)}`)), chunk('IDAT', pixels.get(key)), chunk('IEND', Buffer.alloc(0))]);
}
export function put(folder, file, { at = Date.now() - H, buf = png(1920, 1080, file) } = {}) { const p = join(folder, file); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, buf); utimesSync(p, new Date(at), new Date(at)); return p; }

// commit(subject, { path: text, or null to delete it }) on the checked out branch; branch(name, commits, from); merge(into, from); tree(name) = a worktree for it.
export function gitBox(t) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'brn-visual-'))); t.after(() => rmSync(top, { recursive: true, force: true })); for (const d of ['home', 'data', 'wt', 'alpha']) mkdirSync(join(top, d));
  const env = { PATH: process.env.PATH, HOME: join(top, 'home'), LANG: 'C', GIT_CONFIG_NOSYSTEM: '1' }; const began = Date.now() - 10 * H; const dir = join(top, 'alpha');
  const git = (args, at = began, cwd = dir) => { const d = `${Math.floor(at / 1000)} +0000`; return execFileSync('git', ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.quotePath=true', ...args], { cwd, env: { ...env, GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); };
  const g = { top, dir, env, git, began };
  g.commit = (subject, files = {}, at = began, cwd = dir) => {
    for (const [name, text] of Object.entries(files)) { const p = join(cwd, name); if (text === null) rmSync(p); else { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); } git(['add', '-A', '--', name], at, cwd); }
    git(['commit', '-q', '--allow-empty', '-m', subject], at, cwd); return git(['rev-parse', 'HEAD'], at, cwd);
  };
  g.branch = (name, commits = [], from = 'main') => { git(['checkout', '-q', '-b', name, from]); const ids = commits.map(([subject, files]) => g.commit(subject, files)); git(['checkout', '-q', '--detach', 'main']); return ids; };
  g.on = (name, fn) => { git(['checkout', '-q', name]); const v = fn(); git(['checkout', '-q', '--detach', 'main']); return v; };
  g.merge = (into, from, subject = `take in ${from}`) => g.on(into, () => { git(['merge', '-q', '--no-ff', '-m', subject, from]); return git(['rev-parse', 'HEAD']); });
  g.folder = (name) => join(top, 'wt', name.replace(/\W+/g, '-')); g.tree = (...names) => { for (const n of names) git(['worktree', 'add', '-q', g.folder(n), n]); };
  g.put = (name, file, more) => put(g.folder(name), S + file, more);
  git(['init', '-q']); git(['symbolic-ref', 'HEAD', 'refs/heads/main']); g.commit('start', { 'src/start.mjs': '1\n', 'public/look.css': 'a{}\n', 'docs/a.md': 'a\n' }, Date.now() - 90 * H); git(['checkout', '-q', '--detach', 'main']); return g;
}
// The desk on that project. g.fail = (args) => error or null stops a git call; g.ran = every argument list; g.said = what the console got.
export function deskOn(t, g, { tickets = [], repo = {}, shots } = {}) {
  Object.assign(g, { skew: 0, ran: [], fail: () => null, said: [] }); const real = makeRun(); const run = async (file, args, o) => { g.ran.push(args); const e = g.fail(args); if (e) throw e; return real(file, args, o); };
  const old = console.error; console.error = (...a) => { g.said.push(a.join(' ')); }; t.after(() => { console.error = old; });
  const block = { enabled: true, replayHome: join(g.top, 'replay'), shots: shots ?? { roots: [join(g.top, 'wt')] }, repos: [{ name: 'alpha', dir: g.dir, main: 'main', private: true, ...repo }] }; g.block = block;
  g.b = openBranches({ config: { users: ['owner1'], owners: ['owner1'], agents: [], branches: block }, example: {}, dataDir: join(g.top, 'data'), home: join(g.top, 'home'), tickets: () => tickets, env: g.env, run, now: () => Date.now() + g.skew });
  g.view = () => g.b.view({ repo: 'alpha', all: true }); g.row = (name) => { const r = g.view().repos[0].rows.find((x) => x.branch === name); if (!r) throw new Error(`no row for ${name}`); return r; }; g.shots = (name) => g.row(name).shots;
  g.read = async () => { g.view(); await g.b.watch(); for (let i = 0; i < 4000 && g.b.view().reading; i++) await nap(5); if (g.b.view().reading) throw new Error('the read did not end'); }; g.later = async (ms) => { g.skew += ms; await g.read(); };
  g.nameCalls = () => g.ran.filter((a) => a.includes('--name-only')).length; return g;
}
