// The accounts page: who is live (checked with Anthropic), the saved accounts, Add account, Restart sessions.
// Δ 2026-12-29 (T-0334): Sign in again on each row; with a list of names (live.only) no new name can be made here.
// Moved out of index.html (T-0118). DOM only through h.el and h.$; text only through textContent.
import { rowLine } from './accounts-ends.js'; // 2027-01-01 (T-0431)
import { viewProjectsBox } from './view-projects.js'; // 2027-01-01 (T-0269)
const QUIET = new Set(['Not allowed', 'Owner only']);
// Refusals after which the desk still has the sign-in: the same step works again.
// Δ 2026-12-31 (T-0212): words for the restart codes of a pane that takes no key; other codes show as they are.
const WHY = { sessions_off: 'Claude sessions was disconnected while this ran. Connect it under Settings, then look at this session.', pane_copy_mode: 'The pane is in scroll mode. Press q in it, then restart again.', pane_dead: 'The program in this pane has ended. Open a new session.', pane_unknown: 'The pane could not be checked, so no key was sent. Look at it, then restart again.' };
const KEPT = new Set(['switch_busy', 'handover_open', 'profile_unavailable', 'bad_live', 'server_error']);
const waiting = new WeakMap(); // for each page: its sign-in that waits for a code. The next one takes its place, also after the page was closed

export function wireAccounts(h) { h.$('accBtn').onclick = () => accountsPage(h); }

export async function accountsPage(h, note, keep = {}) {
  h.leaveActivity();
  const confirmFn = h.confirm ?? globalThis.confirm;
  const { el, api, $ } = h;
  const s = { list: [], live: null, sess: null, err: null, note: note || null, warn: keep.warn || null, result: keep.result || null, add: keep.add || null, again: null, hidden: false };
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
  const keptNote = (kept) => (kept ? `Kept the old live sign-in as ${kept}` : null);
  const useAccount = async (name) => {
    try {
      const r = await api('POST', `/api/accounts/${name}/use`, {});
      if (r.problem) return accountsPage(h, keptNote(r.kept), { warn: { head: `Switched to ${name}, not confirmed`, problem: r.problem }, result: s.result });
      return accountsPage(h, [`Live now: ${r.live?.email ?? r.live?.masked ?? name}`, keptNote(r.kept)].filter(Boolean).join('. '), { result: s.result });
    } catch (e) { s.err = e; draw(); }
  };
  const box = (id, cls, lines) => {
    const b = el('div', { id, className: cls + ' box' }); b.setAttribute('role', 'alert');
    for (const t of lines) b.append(el('div', { textContent: t }));
    return b;
  };
  // These outlive a redraw: a sign-in the desk keeps can be finished after a refusal.
  const name = el('input', { id: 'accName', placeholder: 'Short name, for example work' });
  // 2027-01-01 (T-0431): off until a person ticks it, and off again at each new sign-in; the whole line is the target. One element, so a choice outlives a refusal.
  const useNow = el('input', { id: 'accUseNow', type: 'checkbox', checked: false });
  const useNowLine = (nm) => el('label', { id: 'accUseNowLine', className: 'acctick' }, useNow, el('span', { textContent: `Use now: switch this machine to ${nm}` }));
  const step = el('div', { className: 'accstep' });
  const seen = viewProjectsBox({ el, api }); // lives through a redraw
  const again = el('div', { className: 'accstep' }); // the steps of Sign in again, under their row
  // The two steps of a sign-in, drawn into `into`. row = { live } for Sign in again: one call saves it and puts it live, so the older
  // live sign-in cannot come back in between. No row = Add account: saved, then a switch of its own. -> false when it did not start.
  const signIn = async (nm, into, row = null) => {
    s.err = null;
    try {
      const { id, url } = await api('POST', '/api/accounts/login', { name: nm, ...(waiting.has(h) ? { instead: waiting.get(h) } : {}) });
      waiting.set(h, id);
      const code = el('input', { id: 'accCode', placeholder: 'Paste the code shown after signing in' });
      const other = el('div', { className: 'accstep' });
      const kept = el('div', { id: 'accKept', hidden: true, textContent: 'The desk keeps this sign-in for 15 minutes from the link.' });
      const end = () => { into.replaceChildren(); if (waiting.get(h) === id) waiting.delete(h); if (row) s.again = null; };
      const save = async (more) => {
        s.err = null;
        try {
          const live = row && (row.live || useNow.checked) ? { useNow: true } : {};
          const a = await api('POST', `/api/accounts/login/${id}/code`, { code: code.value, ...more, ...live }); end();
          if (!row && useNow.checked) return useAccount(a.name);
          if (a.use?.done === false) return accountsPage(h, null, { warn: { head: `Saved ${a.name}, not live`, problem: a.use }, result: s.result });
          return accountsPage(h, a.use ? [`Live now: ${a.name}`, keptNote(a.use.kept)].filter(Boolean).join('. ') : `Saved ${a.name}.`, { result: s.result });
        } catch (e) {
          s.err = e; kept.hidden = false;
          if (e.code === 'wrong_account' && s.list.some((a) => a.name === nm && a.signedIn !== false)) other.replaceChildren(
            el('div', { textContent: `3. If this is the right account for ${nm}, replace it. The desk keeps a copy of the old sign-in.` }),
            el('div', { className: 'row' }, el('button', { id: 'accReplace', textContent: `Replace what is saved as ${nm}`, onclick: () => save({ replace: true }) })));
          else if (!KEPT.has(e.code)) end();
          draw(); (!into.children?.length ? $(`accAgain-${nm}`) ?? name : code).focus?.(); // the redraw took the focus away
        }
      };
      const link = el('a', { href: url, textContent: 'Sign in to Claude', target: '_blank', rel: 'noopener' });
      into.replaceChildren(el('div', { textContent: '1. Open this link on any device and sign in to the Claude account:' }), link,
        el('div', { textContent: '2. Paste the code it gives you:' }),
        code, ...(row?.live ? [] : [useNowLine(row ? nm : 'this account')]),
        el('button', { className: 'go', textContent: 'Save account', onclick: () => save() }), other, kept);
      return true;
    } catch (e) { s.err = e; return false; }
  };
  const signInAgain = async (nm, live, button) => {
    button.disabled = true; step.replaceChildren(); useNow.checked = false; // one sign-in on the page at a time
    s.again = await signIn(nm, again, { live }) ? nm : null; draw();
    again.querySelector?.('a')?.focus?.(); // the redraw took the focus away
  };
  const againButton = (nm, live) => { const b = el('button', { textContent: 'Sign in again', id: `accAgain-${nm}`, onclick: () => signInAgain(nm, live, b) }); return b; };
  const draw = () => {
    const live = s.live;
    const ok = Boolean(live?.verified);
    const liveText = ok ? `Live now: ${live.email ?? live.masked}${live.plan ? ` (${live.plan})` : ''}` : 'Live now: not confirmed';
    const warn = s.warn
      ? [s.warn.head, s.warn.problem.message, `Fix: ${s.warn.problem.fix}`]
      : (live && !ok && live.problem ? ['Live sign-in not confirmed', live.problem.message, `Fix: ${live.problem.fix}`] : null);
    const top = el('div', { className: 'row' }, el('b', { id: 'accLive', textContent: liveText }),
      el('button', { id: 'accCheck', textContent: 'Check', onclick: after }));
    const only = Array.isArray(live?.only) ? live.only : null;
    const rows = el('div', { className: 'accrows' });
    if (!s.list.length) rows.append(el('div', { className: 'empty', textContent: 'No accounts saved yet. Add the first one below.' }));
    for (const a of s.list) {
      const isLive = ok && live.slot === a.name, asLive = isLive || (!ok && live?.current === a.name), kept = a.name.startsWith('before-desk-');
      const ends = kept ? null : rowLine(asLive ? { signedIn: a.signedIn, accessEndsAt: live.accessEndsAt, signInEndsAt: live.signInEndsAt } : a, { live: asLive }); // the live file is newer than its saved copy
      rows.append(el('div', { className: 'row card' + (isLive ? ' you' : '') },
        el('b', { textContent: a.name }), el('span', { className: 'path', textContent: [a.plan, a.email].filter(Boolean).join('  ') }),
        isLive ? el('span', { className: 'chip y', textContent: 'Live' })
          : only && a.signedIn === false ? el('span', { className: 'chip', textContent: 'Not signed in' })
            : el('button', { textContent: 'Use', onclick: () => useAccount(a.name) }),
        ...(kept ? [] : [againButton(a.name, asLive)]),
        ...(ends ? [el('div', { id: `accEnds-${a.name}`, className: 'accends', textContent: ends })] : [])));
      if (s.again === a.name) rows.append(again);
    }
    // The live one is not in the list: said in one line, and the other names on a press, as text only.
    if (only && ok && !only.includes(live.slot)) rows.append(el('div', { id: 'accOther', className: 'warn', textContent: `Live is ${live.unlisted ? '' : `${live.slot ?? 'an account that is not saved'}, `}not one of: ${only.join(', ')}` }));
    if (only && live.hidden?.length) {
      const more = el('button', { id: 'accHidden', textContent: `Hidden ${live.hidden.length}`, onclick: () => { s.hidden = !s.hidden; draw(); $('accHidden')?.focus?.(); } });
      more.setAttribute('aria-expanded', String(s.hidden));
      rows.append(el('div', { className: 'row' }, more));
      if (s.hidden) rows.append(el('div', { id: 'accHiddenList' }, ...live.hidden.map((n) => el('div', { className: 'path', textContent: n }))));
    }
    const start = el('button', { className: 'go', textContent: 'Add account', onclick: async () => {
      if (s.again) { s.again = null; again.replaceChildren(); draw(); }
      useNow.checked = false; start.disabled = true; if (!await signIn(name.value.trim(), step)) draw();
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
    if (!only) parts.push(el('div', { className: 'grp' }, el('b', { textContent: 'ADD' }),
      el('div', { className: 'row' }, name, start), step));
    if (s.err) {
      const lines = [s.err.message];
      if (s.err.reason && !QUIET.has(s.err.reason)) lines.push(`Fix: ${s.err.reason}`);
      parts.push(box('accErr', 'err', lines));
    }
    parts.push(seen, el('div', { className: 'row' }, el('button', { textContent: 'Close', onclick: () => $('dlg').close() })));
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
    for (const r of s.result.sessions ?? []) t.append(el('tr', {}, ...[r.session, r.pane, r.result, WHY[r.why] ?? r.why ?? ''].map((c) => el('td', { textContent: String(c) }))));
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
