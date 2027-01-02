// Helper of TOP-T3, T4, T11, T12, T13 (T-0449): the real public/index.html and its scripts on the made-up browser of nav-page.mjs (openDesk),
// with what the Ship tests need: the three sub-tabs made visible or not, modules on or off, a view user, and a reading of what shows.
// Not a test: the CI glob is test/**/*.test.mjs.
import { openDesk } from './nav-page.mjs';
import { KINDS } from '../../src/modules/contract.mjs';

export const mod = (kind, state = 'on', tabs = []) => ({ kind, label: kind, state, tabs });
// off: kinds that are off; extra: more module entries (a new module with its tab)
export const modules = (off = [], extra = []) => ({ fresh: false, modules: [...KINDS.map((k) => mod(k, off.includes(k) ? 'off' : 'on')), ...extra] });
export const SUB = ['depTab', 'repTab', 'docsTab'];
export const PATHS = { depTab: '/deploy', repTab: '/reports', docsTab: '/docs' };
// A desk with the three Ship pages there. off: module kinds that are off; docs false = the Docs peek says no (tab hidden by its own script).
export async function ship(t, url = '/', { off = [], viewer = null, on = {}, storage = {}, extra = {}, swap = {} } = {}) {
  const w = await openDesk(t, url, { on: { docs: true, ...on }, viewer, storage, modules: modules(off), swap, mutation: true, ...extra });
  return w;
}
// the sub-tabs that show to a person: the same rule as the contract C3 (not hidden, no modoff, not hidden by the view rule), read by the page's own computed display
export const shows = (w) => SUB.filter((id) => w.visible(id) || (w.$(id) && !w.$('shipStrip').hidden && !w.$(id).hidden && !w.$(id).classList.contains('modoff')));
export const press = async (w, id) => { await w.press(id); return w; };
