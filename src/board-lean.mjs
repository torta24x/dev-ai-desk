// The board answer without its pictures. Delta 2026-12-29 (T-0328): 4 of its 5 MB were pictures that only the open ticket shows,
// and GET /api/tickets/<key> has them. Pure: a ticket is never changed.

// A picture kept as text. A link to a picture, or a short text, is none.
export const isPicture = (v) => typeof v === 'string' && v.length > 200 && v.startsWith('data:');
const DEEP = 4; // the value of a key in fields is level 1: screenshots[0] is 2, designOptions[0].shot is 3
const GONE = Symbol('gone');
// The value without its pictures: a picture goes, a key or list that held only pictures goes, the rest stays. The same object when it holds none.
function strip(v, level = 1) {
  if (isPicture(v)) return GONE;
  if (v === null || typeof v !== 'object' || level >= DEEP) return v;
  const own = Array.isArray(v) ? v.map((x) => [null, x]) : Object.entries(v); let hit = false; const kept = [];
  for (const [k, x] of own) { const y = strip(x, level + 1); if (y === GONE || (y !== x && isEmpty(y))) hit = true; else { if (y !== x) hit = true; kept.push([k, y]); } }
  if (!hit) return v;
  return kept.length === 0 && own.length > 0 ? GONE : Array.isArray(v) ? kept.map(([, y]) => y) : Object.fromEntries(kept);
}
const isEmpty = (y) => y !== null && typeof y === 'object' && Object.keys(y).length === 0;

// The same ticket when its fields hold no picture; else a copy whose fields lost only the picture values.
export function leanTicket(t) {
  const all = Object.entries(t?.fields ?? {}), kept = [];
  for (const [k, v] of all) { const y = strip(v); if (y !== GONE) kept.push([k, y]); }
  return kept.length === all.length && kept.every(([k, y], i) => y === all[i][1]) ? t : { ...t, fields: Object.fromEntries(kept) };
}
