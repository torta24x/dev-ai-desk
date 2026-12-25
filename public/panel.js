// The side panel: a ticket shown on the left, structured like an issue tracker, every field edited in place.
// Edits go through the desk's API, so every store rule still applies; a refusal is shown where the edit was made.
// A plain script (no build step): the page and the tests both read DeskPanel. Uses DeskOverlay to close.
(function (root) {
  const LABEL = { inbox: 'Inbox', ready: 'Ready', building: 'Building', paused: 'Paused', review: 'Testing, review', waiting_owner: 'Waiting on you', done: 'Done', duplicate: 'Repeat' };
  // Fields grid. owner: only an owner may set it (the store refuses anyone else). link: shown as a link.
  const FIELDS = [
    { key: 'version', label: 'Version', required: true }, { key: 'category', label: 'Category', required: true },
    { key: 'feature', label: 'Feature', required: true }, { key: 'repo', label: 'Repo' }, { key: 'agent', label: 'Agent' },
    { key: 'model', label: 'Model' }, { key: 'branch', label: 'Branch' }, { key: 'finalBranch', label: 'Final branch', owner: true },
    { key: 'pr', label: 'Pull request', owner: true, link: true, inFields: true },
    { key: 'taskType', label: 'Task type', inFields: true }, { key: 'relatedTo', label: 'Related to', inFields: true },
  ];
  // The small auto badge on a field the manager filled, not the owner (fields.auto). It says "auto" in words and has a
  // dashed outline, so it reads without colour. The owner changes the field as any other; the desk then drops the mark.
  const isAuto = (t, key) => [].concat(t.fields?.auto ?? []).includes(key);
  function autoBadge(document, t, key) {
    if (!isAuto(t, key)) return '';
    const b = document.createElement('span'); b.className = 'abadge'; b.textContent = 'auto'; b.title = 'Filled by the manager. Click the field to change it.';
    b.dataset.field = key; return b;
  }
  const HEAD = { name: { key: 'name', label: 'Title', required: true }, priority: { key: 'priority', label: 'Priority', required: true } };
  const valueOf = (t, f) => (f.inFields ? t.fields?.[f.key] : t[f.key]);
  const patchFor = (f, v) => (f.inFields ? { fields: { [f.key]: v } } : { [f.key]: v });
  const when = (iso) => (iso ? new Date(iso).toLocaleString() : '');
  const scalar = (x) => x === null || typeof x !== 'object';
  const say = (v) => (v == null ? '' : typeof v === 'string' ? v : Array.isArray(v) && v.every(scalar) ? v.join('\n')
    : !Array.isArray(v) && typeof v === 'object' && Object.values(v).every(scalar) ? Object.entries(v).map(([k, x]) => `${k}: ${x}`).join('\n') // a small table, one line each
    : JSON.stringify(v, null, 1));

  const historyLine = (h) => (h.detail?.to ? `${h.detail.action ? h.detail.action + ': ' : ''}${LABEL[h.detail.from] ?? h.detail.from ?? ''} to ${LABEL[h.detail.to] ?? h.detail.to}`
    : `${h.action}${h.detail && Object.keys(h.detail).length ? ': ' + Object.keys(h.detail).join(', ') : ''}`);

  // Where a ticket lives, one part per level; a level nobody has picked yet reads "not set".
  const whereParts = (t) => [['category', t.category], ['feature', t.feature]].filter(([, x]) => x != null)
    .map(([key, x]) => ({ key, text: x === '' ? `${key} not set` : String(x) })).filter((p) => p.text);
  // Δ 2026-12-13 (T-0122): one short line that says what the ticket is; the summary field, else the first owner line.
  function summaryOf(t) {
    const one = (x) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim() : '');
    const first = String(t?.ownerWords ?? '').split('\n').map(one).find(Boolean) ?? '';
    const s = one(t?.fields?.summary) || first;
    return s.length > 90 ? s.slice(0, 87).trimEnd() + '...' : s;
  }
  // Δ 2026-12-13 (T-0122): no summary on the card when it only repeats the title.
  function cardSummary(t) {
    const sum = summaryOf(t); const norm = (x) => x.trim().toLowerCase().replace(/\.\.\.$/, '').trim();
    if (typeof t.name === 'string' && t.name.trim() && sum) { const a = norm(sum), b = norm(t.name); if (a === b || b.startsWith(a)) return ''; }
    return sum;
  }
  // What a card says, in plain words: whose move is next, how old it is, and the blocker when there is one.
  function cardView(t, now = Date.now()) {
    const b = t.fields?.blocker; const hours = Math.max(0, Math.floor((now - Date.parse(t.createdAt)) / 3_600_000));
    const age = !Number.isFinite(hours) ? '' : hours < 1 ? 'new' : hours < 24 ? `${hours} hour${hours === 1 ? '' : 's'} old` : `${Math.floor(hours / 24)} day${hours < 48 ? '' : 's'} old`;
    const pause = t.status === 'building' && t.fields?.pauseRequested ? 'Pause requested' : '';
    const next = ['done', 'duplicate'].includes(t.status) ? ''
      : b ? (b.word ? `Next: you, say "${b.word}"` : 'Next: you') // the owner's word comes first, whatever the column
      : t.status === 'paused' ? 'Next: manager, resume or back to Ready'
      : pause ? 'Next: manager, save the work and pause'
      : t.status === 'waiting_owner' ? 'Next: you'
      : ['building', 'review'].includes(t.status) ? `Next: ${t.agent || 'the builder'}` : 'Next: manager';
    return { key: t.key, title: t.name, status: LABEL[t.status] ?? t.status, next, model: t.model ?? '', blocker: b ? `Blocked: ${b.what || 'yes'}` : '',
      eta: t.fields?.eta ? `ETA ${t.fields.eta}` : '', age, summary: cardSummary(t), pause, where: whereParts(t).map((x) => x.text).join(' / ') };
  }

  // The quick look: enough to know a ticket without opening it.
  function quickLook(document, t) {
    const el = (tag, props = {}, ...kids) => { const n = document.createElement(tag); Object.assign(n, props); for (const k of kids) if (k !== '' && k != null) n.append(k); return n; };
    const first = String(t.ownerWords ?? '').split('\n').find((l) => l.trim()) ?? '';
    const prompt = String(t.prompt ?? ''); const b = t.fields?.blocker;
    return el('div', { className: 'quick' },
      el('div', { className: 'qhead' }, el('span', { className: 'key', textContent: t.key }), ' ', el('b', { textContent: t.name })),
      first ? el('div', { className: 'quote', textContent: first }) : '',
      prompt ? el('div', { className: 'qtext', textContent: prompt.length > 160 ? prompt.slice(0, 157).trimEnd() + '...' : prompt }) : el('div', { className: 'muted', textContent: 'No prompt yet' }),
      b ? el('div', { className: 'qblock', textContent: `Blocked: ${b.what ?? ''}${b.word ? `. Say: ${b.word}` : ''}` }) : '',
      el('ol', { className: 'timeline' }, ...(t.history ?? []).slice(-3).reverse().map((h) => el('li', {}, el('span', { className: 'who', textContent: h.who }), ' ', historyLine(h)))));
  }

  const ORDER = ['inbox', 'ready', 'building', 'paused', 'review', 'waiting_owner', 'done'];
  const mk = (document) => (tag, props = {}, ...kids) => { const n = document.createElement(tag); Object.assign(n, props); for (const k of kids) if (k !== '' && k != null) n.append(k); return n; };
  // A move to Paused from Building is a request: the manager saves the agent's work first, then the store allows it.
  const pauseAsk = (t, to, w) => to === 'paused' && t.status === 'building' && !w.ok && w.code === 'no_pause_file';

  // "Move to": every other column with the store's answer; a refused one is shown with its reason and cannot be picked.
  function moveMenu(document, t, where, onPick) {
    const el = mk(document);
    return el('div', { className: 'menu movemenu' }, el('b', { className: 'mhead', textContent: `Move ${t.key} to` }),
      ...ORDER.filter((to) => to !== t.status).map((to) => {
        const w = where[to] ?? { ok: false, reason: 'Not a next step' }; const ask = pauseAsk(t, to, w); const ok = w.ok || ask;
        return el('button', { className: ok ? 'mok' : 'mno', disabled: !ok, title: ok ? '' : w.reason,
          textContent: ask ? 'Paused: ask the manager to pause' : ok ? LABEL[to] : `${LABEL[to]}: ${w.reason}`, onclick: ok ? () => onPick(to) : null });
      }));
  }

  // The Pause sheet: what will happen, in the transition table's own words, before the request is sent.
  function pauseSheet(document, t, row, { confirm, cancel }) {
    const el = mk(document); const shows = String(row?.shows ?? 'The manager asks the agent to save its work to a pause file, then stops it. Nothing is deleted.').replaceAll('{key}', t.key);
    return el('div', { className: 'sheet' },
      el('h3', { textContent: `Pause ${t.key}: ${t.name}` }),
      el('p', { textContent: shows }),
      el('p', { className: 'muted', textContent: 'The card shows Pause requested until the pause file is linked; then it moves to Paused.' }),
      el('div', { className: 'row' }, el('button', { className: 'go', textContent: 'Ask the manager to pause', onclick: confirm }), el('button', { textContent: 'Cancel', onclick: cancel })));
  }

  // An answer that started before a later asks save must not bring back the older asks.
  const mergeNewer = (had, saved) => {
    const keep = (had.fields?.asksRev ?? 0) > (saved.fields?.asksRev ?? 0);
    return { ...had, ...saved, fields: keep ? { ...saved.fields, asks: had.fields.asks, asksRev: had.fields.asksRev } : saved.fields };
  };

  function create({ document, api, moves, isOwner, readOnly = () => false, onChange = () => {}, confirm = (q) => root.confirm(q), requestPause = null, showInGraph = null, branchNames = () => [] }) {
    const el = (tag, props = {}, ...kids) => {
      const n = document.createElement(tag); const { dataset, ...rest } = props; Object.assign(n, rest);
      if (dataset) Object.assign(n.dataset, dataset); for (const k of kids) if (k !== '' && k != null) n.append(k); return n;
    };
    const panel = el('aside', { className: 'panel', dataset: { role: 'panel' } });
    let ticket = null; const editing = new Map(); // field key -> { f, input, original }

    // An edit stays pending until the desk answers, so Close or another ticket waits for it (and asks if refused).
    function save(key) {
      const e = editing.get(key); if (!e) return Promise.resolve(true); if (e.pending) return e.pending;
      const raw = e.input.value; const v = !e.f.required && raw.trim() === '' ? null : raw;
      if (raw === e.original) { editing.delete(key); render(); return Promise.resolve(true); }
      const forKey = ticket.key;
      e.pending = (async () => {
        try {
          const saved = await api('PATCH', `/api/tickets/${forKey}`, patchFor(e.f, v));
          editing.delete(key); if (ticket?.key !== forKey) return true; // the panel moved on: never mix tickets
          ticket = mergeNewer(ticket, saved); onChange(ticket); render(); return true;
        } catch (err) { e.pending = null; const box = panel_find(key); if (box) box.err.textContent = err.message; return false; }
      })();
      return e.pending;
    }
    const boxes = new Map(); const panel_find = (key) => boxes.get(key);

    // Delta 2026-12-24 (T-0240): each branch name in the two branch fields is its own span, so the page can show what the
    // branch is for. Whole tokens only: "dev" is not marked inside "develop-x". Null = no name, the value stays plain text.
    function branchPieces(f, v) {
      if ((f.key !== 'branch' && f.key !== 'finalBranch') || v == null || v === '') return null;
      const names = new Set(branchNames(String(v))); if (!names.size) return null;
      return String(v).split(/([\s,+]+)/).map((x) => (names.has(x) ? el('span', { dataset: { branch: x }, textContent: x }) : x));
    }

    function editable(f, render_as = 'span') {
      const ro = readOnly(); const allowed = !ro && (!f.owner || isOwner()); // Delta 2026-12-25 (T-0269): a view user reads the fields
      const v = f.key in HEAD ? ticket[f.key] : valueOf(ticket, f);
      const shown = v == null || v === '' ? el('span', { className: 'muted', textContent: allowed && !f.required ? 'Add' : 'Not set' })
        : f.link && /^https?:\/\//.test(String(v)) ? el('a', { href: String(v), target: '_blank', rel: 'noopener', textContent: String(v) }) : String(v);
      const pieces = branchPieces(f, v);
      const value = el(allowed ? 'button' : render_as, { className: 'value' + (allowed ? ' edit' : ''), dataset: { role: 'value' }, title: allowed ? 'Click to edit' : ro ? '' : 'Only an owner records this' }, ...(pieces ?? [shown]));
      if (pieces) { value.dataset.branchRow = ''; if (!allowed && render_as === 'span') value.setAttribute('tabindex', '0'); }
      const err = el('div', { className: 'err', dataset: { role: 'error' } });
      const box = el('div', { className: 'fv', dataset: { field: f.key, editable: allowed ? 'yes' : 'no' } }, value, autoBadge(document, ticket, f.key), err);
      boxes.set(f.key, { box, err });
      if (allowed) value.onclick = (ev) => {
        if (ev?.target?.tagName === 'A') return; // a link opens, it does not edit
        const original = v == null ? '' : String(v);
        const input = el('input', { value: original, className: 'inline', ariaLabel: f.label });
        input.addEventListener('keydown', async (k) => {
          if (k.key === 'Enter') { k.preventDefault?.(); await save(f.key); }
          if (k.key === 'Escape') { k.stopPropagation(); editing.delete(f.key); render(); } // cancels the edit, keeps the panel
        });
        input.addEventListener('blur', () => save(f.key));
        editing.set(f.key, { f, input, original }); value.replaceWith ? value.replaceWith(input) : box.replaceChildren(input, err);
        input.focus(); input.select?.();
      };
      return box;
    }

    function statusPill() {
      const err = el('div', { className: 'err', dataset: { role: 'error-status' } });
      const pill = el('button', { className: `pill s-${ticket.status}`, dataset: { role: 'status' }, textContent: LABEL[ticket.status] ?? ticket.status, title: readOnly() ? '' : 'Move this ticket' });
      const wrap = el('div', { className: 'statuswrap' }, pill);
      let menu = null;
      if (!readOnly()) pill.onclick = () => {
        if (menu && root.DeskOverlay.isOpen(menu)) { root.DeskOverlay.close(menu); return; }
        // The board's latest copy of the store's moves, less Repeat: that needs the original ticket (desk move T-n duplicate T-original).
        const next = ((typeof moves === 'function' ? moves() : moves)[ticket.status] ?? []).filter((to) => to !== 'duplicate');
        menu = el('div', { className: 'menu', dataset: { role: 'moves' } },
          ...(next.length ? next.map((to) => el('button', { textContent: LABEL[to] ?? to, onclick: async () => {
            root.DeskOverlay.forget(menu); menu.remove();
            if (to === 'paused' && ticket.status === 'building' && requestPause) return requestPause(ticket); // through the Pause sheet
            try { ticket = { ...ticket, ...(await api('POST', `/api/tickets/${ticket.key}/move`, { to })) }; onChange(ticket); render(); }
            catch (e) { err.textContent = e.message; }
          } })) : [el('span', { className: 'muted', textContent: 'No moves from here' })]));
        wrap.append(menu); root.DeskOverlay.open(menu, { close: () => menu.remove(), anchor: pill });
      };
      return [wrap, err]; // the refusal goes on its own line under the header row
    }

    const card = (title, ...body) => el('section', { className: 'pcard' }, el('h4', { textContent: title }), ...body);
    // Δ 2026-12-13 (T-0122): four long cards fold under a one-line title; the open ones are kept while the same ticket is shown.
    const openFolds = new Set(); let foldKey = null;
    const fold = (key, title, ...body) => {
      const d = el('details', { className: 'pcard fold', dataset: { fold: key } }, el('summary', { textContent: title }), ...body);
      d.open = openFolds.has(key); d.addEventListener('toggle', () => { if (d.open) openFolds.add(key); else openFolds.delete(key); });
      return d;
    };
    const textBlock = (v, cls = 'text') => (v == null || v === '' ? el('div', { className: 'muted', textContent: 'Nothing yet' }) : el('div', { className: cls, textContent: say(v) }));

    // Δ 2026-12-22 (T-0214): the agent a prompt was copied from; gone once somebody else has written the prompt.
    const promptFrom = (t) => { const f = t.fields?.promptFrom; const last = (t.history ?? []).findLast((h) => h.action === 'updated' && h.detail && 'prompt' in h.detail);
      return f?.agent && t.prompt && (!last || last.who === f.by) ? el('div', { className: 'muted pfrom', textContent: `Prompt from ${f.agent}` }) : ''; };

    // Sub-asks of the owner's message, shown as T-00xx.n and edited in place. Edits go into one draft list and are
    // saved one after the other, each with every edit so far; Close and another ticket wait for them, and ask if refused.
    let asksDraft = null; let asksQueue = Promise.resolve(); let asksRefused = false; let asksErr = null;
    function saveAsks(forKey, errBox) {
      const run = asksQueue.then(async () => {
        if (ticket?.key !== forKey || !asksDraft) return;
        try {
          // asksBase: the asks version this list was made from; the desk refuses it if someone changed the asks since.
          const saved = await api('PATCH', `/api/tickets/${forKey}`, { fields: { asks: asksDraft.map((a) => ({ ...a })) }, asksBase: ticket.fields?.asksRev ?? 0 });
          if (ticket?.key !== forKey) return; // the panel moved on: never mix tickets
          asksRefused = false; ticket = mergeNewer(ticket, saved); onChange(ticket);
          if (run === asksQueue) { asksDraft = null; render(); } // the last save in line redraws
        } catch (e) {
          if (e.code === 'stale_asks' || e.reason === 'Asks changed, reload') { // someone else changed them: show theirs, drop ours
            let fresh = null; try { fresh = await api('GET', `/api/tickets/${forKey}`); } catch {}
            if (fresh && ticket?.key === forKey) { ticket = fresh; asksDraft = null; asksRefused = false; onChange(ticket); render();
              if (asksErr) asksErr.textContent = 'Someone else changed these asks; reloaded. Make your change again.'; return; }
          }
          asksRefused = true; errBox.textContent = e.message;
        }
      });
      asksQueue = run; return run;
    }
    function asksCard(t) {
      const asks = [].concat(t.fields?.asks ?? []); const err = el('div', { className: 'err', dataset: { role: 'asks-error' } }); asksErr = err;
      const draft = () => (asksDraft ??= asks.map((a) => ({ ...a })));
      const change = (n, part) => (ev) => { const v = ev?.target?.value ?? ''; const a = draft().find((x) => x.n === n); if (a) a[part] = v; return saveAsks(t.key, err); };
      const keys = (input, n, part) => input.addEventListener('keydown', (k) => {
        if (k.key === 'Escape') { k.stopPropagation(); input.value = (asks.find((x) => x.n === n) ?? {})[part] ?? ''; } // cancels the edit, keeps the panel
        if (k.key === 'Enter') { k.preventDefault?.(); input.blur?.(); }
      });
      const pick = (n, part, value, options) => { const s = el('select', { ariaLabel: part, dataset: { ask: String(n), part } }, ...options.map((o) => el('option', { value: o, textContent: o })));
        s.value = value; s.disabled = readOnly(); s.addEventListener('change', change(n, part)); return s; };
      const text = (n, part, value) => { const i = el('input', { value: value ?? '', className: 'inline', ariaLabel: part, dataset: { ask: String(n), part } });
        i.disabled = readOnly(); i.addEventListener('change', change(n, part)); keys(i, n, part); return i; };
      const add = el('input', { className: 'inline', placeholder: 'A new ask from the same message', dataset: { part: 'new-item' } });
      const addAsk = () => { const d = draft(); d.push({ n: d.reduce((m, a) => Math.max(m, a.n), 0) + 1, item: add.value, who: 'agent', state: 'next', note: '' }); add.value = ''; return saveAsks(t.key, err); };
      return el('section', { className: 'pcard', dataset: { role: 'asks' } }, el('h4', { textContent: 'Asks in this message' }),
        asks.length ? el('table', { className: 'asks' }, el('tr', {}, ...['ID', 'Item', 'Who', 'State', 'Note'].map((h) => el('th', { textContent: h }))),
          ...asks.map((a) => el('tr', {}, el('td', { className: 'key', textContent: `${t.key}.${a.n}` }), el('td', {}, text(a.n, 'item', a.item)),
            el('td', {}, pick(a.n, 'who', a.who, ['agent', 'owner'])), el('td', {}, pick(a.n, 'state', a.state, ['next', 'doing', 'stuck', 'done'])), el('td', {}, text(a.n, 'note', a.note)))))
          : el('div', { className: 'muted', textContent: 'One ask: this ticket. Add more when one message holds several.' }),
        el('div', { className: 'row', dataset: { change: '' } }, add, el('button', { textContent: 'Add ask', onclick: addAsk })),
        err);
    }

    function render() {
      boxes.clear(); const t = ticket; const f = t.fields ?? {};
      if (foldKey !== t.key) { openFolds.clear(); foldKey = t.key; }
      const sum = summaryOf(t);
      const b = f.blocker;
      const history = (t.history ?? []).slice().reverse().map((h) => el('li', {},
        el('span', { className: 'who', textContent: h.who }), ' ', el('span', { className: 'muted', textContent: when(h.at) }), el('br'),
        historyLine(h), h.detail?.prompt ? el('div', { className: 'code prompt', textContent: h.detail.prompt }) : ''));
      const status = statusPill();
      panel.replaceChildren(
        el('header', { className: 'phead' },
          el('div', { className: 'prow' }, el('span', { className: 'key', textContent: t.key }), status[0],
            el('span', { className: 'plabel', textContent: 'Priority' }), editable(HEAD.priority),
            // T-0072: the deploy graph opens with this ticket's marker picked out
            showInGraph ? el('button', { className: 'link pgraph', textContent: 'Where in the pipeline', dataset: { role: 'pipeline' }, title: 'Open the deployment graph on this ticket',
              onclick: async () => { const key = t.key; await root.DeskOverlay.close(panel); showInGraph(key); } }) : '',
            el('button', { className: 'x', textContent: 'Close', ariaLabel: 'Close panel', onclick: () => root.DeskOverlay.close(panel) })),
          status[1],
          el('h2', { className: 'ptitle' }, editable(HEAD.name))),
        el('div', { className: 'pbody' },
          sum ? el('div', { className: 'psum', textContent: sum, dataset: { role: 'summary' } }) : '',
          el('div', { className: 'grid' }, ...FIELDS.flatMap((x) => [el('span', { className: 'fl', textContent: x.label }), editable(x)])),
          fold('owner', 'Owner words', textBlock(t.ownerWords, 'quote')),
          asksCard(t),
          fold('prompt', 'Prompt', promptFrom(t), textBlock(t.prompt)),
          fold('acceptance', 'Acceptance', textBlock(t.acceptance)),
          b ? el('section', { className: 'pcard blocker' }, el('h4', { textContent: 'Blocked' }),
            ...[['What', b.what], ['Evidence', b.evidence], ['Solution', b.solution]].filter(([, v]) => v).map(([k, v]) => el('div', {}, el('b', { textContent: k + ': ' }), say(v))),
            b.word ? el('div', { className: 'word', textContent: 'Say: ' + b.word }) : '') : '',
          card('Checks and test output', ...[['Checks', f.checks], ['Review', f.review], ['Test output', f.testOutput], ['Commits', f.commits], ['Code', f.snippet]]
            .filter(([, v]) => v != null && v !== '').map(([k, v]) => el('div', { className: 'kv' }, el('b', { textContent: k }), textBlock(v, k === 'Code' || k === 'Test output' ? 'code' : 'text'))),
            f.checks == null && f.review == null && f.testOutput == null ? el('div', { className: 'muted', textContent: 'No checks recorded yet' }) : ''),
          f.pauseFile || f.pauseRequested || f.lastPauseFile ? card('Pause',
            f.pauseFile ? el('div', { className: 'kv' }, el('b', { textContent: 'Pause file' }),
              /^https?:\/\//.test(String(f.pauseFile)) ? el('a', { href: String(f.pauseFile), target: '_blank', rel: 'noopener', textContent: String(f.pauseFile) }) : el('div', { className: 'code', textContent: String(f.pauseFile) })) : '',
            f.lastPauseFile ? el('div', { className: 'kv' }, el('b', { textContent: 'Last pause file' }), el('div', { className: 'code', textContent: String(f.lastPauseFile) })) : '',
            f.pauseRequested ? el('div', { className: 'muted', textContent: `Pause requested by ${f.pauseRequested.by ?? 'someone'}${f.pauseRequested.at ? ', ' + when(f.pauseRequested.at) : ''}` }) : '') : '',
          card('Proof and cost', ...[
            ['Repeats', t.duplicateOf && `Repeats ${t.duplicateOf}`], ['Received', [t.receivedFrom, t.receivedVia, when(t.createdAt)].filter(Boolean).join(', ')],
            ['Machine, account', [f.machine, f.account].filter(Boolean).join(', ')], ['Started', when(t.startedAt)], ['Ended', when(t.endedAt)],
            ['Tokens', f.tokens], ['Retries', f.retries], ['Artifact', f.artifact],
            ['Sensitive', f.sensitive ? 'Touches money, stock or rights: a second checker is required' : ''],
          ].filter(([, v]) => v != null && v !== '').map(([k, v]) => el('div', { className: 'kv' }, el('b', { textContent: k }),
            /^https?:\/\//.test(String(v)) ? el('a', { href: String(v), target: '_blank', rel: 'noopener', textContent: String(v) }) : textBlock(v))),
            ...[].concat(f.screenshots ?? []).filter((x) => /^(https?:|data:image\/)/.test(String(x))).map((x) => el('img', { className: 'shot', src: x, alt: `screenshot for ${t.key}` }))),
          card('File claims', (t.claims ?? []).length ? el('ul', { className: 'claims' }, ...t.claims.map((c) => el('li', { textContent: c }))) : el('div', { className: 'muted', textContent: 'No files claimed' })),
          fold('history', 'History', el('ol', { className: 'timeline' }, ...history))));
    }

    async function beforeClose() {
      let refused = false;
      for (const key of [...editing.keys()]) if (!(await save(key))) refused = true;
      await asksQueue; if (asksRefused) refused = true;
      if (!refused) return true;
      if (!confirm('The desk refused a change. Close the panel and drop it?')) return false;
      editing.clear(); asksDraft = null; asksRefused = false; return true;
    }
    const api_ = {
      el: panel,
      async open(t) {
        if (ticket && ticket.key !== t.key && !(await beforeClose())) return false; // keep edits the owner chose to keep
        ticket = t; editing.clear(); asksDraft = null; asksRefused = false; render(); panel.className = 'panel open';
        root.DeskOverlay.open(panel, { close: () => { panel.className = 'panel'; ticket = null; editing.clear(); asksDraft = null; asksRefused = false; }, beforeClose }); return true; },
      close: () => root.DeskOverlay.close(panel),
      get ticket() { return ticket; },
    };
    return api_;
  }
  root.DeskPanel = { create, cardView, summaryOf, quickLook, moveMenu, pauseSheet, autoBadge, whereParts, LABEL, FIELDS, ORDER };
})(globalThis);
