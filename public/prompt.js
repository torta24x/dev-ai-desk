// Δ 2026-12-13 (T-0128): the Prompts tab. Thread list on the left, the open thread and a composer on the right.
// Every value is placed with textContent, never markup. The tab stays hidden unless the server says prompts are on.

export const FIRST_POLL_MS = 10000; // until the server sends pollMs
const ERRORS = { too_long: 'Too long', rate_limited: 'Wait a minute', owner_only: 'Owner only', bad_origin: 'Refused', bad_passcode: 'Wrong passcode' };
const STATE = { queued: 'Queued', delivered: 'Delivered', failed: 'Failed' };

export function mountPrompt({ document, root, tab, count, api, schedule = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); }, openTicket }) {
  let info = null; let threads = []; let cur = null; let thread = null; let draftNew = true;
  let shown = false; let cancel = null; let curMs = null; let busy = false; let err = '';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = String(text); return n; };
  const maxChars = () => Number(info?.limits?.maxChars) || 8000;
  const waitingN = () => threads.filter((t) => t.waiting).length;
  const setCount = () => { if (count) count.textContent = waitingN() ? String(waitingN()) : ''; };

  // composer parts live across redraws so a draft is never lost to a poll
  const target = el('select'); target.setAttribute('id', 'promptTarget'); target.setAttribute('aria-label', 'Target');
  const text = el('textarea'); text.setAttribute('id', 'promptText'); text.value = ''; text.setAttribute('aria-label', 'Prompt');
  const send = el('button', 'go', 'Send'); send.setAttribute('id', 'promptSend');
  const fresh = el('button', '', 'New'); fresh.setAttribute('id', 'promptNew');
  // Δ 2026-12-16 (T-0128, owner Q4 b): the sender's passcode goes with every send; kept in this box only, never stored.
  const pass = el('input', 'prmpass'); pass.setAttribute('id', 'promptPass'); pass.setAttribute('type', 'password'); pass.setAttribute('autocomplete', 'current-password');
  pass.setAttribute('aria-label', 'Passcode'); pass.setAttribute('placeholder', 'Passcode'); pass.value = '';
  const counter = el('span', 'prmcount'); counter.setAttribute('id', 'promptCount');
  const errLine = el('div', 'prmerr'); errLine.setAttribute('id', 'promptErr'); errLine.setAttribute('role', 'alert');
  const length = () => [...String(text.value ?? '')].length;
  const sync = () => {
    const n = length(); counter.textContent = `${n} / ${maxChars()}`;
    send.disabled = busy || !String(text.value ?? '').trim() || n > maxChars();
    fresh.hidden = draftNew; errLine.textContent = err;
  };

  const msgNode = (m) => {
    const d = el('div', 'pmsg'); d.dataset.role = m.role; d.dataset.state = m.state;
    const head = el('div', 'pmsghead'); head.append(el('b', '', m.who));
    if (m.at) head.append(el('span', 'pmsgat', String(m.at).replace('T', ' ').slice(0, 16)));
    if (m.role === 'owner' && STATE[m.state]) head.append(el('span', `pchip ${m.state}`, STATE[m.state]));
    if (m.why) head.append(el('span', 'pmsgat', m.why)); // Δ 2026-12-25 (T-0247): why it still waits
    d.append(head, el('div', 'pmsgtext', m.text));
    return d;
  };
  const listNode = () => {
    const ul = el('div', 'prmlist');
    for (const t of threads) {
      const b = el('button', t.id === cur && !draftNew ? 'prmrow on' : 'prmrow'); b.dataset.thread = t.id;
      const l1 = el('span', 'prmt', t.title); if (t.waiting) l1.prepend(el('i', 'prmdot'));
      b.append(l1, el('span', 'prmsub', `${t.id} ${t.target}`));
      b.addEventListener('click', () => open(t.id));
      ul.append(b);
    }
    return ul;
  };
  const threadNodes = () => {
    const box = []; if (draftNew || !thread) return box;
    const head = el('div', 'prmhead'); head.append(el('b', '', thread.title));
    if (thread.ticket) { const a = el('a', 'prmticket', thread.ticket); a.href = '#'; a.addEventListener('click', (e) => { e.preventDefault?.(); openTicket?.(thread.ticket); }); head.append(a); }
    box.push(head);
    for (const m of thread.messages ?? []) box.push(msgNode(m));
    return box;
  };
  let composer = null;
  // Δ 2026-12-22 (T-0218): the frames are made once, so a poll redraws only what is in them: the scroll place, the handles and a drag stay.
  const frame = (tag, cls) => { const box = el(tag, cls); const inner = el('div', 'prmscroll'); box.append(inner); return { box, inner }; };
  const side = frame('aside', 'prmside'); const log = frame('div', 'prmthread'); const main = el('section', 'prmbody'); let drawn;
  const refill = (inner, nodes, top) => { const y = top ?? inner.scrollTop ?? 0; inner.replaceChildren(...nodes); inner.scrollTop = y; };
  const buildComposer = () => {
    const c = el('div', 'prmcomposer'); const row = el('div', 'prmrowbar');
    row.append(target, counter, el('span', 'spacer'), pass, fresh, send); c.append(text, row, errLine); return c;
  };
  const fillTargets = () => {
    const names = info?.targets ?? [];
    target.replaceChildren(...names.map((n) => { const o = el('option', '', n); o.value = n; return o; }));
    if (!target.value && names.length) target.value = names[0];
    target.hidden = draftNew ? false : true; // a follow-up goes to the thread's own target
  };
  const draw = () => {
    if (!shown) return;
    root.classList.add('prmmain'); // Δ 2026-12-16 (T-0128): keeps the page's g-page grid class
    composer ??= buildComposer();
    if (!main.contains(composer)) { main.append(log.box, composer); root.replaceChildren(side.box, main); }
    const now = draftNew ? null : thread?.id; const nodes = threadNodes();
    refill(side.inner, [listNode()]); log.box.classList.toggle('none', !nodes.length); refill(log.inner, nodes, now === drawn ? undefined : 0); // another thread starts at its top
    drawn = now; fillTargets(); sync();
  };

  async function load() {
    const out = await api('GET', '/api/prompts'); info = out; threads = out.threads ?? [];
    if (!out.on) { tab.hidden = true; return false; }
    tab.hidden = false; setCount(); return true;
  }
  async function open(id) {
    cur = id; draftNew = false;
    try { thread = await api('GET', `/api/prompts/${id}`); err = ''; } catch (e) { err = ERRORS[e?.code] ?? 'Not sent'; }
    draw();
  }
  async function doSend() {
    const body = String(text.value ?? '');
    if (send.disabled) return;
    busy = true; sync();
    const code = String(pass.value ?? ''); const withCode = (b) => (code ? { ...b, passcode: code } : b);
    try {
      if (draftNew) { const t = await api('POST', '/api/prompts', withCode({ target: target.value, text: body })); cur = t.id; draftNew = false; }
      else await api('POST', `/api/prompts/${cur}/messages`, withCode({ text: body }));
      text.value = ''; err = '';
      await load(); thread = await api('GET', `/api/prompts/${cur}`);
    } catch (e) { err = ERRORS[e?.code] ?? 'Not sent'; }
    busy = false; draw();
  }
  send.addEventListener('click', doSend);
  text.addEventListener('input', sync);
  text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault?.(); doSend(); } });
  fresh.addEventListener('click', () => { draftNew = true; cur = null; thread = null; err = ''; draw(); text.focus?.(); });

  const arm = (ms) => { if (cancel && ms === curMs) return; if (cancel) cancel(); curMs = ms; cancel = schedule(refresh, ms); };
  async function refresh() {
    try {
      const on = await load();
      if (on && shown) { if (cur && !draftNew) thread = await api('GET', `/api/prompts/${cur}`); if (Number(info?.pollMs) > 0) arm(Number(info.pollMs)); }
    } catch { /* a failed poll keeps the last view */ }
    draw();
  }
  // Δ T-0128 rework r1: on the local listener the first GET runs before the person is picked; the page asks again after the people load and on each change.
  async function recheck() { try { return await load(); } catch { tab.hidden = true; return false; } }
  tab.hidden = true;
  const ready = load().catch(() => { tab.hidden = true; });
  return {
    show() { shown = true; draw(); arm(FIRST_POLL_MS); return refresh(); },
    hide() { shown = false; if (cancel) cancel(); cancel = null; curMs = null; },
    refresh, ready, recheck,
  };
}
