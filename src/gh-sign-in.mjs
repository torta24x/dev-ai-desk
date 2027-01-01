// Is gh signed in as these logins? (T-0425) The check of the GitHub connector, for the modules github and github-sync, through the exec of the desk.
// Reads only. why and fix are fixed words of connector-tests.mjs: no text of GitHub and no token is in an answer.
import { childEnv, findGh } from './branch-read.mjs';
import { testConnector } from './connector-tests.mjs';

const ALL_MS = 9000; // under the time that a test of a module has
const pick = (name, r) => (r.ok ? null : { ok: false, why: `${name}: ${r.why}`, fix: r.fix });
// exec says { code, stdout }; the check wants the text, or an error.
const runOf = (exec) => async (file, args, { env } = {}) => {
  const r = await exec(file, args, { env }); if (r.code === 0) return r.stdout;
  throw Object.assign(new Error('failed'), { code: r.code === 127 ? 'ENOENT' : r.code, stderr: r.stderr ?? '' });
};
// rows: GitHub connectors, [{ id, name, login, configDir }]. -> { ok: true } or the first that is not good.
export async function signedIn(ctx, rows) {
  const env = childEnv(process.env, ctx.home), gh = findGh('gh', { env, home: ctx.home });
  const all = await Promise.all(rows.map(async (c) => pick(c.name, await testConnector({ ...c, kind: 'github' }, { run: runOf(ctx.exec), secrets: ctx.connectors?.secrets ?? null, home: ctx.home, gh, allMs: ALL_MS }))));
  return all.find(Boolean) ?? { ok: true };
}
// No connector: gh of this machine with its usual sign-in, whoever it is.
export async function anySignIn(ctx) {
  const env = childEnv(process.env, ctx.home), r = await ctx.exec(findGh('gh', { env, home: ctx.home }), ['api', 'user', '--jq', '.login'], { env });
  if (r.code === 0) return { ok: true };
  return r.code === 127 ? { ok: false, why: 'no gh', fix: 'Install the GitHub program gh on the desk machine' } : { ok: false, why: 'signed out', fix: 'Run gh auth login in a terminal, or add a GitHub connector' };
}
