// The board answer without its pictures. Delta 2026-12-29 (T-0328): 4 of its 5 MB were pictures that only the open ticket shows,
// and GET /api/tickets/<key> has them. Pure: a ticket is never changed.

// A picture kept as text. A link to a picture, or a short text, is none.
export const isPicture = (v) => typeof v === 'string' && v.length > 200 && v.startsWith('data:');
const DEEP = 4; // the value of a key in fields is level 1: screenshots[0] is 2, designOptions[0].shot is 3
const holds = (v, level = 1) => (v !== null && typeof v === 'object' ? level < DEEP && Object.values(v).some((x) => holds(x, level + 1)) : isPicture(v));

// The same ticket when no key of its fields holds a picture; else a copy, whose fields do not have those keys.
export function leanTicket(t) {
  const all = Object.entries(t?.fields ?? {}), kept = all.filter(([, v]) => !holds(v));
  return kept.length === all.length ? t : { ...t, fields: Object.fromEntries(kept) };
}
