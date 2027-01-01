// T-0248 desk door (B4): who may call which /api/limits route. Imports nothing; limits.mjs loads it, and server.mjs
// loads limits.mjs only when config.limits.on is exactly true (off: GET { off: true }, every other call 404).
// Owner words (2026-12-24): "Either we can access it from dev desk or from here via skill".
// Who may do what (check-r1 C1, C8; with the sign-in on, the owner is an admin and nobody else):
//   GET  /api/limits         any desk user; a non-owner gets counts and the step only. Writes nothing.
//   POST /api/limits/save    any desk user; on the public listener only from the desk's own page.
//   POST /api/limits/switch  public listener + signed-in owner + own page. No word, no code: the sign-in is the gate.
//   POST /api/limits/resume  public listener + signed-in owner + own page.
// The local listener believes x-desk-user, so switch and resume answer 403 there whatever the header says.

export const limitsEnabled = (config) => config?.limits?.on === true;

// The one call of the account switch in the new files (check-r1 C10): the profile-checked switch of accounts.mjs.
export const switchAccount = (accounts, slot, opts) => accounts.useVerified(slot, opts);

const OWNER_FIX = 'Sign in as the owner on the public address of the desk, then use Machines, Limits.';
const ORIGIN_FIX = 'Use the Limits card on the page of the desk.';
const answer = (status, error, fix) => ({ status, body: { error, ...(fix ? { fix, message: fix } : {}) } }); // message: the page's deskApi shows only that
const plain = (b) => (b !== null && typeof b === 'object' && !Array.isArray(b) ? b : {});

// core = the methods of createLimits. -> { status, body }, or null when the path is not a limits path.
export async function limitsRoute(core, { method, path, who = null, isOwner = false, publicMode = false, fromOwnPage = false, readBody = async () => ({}) }) {
  if (path !== '/api/limits' && !path.startsWith('/api/limits/')) return null;
  if (method === 'GET' && path === '/api/limits') return core.view({ isOwner: isOwner === true, canSwitch: publicMode === true && isOwner === true });
  if (method !== 'POST') return answer(404, 'not_found');
  if (path === '/api/limits/save') {
    if (publicMode && fromOwnPage !== true) return answer(403, 'bad_origin', ORIGIN_FIX);
    return core.save({ who, isOwner: isOwner === true });
  }
  if (path === '/api/limits/switch' || path === '/api/limits/resume') {
    if (publicMode !== true || isOwner !== true) return answer(403, 'owner_sign_in', OWNER_FIX);
    if (fromOwnPage !== true) return answer(403, 'bad_origin', ORIGIN_FIX);
    const b = plain(await readBody());
    if (path === '/api/limits/switch') return core.switchTo({ stop: b.stop, slot: b.slot });
    if (b.dryRun !== undefined && typeof b.dryRun !== 'boolean') return answer(400, 'bad_query', 'dryRun is true or false');
    return core.resume({ stop: b.stop, dryRun: b.dryRun === true, who });
  }
  return answer(404, 'not_found');
}
