// The module "github-sync" (T-0425): the tickets and a GitHub board in step (src/gh-sync.mjs). part: ghSync, what GET /api/gh-sync reads.
// Its beat is the one of gh-sync-start.mjs: one round, a rest, the next. stop() ends the beat and waits for the round in flight.
import { join } from 'node:path';
import { defineModule } from '../contract.mjs';
import { signedIn } from '../../gh-sign-in.mjs';
import { ghSyncConfig, startGhSync } from '../../gh-sync-start.mjs';

const KEYS = ['mode', 'board', 'repos', 'notRepos', 'newAfter', 'noRepo', 'user', 'pollSeconds', 'perHour'];
const given = (o) => Object.fromEntries(KEYS.filter((k) => o?.[k] !== undefined && o[k] !== null).map((k) => [k, o[k]]));
// The accounts of config.json, else the GitHub connectors. Each needs a sign-in of gh: the board sync takes no token.
function configOf(ctx) {
  const c = ctx.config.githubSync ?? {}, hubs = (ctx.connectors?.list() ?? []).filter((x) => x.kind === 'github');
  return { githubSync: { ...given(ctx.values), ...given(c), accounts: c.accounts ?? hubs.map((x) => ({ login: x.login, dir: x.configDir ?? null })), enabled: true } };
}

async function test(values, ctx) {
  let c; try { c = ghSyncConfig(configOf({ ...ctx, values }), ctx.home); } catch (e) { return { ok: false, why: e.message, fix: 'Set this field, or its key in config.json' }; } // it names the key, never the value
  return signedIn(ctx, c.accounts.map((a) => ({ id: null, name: a.login, login: a.login, ...(a.dir ? { configDir: a.dir } : {}) })));
}
async function start(ctx) {
  const sync = startGhSync({ config: configOf(ctx), store: ctx.store, file: join(ctx.dataDir, 'gh-sync.sqlite'), home: ctx.home });
  function status() {
    const s = sync.status(), out = s.accounts.find((a) => !['ok', 'not read'].includes(a.state));
    if (out) return { ok: false, why: `${out.login}: ${out.state}`, fix: 'Sign this account in with gh auth login, with the rights repo and project' };
    return s.why ? { ok: false, why: `the last round stopped: ${s.why}` } : { ok: true, note: s.at ? `${s.linked} tickets linked` : 'the first round comes soon' };
  }
  return { part: { ghSync: sync }, status, stop: sync.stop };
}

export default defineModule({
  kind: 'github-sync', label: 'GitHub board', about: 'Tickets and a GitHub project board, kept in step both ways', uses: ['github'],
  fields: [
    { key: 'mode', label: 'What it may do', type: 'choice', options: ['read', 'write'], required: true, configKey: 'githubSync.mode' },
    { key: 'board', label: 'Title of the board', type: 'text', required: true, configKey: 'githubSync.board' },
    { key: 'repos', label: 'Repos (owner/name)', type: 'list', required: true, configKey: 'githubSync.repos' },
    { key: 'notRepos', label: 'Repos that stay out', type: 'list', configKey: 'githubSync.notRepos' },
    { key: 'newAfter', label: 'Take issues made after (date)', type: 'text', required: true, configKey: 'githubSync.newAfter' },
    { key: 'noRepo', label: 'A ticket without a repo', type: 'choice', options: ['skip', 'draft'], fallback: 'skip', configKey: 'githubSync.noRepo' },
    { key: 'user', label: 'GitHub acts as', type: 'user', fallback: 'manager', configKey: 'githubSync.user' },
    { key: 'pollSeconds', label: 'Seconds between two rounds', type: 'number', fallback: 60, configKey: 'githubSync.pollSeconds' },
    { key: 'perHour', label: 'Changes in an hour, at most', type: 'number', fallback: 400, configKey: 'githubSync.perHour' }],
  routes: [{ method: 'GET', path: /^\/api\/gh-sync$/, off: 'pass' }], jobs: [{ name: 'round', everyMs: 60_000 }],
  // Nothing to delete by a press: gh-sync.sqlite holds which ticket is which issue. Without it the next start in write mode makes every issue a second time.
  data: [],
  legacy: (config) => ({ on: config?.githubSync?.enabled === true, values: given(config?.githubSync) }), test, start,
});
