// The module "github" (T-0425): the sign-ins at GitHub. Its rows are the GitHub connectors; a token stays in their store and goes to gh by its environment only.
// It has no part and no route: repos and github-sync call GitHub, with the sign-in that the connectors give.
import { defineModule } from '../contract.mjs';
import { anySignIn, signedIn } from '../../gh-sign-in.mjs';

const rowsOf = (ctx) => (ctx.connectors?.list() ?? []).filter((c) => c.kind === 'github');
const readsGitHub = (config) => config?.githubSync?.enabled === true || (config?.branches?.enabled === true && Array.isArray(config.branches.repos) && config.branches.repos.some((r) => Boolean(r?.github)));

export default defineModule({
  kind: 'github', label: 'GitHub', about: 'The GitHub sign-ins that this desk uses', instances: 'many',
  legacy: (config) => ({ on: readsGitHub(config), values: {} }),
  test: (_values, ctx) => { const rows = rowsOf(ctx); return rows.length ? signedIn(ctx, rows) : anySignIn(ctx); },
  start: async (ctx) => ({ part: null, stop: async () => {},
    status: () => { const n = rowsOf(ctx).length; return { ok: true, note: n ? `${n} sign-in${n === 1 ? '' : 's'}` : 'the sign-in of gh on this machine' }; } }),
});
