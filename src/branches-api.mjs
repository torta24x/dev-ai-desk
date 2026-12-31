// Delta 2026-12-22 (T-0208): GET /api/branches and GET /api/branches/shot. Who sees what is decided here; the facts
// come from src/branches.mjs and the image from src/branch-shots.mjs. There is no write route.
import { pickShot } from './branch-shots.mjs';
import { isWindowId } from './branch-when.mjs';

export const BRANCH_PATHS = new Set(['/api/branches', '/api/branches/shot']);
const MAX_ROWS = 800;
const answer = (status, body) => ({ status, body });
const refuse = (status, error, message) => answer(status, { error, message });
const badQuery = () => refuse(400, 'bad_query', 'unknown value in the address'); // the same words whether the project is private or not there

// Commit subjects and PR titles are free text, so what must not leave the desk is masked in them: folders of this
// machine and access tokens for every caller, emails too for a viewer who is not an owner. An https link stays whole,
// and so does a branch name (feature/home/page is not a folder), but for a token.
const TOKEN_TEXT = /(?<![A-Za-z0-9])(?:gh[opsur]_|github_pat_|sk-ant-)[\w-]{4,}/g, EMAIL_TEXT = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const PATH_TEXT = /https:\/\/[^\s"'`<>)]+|\/(?:home|Users|root)\/[^\s"'`)]*|(?<![\w./:-])(?:~|\/(?:tmp|var|etc|opt|mnt|srv))\/[^\s"'`)]*/g;
const REF_KEYS = new Set(['branch', 'base', 'ref']);
export function masked(v, guest, key = '') {
  if (typeof v === 'string') {
    let out = v.replace(TOKEN_TEXT, '[token]');
    if (!REF_KEYS.has(key)) out = out.replace(PATH_TEXT, (m) => (m.startsWith('https://') ? m : '[path]'));
    return guest ? out.replace(EMAIL_TEXT, '[email]') : out;
  }
  if (Array.isArray(v)) return v.map((x) => masked(x, guest));
  return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, masked(x, guest, k)])) : v;
}

// A signed-in person on the public listener who is not an owner. `ownersOnly` (config, on unless it is exactly false)
// decides what that person gets: on = projects marked private false and no screenshots, off = the same as an owner but for the agent steps.
const isGuest = ({ publicMode, isOwner }) => publicMode && !isOwner;
const noSteps = (rows) => (rows ?? []).map((x) => (x.trail ? { ...x, trail: { ...x.trail, steps: null, more: { ...x.trail.more, steps: 0 } } } : x));
// Delta 2026-12-26 (T-0297): a guest reads the name of a parent only when a row of that name goes to him too (a hidden prefix makes no row); else the origin is "not known".
const unnamed = (repo) => { const known = new Set([...(repo.rows ?? []), ...(repo.done ?? [])].map((x) => x.branch)); const cut = (x) => (x.origin?.branch != null && !x.origin.base && !known.has(x.origin.branch) ? { ...x, origin: { branch: null, sure: 'unknown', base: false, row: null } } : x);
  return { ...repo, rows: (repo.rows ?? []).map(cut), ...(repo.done ? { done: repo.done.map(cut) } : {}) }; };
const bare = (rows) => noSteps(rows).map((x) => ({ ...x, shots: null, features: null }));
export function forViewer(view, { publicMode = false, isOwner = false, ownersOnly = true } = {}) {
  const repos = (view.repos ?? []).map((r) => ((r.rows?.length ?? 0) > MAX_ROWS ? { ...r, rows: r.rows.slice(0, MAX_ROWS) } : r));
  const guest = isGuest({ publicMode, isOwner });
  if (guest && ownersOnly) return masked({ ...view, shots: false, repos: repos.filter((r) => r.private === false).map(unnamed).map((r) => ({ ...r, rows: bare(r.rows), ...(r.done ? { done: bare(r.done) } : {}) })) }, guest);
  return masked({ ...view, repos: guest ? repos.map(unnamed).map((r) => ({ ...r, rows: noSteps(r.rows), ...(r.done ? { done: noSteps(r.done) } : {}) })) : repos }, guest); // the agents' work is for owners only
}

export async function branchesRoute({ method, path, query, branches = null, publicMode = false, isOwner = false, ownersOnly = true, shots = null }) {
  if (method !== 'GET' || !BRANCH_PATHS.has(path)) return refuse(404, 'not_found', 'no such route');
  const viewer = { publicMode, isOwner, ownersOnly };
  const on = Boolean(branches) && branches.enabled !== false;
  if (path === '/api/branches/shot') return shotAnswer({ query, branches: on ? branches : null, viewer, shots });
  if (!on) return answer(200, { enabled: false, repos: [] });

  await branches.fresh?.(); // T-0237: the agent steps, read in portions before the answer is made
  // Delta 2026-12-30 (T-0397, D19): ?window=1|2|3|7|14|30|all|today[&peek=1] (T-0402: today is kept for a page left open) answers the branches that had an event in that window. Alone: no repo, no all, no other word.
  if (query.has('window')) return windowAnswer({ query, branches, viewer });
  const repo = query.get('repo');
  if (repo !== null && !forViewer(branches.view(), viewer).repos.some((r) => r.name === repo)) return badQuery();
  const cached = query.get('peek') === '1' ? branches.view() : await branches.watch();
  return answer(200, forViewer(repo !== null && query.get('all') === '1' ? branches.view({ repo, all: true }) : cached, viewer));
}
const WINDOW_KEYS = new Set(['window', 'peek']);
async function windowAnswer({ query, branches, viewer }) {
  const id = query.get('window'), peek = query.get('peek');
  if (![...query.keys()].every((k) => WINDOW_KEYS.has(k)) || query.getAll('window').length !== 1 || query.getAll('peek').length > 1 || !isWindowId(id) || (peek !== null && peek !== '1') || typeof branches.windowed !== 'function') return badQuery();
  const guest = isGuest(viewer), view = await branches.windowed(id, { peek: peek === '1', guest, ownersOnly: viewer.ownersOnly });
  return answer(200, await forViewerLater(view, viewer));
}
// forViewer for a window answer: the same filters and masks, the masking of the rows in turns of 50 so no stretch holds the desk (check-r1 R3).
const turn = () => new Promise((r) => { setImmediate(r); });
async function maskedRows(rows, guest) { const out = []; for (let i = 0; i < rows.length; i += 50) { out.push(...rows.slice(i, i + 50).map((r) => masked(r, guest))); if (i + 50 < rows.length) await turn(); } return out; }
export async function forViewerLater(view, { publicMode = false, isOwner = false, ownersOnly = true } = {}) {
  const guest = isGuest({ publicMode, isOwner }), closed = guest && ownersOnly;
  const shell = masked({ ...view, ...(closed ? { shots: false } : {}), repos: [] }, guest), repos = [];
  for (const r of (view.repos ?? []).filter((x) => !closed || x.private === false)) {
    const one = guest ? unnamed(r) : r; // the window cap (1,000, R26) is applied in src/branches.mjs; MAX_ROWS is for the plain answer
    const side = (list) => (closed ? bare(list) : guest ? noSteps(list) : list);
    const { rows, done, ...rest } = one;
    repos.push({ ...masked(rest, guest), rows: await maskedRows(side(rows), guest), ...(done ? { done: await maskedRows(side(done), guest) } : {}) });
    await turn();
  }
  return { ...shell, repos };
}

const picks = new WeakMap(); // per reader: row id -> the screenshots found in the last minute
async function shotAnswer({ query, branches, viewer, shots }) {
  if (viewer.ownersOnly && isGuest(viewer)) return refuse(403, 'owner_only', 'only an owner sees screenshots here'); // before any lookup
  if (!branches) return answer(404, { error: 'shots_off' });
  const id = query.get('id') ?? '';
  const n = query.get('n') ?? '0'; // which one, newest first
  if (!/^[0-9a-f]{16}$/.test(id) || !/^1?\d$/.test(n)) return badQuery();
  if (!shots?.roots?.length) return answer(404, { error: 'shots_off' });
  const source = branches.shotSource(id);
  if (!picks.has(branches)) picks.set(branches, new Map());
  const image = source ? await pickShot({ ...shots, dir: source.dir, branch: source.branch, dash: source.dash, since: source.since, cache: picks.get(branches), key: id, n: Number(n) }) : null;
  return image ? { status: 200, image } : answer(404, { error: 'no_shot' });
}
