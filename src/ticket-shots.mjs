// Delta 2026-12-29 (T-0324): the pictures that a ticket lists, for its Result section: GET /api/tickets/T-<n>/shot.
// The request names a ticket and a number, never a file. What the number stands for is on the ticket; listedShot() of
// branch-shots.mjs decides whether that file may be shown. No answer holds a path or says why a picture is not there.
import { join } from 'node:path';
import { listedShot } from './branch-shots.mjs';

// The rule of shotList() in public/panel.js, for the server: the same keys, the same order, the same 60 (CRD-T6 s4 holds them equal).
const KEYS = ['liveShots', 'screenshotFiles', 'shots', 'designShots', 'beforeAfter', 'screenshots'];
const ON_SERVER = /^(\/|~\/)\S+\.png$/i, MAX = 60;

const answer = (status, body) => ({ status, body });
const refused = (status, error) => answer(status, { error });

// The files behind n = 0, 1, 2 ... of a ticket. A text that is only a path counts; the same text twice counts once.
export function shotPaths(ticket, home = process.env.HOME) {
  const items = KEYS.flatMap((k) => ticket?.fields?.[k] ?? []).filter((v) => typeof v === 'string').map((v) => v.trim()).filter((v) => ON_SERVER.test(v));
  return [...new Set(items)].slice(0, MAX).map((v) => (v.startsWith('~/') && home ? join(home, v.slice(2)) : v));
}

// { status, body } or { status, image }, for writeBranches of server.mjs. Without n it is the probe: are pictures on, and how many.
// guest is false only for a person the server knows as an owner or a user; anything else gets nothing, before any look at the ticket.
export async function ticketShot({ key, query, guest, store, shots }) {
  if (guest !== false) return refused(403, 'owner_only');
  const n = query.get('n');
  if (n !== null && !/^[1-5]?\d$/.test(n)) return refused(400, 'bad_query');
  const files = shotPaths(store.get(key)), on = shots.roots.length > 0;
  if (n === null) return answer(200, { on, total: files.length });
  if (!on) return refused(404, 'shots_off');
  const shot = files[n] === undefined ? null : await listedShot(files[n], shots);
  return shot ? { status: 200, image: { ...shot, total: files.length } } : refused(404, 'no_shot');
}
