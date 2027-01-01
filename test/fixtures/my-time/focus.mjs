// T-0429 round 2 (MYT): makers of .focus files, spans and slots for the tests. Invented names only. Minutes in the tests are written by hand.
import { at, DAY, MIN } from './make.mjs';

export const NOW = at('12:00');
// one span as the Mac script sends it: group, start (epoch SECONDS), seconds
export const sent = (group, from, to, day = DAY) => ({ group, start: at(from, day) / 1000, seconds: (at(to, day) - at(from, day)) / 1000 });
// the whole file of plan 1.1. over changes any top key.
export const fileBody = (over = {}) => ({ machine: 'mac', source: 'mac-focus', at: NOW, hours: 48, note: { windows: 812, titled: 812, lastWindow: NOW / 1000 - 10, lastAway: NOW / 1000 - 15 }, spans: [sent('Group A', '10:00', '10:30')], ...over });
// a span row as the store keeps it (ms)
let n = 0;
export const row = (name, from, to, { machine = 'mac', source = 'mac-focus', day = DAY } = {}) => ({ id: `s${String(++n).padStart(8, '0')}`, machine, source, from_at: at(from, day), to_at: at(to, day), name });
// the list form replaceSpans takes
export const item = (name, from, to, day = DAY) => ({ from: at(from, day), to: at(to, day), name });
export const slotRow = (ticket, hm, beats, day = DAY) => { const from = Math.floor(at(hm, day) / 300000) * 300000; return { machine: 'local', source: 'page', from_at: from, to_at: from + beats * 30000, name: ticket, id: `p${ticket}${from}` }; };
export const slotNo = (hm, day = DAY) => Math.floor(at(hm, day) / 300000);
export { at, DAY, MIN };
// group B of round 2: the repo beta-app and the ticket T-0001
export const GB = { id: 'g0000000b', name: 'Group B', limitMin: 120, members: [{ kind: 'repo', name: 'beta-app' }, { kind: 'ticket', name: 'T-0001' }] };
export const TR = { 'T-0001': 'beta-app' };
// a span row from ms
export const rowMs = (name, from, to, { machine = 'mac', source = 'mac-focus' } = {}) => ({ id: `r${String(++n).padStart(8, '0')}`, machine, source, from_at: from, to_at: to, name });
export const timer = (grp, from, to, day = DAY) => ({ grp, kind: 'timer', from_at: at(from, day), to_at: at(to, day), min: null });
// a seeded generator (mulberry32): the same numbers on every run
export const seeded = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
