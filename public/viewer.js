// What a view user does not see (T-0269). Convenience only: the server refuses every one of these calls by itself.
// A rule, not a walk over the elements: the board draws its cards again at each refresh.
export const HIDDEN = ['[data-change]', '[data-private]', '#accBtn', '#setBtn', '#docsTab', '#promptTab', '#hoTab', '#usageTab', '#sysTab', '#brTab', '#ciTab', '#depTab', '[data-mod-new]', '#mtTab', '#mtBar'] /* the owner, 2027-01-01: Board, tickets, Activity and Reports only */;

// viewer: { name, kind, guest } of the board answer, or undefined while sign-in is off (then nothing changes).
export function applyViewer(viewer, doc) {
  const root = doc.documentElement;
  if (viewer?.kind !== 'view') { root.removeAttribute('data-viewer'); return; }
  if (!doc.getElementById('viewerCss'))
    doc.head.append(Object.assign(doc.createElement('style'), { id: 'viewerCss', textContent: `${HIDDEN.map((s) => `[data-viewer="view"] ${s}`).join(',')}{display:none!important}` }));
  root.setAttribute('data-viewer', 'view');
}

// Delta 2026-12-25 (T-0269): the private reads. A view user's page does not send them; the server answers 403 view_only to each.
const PRIVATE = /^\/api\/(?:prompts|docs|gh-sync|view-projects|connectors|chat|accounts|handover|usage|limits|system|pipeline|branches|ci|auto-move|people|my-time|modules|m)(?:[/?]|$)/;
export const closedTo = (viewer, path) => viewer?.kind === 'view' && PRIVATE.test(path);
