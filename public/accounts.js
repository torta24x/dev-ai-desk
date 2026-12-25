// The accounts page: who is live (checked with Anthropic), the saved accounts, Add account, Restart sessions.
// Moved out of index.html (T-0118). DOM only through h.el and h.$; text only through textContent.
const QUIET = new Set(['Not allowed', 'Owner only']);
// Refusals after which the desk still has the sign-in: the same step works again.
const KEPT = new Set(['switch_busy', 'handover_open', 'profile_unavailable', 'bad_live']);

export function wireAccounts(h) { h.$('accBtn').onclick = () => accountsPage(h); }

export async function accountsPage(h, note, keep = {}) {
  h.leaveActivity();
  const confirmFn = h.confirm ?? globalThis.confirm;
  const { el, api, $ } = h;
  const s = { list: [], live: null, sess: null, err: null, note: note || null, warn: keep.warn || null, result: keep.result || null, add: keep.add || null };
  const fail = (e) => { s.err ??= e; };
  await Promise.all([
    api('GET', '/api/accounts').then((v) => { s.list = v; }).catch(fail),
    api('GET', '/api/accounts/live').then((v) => { s.live = v; }).catch(fail),
    api('GET', '/api/accounts/sessions').then((v) => { s.sess = v; }).catch((e) => { if (e?.code !== 'owner_only') fail(e); }),
  ]);
  // A fresh live answer after a restart: redraw in place, keeping the result table.
  const after = async () => {
    try { s.live = await api('GET', '/api/accounts/live?fresh=1'); s.err = null; if (s.live?.verified) s.warn = null; } catch (e) { s.err = e; }
    draw();
  };
  const useAccount = async (name) => {
    try {
      const r = await api('POST', `/api/accounts/${name}/use`, {});
      if (r.problem) return accountsPage(h, null, { warn: { head: `Switched to ${name}, not confirmed`, problem: r.problem }, result: s.result });
      return accountsPage(h, `Live now: ${r.live?.email ?? r.live?.masked ?? name}`, { result: s.result });
    } catch (e) { s.err = e; draw(); }
  };
  const box = (id, cls, lines) => {
    const b = el('div', { id, className: cls + ' box' }); b.setAttribute('role', 'alert');
    for (const t of lines) b.append(el('div', { textContent: t }));
    return b;
  };
  // These outlive a redraw: a sign-in the desk keeps can be finished after a refusal.
  const name = el('input', { id: 'accName', placeholder: 'Short name, for example work' });
  const useNow = el('input', { id: 'accUseNow', type: 'checkbox', checked: true });
  const step = el('div', { className: 'accstep' });
  const draw = () => {
    const live = s.live;
    const ok = Boolean(live?.verified);
    const liveText = ok ? `Live now: ${live.email ?? live.masked}${live.plan ? ` (${live.plan})` : ''}` : 'Live now: not confirmed';
    const warn = s.warn
      ? [s.warn.head, s.warn.problem.message, `Fix: ${s.warn.problem.fix}`]
      : (live && !ok && live.problem ? ['Live sign-in not confirmed', live.problem.message, `Fix: ${live.problem.fix}`] : null);
    const top = el('div', { className: 'row' }, el('b', { id: 'accLive', textContent: liveText }),
      el('button', { id: 'accCheck', textContent: 'Check', onclick: after }));
    const rows = el('div', { className: 'accrows' });
    if (!s.list.length) rows.append(el('div', { className: 'empty', textContent: 'No accounts saved yet. Add the first one below.' }));
    for (const a of s.list) {
      const isLive = ok && live.slot === a.name;
      rows.append(el('div', { className: 'row card' + (isLive ? ' you' : '') },
        el('b', { textContent: a.name }), el('span', { className: 'path', textContent: [a.plan, a.email].filter(Boolean).join('  ') }),
        isLive ? el('span', { className: 'chip y', textContent: 'Live' }) : el('button', { textContent: 'Use', onclick: () => useAccount(a.name) })));
    }
    const start = el('button', { className: 'go', textContent: 'Add account', onclick: async () => {
      s.err = null; start.disabled = true;
      try {
        const nm = name.value.trim();
        const { id, url } = await api('POST', '/api/accounts/login', { name: nm });
        const code = el('input', { id: 'accCode', placeholder: 'Paste the code shown after signing in' });
        const other = el('div', { className: 'accstep' });
        const kept = el('div', { id: 'accKept', hidden: true, textContent: 'The desk keeps this sign-in for 15 minutes from the link.' });
        const save = async (more) => {
          s.err = null;
          try {
            const a = await api('POST', `/api/accounts/login/${id}/code`, { code: code.value, ...more }); step.replaceChildren();
            if (useNow.checked) return useAccount(a.name);
            return accountsPage(h, `Saved ${a.name}.`, { result: s.result });
          } catch (e) {
            s.err = e; kept.hidden = false;
            if (e.code === 'wrong_account' && s.list.some((a) => a.name === nm)) other.replaceChildren(
              el('div', { textContent: `3. If this is the right account for ${nm}, replace it. The desk keeps a copy of the old sign-in.` }),
              el('div', { className: 'row' }, el('button', { id: 'accReplace', textContent: `Replace what is saved as ${nm}`, onclick: () => save({ replace: true }) })));
            else if (!KEPT.has(e.code)) step.replaceChildren();
            draw();
          }
        };
        step.replaceChildren(el('div', { textContent: '1. Open this link on any device and sign in to the Claude account:' }),
          el('a', { href: url, textContent: 'Sign in to Claude', target: '_blank', rel: 'noopener' }),
          el('div', { textContent: '2. Paste the code it gives you:' }),
          el('div', { className: 'row' }, code, el('button', { className: 'go', textContent: 'Save account', onclick: () => save() })), other, kept);
      } catch (e) { s.err = e; draw(); }
    } });
    const parts = [top];
    if (warn) { const w = box('accWarn', 'warn', warn); parts.push(w); }
    if (s.note) parts.push(el('div', { id: 'accNote', className: 'ok', textContent: s.note }));
    parts.push(rows);
    if (s.sess) {
      const panes = s.sess.panes ?? [];
      const busy = panes.filter((p) => p.busy).map((p) => `${p.session} ${p.pane}`).join(', ');
      parts.push(el('div', { className: 'row' }, el('button', { id: 'accRestart', textContent: `Restart sessions ${panes.length}`, title: busy, onclick: () => restart({}) })));
    }
    if (s.result) parts.push(resultTable());
    parts.push(el('div', { className: 'grp' }, el('b', { textContent: 'ADD' }),
      el('div', { className: 'row' }, name, start, useNow, el('label', { textContent: 'Use now' })), step));
    if (s.err) {
      const lines = [s.err.message];
      if (s.err.reason && !QUIET.has(s.err.reason)) lines.push(`Fix: ${s.err.reason}`);
      parts.push(box('accErr', 'err', lines));
    }
    parts.push(el('div', { className: 'row' }, el('button', { textContent: 'Close', onclick: () => $('dlg').close() })));
    $('dlgBody').replaceChildren(...parts);
    // Top of the screen, not the middle: the working area starts at once. Put back when the dialog closes.
    const dlg = $('dlg');
    if (dlg?.style?.setProperty && !dlg.dataset?.accTop) {
      dlg.style.setProperty('margin-top', '8px'); if (dlg.dataset) dlg.dataset.accTop = '1';
      dlg.addEventListener?.('close', () => { dlg.style.removeProperty('margin-top'); delete dlg.dataset.accTop; });
    }
  };
  const resultTable = () => {
    const t = el('table', { id: 'accRestartResult' });
    t.append(el('tr', {}, ...['Session', 'Pane', 'Result', 'Why'].map((c) => el('th', { textContent: c }))));
    for (const r of s.result.sessions ?? []) t.append(el('tr', {}, ...[r.session, r.pane, r.result, r.why ?? ''].map((c) => el('td', { textContent: String(c) }))));
    const wrap = el('div', {}, t);
    const skipped = (s.result.sessions ?? []).filter((r) => r.result === 'skipped_busy');
    if (skipped.length) wrap.append(el('button', { id: 'accRestartBusy', textContent: 'Restart busy too', onclick: async () => {
      if (!confirmFn('Restart busy sessions? Their current turn stops.')) return;
      await restart({ force: true, panes: skipped.map((r) => r.pane) });
    } }));
    return wrap;
  };
  const restart = async (body) => {
    try { s.result = await api('POST', '/api/accounts/restart-sessions', body); s.err = null; } catch (e) { s.err = e; draw(); return; }
    await after();
  };
  draw();
  h.showDlg();
}
