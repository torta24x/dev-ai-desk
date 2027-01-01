// T-0429 (MYT): made-up moments, groups and settings for the pure tests. Invented names only. Minutes in the tests are written by hand.
import { cleanSettings } from '../../../src/time-contract.mjs';

export const DAY = '2026-12-30', MIN = 60000;
// at('10:08') or at('10:00:30', '2027-01-02') -> ms, in UTC
export const at = (hms, day = DAY) => Date.parse(`${day}T${hms.length === 5 ? `${hms}:00` : hms}Z`);
export const settings = (o = {}) => cleanSettings({ zone: 'UTC', ...o });
export const A = { id: 'g0000000a', name: 'Group A', limitMin: 240, members: [{ kind: 'repo', name: 'alpha' }] };
export const B = { id: 'g0000000b', name: 'Group B', limitMin: 120, members: [{ kind: 'repo', name: 'beta' }] };
export const C = { id: 'g0000000c', name: 'Group C', limitMin: 120, members: [{ kind: 'repo', name: 'tools' }] };
let n = 0;
export const mom = (o = {}) => ({ id: `m${String(++n).padStart(8, '0')}`, at: 0, person: 'owner1', machine: 'local', kind: 'message', session: null, repo: 'alpha', ticket: null, page: null, relay: 0, ...o });
export const ms = (min) => min * MIN;
export const groupMs = (r, g) => r.groups.find((x) => x.id === g.id)?.ms;
export const partSum = (x) => x.parts.reduce((s, p) => s + p.ms, 0);
// rows of the same group must add up to it, and rows plus Other to the total, in whole ms
export const addsUp = (r) => { for (const g of [...r.groups, r.other]) if (partSum(g) !== g.ms) return false; return r.groups.reduce((s, g) => s + g.ms, r.other.ms) === r.totalMs && Number.isInteger(r.totalMs); };
