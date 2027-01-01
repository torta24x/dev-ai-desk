// What the tests of the modules repos, github and github-sync share (T-0425). A helper, not a test: real git in a temp folder, and a gh that is a small script.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

export async function until(fn, ms = 20_000) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`not so after ${ms} ms: ${fn}`); await new Promise((r) => { setTimeout(r, 25); }); } }
export const alive = (pid) => { try { return !/^State:\s*[ZX]/m.test(readFileSync(`/proc/${pid}/status`, 'utf8')); } catch { return false; } };
export const pidOf = (box) => Number(readFileSync(join(box.top, 'gh.pid'), 'utf8').trim());

export function gitRepo(top, name, branches) {
  const dir = join(top, name); mkdirSync(dir, { recursive: true }); const env = { PATH: process.env.PATH, HOME: top, LANG: 'C', GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...a) => execFileSync('git', ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, env, encoding: 'utf8' });
  git('init', '-q'); git('symbolic-ref', 'HEAD', 'refs/heads/dev'); git('commit', '-q', '--allow-empty', '-m', 'start');
  for (const b of branches) { git('checkout', '-q', '-b', b, 'dev'); git('commit', '-q', '--allow-empty', '-m', `work on ${b}`); } git('checkout', '-q', 'dev'); return dir;
}
// gh: 'fail' answers nothing, 'hang' writes its pid and waits. base = what fakeCtx takes.
export function repoBox(t, { gh = 'fail', repos = { alpha: ['feature/one'] } } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'modbr-'))); t.after(() => rmSync(top, { recursive: true, force: true })); for (const d of ['home', 'data']) mkdirSync(join(top, d));
  const tool = join(top, 'gh'); writeFileSync(tool, `#!/bin/sh\n${gh === 'hang' ? `echo $$ > '${top}/gh.pid.tmp'; mv '${top}/gh.pid.tmp' '${top}/gh.pid'\nexec sleep 300` : 'exit 1'}\n`, { mode: 0o755 });
  const rows = Object.entries(repos).map(([name, branches]) => ({ name, dir: gitRepo(top, name, branches), dev: 'dev', ...(gh === 'hang' ? { github: `someone/${name}` } : {}) }));
  return { top, rows, base: { dataDir: join(top, 'data'), home: join(top, 'home'), config: { branches: { enabled: true, gh: tool, repos: rows } }, store: { kept: () => [] } } };
}
// A gh for the board sync, first on the PATH of this process: signed in as `login`; each call is a line in gh.log. hang(true): the next calls wait.
export function ghOnPath(t, { login = 'someone' } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'modgh-'))), bin = join(top, 'bin'), was = process.env.PATH; mkdirSync(bin);
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\necho "$*" >> '${top}/gh.log'\nif [ -f '${top}/hang' ]; then echo $$ > '${top}/gh.pid.tmp'; mv '${top}/gh.pid.tmp' '${top}/gh.pid'; exec sleep 300; fi
if [ "$2" = "-i" ]; then printf 'HTTP/2.0 200 OK\\nX-Oauth-Scopes: repo, project\\n\\n{"login":"${login}"}'; exit 0; fi
cat > /dev/null\nprintf '{"data":{"viewer":{"repositories":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[]}}}}'\n`, { mode: 0o755 });
  process.env.PATH = `${bin}${delimiter}${was}`; t.after(() => { process.env.PATH = was; rmSync(top, { recursive: true, force: true }); });
  return { top, hang: () => writeFileSync(join(top, 'hang'), ''), calls: () => { try { return readFileSync(join(top, 'gh.log'), 'utf8').trim().split('\n').length; } catch { return 0; } } };
}
