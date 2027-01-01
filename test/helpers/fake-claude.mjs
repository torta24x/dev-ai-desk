// The stand-in for the Claude program that renews a saved sign-in (T-0431 part B, contract C8). It is never the real program.
// Started as: node fake-claude.mjs --plan <file> <the arguments of the renewal>. The plan file is JSON: { "mode": "ok" }.
// Modes: ok | only_when_due | limit | refuse | hang | slow:<ms> | other | cut. More keys of the plan: access, refresh (the new tokens), renewFirst (hang after a renewal).
// It reads $CLAUDE_CONFIG_DIR/.credentials.json, writes seen.json beside the plan (argv, environment, cwd, what the cwd holds), adds its pid to pids,
// and prints a made-up token to stdout and to stderr (the desk must keep both nowhere).
// The new tokens are tok-<who>-r<n> and ref-<who>-r<n>, n = how many runs there were before (a file called count beside the plan).
// As a module it gives FAKE (its own path) and the helpers of a test: writePlan, seenOf, pidsOf, aliveOf.
import { appendFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const FAKE = fileURLToPath(import.meta.url);
export const writePlan = (file, mode, more = {}) => writeFileSync(file, JSON.stringify({ mode, ...more }));
export const seenOf = (dir) => { try { return JSON.parse(readFileSync(join(dir, 'seen.json'), 'utf8')); } catch { return null; } };
export const pidsOf = (dir) => { try { return readFileSync(join(dir, 'pids'), 'utf8').split('\n').filter(Boolean).map(Number); } catch { return []; } };
export const aliveOf = (pid) => { try { return !['Z', 'X'].includes(/^\d+ \(.*\) (\S)/s.exec(readFileSync(`/proc/${pid}/stat`, 'utf8'))?.[1] ?? 'X'); } catch { return false; } };

async function run() {
  const at = process.argv.indexOf('--plan'); const planFile = process.argv[at + 1]; const dir = dirname(planFile); const plan = JSON.parse(readFileSync(planFile, 'utf8'));
  const credFile = join(process.env.CLAUDE_CONFIG_DIR ?? '', '.credentials.json'); const cwd = process.cwd();
  const countFile = join(dir, 'count'); const n = (existsSync(countFile) ? Number(readFileSync(countFile, 'utf8')) : 0) + 1; writeFileSync(countFile, String(n));
  appendFileSync(join(dir, 'pids'), `${process.pid}\n`);
  writeFileSync(join(dir, 'seen.json'), JSON.stringify({ pid: process.pid, argv: process.argv.slice(at + 2), env: process.env, cwd, cwdEntries: readdirSync(cwd), n }));
  let old = null; try { old = JSON.parse(readFileSync(credFile, 'utf8')); } catch { process.exit(2); }
  const who = /^tok-([a-z0-9]+)/.exec(old?.claudeAiOauth?.accessToken ?? '')?.[1] ?? 'x';
  const fresh = (tokens = {}) => ({ ...old, claudeAiOauth: { ...old.claudeAiOauth, accessToken: plan.access ?? `tok-${who}-r${n}`, refreshToken: plan.refresh ?? `ref-${who}-r${n}`, expiresAt: Date.now() + 8 * 3_600_000, ...tokens } });
  process.stdout.write(`the made-up token is ${old?.claudeAiOauth?.accessToken}\n`); process.stderr.write(`the made-up refresh is ${old?.claudeAiOauth?.refreshToken}\n`);
  const mode = String(plan.mode); const put = (o) => writeFileSync(credFile, JSON.stringify(o));
  if (mode === 'ok') { put(fresh()); process.exit(0); }
  if (mode === 'only_when_due') { if ((old.claudeAiOauth.expiresAt ?? 0) < Date.now() + 5 * 60_000) put(fresh()); process.exit(0); }
  if (mode === 'limit') { put(fresh()); process.exit(1); }
  if (mode === 'refuse') process.exit(1);
  if (mode === 'other') { put({ ...old, claudeAiOauth: { ...old.claudeAiOauth, accessToken: 'tok-c-other', refreshToken: 'ref-c-other', expiresAt: Date.now() + 8 * 3_600_000 } }); process.exit(0); }
  if (mode === 'cut') { const text = JSON.stringify(fresh()); writeFileSync(credFile, text.slice(0, Math.floor(text.length * 0.6))); process.kill(process.pid, 'SIGKILL'); }
  if (mode.startsWith('slow:')) { setTimeout(() => { put(fresh()); process.exit(0); }, Number(mode.slice(5))); return; }
  if (mode === 'hang') { if (plan.renewFirst) put(fresh()); setInterval(() => {}, 1000); return; }
  process.exit(3);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && basename(process.argv[1]) === 'fake-claude.mjs') await run();
