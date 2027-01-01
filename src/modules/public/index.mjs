// The module "public" (T-0425): the second listener, for a tunnel or a proxy with https, and its Access gate.
// The core opens both at the start of the desk, so connect and disconnect are kept and count from the next start (live: false).
// On a new install it fails until the sign-in is on (publicDoor). The place that opens the listener must ask publicDoor() too.
import { testConnector } from '../../connector-tests.mjs';
import { TYPES } from '../../connectors-contract.mjs';
import { publicDoor } from '../../signin.mjs';
import { lastFailedSend } from '../../signin-reset.mjs';
import { LIMITS, defineModule } from '../contract.mjs';

const NO_PORT = { why: 'port missing', fix: 'Give the port of the public listener, another one than the desk uses, then start the desk again' };
const OWN_PORT = { why: "port is the desk's own", fix: 'Give the public listener another port, then start the desk again' };
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v), there = (v) => v !== undefined && v !== null && v !== '';
const deskPortOf = (config) => Number(process.env.DESK_PORT ?? config?.port ?? 4780); // as start() of server.mjs
const HERE = new Set(['127.0.0.1', 'localhost', '0.0.0.0', '::', '::1']);
// null = the port can be used; the one of config.json wins over the one of the page.
function portFault(port, config) {
  if (!there(port)) return NO_PORT; if (!TYPES.port(Number(port))) return { why: 'port: not a port number', fix: 'Give a whole number from 1 to 65535' };
  return Number(port) === deskPortOf(config) ? OWN_PORT : null;
}
// Does the listener answer on this machine? Only this machine is asked, and no redirect is followed.
async function answersHere(port) {
  try { const r = await fetch(`http://127.0.0.1:${port}/login`, { redirect: 'manual', signal: AbortSignal.timeout(LIMITS.testMs - 1000) }); r.body?.cancel?.()?.catch?.(() => {}); if ([200, 302, 401, 403].includes(r.status)) return { ok: true }; } catch { /* said below */ }
  return { ok: false, why: 'no answer', fix: 'Start the desk again: the public listener opens at the start' };
}
// A modules.json that was broken does not say whether this desk is new, so it counts as new; then there are two ways out.
const shutOf = (ctx) => { const shut = publicDoor(ctx.config, { fresh: ctx.fresh }); return shut && ctx.fresh === undefined ? { ...shut, fix: `${shut.fix}, or mend modules.json in the data folder: it was broken, take the word unsure out` } : shut; };
const KEYS = ['port', 'host', 'url', 'secureCookie', 'sessionHours'];

export default defineModule({
  kind: 'public', label: 'Public address', about: 'The desk from outside, with a sign-in; a change takes effect at the next start', instances: 'many', live: false,
  fields: [{ key: 'url', label: 'Address (https)', type: 'url', configKey: 'public.url' }, { key: 'port', label: 'Port of the public listener', type: 'port', required: true, configKey: 'public.port' },
    { key: 'host', label: 'Listens on', type: 'host', fallback: '0.0.0.0', configKey: 'public.host' }, { key: 'secureCookie', label: 'Cookie for https only', type: 'bool', fallback: false, configKey: 'public.secureCookie' },
    { key: 'sessionHours', label: 'Sign-in lasts (hours)', type: 'number', fallback: 12, configKey: 'public.sessionHours' }],
  // An address with a name, a password or a query in it is not shown: a secret hides there.
  legacy(config) { const p = isObj(config?.public) ? config.public : {}; return { on: Boolean(config?.public), values: Object.fromEntries(KEYS.filter((k) => there(p[k]) && (k !== 'url' || TYPES.url(p[k]))).map((k) => [k, p[k]])) }; },
  async test(values, ctx) {
    const shut = shutOf(ctx); if (shut) return { ok: false, ...shut };
    const port = ctx.config?.public?.port ?? values?.port, bad = portFault(port, ctx.config); if (bad) return { ok: false, ...bad };
    const { url, host } = values ?? {};
    if (!there(url)) return !there(host) || HERE.has(host) ? answersHere(Number(port)) : { ok: false, why: 'no address', fix: 'Give the https address of the desk' };
    if (!TYPES.url(url)) return { ok: false, why: 'not a plain address', fix: 'Give https://name only, with no sign-in name, query or # part in it' };
    const r = await testConnector({ kind: 'public', name: 'public', url, port: Number(port) }, { run: ctx.exec, home: ctx.home, config: ctx.config, deskPort: deskPortOf(ctx.config), allMs: LIMITS.testMs - 1000 });
    return r.ok ? { ok: true } : { ok: false, why: r.why, fix: r.fix };
  },
  async start(ctx) {
    const shut = shutOf(ctx); if (shut) throw Object.assign(new Error(shut.why), { fix: shut.fix });
    return { stop: async () => {}, status: () => { const port = ctx.config?.public?.port ?? ctx.values?.port, bad = portFault(port, ctx.config); if (bad) return { ok: false, ...bad };
      // 2027-01-01 (T-0437): the page says the same to every asker, so only here an owner learns that no link goes out. No name in it.
      const lost = ctx.config?.public?.reset ? lastFailedSend({ dbFile: ctx.dbFile, zone: ctx.site?.timeZone }) : null; return lost ? { ok: false, why: `the last reset link could not be sent, ${lost}` } : { ok: true, note: `port ${Number(port)}; a change takes effect at the next start` }; } };
  },
});
