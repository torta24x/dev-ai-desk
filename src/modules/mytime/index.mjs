// My time (T-0429) as a module (T-0425), the proof of the generic way: src/time-api.mjs behind /api/m/mytime/..
// One instance answers both the generic addresses (handle) and, as part('mytime').myTime, the addresses of today (/api/my-time..),
// which the page, the desk command and the guests' rules know. So its data file is open once.
// Its code comes with T-0429; until then a connect says so.
import { defineModule } from '../contract.mjs';
import { DeskError } from '../../store.mjs';

const KEYS = ['person', 'relayLog', 'warnFile', 'expect', 'tickMs', 'readBytes'], TICK_MS = 20000;
const STATUS = { owner_only: 403, bad_origin: 403, not_found: 404, rate_limited: 429, bad_time: 400, limit_range: 400, over_24h: 400, twice: 400 }; // another refusal is a 409
const NO_CODE = { why: 'the code of my time is not in this version of the desk', fix: 'take a newer version of the desk' };
const NO_PERSON = { why: 'the person is not an owner of this desk', fix: 'choose one of the owners' };
const given = (o) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== ''));
const code = async () => { try { return await import('../../time-api.mjs'); } catch (e) { if (e.code === 'ERR_MODULE_NOT_FOUND') return null; throw e; } };
const fault = ({ why, fix }) => Object.assign(new Error(why), { fix });
const isOwner = (person, config) => { const p = person ?? config?.owners?.[0]; return typeof p === 'string' && (config?.owners ?? []).includes(p); };
const gone = () => ({ status: 404, body: { error: 'not_found' } });

// The one that runs; handle() is asked without a ctx. null = off.
let live = null;

export default defineModule({
  kind: 'mytime', label: 'My time', about: 'Your own working time of today for each group of repos, against a limit. Nobody else sees it.', byDefault: 'off',
  fields: [
    { key: 'person', label: 'Whose time', type: 'text', configKey: 'myTime.person' },
    { key: 'relayLog', label: 'File of the relay hook', type: 'path', configKey: 'myTime.relayLog' },
    { key: 'warnFile', label: 'File for the warnings', type: 'path', configKey: 'myTime.warnFile' },
    { key: 'expect', label: 'Other machines that report', type: 'list', configKey: 'myTime.expect' },
    { key: 'tickMs', label: 'Read every, ms', type: 'number', fallback: TICK_MS, configKey: 'myTime.tickMs' },
    { key: 'readBytes', label: 'Bytes of one read at most', type: 'number', fallback: 4194304, configKey: 'myTime.readBytes' },
  ],
  legacy: (config) => ({ on: config?.myTime?.enabled === true, values: given(Object.fromEntries(KEYS.map((k) => [k, config?.myTime?.[k]]))) }),
  async test(values, { config }) {
    if (!await code()) return { ok: false, ...NO_CODE };
    return isOwner(given(values).person, config) ? { ok: true } : { ok: false, ...NO_PERSON };
  },
  async start(ctx) {
    const api = await code(); if (!api) throw fault(NO_CODE);
    const own = given(ctx.values), { config, site } = ctx; if (!isOwner(own.person, config)) throw fault(NO_PERSON);
    const mine = api.openMyTime({ config: { ...config, myTime: { ...config.myTime, ...own, enabled: true } }, dataDir: ctx.dataDir, inboxDir: ctx.inboxDir,
      projectsDirs: [config.flow?.projectsDir ?? config.activityDir ?? site.projectsDir], sessionsDir: site.sessionsDir, home: ctx.home, tickets: () => ctx.store.kept(), ...(ctx.kindOf ? { kindOf: ctx.kindOf } : {}), log: ctx.log });
    if (!mine) throw fault({ why: 'its data file cannot be opened or closed to others', fix: 'look at the rights of the data folder' });
    live = mine;
    // Its own start() would make a timer that the registry does not see.
    ctx.every('read', Number(own.tickMs) >= 1000 ? Number(own.tickMs) : TICK_MS, mine.tick);
    setImmediate(mine.tick);
    return { stop: async () => { if (live === mine) live = null; await mine.close(); }, status: () => ({ ok: true }), part: { myTime: mine } };
  },
  // headers: only the server that hands them on lets a change through; without them every change is refused (bad_origin).
  // local stays false: the time of an answer is handed in on /api/my-time/moment, where the server knows that the caller is on this machine.
  async handle({ method, path, query, who, body, headers = {} }) {
    if (!live) return gone();
    try { return await live.route({ method, path: path.replace(/^\/api\/m\/mytime/, '/api/my-time'), query, who, headers, readBody: async () => body }); }
    catch (e) { if (e instanceof DeskError) return { status: STATUS[e.code] ?? 409, body: { error: e.code, message: e.message } }; throw e; }
  },
  // The addresses of T-0429. When it is off the server answers them as today: 404.
  routes: [
    { method: 'GET', path: /^\/api\/my-time(?:\/bar)?$/, off: 'pass' },
    { method: 'POST', path: /^\/api\/my-time\/(?:groups|timer|beat|dismiss|delete|moment|slots)$/, off: 'pass' },
  ],
  tabs: [{ id: 'mtTab', view: 'my-time', label: 'My time' }],
  jobs: [{ name: 'read', everyMs: TICK_MS }],
  data: ['my-time.sqlite', 'my-time.sqlite-wal', 'my-time.sqlite-shm'],
});
