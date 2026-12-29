// T-0334: the accounts page (public/accounts.js) on the fake DOM, with answers that the test gives. A copy of the harness of ACS-P01..P10
// (that file must not change). An answer is a value, a function of the body, an Error, or a Seq of them, one for each call.
import { makeDocument } from '../fake-dom.mjs';

export class Seq { constructor(...items) { this.items = items; } }
export const refusal = (message, code, reason) => Object.assign(new Error(message), { code, reason });
export function harness(answers = {}) {
  const doc = makeDocument(); const h = { doc, log: [], turns: {} };
  h.el = (tag, props = {}, ...kids) => {
    const n = doc.createElement(tag);
    for (const [k, v] of Object.entries(props ?? {})) { if (k === 'id') n.setAttribute('id', v); else if (k === 'onclick') { n.onclick = v; n.addEventListener('click', v); } else n[k] = v; }
    n.append(...kids); return n;
  };
  h.$ = (id) => doc.getElementById(id); h.showDlg = () => {}; h.leaveActivity = () => {}; h.confirm = () => true;
  h.api = async (method, path, body) => {
    const key = `${method} ${path}`; h.log.push([method, path, body]); let a = answers[key];
    if (a instanceof Seq) { const i = (h.turns[key] = (h.turns[key] ?? -1) + 1); a = a.items[Math.min(i, a.items.length - 1)]; }
    if (typeof a === 'function') a = a(body); if (a instanceof Error) throw a; if (a === undefined) throw refusal(`no canned answer for ${key}`, 'test_gap'); return a;
  };
  doc.body.append(h.el('div', { id: 'dlgBody' }), h.el('div', { id: 'dlg', close: () => {} }), h.el('button', { id: 'accBtn' }));
  // A browser takes the focus away when its node leaves the page, also when the node comes back at once; the fake page does not. Here each redraw does it.
  const body = h.$('dlgBody'), real = body.replaceChildren; body.replaceChildren = (...kids) => { doc.activeElement = null; return real.apply(body, kids); };
  h.text = (id) => h.$(id)?.textContent ?? null; h.has = (id) => h.$(id) !== null; h.buttons = (text) => doc.querySelectorAll('button').filter((b) => b.textContent === text);
  h.click = async (n) => { if (!n) throw new Error('there is nothing to press'); await n.click(); await new Promise((r) => setTimeout(r, 5)); };
  h.posts = () => h.log.filter(([m]) => m === 'POST').map(([, p, b]) => [p, b]);
  return h;
}
