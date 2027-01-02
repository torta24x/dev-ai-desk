// Settings > Connectors (T-0425): what this desk is connected to, one card for each kind. An owner adds, tests and removes here.
// A secret is typed here only: the value goes from its input into one request, the input is emptied before the answer comes, and nothing keeps it.
// T-0448: Add opens the Connect window (connect-walk.js); Edit, Set, Take out and Remove keep the small dialog of this file.
//   mountConnectors({ document, root, tab, api, isOwner, openAccounts, copy, win, later, moduleOf }) -> { prime(), show(), hide(), rows(kind), subject(kind) }
import { connectWalk } from './connect-walk.js';

const CODES = { bad_name: 'not a good name', unknown_key: 'an unknown field', bad_value: 'not a good value', missing: 'is missing', secret_in_file: 'a secret is set on this page only', looks_secret: 'looks like a secret', need_path_or_url: 'a folder or a git URL is needed',
  reserved_machine: 'this name is taken by the desk', hash_needs_machine: 'a machine id is needed', double_name: 'this name is there already', too_many_of_kind: 'no more of this kind', too_many: 'too many', bad_kind: 'an unknown kind', bad_file: 'not a connectors file', bad_version: 'another version', not_object: 'not a connector' };
const STATE = { set: 'set', 'not set': 'not set', again: 'must be entered again' };
const TIPS = { github: 'The GitHub board sync keeps its own setting', public: 'Test shows that the address answers, not who is behind it', repo: 'The desk runs git and gh in this folder: give only folders that you trust' };
const HINT = { host: 'server.example.com', port: '22', user: 'someone', keyPath: '~/.ssh/id_desk', deployFile: '/srv/app/last-sha', machine: 'buildbox', path: '~/my-app', url: 'https://...', remote: 'origin', github: 'someone/my-app', dev: 'origin/dev', main: 'origin/main', ci: 'CI, Deploy', configDir: '', login: 'someone' };
const ABOUT = { server: 'The live commit of a repo over SSH, and a machine that may report', repo: 'A project on the Branches page and a name for tickets', github: 'The gh folder or the token that a repo is read with', claude: 'The Claude folder and the folder of the saved accounts', public: 'The address and the port of the public listener', notify: 'A webhook that hears when a ticket waits for the owner' };
const OFF = 'branches.enabled', OFF_SAYS = 'Branches is off: press Connect at Repos and branches, under Modules'; // no name clash: the connector is right, the module is off
const ACTS = { add: 'added', change: 'changed', remove: 'removed', secret_set: 'secret set', secret_changed: 'secret changed', secret_removed: 'secret removed', secret_dropped: 'secret taken out, the address changed', import: 'taken in from a file', set_aside: 'file set aside' };

// lucide shapes (LUCIDE-LICENSE.txt), one for each word of a state: never colour alone
const SHAPES = { check: [['path', { d: 'M20 6 9 17l-5-5' }]], ring: [['circle', { cx: 12, cy: 12, r: 10 }]], dots: [5, 12, 19].map((cx) => ['circle', { cx, cy: 12, r: 1 }]), cross: [['path', { d: 'M18 6 6 18' }], ['path', { d: 'm6 6 12 12' }]],
  key: [['path', { d: 'M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z' }], ['circle', { cx: 16.5, cy: 7.5, r: 0.5 }]] };

// 2027-01-01 (T-0425): the dialog of the settings screens (Connectors, Modules): one at a time, and always the desk passcode. root = where it hangs.
export function passcodeDialog({ document, root }) {
  const el = (tag, cls = '', text, attrs = {}) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null) n.textContent = text; for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
  const button = (text, id, fn, cls = '') => { const b = el('button', cls, text, { type: 'button', 'data-testid': id }); b.addEventListener('click', fn); return b; };
  let dialog = null, opener = null;
  /* ---- the one dialog: fields when there are some, and always the desk passcode ---- */
  const icon = (name) => { const svg = (tag, attrs) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; }; const s = svg('svg', { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', 'data-icon': name }); for (const [tag, attrs] of SHAPES[name]) s.append(svg(tag, attrs)); return s; };
  const input = (type, id, label, value = '', hint = '') => {
    const line = el('label', 'confield'), name = el('span', '', label), n = el('input', '', undefined, { type, 'data-testid': id, autocomplete: 'off', spellcheck: 'false', ...(hint ? { placeholder: hint } : {}) });
    if (type === 'checkbox') n.checked = value === true; else n.value = value; line.append(name, n); return { line, n };
  };
  const hidden = (id, label) => { const x = input('password', id, label); Object.assign(x.n, { type: 'password', autocomplete: 'off' }); return x; }; // a passcode or a secret
  const take = (n) => { const v = n.value; n.value = ''; return v; };
  function closeDialog() { const d = dialog; if (!d) return; dialog = null; d.drop?.(); for (const n of d.querySelectorAll('input')) n.value = ''; d.close?.(); d.remove(); opener?.focus?.(); opener = null; }
  // An empty dialog in its place of `dialog`: Esc closes it, Enter in a box is enter(). back() gets the focus at the close, else the control that had it. place() shows it.
  function frame({ title, drop = () => {}, enter = () => {}, back = null }) {
    closeDialog(); opener = back ? { focus: back } : document.activeElement; const d = dialog = Object.assign(el('dialog', 'condlg', undefined, { 'data-testid': 'con-dlg', 'aria-label': title }), { drop });
    d.addEventListener('cancel', (ev) => { ev.preventDefault(); closeDialog(); }); d.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeDialog(); } else if (ev.key === 'Enter' && ev.target?.tagName === 'INPUT') { ev.preventDefault(); enter(); } }); return d;
  }
  function place() { root.append(dialog); if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', ''); }
  const faultLines = (e) => [[e.message, e.reason].filter(Boolean).join('. '), ...(Array.isArray(e.faults) ? e.faults.map((f) => `${f.at}: ${CODES[f.code] ?? f.code}`) : [])];
  // send(passcode) -> a promise. The passcode is asked at each change and is not kept.
  function ask({ title, parts = [], say = [], go = 'Save', send, done = () => {}, drop = () => {} }) {
    const d = frame({ title, drop, enter: () => save.click() }), fault = el('div', 'confault', undefined, { role: 'alert', 'data-testid': 'con-fault' }), pass = hidden('con-pass', 'Desk passcode');
    const save = button(go, 'con-save', async () => {
      if (save.disabled) return; if (!pass.n.value) { fault.replaceChildren(el('p', '', 'Type your desk passcode')); pass.n.focus(); return; }
      save.disabled = true; fault.replaceChildren();
      try { const wait = send(take(pass.n)); const out = await wait; if (dialog === d) closeDialog(); done(out); }
      catch (e) { if (dialog !== d) return; fault.replaceChildren(...faultLines(e).map((t) => el('p', '', t))); save.disabled = false; pass.n.focus(); }
    }, 'go');
    const row = el('div', 'conacts'); row.append(button('Cancel', 'con-cancel', closeDialog), save); d.append(el('h2', '', title), ...say.map((t) => el('p', 'consay', t)), ...parts, pass.line, fault, row);
    place(); (d.querySelector('input') ?? save).focus();
  }
  return { el, button, input, hidden, icon, take, ask, frame, place, closeDialog, faultLines, now: () => dialog };
}

export function mountConnectors({ document, root, tab, api, isOwner = () => false, openAccounts = () => {}, copy = null, win = globalThis, onDraw = () => {}, onChange = () => {}, moduleOf = () => null, later = (fn, ms) => { const t = setTimeout(fn, ms); t?.unref?.(); return t; } }) {
  const kit = passcodeDialog({ document, root }), { el, button, input, hidden, take, ask, closeDialog, faultLines, now } = kit, walk = connectWalk({ kit, document, win, later });
  let data = null, open = false; const busy = new Set(); // ids of the connectors that are tested now

  const taken = (out) => { if (out?.connectors) { data = out; onChange(); } draw(); }; // a new desk: a connector can switch its module on
  // What the boxes say -> the connector that is sent. made: [{ f, value }]. A flag that stands at its first value (yes) is sent only when the connector has it.
  function connectorOf(kind, name, made, c = null) {
    const out = { ...(c ? { id: c.id } : {}), kind, name: name.trim() };
    for (const { f, value } of made) { if (f.type === 'flag') { if (!value || c?.[f.key] !== undefined) out[f.key] = value; continue; } const v = value.trim(); if (!v) continue; out[f.key] = f.type === 'port' && /^\d+$/.test(v) ? Number(v) : f.type === 'words' ? v.split(',').map((x) => x.trim()).filter(Boolean) : v; } return out;
  }
  // T-0448: a new connector of this kind, as the Connect window wants it. Used by this screen, and by the Modules screen for a module of many with no row.
  function subject(kind) {
    const k = data.kinds[kind], plain = k.fields.filter((f) => !f.secret), secrets = k.fields.filter((f) => f.secret), before = new Set(data.connectors.map((c) => c.id)), needs = ['Name', ...plain.filter((f) => f.required).map((f) => f.label)];
    const sent = (vals) => connectorOf(kind, String(vals.name ?? ''), plain.map((f) => ({ f, value: vals[f.key] ?? (f.type === 'flag' ? true : '') })));
    // Two windows can add at the same time: a name is there once for a kind, so the new row is the one with this name.
    const find = (vals) => { const name = String(vals.name ?? '').trim(), row = data.connectors.find((c) => c.kind === kind && c.name === name && !before.has(c.id)); return row ? { id: row.id } : null; };
    // After a save with no answer the name can be the one of the other window: the row is ours only when each plain field is what was sent. Else a secret would go to another address.
    const plainOf = (c) => JSON.stringify(plain.map((f) => c[f.key] ?? null)), findSame = (vals) => { const hit = find(vals); return hit && plainOf(data.connectors.find((c) => c.id === hit.id)) === plainOf(sent(vals)) ? hit : null; };
    return { type: 'connector', kind, title: `Add ${k.label}`, label: k.label, go: 'Add', codes: CODES, gapMs: 5000, next: k.restart === true, module: () => moduleOf(kind), blocked: moduleOf(kind)?.blocked ?? [], vals: {},
      about: [ABOUT[kind], TIPS[kind]].filter(Boolean).join('. '), needs: `You need: ${needs.join(', ')}${secrets.length ? `. Optional: ${secrets.map((f) => f.label).join(', ')}` : ''}`,
      fields: [{ key: 'name', label: 'Name', required: true, type: 'text', value: '' }, ...plain.map((f) => ({ key: f.key, label: f.label, required: f.required, address: f.address, type: f.type === 'flag' ? 'flag' : 'text', value: f.type === 'flag' ? true : '', hint: HINT[f.key] }))],
      secrets: secrets.map((f) => ({ key: f.key, label: f.label, state: 'not set' })), findSame, waits: (id) => data.connectors.find((c) => c.id === id)?.live === false,
      async save({ id, vals, passcode }) { const out = await api('POST', '/api/connectors', { connector: { ...(id ? { id } : {}), ...sent(vals) }, passcode }); if (out?.connectors) data = out; draw(); await onChange(); return id ? { id } : find(vals) ?? { id: null }; },
      async secret({ id, key, value, passcode }) { await api('POST', '/api/connectors/secret', { id, field: key, value, passcode }); await load(); },
      async connect({ passcode }) {
        const m = moduleOf(kind), out = await api('POST', `/api/modules/${m.kind}/connect`, { passcode }); await load(); await onChange(); if (out?.ok !== false) return { next: m.next };
        if (out.code !== 'start_failed') throw Object.assign(new Error(out.reason ?? out.code ?? 'refused'), { code: out.code ?? 'refused' }); return { failed: true, why: out.reason, fix: out.fix ?? null };
      },
      async test({ id }) { const t = (await api('POST', '/api/connectors/test', { id })).test, row = data.connectors.find((c) => c.id === id); if (row) row.test = t; draw(); return t; },
      async refresh() { const ok = await load(); await onChange(); return ok; } };
  }
  const focusOn = (id) => root.querySelector(`[data-testid="${id}"]`)?.focus?.() ?? null, add = (kind, from) => walk.open({ ...subject(kind), back: () => backTo(from, kind) });
  const backTo = (from, kind) => focusOn(root.querySelector(`[data-testid="${from}-${kind}"]`) ? `${from}-${kind}` : `con-add-${kind}`); // the first-run list goes with the first connector
  function edit(kind, c) {
    const k = data.kinds[kind], fields = k.fields.filter((f) => !f.secret), name = input('text', 'con-f-name', 'Name *', c.name ?? ''), made = fields.map((f) => {
      const v = c[f.key]; return { f, ...input(f.type === 'flag' ? 'checkbox' : 'text', `con-f-${f.key}`, `${f.label}${f.required ? ' *' : ''}`, f.type === 'flag' ? v !== false : Array.isArray(v) ? v.join(', ') : v ?? '', HINT[f.key]) };
    });
    const read = () => connectorOf(kind, name.n.value, made.map(({ f, n }) => ({ f, value: f.type === 'flag' ? n.checked : n.value })), c);
    const moves = k.fields.some((f) => f.secret && c.secrets[f.key] !== 'not set') && k.fields.some((f) => f.address);
    ask({ title: `Edit ${k.label}`, parts: [name.line, ...made.map((m) => m.line)], say: moves ? ['A new login or gh folder takes the token out.'] : [], send: (passcode) => api('POST', '/api/connectors', { connector: read(), passcode }), done: taken });
  }
  // The input on the card is emptied at the press; the value waits for the passcode in this one call and goes at a cancel. A refused one is typed again.
  function setSecret(c, f, n) {
    let value = take(n); if (!value) return n.focus(); const body = () => { const b = { id: c.id, field: f.key, value }; value = ''; return b; };
    return ask({ title: `Set the ${f.label.toLowerCase()} of ${c.name}`, done: () => load(), drop: () => { value = ''; }, send: async (passcode) => { if (!value) { closeDialog(); return null; } const b = body(); try { return await api('POST', '/api/connectors/secret', { ...b, passcode }); } catch (e) { if (now() && ['bad_passcode', 'no_passcode'].includes(e.code)) value = b.value; throw e; } } });
  }
  const dropSecret = (c, f) => ask({ title: `Take out the ${f.label.toLowerCase()} of ${c.name}`, done: () => load(), send: (passcode) => api('POST', '/api/connectors/secret', { id: c.id, field: f.key, remove: true, passcode }) });
  const remove = (c) => ask({ title: `Remove ${c.name}`, say: Object.values(c.secrets).some((s) => s !== 'not set') ? ['Its secret goes too.'] : [], done: taken, send: (passcode) => api('POST', '/api/connectors/remove', { id: c.id, passcode }) });
  const startNew = () => ask({ title: 'Set the file aside and start new', say: ['The old file is kept beside the new one.'], done: taken, send: (passcode) => api('POST', '/api/connectors/remove', { setAside: true, passcode }) });
  async function test(c) {
    if (busy.has(c.id)) return; busy.add(c.id); draw(); let t; try { t = (await api('POST', '/api/connectors/test', { id: c.id })).test; } catch (e) { t = { ok: false, why: e.message, fix: e.reason ?? null }; }
    busy.delete(c.id); const row = data?.connectors.find((x) => x.id === c.id); if (row) row.test = t; draw();
  }
  async function importFile(file) {
    let parsed; const bad = (lines) => note(lines.join(' ')); try { if (file.size > 200_000) throw new Error('big'); parsed = JSON.parse(await file.text()); } catch { return bad(['This is not a desk-connectors.json file.']); }
    let plan; try { plan = await api('POST', '/api/connectors/import', { file: parsed, dryRun: true }); } catch (e) { return bad(faultLines(e).map((t) => `${t}.`)); }
    const names = (list) => list.map((x) => `${data.kinds[x.kind]?.label ?? x.kind}: ${x.name}`).join(', '), say = [['New', plan.added], ['Changed', plan.changed], ['The same', plan.same]].filter(([, l]) => l.length).map(([w, l]) => `${w} (${l.length}): ${names(l)}`); note('');
    if (!plan.added.length && !plan.changed.length) return note('All of it is here already.'); return ask({ title: 'Import the file', say, done: () => load(), send: (passcode) => api('POST', '/api/connectors/import', { file: parsed, passcode }) });
  }
  async function copyPrompt(b) {
    try { const { text } = await api('GET', '/api/connectors/prompt'); await (copy ?? ((t) => win.navigator.clipboard.writeText(t)))(text); b.textContent = 'Copied'; } catch (e) { b.textContent = e?.code === 'not_found' ? 'No prompt file' : 'Not copied'; }
    setTimeout(() => { b.textContent = 'Copy install prompt'; }, 2000);
  }

  /* ---- the page ---- */
  let said = ''; function note(text) { said = text; draw(); }
  function rowOf(c, k) {
    const row = el('li', 'conrow', undefined, { 'data-testid': 'con-row', 'data-id': c.id }), t = busy.has(c.id) ? null : c.test, tone = busy.has(c.id) ? 'run' : !t ? 'none' : t.ok ? 'ok' : 'bad';
    const head = el('div', 'conhead'), state = el('span', 'constate', busy.has(c.id) ? 'testing' : !t ? 'not tested' : t.ok ? 'works' : 'fails', { 'data-tone': tone, 'data-testid': 'con-state' }); head.append(state, el('b', 'conname', c.name));
    const taken = (c.fromConfig ?? []).some((k) => k !== OFF); if (taken) head.append(el('span', 'chip', 'from config.json', { title: 'config.json has this already, and it wins' })); row.append(head); if (c.fromConfig?.includes(OFF)) row.append(el('p', 'conwhy', OFF_SAYS, { 'data-testid': 'con-off' }));
    if (!c.unused && k) { const shown = k.fields.filter((f) => !f.secret && c[f.key] !== undefined).map((f) => `${f.label}: ${Array.isArray(c[f.key]) ? c[f.key].join(', ') : f.type === 'flag' ? (c[f.key] ? 'yes' : 'no') : c[f.key]}`); if (shown.length) { const p = el('p', 'conaddr'); for (const s of shown) p.append(el('span', '', s)); row.append(p); } }
    if (t && !t.ok) { row.append(el('p', 'conwhy', t.why, { 'data-testid': 'con-why' })); if (t.fix) row.append(el('p', 'confix', t.fix[0].toUpperCase() + t.fix.slice(1), { 'data-testid': 'con-fix' })); }
    if (!c.unused && k) for (const f of k.fields.filter((x) => x.secret)) { const s = el('div', 'consecret'), now = c.secrets[f.key] ?? 'not set'; const v = hidden('con-secret', f.label).n; v.setAttribute('aria-label', f.label); s.append(el('span', '', `${f.label}: `), el('b', '', STATE[now] ?? now, { 'data-testid': `con-secret-${f.key}`, 'data-state': now }), v, button('Set', `con-set-${f.key}`, () => setSecret(c, f, v))); if (now !== 'not set') s.append(button('Take out', `con-drop-${f.key}`, () => dropSecret(c, f))); row.append(s); }
    const acts = el('div', 'conacts'); if (!c.unused) { const b = button('Test', 'con-test', () => test(c)); b.disabled = busy.has(c.id); acts.append(b); if (!taken) acts.append(button('Edit', 'con-edit', () => edit(c.kind, c))); } acts.append(button('Remove', 'con-remove', () => remove(c))); row.append(acts); return row;
  }
  function firstRun() {
    const box = el('div', 'confirst', undefined, { 'data-testid': 'con-checklist' }); box.append(el('h2', '', 'No connectors yet', { 'data-testid': 'con-empty' })); const list = el('ol');
    for (const s of data.checklist) { const li = el('li', s.done ? 'done' : ''); li.append(el('span', '', s.id === 'passcode' ? 'Set a desk passcode' : data.kinds[s.kind].label)); if (s.done) li.append(el('b', '', 'done')); else if (s.id === 'passcode') li.append(el('code', '', 'node src/passcode.mjs <your name>')); else li.append(button('Add', `con-first-${s.kind}`, () => add(s.kind, 'con-first'))); list.append(li); } box.append(list); return box;
  }
  function draw() {
    onDraw(); if (!open || !data) return; const at = document.activeElement?.getAttribute?.('data-testid'), atRow = document.activeElement?.closest?.('.conrow')?.getAttribute('data-id'), bar = el('div', 'conbar'), file = el('input', '', undefined, { type: 'file', accept: '.json,application/json', hidden: '', 'data-testid': 'con-file' });
    file.addEventListener('change', () => { const f = file.files?.[0]; if (f) importFile(f); }); const cp = button('Copy install prompt', 'con-copy-prompt', () => copyPrompt(cp)), h = el('h1', '', 'Connectors '); h.append(el('span', 'tabn', String(data.connectors.length), { 'data-testid': 'con-n' }));
    bar.append(h, button('Import file', 'con-import', () => file.click()), file, cp); if (data.restart) bar.append(el('span', 'connote', 'Start the desk again to use the last change', { role: 'status', 'data-testid': 'con-restart' })); const parts = [bar];
    if (said) parts.push(el('p', 'confault', said, { role: 'alert', 'data-testid': 'con-said' }));
    if (data.broken) { const b = el('section', 'confirst', undefined, { 'data-testid': 'con-broken' }); b.append(el('h2', '', `connectors.json cannot be used (${data.broken.code})`), button('Set it aside and start new', 'con-set-aside', startNew)); parts.push(b); }
    else if (!data.connectors.length) parts.push(firstRun());
    const grid = el('div', 'congrid');
    for (const [kind, k] of Object.entries(data.kinds)) {
      const card = el('section', 'concard', undefined, { 'data-testid': `con-kind-${kind}`, ...(TIPS[kind] ? { title: TIPS[kind] } : {}) }), top = el('div', 'contop'), rows = data.connectors.filter((c) => c.kind === kind); const h2 = el('h2', '', `${k.label} `); if (k.optional) h2.append(el('span', 'conopt', 'optional')); top.append(h2, el('span', 'tabn', String(rows.length)));
      if (!data.broken) top.append(button('Add', `con-add-${kind}`, () => add(kind, 'con-add'))); card.append(top); if (rows.length) { const ul = el('ul'); for (const c of rows) ul.append(rowOf(c, k)); card.append(ul); } if (kind === 'claude') card.append(button('Sign in or add an account', 'con-accounts', () => openAccounts(), 'conlink')); grid.append(card);
    }
    const odd = data.connectors.filter((c) => !c.kind); if (odd.length) { const card = el('section', 'concard'), ul = el('ul'); card.append(el('h2', '', 'Not readable')); for (const c of odd) ul.append(rowOf(c, null)); card.append(ul); grid.append(card); } parts.push(grid);
    if (data.audit?.length) { const d = el('details', 'conlog', undefined, { 'data-testid': 'con-audit' }), ul = el('ul'); d.append(el('summary', '', `Last changes (${data.audit.length})`)); for (const a of data.audit) { const name = data.connectors.find((c) => c.id === a.connector)?.name; ul.append(el('li', '', [new Date(a.at).toLocaleString(), a.who, [a.kind && data.kinds[a.kind]?.label, name].filter(Boolean).join(' '), `${ACTS[a.action] ?? a.action}${a.ok ? '' : `: refused (${a.reason})`}`].filter(Boolean).join(' - '))); } d.append(ul); d.open = root.querySelector('.conlog')?.open === true; parts.push(d); }
    const d = now(); if (!d) root.replaceChildren(...parts); else { for (const n of [...root.children]) if (n !== d) n.remove(); for (const n of parts) root.insertBefore(n, d); } // an open dialog is never taken out of the page: it would leave the top layer
    if (!d && at) ((atRow ? root.querySelector(`.conrow[data-id="${atRow}"] [data-testid="${at}"]`) : null) ?? (atRow ? null : root.querySelector(`[data-testid="${at}"]`) ?? root.querySelector(`[data-testid="${at.replace(/^con-first-/, 'con-add-')}"]`)))?.focus?.();
  }
  async function load() { try { data = await api('GET', '/api/connectors'); } catch (e) { if (open && !data) root.replaceChildren(el('p', 'confault', [e.message, e.reason].filter(Boolean).join('. '), { role: 'alert' })); return false; } draw(); return true; }
  return {
    subject, rows: (kind) => (data && !data.broken ? data.connectors.filter((c) => c.kind === kind) : null),
    count: () => data?.connectors?.length ?? null,
    // Only an owner asks; a place that is neither this machine nor HTTPS answers 404, and the button stays away.
    async prime() { if (!isOwner()) { tab.hidden = true; data = null; return false; } try { data = await api('GET', '/api/connectors'); tab.hidden = false; draw(); return true; } catch (e) { tab.hidden = true; data = null; throw e; } },
    show() { open = true; said = ''; draw(); return load(); },
    hide() { open = false; closeDialog(); root.replaceChildren(); },
  };
}
