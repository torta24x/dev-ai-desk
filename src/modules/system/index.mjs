// The numbers of this machine, the System tab (T-0425 W3): processor, memory, disk, and the machines that report to the inbox folder.
// 2027-01-01 (T-0425): no timer and no boot sample, as before: a page that looks makes the sample.
import { defineModule } from '../contract.mjs';
import { createPending, openSystem } from '../../system-api.mjs';
import { join } from 'node:path';
import { keepersOf, openKeepers } from '../../keepers.mjs'; // T-0432 NH: Pause and Play for the keepers, on the System page

const KEYS = ['name', 'refreshMs', 'loadLimit', 'machines'], MACHINE = /^[a-z0-9-]{1,20}$/i;
const pick = (from) => Object.fromEntries(KEYS.map((k) => [k, from?.[k]]).filter(([, v]) => v != null));
// What a person typed wrong -> [the words, the help], or null.
function wrong(v) {
  if (v.name != null && !(typeof v.name === 'string' && v.name.length <= 60)) return ['the name of this machine is no text of up to 60 letters', 'give a short name, or none'];
  if (v.refreshMs != null && !(Number(v.refreshMs) >= 2000)) return ['the time between two samples is under 2000 ms or no number', 'give 2000 or more'];
  if (v.loadLimit != null && !(Number(v.loadLimit) > 0)) return ['the load limit is not over 0', 'give a number over 0, or none'];
  if (v.machines != null && !(Array.isArray(v.machines) && v.machines.every((m) => typeof m === 'string' && MACHINE.test(m)))) return ['the list of machines has a name that no machine can have', 'use letters, digits and - only, 20 at most'];
  return null;
}
const route = (method, path) => ({ method, path, off: 'pass' });

export default defineModule({
  kind: 'system', label: 'This machine', about: 'Processor, memory and disk of this machine and of those that report to it', byDefault: 'on',
  fields: [
    { key: 'name', label: 'Name on the page', type: 'text', configKey: 'system.name' },
    { key: 'refreshMs', label: 'Time between two samples, in ms', type: 'number', configKey: 'system.refreshMs', fallback: 30000 },
    { key: 'loadLimit', label: 'Load that counts as full', type: 'number', configKey: 'system.loadLimit' },
    { key: 'machines', label: 'Machines to show (none = all)', type: 'list', configKey: 'system.machines' },
  ],
  legacy: (config) => ({ on: true, values: pick(config.system) }),
  async test(values) { const bad = wrong(values ?? {}); return bad ? { ok: false, why: bad[0], fix: bad[1] } : { ok: true }; },
  async start(ctx) {
    const { config = {}, store } = ctx, typed = pick(ctx.values);
    // The CI of now, asked at each call, so a switch of CI starts nothing here again. Another CI gets another count, for a count is kept for a while.
    let seen = null, count = null; const now = () => { const ci = ctx.part('ci')?.ci ?? null; if (!count || ci !== seen) { seen = ci; count = createPending({ ci, tickets: () => store?.kept() ?? [] }); } return count; }, pending = { view: () => now().view(), refresh: () => now().refresh() };
    const system = openSystem({ config: Object.keys(typed).length ? { ...config, system: { ...(config.system ?? {}), ...typed } } : config, inboxDir: ctx.inboxDir, pending });
    // T-0432 NH: the keepers of config.json (keepers.rows), or null: off. The routes /api/keepers read it from this part.
    const rows = keepersOf(config, { home: ctx.home ?? null }), dir = ctx.dataDir ?? null;
    system.keepers = rows && dir ? openKeepers({ rows, logFile: join(dir, 'keepers-log.jsonl'), passcodes: ctx.passcodes ?? null, owners: config.owners ?? [], people: config.users ?? [], triesFile: join(dir, 'module-tries.log'), log: ctx.log ?? console.error }) : null;
    return { stop: () => system.stop(), part: { system }, status: () => { const all = system.view().machines; return { ok: true, note: `${all.length} ${all.length === 1 ? 'machine' : 'machines'}` }; } };
  },
  routes: [route('GET', /^\/api\/system$/), route('POST', /^\/api\/system\/refresh$/), route('GET', /^\/api\/keepers$/), route('POST', /^\/api\/keepers\/switch$/)], // T-0432 NH: keepers
  tabs: [{ id: 'sysTab', view: 'machines', label: 'System' }],
  jobs: [], data: [], // final r1 item 6 (L2): keepers-log.jsonl is a file of the desk (CORE); the wrong tries are in module-tries.log (item 7)
});
