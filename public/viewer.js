// What a view user does not see (T-0269). Convenience only: the server refuses every one of these calls by itself.
// A rule, not a walk over the elements: the board draws its cards again at each refresh.
const HIDDEN = ['[data-change]', '[data-private]', '#accBtn', '#docsTab', '#promptTab', '#hoTab', '#usageTab'];

// viewer: { name, kind, guest } of the board answer, or undefined while sign-in is off (then nothing changes).
export function applyViewer(viewer, doc) {
  const root = doc.documentElement;
  if (viewer?.kind !== 'view') { root.removeAttribute('data-viewer'); return; }
  if (!doc.getElementById('viewerCss'))
    doc.head.append(Object.assign(doc.createElement('style'), { id: 'viewerCss', textContent: `${HIDDEN.map((s) => `[data-viewer="view"] ${s}`).join(',')}{display:none!important}` }));
  root.setAttribute('data-viewer', 'view');
}
