// 2027-01-01 (T-0425): Settings > Modules, and the tabs that follow the modules. A page file: it knows the answer of GET /api/modules and nothing of src.
//   mountModuleTabs({ document, strip, before, load, api, add, drop, changed, leave }) -> { apply(modules or null) }
//   mountModules({ document, root, connectors, connectorsBox, api, isOwner, address, tabs, later, win }) -> { prime(), draw(), page: { show(), hide(), open(parts) } }
// A new module's page file is /mod-<kind>.js with `export function mountTab({ document, root, api }) -> { show(), hide() }`.
import { connectWalk } from './connect-walk.js';
import { passcodeDialog } from './connectors.js';

/* ---- the tabs ---- */
// A tab whose module is not on gets the class modoff (modules.css, !important): a page script that shows its own tab cannot bring it back.
export function mountModuleTabs({ document, strip, before = null, load = (path) => import(path), api = async () => ({}), add = () => {}, drop = () => {}, changed = () => {}, leave = () => {} }) {
  let was = null; const made = new Map(); // was: kind -> on, of the last answer; made: view -> { button, main, script } of a new module
  const open = (b) => b.getAttribute('aria-selected') === 'true';
  function come(kind, t) {
    const view = `m:${t.view}`; if (made.has(view) || document.getElementById(t.id)) return;
    const button = document.createElement('button'); button.textContent = t.label ?? t.view;
    for (const [k, v] of Object.entries({ id: t.id, type: 'button', 'data-mod-new': kind, 'aria-selected': 'false', 'aria-pressed': 'false' })) button.setAttribute(k, v);
    const main = document.createElement('main'); main.className = 'g-page'; main.hidden = true; for (const [k, v] of Object.entries({ id: `modMain-${t.view}`, 'data-mod-new': kind })) main.setAttribute(k, v);
    strip.insertBefore(button, before); document.body.append(main);
    const x = { button, main, page: null }; made.set(view, x);
    const ready = load(`/mod-${kind}.js`).then((file) => { if (made.get(view) === x) x.page = file.mountTab({ document, root: main, api }); }).catch(() => { main.textContent = 'This page did not load.'; });
    add(view, { tab: t.id, main: main.id, page: { async show() { x.seen = true; await ready; if (x.seen) await x.page?.show?.(); }, hide() { x.seen = false; x.page?.hide?.(); } } });
  }
  function go(view, x) { if (open(x.button)) leave(); x.page?.hide?.(); drop(view); x.button.remove(); x.main.remove(); made.delete(view); }
  return {
    // null = no answer (another person, another place): every tab is as its own page script leaves it.
    apply(modules) {
      const now = new Map((modules ?? []).map((m) => [m.kind, m.state === 'on']));
      for (const b of document.querySelectorAll('[data-mod]')) { const off = now.get(b.getAttribute('data-mod')) === false; if (off && open(b)) leave(); b.classList.toggle('modoff', off); }
      const want = new Map((modules ?? []).filter((m) => m.state === 'on').flatMap((m) => (m.tabs ?? []).filter((t) => t.script).map((t) => [`m:${t.view}`, { kind: m.kind, t }])));
      for (const [view, x] of [...made]) if (!want.has(view)) go(view, x);
      for (const { kind, t } of want.values()) come(kind, t);
      if (was && modules) { const on = [...now].filter(([k, v]) => v && was.get(k) !== true).map(([k]) => k), off = [...now].filter(([k, v]) => !v && was.get(k) === true).map(([k]) => k); if (on.length || off.length) changed({ on, off }); }
      was = modules ? now : null;
    },
  };
}

/* ---- the screen ---- */
const MANY = { server: 'server', repos: 'repo', github: 'github', claude: 'claude', public: 'public', notify: 'notify' }; // a module of many -> its card on the Connectors screen
const NEXT = 'takes effect at the next start';
const FILTERS = [['all', 'All', () => true], ['on', 'On', (m) => m.state === 'on'], ['off', 'Off', (m) => m.state === 'off'], ['failed', 'Failed', (m) => m.state === 'failed']];
const upper = (t) => (t ? t[0].toUpperCase() + t.slice(1) : '');
const plain = (v) => (Array.isArray(v) ? (v.some((x) => x !== null && typeof x === 'object') ? `${v.length} entries` : v.join(', ')) : typeof v === 'boolean' ? (v ? 'yes' : 'no') : v === null || v === undefined ? '' : typeof v === 'object' ? `${Object.keys(v).length} entries` : String(v));
const isBig = (v) => v !== null && typeof v === 'object' && !(Array.isArray(v) && v.every((x) => x === null || typeof x !== 'object'));

export function mountModules({ document, root, connectors, connectorsBox, api, isOwner = () => false, address = { set() {} }, tabs = { apply() {} }, later = (fn, ms) => { const t = setTimeout(fn, ms); t?.unref?.(); return t; }, win = globalThis }) {
  const kit = passcodeDialog({ document, root }), { el, button, hidden, icon, take, ask, closeDialog, now } = kit, walk = connectWalk({ kit, document, win, later });
  let data = null, open = false, seg = null, filter = 'all', waits = false; // seg: the screen of Settings that is open
  const opened = new Set(), busy = new Set(), tests = new Map(), drafts = new Map(), again = new Map(); // by kind. drafts: what is typed in the fields, never a secret; again: connect or disconnect, kept for the next start
  const bar = el('div', 'setbar'), chips = el('div', 'modchips', undefined, { role: 'group', 'aria-label': 'Show' }), strip = el('div', 'setseg', undefined, { role: 'tablist', 'aria-label': 'Settings', 'data-testid': 'set-seg' }), box = el('div', 'modbox', undefined, { 'data-testid': 'mod-list' });
  const pick = (name) => { const b = button('', `set-${name}`, () => turn(name)); b.setAttribute('role', 'tab'); return b; }, picks = { modules: pick('modules'), connectors: pick('connectors') };
  bar.hidden = strip.hidden = true; strip.append(picks.modules, picks.connectors); bar.append(strip, chips); root.insertBefore(bar, connectorsBox); root.insertBefore(box, connectorsBox); box.hidden = true;
  strip.addEventListener('keydown', (ev) => { if (!['ArrowLeft', 'ArrowRight'].includes(ev.key)) return; ev.preventDefault(); turn(seg === 'modules' ? 'connectors' : 'modules'); picks[seg].focus(); });
  const by = (kind) => data?.modules.find((m) => m.kind === kind), nameOf = (kind) => by(kind)?.label ?? kind, names = (kinds) => kinds.map(nameOf).join(', ');

  function drawStrip() {
    bar.hidden = strip.hidden = !data; chips.hidden = seg !== 'modules'; const counts = { modules: data?.modules.length ?? null, connectors: connectors.count?.() ?? null };
    for (const [name, b] of Object.entries(picks)) { b.replaceChildren(el('span', '', upper(name))); if (counts[name] !== null) b.append(el('span', 'tabn', String(counts[name]))); b.setAttribute('aria-selected', String(seg === name)); b.setAttribute('tabindex', seg === name ? '0' : '-1'); }
  }
  function turn(name, { card = null } = {}) {
    if (name === 'modules' && !data) return false; const change = seg !== name; seg = name; closeDialog();
    box.hidden = name !== 'modules'; connectorsBox.hidden = name !== 'connectors'; address.set([name]); drawStrip();
    if (change) { if (name === 'connectors') Promise.resolve(connectors.show()).then(() => card && root.querySelector(`[data-testid="con-kind-${card}"]`)?.scrollIntoView?.({ block: 'start' })); else { connectors.hide(); draw(); } }
    return true;
  }

  /* ---- what the page sends ---- */
  const SAY = { needs_off: (b) => `Connect ${names(b.needs ?? [])} first`, needed_by: (b) => `${names(b.neededBy ?? [])} needs it`, held: () => 'Finish or stop the handover run first', fixed: () => 'This one stays on' };
  async function post(kind, act, body) {
    let out; try { out = await api('POST', `/api/modules/${kind}/${act}`, body); } catch (e) { const code = e.code ?? e.body?.code, say = SAY[code]; if (say) throw Object.assign(new Error(say({ ...e, ...e.body })), { code }); throw e; }
    if (out?.ok === false && act !== 'test') { const say = SAY[out.code]; if (out.code !== 'start_failed') throw Object.assign(new Error(say ? say(out) : out.reason ?? out.code ?? 'refused'), { code: out.code }); }
    return out;
  }
  const wire = (f, v) => (f.type === 'list' ? String(v).split(',').map((x) => x.trim()).filter(Boolean) : ['number', 'port'].includes(f.type) && /^-?\d+$/.test(String(v).trim()) ? Number(v) : typeof v === 'string' ? v.trim() : v);
  // Only what was typed goes out, and an empty one takes the value of the page away. A value of the file has no box, so it is never sent.
  function withValues(m, typed = drafts.get(m.kind) ?? {}) {
    const values = {}; for (const f of m.fields ?? []) if (Object.hasOwn(typed, f.key)) { const v = wire(f, typed[f.key]); values[f.key] = Array.isArray(v) && !v.length ? '' : v; }
    return Object.keys(values).length ? { values } : {};
  }
  const after = (m, act = null) => async () => { if (act && next(m)) again.set(m.kind, act); await read(); };
  const canType = (f) => f.from !== 'config.json' && !isBig(f.value), isOff = (k) => by(k)?.state !== 'on';
  // T-0448: a module as the Connect window wants it. The values start as they are typed in the row; what the window holds is never written back there.
  function subjectOf(m) {
    const kind = m.kind, needs = m.needs ?? [], send = (vals) => withValues(m, vals);
    return { type: 'module', kind, title: `Connect ${m.label}`, label: m.label, go: 'Connect', gapMs: 2000, next: next(m), about: m.about, needs: needs.length ? `Needs ${names(needs)}` : '', blocked: needs.filter(isOff).map(nameOf), vals: { ...drafts.get(kind) },
      fields: (m.fields ?? []).filter(canType).map((f) => ({ key: f.key, label: f.label, required: f.required === true, type: f.type === 'bool' ? 'flag' : f.type === 'choice' ? 'choice' : 'text', options: (f.options ?? []).map(String), value: f.type === 'bool' ? f.value === true : plain(f.value) })),
      fixed: (m.fields ?? []).filter((f) => !canType(f) && plain(f.value) !== '').map((f) => ({ label: f.label, value: plain(f.value), from: fromOf(f) })), secrets: (m.secrets ?? []).map((s) => ({ key: s.key, label: s.label, state: s.set ? 'set' : 'not set' })),
      async save({ vals, passcode }) { const out = await post(kind, 'connect', { passcode, ...send(vals) }); drafts.delete(kind); if (next(m)) again.set(kind, 'connect'); await read(); return out?.ok === false ? { failed: true, why: out.reason ?? by(kind)?.reason, fix: by(kind)?.fix ?? null } : { next: next(m) }; },
      async secret({ key, value, passcode }) { await post(kind, 'secret', { passcode, key, value }); await read(); },
      async test() { const t = await post(kind, 'test', {}); tests.set(kind, t); draw(); return t; },
      refresh: read, back: () => (at(kind, 'mod-connect') ?? at(kind, 'mod-open'))?.focus?.() };
  }
  // A module of many with no row yet: its first connector comes with it. "Connect without one" takes the module alone, as config.json can feed it too.
  function openWalk(m) {
    tests.delete(m.kind); const mine = subjectOf(m), kind = MANY[m.kind], first = m.instances === 'many' && kind && connectors.subject && connectors.rows?.(kind)?.length === 0;
    walk.open(first ? { ...connectors.subject(kind), title: mine.title, label: m.label, go: 'Connect', module: () => moduleOf(kind), blocked: mine.blocked, skip: () => mine, back: mine.back } : mine);
  }
  const ofMany = Object.fromEntries(Object.entries(MANY).map(([module, kind]) => [kind, module]));
  function moduleOf(connectorKind) { const m = by(ofMany[connectorKind]); if (!m) return null; const kept = keptOf(m); return { kind: m.kind, label: m.label, on: kept ? kept === 'connect' : m.state === 'on', next: next(m), blocked: (m.needs ?? []).filter(isOff).map(nameOf) }; }
  function connect(m, go) {
    const { values = {} } = withValues(m), lacks = (m.fields ?? []).find((f) => f.required && f.from !== 'config.json' && plain(Object.hasOwn(values, f.key) ? values[f.key] : f.value) === '');
    if (lacks) { opened.add(m.kind); draw(); at(m.kind, `mod-f-${lacks.key}`)?.querySelector('input,select')?.focus(); return; }
    tests.delete(m.kind); ask({ title: `${go} ${m.label}`, go, say: later1(m), done: async () => { drafts.delete(m.kind); await after(m, 'connect')(); }, send: (passcode) => post(m.kind, 'connect', { passcode, ...withValues(m) }) });
  }
  const later1 = (m) => (next(m) ? [upper(NEXT)] : []);
  function disconnect(m) {
    const needers = (m.neededBy ?? []).filter((k) => by(k) && by(k).state !== 'off'), line = el('label', 'modwith'), tick = el('input', '', undefined, { type: 'checkbox', 'data-testid': 'mod-with' }); line.append(tick, el('span', '', 'and those that need it'));
    tests.delete(m.kind); ask({ title: `Disconnect ${m.label}`, go: 'Disconnect', say: [...(needers.length ? [`Needed by: ${names(needers)}`] : []), ...(m.secrets ?? []).some((s) => s.set) ? ['Its secrets go too'] : [], ...later1(m)], parts: needers.length ? [line] : [], done: after(m, 'disconnect'), send: (passcode) => post(m.kind, 'disconnect', { passcode, ...(tick.checked ? { withDependents: true } : {}) }) });
  }
  const deleteData = (m) => ask({ title: `Delete the data of ${m.label}`, go: 'Delete', say: [m.data.join(', ')], done: after(m), send: (passcode) => post(m.kind, 'delete-data', { passcode }) });
  // The box is emptied at the press. The value waits for the passcode in this one call, and goes at a cancel. A refused passcode keeps it for one more try.
  function setSecret(m, s, n) {
    let value = take(n); if (!value) return n.focus(); const body = () => { const b = { key: s.key, value }; value = ''; return b; };
    return ask({ title: `Set the ${s.label.toLowerCase()} of ${m.label}`, done: after(m), drop: () => { value = ''; }, send: async (passcode) => { if (!value) { closeDialog(); return null; } const b = body(); try { return await post(m.kind, 'secret', { passcode, ...b }); } catch (e) { if (now() && ['bad_passcode', 'no_passcode'].includes(e.code)) value = b.value; throw e; } } });
  }
  const dropSecret = (m, s) => ask({ title: `Take out the ${s.label.toLowerCase()} of ${m.label}`, go: 'Take out', done: after(m), send: (passcode) => post(m.kind, 'secret', { passcode, key: s.key, value: '' }) });
  async function test(m) {
    if (busy.has(m.kind)) return; busy.add(m.kind); draw(); let t; try { t = await post(m.kind, 'test', withValues(m)); } catch (e) { t = { ok: false, why: e.message, fix: e.reason ?? null }; }
    busy.delete(m.kind); tests.set(m.kind, t); draw();
  }

  /* ---- the rows ---- */
  const next = (m) => m.live === false;
  // What is kept for the next start, when it is not what runs now: the answer says it (want), so it is still there after a reload.
  const keptOf = (m) => (!next(m) ? undefined : typeof m.want !== 'boolean' ? again.get(m.kind) : ['on', 'off'].includes(m.state) && m.want !== (m.state === 'on') ? (m.want ? 'connect' : 'disconnect') : undefined);
  function look(m) {
    const t = tests.get(m.kind), bad = (why, fix) => ({ why, fix });
    const [raw, tone, said] = m.state === 'failed' ? ['failed', 'bad', bad(m.reason, m.fix)] : m.state === 'starting' ? ['starting', 'run', null] : m.state === 'on' ? (m.status?.ok === false ? ['on', 'warn', bad(m.status.why, m.status.fix)] : ['on', 'ok', null]) : m.found ? ['found', 'found', null] : ['off', 'none', null];
    const kept = keptOf(m), lost = () => (connectors.rows?.(MANY[m.kind]) ?? []).some((c) => Object.values(c.secrets ?? {}).includes('again')); // T-0448: the word for a person; the first line that fits. A Test of the row does not change it
    const [word, shape] = kept ? [`${kept}s ${NEXT.replace('takes effect ', '')}`, 'dots'] : tone === 'bad' || tone === 'warn' ? ['fails', 'cross'] : raw === 'starting' ? ['connecting', 'dots'] : raw === 'on' ? (MANY[m.kind] && lost() ? ['must be entered again', 'key'] : ['connected', 'check']) : ['not connected', 'ring'];
    return { raw, word, shape, tone, said: t && !t.ok ? bad(t.why, t.fix) : said, works: t?.ok === true };
  }
  const fromOf = (f) => (f.from === 'config.json' ? `from config.json: ${f.configKey ?? f.key}` : 'set on another screen');
  function fieldOf(m, f) {
    const line = el(f.from === 'config.json' ? 'div' : 'label', 'modfield', undefined, { 'data-testid': `mod-f-${f.key}` }); line.append(el('span', 'modkey', `${f.label}${f.required ? ' *' : ''}`));
    if (!canType(f)) { const v = el('span', 'modfixed'); v.append(el('b', '', plain(f.value)), el('span', 'modfrom', fromOf(f))); line.append(v); return line; }
    const typed = drafts.get(m.kind) ?? {}, has = Object.hasOwn(typed, f.key), v = has ? typed[f.key] : f.value, n = f.type === 'choice' ? el('select') : el('input', '', undefined, { type: f.type === 'bool' ? 'checkbox' : 'text', autocomplete: 'off', spellcheck: 'false' });
    if (f.type === 'choice') for (const o of f.options ?? []) n.append(el('option', '', String(o), { value: String(o) }));
    if (f.type === 'bool') n.checked = v === true; else n.value = has ? v : plain(v);
    const keep = () => drafts.set(m.kind, { ...drafts.get(m.kind), [f.key]: f.type === 'bool' ? n.checked === true : n.value }); n.addEventListener('input', keep); n.addEventListener('change', keep); line.append(n); return line;
  }
  function secretOf(m, s) {
    const line = el('div', 'modfield', undefined, { 'data-testid': `mod-s-${s.key}` }), n = hidden('mod-secret', s.label).n, v = el('span', 'modsecret'); n.setAttribute('aria-label', s.label);
    line.append(el('span', 'modkey', `${s.label} `)); v.append(el('b', '', s.set ? 'set' : 'not set', { 'data-state': s.set ? 'set' : 'not set' }), n, button('Set', `mod-set-${s.key}`, () => setSecret(m, s, n))); if (s.set) v.append(button('Take out', `mod-drop-${s.key}`, () => dropSecret(m, s))); line.append(v); return line;
  }
  function bodyOf(m) {
    const b = el('div', 'modbody', undefined, { 'data-testid': 'mod-body' }); if (m.about) b.append(el('p', 'modabout', m.about));
    const grid = el('div', 'modfields'); for (const f of m.fields ?? []) grid.append(fieldOf(m, f)); for (const s of m.secrets ?? []) grid.append(secretOf(m, s)); if (grid.children.length) b.append(grid);
    const facts = [['Needs', names(m.needs ?? [])], ['Uses', names(m.uses ?? [])], ['Needed by', names(m.neededBy ?? [])], ['Runs', (m.jobs ?? []).map((j) => `${j.name} every ${j.everyMs % 60000 === 0 ? `${j.everyMs / 60000} min` : `${j.everyMs / 1000} s`}`).join(', ')], ['Data', (m.data ?? []).join(', ')], ['Note', m.status?.note]].filter(([, v]) => v);
    if (facts.length) { const dl = el('dl', 'modfacts'); for (const [k, v] of facts) { const d = el('div'); d.append(el('dt', '', k), el('dd', '', v)); dl.append(d); } b.append(dl); }
    const acts = el('div', 'modacts'); if (m.state === 'on' && !m.fixed && (m.fields ?? []).some(canType)) acts.append(button('Save', 'mod-save', () => connect(m, 'Save')));
    if (m.state === 'off' && m.data?.length) acts.append(button('Delete data', 'mod-delete', () => deleteData(m), 'bad')); if (acts.children.length) b.append(acts); return b;
  }
  function rowOf(m) {
    const { raw, word, shape, tone, said, works } = look(m), isOpen = opened.has(m.kind), row = el('li', 'modrow', undefined, { 'data-kind': m.kind, 'data-testid': 'mod-row' }), head = el('div', 'modhead'), acts = el('div', 'modacts');
    const flip = () => { if (opened.has(m.kind)) opened.delete(m.kind); else opened.add(m.kind); draw(); }, name = button(m.label, 'mod-open', flip, 'modname'); name.setAttribute('aria-expanded', String(isOpen));
    const mid = el('div', 'modmid'), off = (m.needs ?? []).filter((k) => by(k)?.state !== 'on');
    if (said?.why) mid.append(el('span', 'modwhy', said.why, { 'data-testid': 'mod-why', 'data-tone': tone === 'warn' ? 'warn' : 'bad' })); if (said?.fix) mid.append(el('span', 'modfix', upper(said.fix), { 'data-testid': 'mod-fix' }));
    if (works) mid.append(el('span', 'modworks', 'test works', { 'data-testid': 'mod-tested' })); if (off.length) mid.append(el('span', 'modnote', `${String(m.reason ?? '').startsWith('waits for') ? 'waits for' : 'needs'} ${names(off)}`, { 'data-testid': 'mod-needs' }));
    if (m.state === 'off' && m.reason && !String(m.reason).startsWith('waits for')) mid.append(el('span', 'modnote', m.reason, { 'data-testid': 'mod-hint' }));
    if (next(m) && !m.fixed && !keptOf(m)) mid.append(el('span', 'modnote', NEXT, { 'data-testid': 'mod-next' }));
    const t = button(busy.has(m.kind) ? 'Testing' : 'Test', 'mod-test', () => test(m)); t.disabled = busy.has(m.kind); acts.append(t);
    const kept = keptOf(m); if (!m.fixed && (kept ? kept === 'disconnect' : ['off', 'failed'].includes(m.state))) acts.append(button('Connect', 'mod-connect', () => openWalk(m), 'go')); if (!m.fixed && (kept ? kept === 'connect' : ['on', 'failed'].includes(m.state))) acts.append(button('Disconnect', 'mod-disconnect', () => disconnect(m)));
    if (m.instances === 'many' && MANY[m.kind]) acts.append(button('Open list', 'mod-many', () => turn('connectors', { card: MANY[m.kind] })));
    const state = el('span', `modstate${kept ? ' later' : shape === 'key' ? ' again' : ''}`, undefined, { 'data-tone': tone, 'data-state': raw, 'data-testid': 'mod-state' }); state.append(icon(shape), word);
    head.append(name, state, acts, mid); head.addEventListener('click', (ev) => { if (!ev.target?.closest?.('button') && !String(win.getSelection?.() ?? '')) flip(); });
    row.append(head); if (isOpen) row.append(bodyOf(m)); return row;
  }
  const at = (kind, id) => root.querySelector(`.modrow[data-kind="${kind}"] [data-testid="${id}"]`);
  function draw() {
    drawStrip(); if (!open || seg !== 'modules' || !data) return;
    const held = document.activeElement, id = held?.getAttribute?.('data-testid') ?? held?.parentNode?.getAttribute?.('data-testid'), kind = held?.closest?.('.modrow')?.getAttribute('data-kind'), inField = Boolean(held && !held.getAttribute?.('data-testid'));
    const shows = [];
    for (const [key, label, fits] of FILTERS) { const n = data.modules.filter(fits).length; if (key === 'failed' && !n) { if (filter === 'failed') filter = 'all'; continue; } const b = button('', `mod-show-${key}`, () => { filter = key; draw(); }); b.append(el('span', '', `${label} `), el('span', 'tabn', String(n))); b.setAttribute('data-show', key); shows.push(b); }
    for (const b of shows) b.setAttribute('aria-pressed', String(b.getAttribute('data-show') === filter));
    const list = el('ul', 'modrows'), fits = FILTERS.find(([k]) => k === filter)[2]; for (const m of data.modules.filter(fits)) list.append(rowOf(m)); chips.replaceChildren(...shows); box.replaceChildren(list);
    if (!now() && id) { const n = kind ? at(kind, id) ?? at(kind, 'mod-open') : root.querySelector(`[data-testid="${id}"]`); (inField ? n?.querySelector('input,select') : n)?.focus?.(); }
    if (data.modules.some((m) => m.state === 'starting') && !waits) { waits = true; later(() => { waits = false; if (open && seg === 'modules') read(); }, 2000); }
  }
  async function read() {
    let out; try { out = await api('GET', '/api/modules'); } catch { draw(); return false; } // the last answer stays on the screen
    if (!Array.isArray(out?.modules)) return false; data = out; tabs.apply(data.modules); draw(); return true;
  }
  return {
    draw, moduleOf,
    refresh: async () => (data ? read() : false),
    // One GET at load: which tabs are there. Only an owner asks; any other person and place has the tabs of today.
    async prime() { data = null; opened.clear(); drafts.clear(); tests.clear(); again.clear(); tabs.apply(null); if (!isOwner()) { drawStrip(); return false; } try { const out = await api('GET', '/api/modules'); data = Array.isArray(out?.modules) ? out : null; } catch (e) { drawStrip(); throw e; } tabs.apply(data?.modules ?? null); if (open && !data) turn('connectors'); drawStrip(); draw(); return Boolean(data); },
    page: {
      async show() { open = true; const first = !data; seg = null; if (!turn('modules')) turn('connectors'); if (!first) await read(); },
      hide() { open = false; closeDialog(); drafts.clear(); tests.clear(); box.replaceChildren(); connectors.hide(); },
      open(parts) { return !parts.length || (Object.hasOwn(picks, parts[0]) && turn(parts[0])); },
    },
  };
}
