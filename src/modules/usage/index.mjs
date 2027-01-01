// The module "Use of your app" (T-0425 W2): who uses your app, from its own database, READ ONLY, through a one-shot container (src/usage.mjs).
// The env FILE is named here and handed to docker by its path. The desk never opens it, so no address or password is in this process.
import { existsSync, statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { createUsage, dockerPsql, usageIntervalMs, USAGE_REFRESH_MS } from '../../usage.mjs';
import { defineModule } from '../contract.mjs';

const MAX_MIN = 24 * 24 * 60; // a timer of Node holds less than 25 days; a longer one would fire at once
const full = (p, home) => (typeof p !== 'string' || !p ? null : p === '~' || p.startsWith('~/') ? join(home ?? '', p.slice(1)) : p);
const isFile = (p) => { try { return statSync(p).isFile(); } catch { return false; } };
const FIX = 'give the full path of a file that holds DATABASE_URL=..., on this machine';
const noFile = (p) => (!p ? 'no env file is named' : !isAbsolute(p) || !isFile(p) ? 'the env file is not there' : null);

export default defineModule({
  kind: 'usage', label: 'Use of your app', about: 'Sign-ins and work of each organisation in your app, read from its database',
  fields: [
    { key: 'envFile', label: 'Env file with DATABASE_URL', type: 'path', required: true, configKey: 'usage.envFile' },
    { key: 'refreshMinutes', label: 'Minutes between two reads', type: 'number', fallback: USAGE_REFRESH_MS / 60_000, configKey: 'usage.refreshMinutes' },
  ],
  routes: [{ method: 'GET', path: /^\/api\/usage$/, off: 'pass' }, { method: 'POST', path: /^\/api\/usage\/refresh$/, off: 'pass' }],
  tabs: [{ id: 'usageTab', view: 'usage', label: 'Trial usage' }],
  jobs: [{ name: 'read', everyMs: USAGE_REFRESH_MS }],
  // On as before: the env file is named (DESK_USAGE_ENV, else the config) and it is there. Asked with a stat; the file is not opened.
  legacy(config) {
    const named = process.env.DESK_USAGE_ENV ?? config?.usage?.envFile;
    return { on: Boolean(named && existsSync(named)), values: { envFile: named || undefined, refreshMinutes: config?.usage?.refreshMinutes ?? undefined } };
  },

  async test(values, ctx) {
    const why = noFile(full(values.envFile, ctx.home)); if (why) return { ok: false, why, fix: FIX };
    const m = values.refreshMinutes; if (m != null && !(Number(m) >= 1 && Number(m) <= MAX_MIN)) return { ok: false, why: 'the minutes between two reads are not usable', fix: `give a number from 1 to ${MAX_MIN}` };
    const r = await ctx.exec('docker', ['version', '--format', '{{.Server.Version}}']);
    return r.code === 0 ? { ok: true } : { ok: false, why: r.code === 127 ? 'docker is not on this machine' : 'docker does not answer', fix: 'install and start docker, and let the user of the desk use it' };
  },

  start(ctx) {
    const envFile = full(ctx.values.envFile, ctx.home), why = noFile(envFile); if (why) throw Object.assign(new Error(why), { fix: FIX });
    const usage = createUsage({ run: dockerPsql({ envFile }), intervalMs: usageIntervalMs({ usage: { refreshMinutes: ctx.values.refreshMinutes } }), tz: ctx.site?.timeZone,
      setTimer: (f, ms) => ctx.every('read', ms, f), clearTimer: () => { /* the registry ends it */ } });
    usage.refresh(); // the first read, not waited for
    return { part: { usage }, stop: () => usage.stop(),
      status() { const v = usage.view(); return v.error ? { ok: false, why: v.error, fix: 'look at docker and at the env file, then press Refresh on the tab' } : { ok: true, note: v.readAt ? `read at ${v.readAt}` : 'the first read is on its way' }; } };
  },
});
