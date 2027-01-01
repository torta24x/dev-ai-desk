// T-0429: the tab "My time": a person's own time of today per group against a daily limit, and the thin warning bar on every tab.
// mountMyTime({ document, root, tab, count, bar, api, there, schedule, watching, chosen, win, where, openTicket, now }) -> { prime, show, hide }.
// Until there() says yes this file makes no call, adds no listener and starts no timer. Every name and message goes in with textContent.
// Nodes are made once and then only written to, so a refresh never takes away what is being typed or pressed.

// as src/time-contract.mjs
const MIN = 60000, BEAT_MS = 30000, IDLE_MS = 60000;
const STATE_WORD = { none: 'No limit', ok: 'On track', near: 'Near limit', over: 'Over' };
const hm = (ms) => { const m = Math.max(0, Math.floor(ms / MIN)); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };

const API = '/api/my-time', VIEW_MS = 30000, BAR_MS = 60000;
const INPUT = ['pointermove', 'pointerdown', 'keydown', 'wheel'];
const KIND = { ticket: 'Ticket', repo: 'Repo', session: 'Session', page: 'Page', timer: 'By hand', added: 'By hand', focus: 'Mac focus', ourpage: 'Our page' };
// Where a part came from, and the word of its count.
const SRC = { timer: 'hand', added: 'hand', focus: 'mac', page: 'page', ourpage: 'page' };
const COUNTED = { page: ['look', 'looks'], focus: ['stretch', 'stretches'], ourpage: ['slot', 'slots'] };
// Why no focus comes from a machine, as FOCUS_WHY of src/time-contract.mjs. Any other word: its file was not taken.
const SILENT = { file: 'no file from that machine', windows: 'no window data: give the permission', titles: 'windows have no title: give the permission', away: 'the away watcher is silent', window: 'the window watcher is silent' };
const NO_RULE = '(no rule)';
const MEMBER = [['repo', 'Repo', 'repos'], ['ticket', 'Ticket', 'tickets'], ['session', 'Session', 'sessions'], ['name', 'By hand', null]];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SETTINGS = [ // key, label, tooltip
  ['dayStart', 'Day starts', 'A new day begins at this time'],
  ['zone', 'Time zone', 'Empty: the zone of this desk'],
  ['stagePcts', 'Warn at, %', 'One to four steps of the limit, e.g. 80, 100'],
  ['overEveryMin', 'Again over limit, min', 'After the limit, warn again each time this much is added. 0: never'],
  ['pageRule', 'Looking at this desk', 'Where time on a page with no ticket goes'],
  ['timerMaxMin', 'Longest timer, min', 'A running timer stops by itself after this'],
  ['relayStarts', 'Not typed by me', 'A message that starts with one of these is not counted. One per line'],
];
const PAUSE = [ // these three stand together, with the one line that says what they do
  ['gapMin', 'Pause, min', 'A pause up to this long counts in full'],
  ['leadMin', 'First message, min', 'What the first message after a longer pause counts'],
  ['eachMin', 'Each message, min', 'Over 0: each message counts this much, and the pause is not used'],
];
const PAGE_RULES = [['last', 'The group before'], ['other', 'Other']];
const list = (v) => (Array.isArray(v) ? v : []);

// "4", "4:00", "4h", "90m", "" -> minutes; null = not understood. The range is the server's rule.
function minutesOf(text) {
  const t = String(text ?? '').trim().toLowerCase(); if (!t) return 0;
  const clock = /^(\d{1,3}):([0-5]\d)$/.exec(t); if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  const one = /^(\d{1,4})\s*([hm]?)$/.exec(t); return one ? Number(one[1]) * (one[2] === 'm' ? 1 : 60) : null;
}
// The line at the pause setting: three made-up messages, counted by the rules of src/time-calc.mjs.
const near = (n) => (n > 2 ? Math.min(8, n - 2) : n), at10 = (min) => `${10 + Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;
export function gapLine({ gapMin, leadMin, eachMin }) {
  if (eachMin > 0) return `Each message counts up to ${eachMin} min. Messages at 10:00 and 10:08 = ${eachMin + Math.min(eachMin, 8)} min; the next at ${at10(Math.max(30, 8 + eachMin))} adds ${eachMin} min.`;
  const second = near(gapMin), third = second + Math.max(gapMin, leadMin) + 12;
  return `A pause up to ${gapMin} min counts. Messages at 10:00 and ${at10(second)} = ${leadMin + second} min; the next at ${at10(third)} starts a new stretch with ${leadMin} min.`;
}
const dayDate = (day) => { const [y, m, d] = String(day).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const weekday = (day) => DAYS[dayDate(day).getUTCDay()];
const dayWord = (day) => { const d = dayDate(day); return `${weekday(day)} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };

export function mountMyTime({ document, root, tab, count = null, bar, api, there = async () => false, watching = () => true, chosen = () => true, win = null,
  schedule = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); }, where = () => ({ view: 'board', ticket: null }), openTicket = () => {}, now = () => Date.now() }) {
  let on = false, visible = false, turn = 0, reads = 0, changes = 0, view = null, day = null, ui = null; // day = the past day that is shown, null = today
  let bars = [], lastInput = null, stops = [], stopView = null, queue = Promise.resolve(), moving = false, adding = false, timing = false;
  const opened = new Set(), closed = new Map(), notes = new Map(); // notes: row id -> why its last change was refused

  const el = (tag, cls, text, id) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null) n.textContent = text; if (id) n.dataset.testid = id; return n; };
  const button = (cls, text, id, fn) => { const b = el('button', cls, text, id); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const write = (n, text) => { if (n.textContent !== text) n.textContent = text; };
  const tip = (n, text) => { if (n.title !== text) n.title = text; };
  const option = (value, text) => { const o = el('option', '', text); o.value = value; return o; };

  // A list whose nodes stay: make(item) -> { node, set(item) }. Nodes move only when the keys change, and the focus stays where it was.
  const kept = new WeakMap();
  function keep(box, items, keyOf, make) {
    const had = kept.get(box) ?? new Map(), next = new Map();
    for (const it of items) { let k = keyOf(it); while (next.has(k)) k += '\0'; const one = had.get(k) ?? make(it); one.set(it); next.set(k, one); }
    kept.set(box, next); if (had.size === next.size && [...had.keys()].every((k, i) => k === [...next.keys()][i])) return;
    const focus = document.activeElement; moving = true; box.replaceChildren(...[...next.values()].map((o) => o.node)); moving = false;
    if (focus && focus !== document.activeElement && box.contains(focus)) focus.focus();
  }
  // A field that saves on Enter and on blur, and only when it changed. Esc puts the old value back.
  function field(node, save, { lines = false, esc = null } = {}) {
    let base; const put = (v, force = false) => { if (force || base === undefined || node.value === base) { if (node.value !== v) node.value = v; } base = v; };
    const go = async () => { if (moving || base === undefined || node.value === base) return; const was = base, v = node.value; base = v; if (!(await save(v))) { if (base === v) base = was; if (node.value === v) node.value = base; } };
    node.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !lines) { ev.preventDefault?.(); return go(); } if (ev.key === 'Escape') { node.value = base ?? ''; esc?.(); } });
    node.addEventListener('blur', go); return { node, put };
  }

  /* ---- time words, in the zone of the answer ---- */
  let zoned = null;
  const parts = (ms) => { const z = view?.zone; if (zoned?.z !== z) { const o = { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }; let f; try { f = new Intl.DateTimeFormat('en-GB', { ...o, timeZone: z || 'UTC' }); } catch { f = new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }); } zoned = { z, f }; } return Object.fromEntries(zoned.f.formatToParts(new Date(ms)).map((p) => [p.type, p.value])); };
  const clock = (ms) => { const p = parts(ms); return `${p.hour}:${p.minute}`; };
  const since = (ms) => { const p = parts(ms), t = parts(view.now); return p.day === t.day && p.month === t.month && p.year === t.year ? clock(ms) : `${Number(p.day)} ${MONTHS[Number(p.month) - 1]}`; };

  /* ---- reading and changing ---- */
  const isToday = () => !view || view.day === view.today;
  function take(v) { view = v; if (isToday()) { bars = list(v.bars); paintBar(v.totalMs); } draw(); }
  async function load(path = day ? `${API}?day=${day}` : API) {
    const mine = ++reads, who = turn;
    try { const v = await api('GET', path); if (mine !== reads || who !== turn) return; notes.delete('top'); take(v); }
    catch (e) { if (mine === reads && who === turn) { notes.set('top', `Not updated: ${e?.message ?? 'no answer'}`); draw(); } }
  }
  // One change after the other, each made from the newest answer. make() -> [path, body], or null when there is nothing left to do. -> true when taken
  function change(id, make) {
    const who = turn, run = async () => {
      if (who !== turn) return false; const ask = make(); notes.delete(id); if (!ask) { draw(); return false; }
      try { const v = await api('POST', `${API}/${ask[0]}`, ask[1]); if (who !== turn) return false; reads += 1; changes += 1; take(v); if (day && v.day !== day) await load(); return true; }
      catch (e) { if (who !== turn) return false; if (e?.code === 'stale_rev') { await load(); notes.set(id, 'changed elsewhere, read again'); } else notes.set(id, e?.message ?? 'no answer'); draw(); return false; }
    };
    const done = queue.then(run); queue = done.catch(() => {}); return done;
  }
  const refuse = (id, text) => { notes.set(id, text); draw(); return false; };
  // Made from the set-up of now, never from the shown rows: a past day has the names and limits of that day.
  const plain = () => view.setup.groups.map(({ id, name, limitMin, members }) => ({ id, name, limitMin, members: list(members).map((m) => ({ kind: m.kind, name: m.name })) }));
  const groups = (id, edit) => change(id, () => { const next = edit(plain()); return next && ['groups', { rev: view.rev, groups: next }]; });
  const edit = (id, patch) => groups(id, (all) => { const g = all.find((x) => x.id === id); return g ? all.map((x) => (x === g ? { ...g, ...patch(g) } : x)) : null; });
  const setting = (key, value) => change('settings', () => ['groups', { rev: view.rev, groups: plain(), settings: { ...view.setup.settings, [key]: value } }]);
  const timer = async (id, body) => { if (timing) return false; timing = true; try { return await change(id, () => ['timer', body]); } finally { timing = false; } };
  async function addGroup(name, members = []) {
    const had = new Set(view.groups.map((g) => g.id)); const ok = await groups(adding ? 'new' : 'other', (all) => [...all, { name, limitMin: 0, members }]);
    if (ok) { adding = false; const g = view.groups.find((x) => !had.has(x.id)); if (g) opened.add(g.id); draw(); if (g) kept.get(ui.rows).get(g.id)?.limit.focus(); } return ok;
  }

  /* ---- a row ---- */
  function alerts(box, id) { let n = null; return () => { const t = notes.get(id); if (!t) { n?.remove(); n = null; return; } if (!n) { n = el('div', 'mt-alert', null, 'mt-alert'); n.setAttribute('role', 'alert'); box.append(n); } write(n, t); }; }
  const cell = (cls, id, fn) => { const n = el('span', cls, null, id); if (fn) n.addEventListener('click', fn); return n; };
  function shell(id) { // what a group and Other share: the row, its opening, its parts
    const node = el('div', 'mt-row', null, 'mt-row'); node.dataset.group = id; node.tabIndex = 0; node.setAttribute('role', 'group');
    const line = el('div', 'mt-line'), why = el('div', 'mt-why'), detail = el('div', 'mt-detail'), box = el('div', 'mt-parts'); detail.hidden = true; detail.append(box); node.append(line, why, detail);
    const flip = () => { if (!opened.delete(id)) opened.add(id); draw(); };
    const openBtn = button('mt-open', null, 'mt-open', flip); openBtn.setAttribute('aria-label', 'Details');
    node.addEventListener('keydown', (ev) => {
      if (ev.target !== node) return; if (ev.key === 'Enter') { ev.preventDefault?.(); return flip(); }
      const step = { ArrowDown: 1, ArrowUp: -1 }[ev.key]; if (!step) return; const all = [...kept.get(ui.rows).values()].map((r) => r.node), to = all[all.indexOf(node) + step]; if (to) { ev.preventDefault?.(); to.focus(); }
    });
    const name = cell('mt-name', 'mt-name', flip), used = cell('mt-num mt-used', 'mt-used', flip), left = cell('mt-num mt-left', 'mt-left', flip), note = alerts(why, id);
    const put = (g, title) => { write(name, title); tip(name, title); node.setAttribute('aria-label', title); write(used, hm(g.usedMs)); const open = opened.has(id); detail.hidden = !open; openBtn.setAttribute('aria-expanded', String(open)); if (open) drawParts(box, list(g.parts), id); else keep(box, []); note(); };
    return { node, line, detail, flip, openBtn, name, used, left, put };
  }
  function drawParts(box, all, id) {
    keep(box, all.length ? all : [null], (p) => (p ? `${p.kind} ${p.name ?? ''}` : ''), (p) => {
      if (!p) return { node: el('div', 'mt-none', 'No time'), set() {} };
      const node = el('div', 'mt-part', null, 'mt-part'); node.dataset.kind = p.kind; const from = SRC[p.kind] ?? 'msg', mark = el('span', 'mt-dim mt-src', from, 'mt-src'); node.dataset.src = mark.dataset.src = from; const byHand = p.kind === 'timer' || p.kind === 'added', words = byHand ? p.kind : p.name ?? '-';
      const name = p.kind === 'ticket' || p.kind === 'ourpage' ? button('link mt-partname', words, null, () => openTicket(words)) : el('span', 'mt-partname', words); name.title = words;
      const ms = el('span', 'mt-num'), n = el('span', 'mt-dim mt-n'), when = el('span', 'mt-dim'); node.append(mark, ' ', el('span', 'mt-dim', KIND[p.kind] ?? p.kind), ' ', name, ' ', ms, ' ', n, ' ', when);
      const pick = id === 'other' && p.kind === 'repo' && p.name !== '(no repo)' ? putIn(p.name) : null; if (pick) node.append(pick.node);
      return { node, set(q) { write(ms, q.ms < 0 ? `-${hm(-q.ms)}` : hm(q.ms)); const word = COUNTED[q.kind] ?? ['message', 'messages']; write(n, byHand || !q.n ? '' : `${q.n} ${word[q.n === 1 ? 0 : 1]}`); write(when, q.first && q.last ? `${clock(q.first)} to ${clock(q.last)}` : ''); pick?.set(); } };
    });
  }
  function putIn(repo) { // a repo of Other goes into a group; with no group yet, into a new one of its name
    const node = el('select', 'mt-put', null, 'mt-put'); node.setAttribute('aria-label', `Put ${repo} in a group`); let drawn = null; const member = { kind: 'repo', name: repo };
    node.addEventListener('change', async () => { const to = node.value; if (!to) return; const ok = to === 'new' ? await addGroup(repo, [member]) : await groups('other', (all) => all.map((g) => (g.id === to ? { ...g, members: [...g.members, member] } : g))); if (!ok) node.value = ''; });
    return { node, set() { node.hidden = !isToday(); const all = view.setup.groups.length ? view.setup.groups.map((g) => [g.id, g.name]) : [['new', 'New group']], sign = JSON.stringify(all); if (sign === drawn) return; drawn = sign; node.replaceChildren(option('', 'Put in a group'), ...all.map(([v, t]) => option(v, t))); node.value = ''; } };
  }
  function groupRow({ id }) {
    const s = shell(id); let g = null;
    const input = el('input', 'mt-limit mt-num', null, 'mt-limit'); input.setAttribute('aria-label', 'Limit'); input.setAttribute('placeholder', '-'); input.setAttribute('autocomplete', 'off'); input.title = 'Hours a day, e.g. 4 or 1:30. Empty: no limit';
    const limit = field(input, async (text) => { const min = minutesOf(text); if (min === null) return refuse(id, 'write hours, e.g. 4 or 1:30'); if (min === g.limitMin) { notes.delete(id); draw(); return false; } return edit(id, () => ({ limitMin: min })); });
    const limitText = cell('mt-num', 'mt-limit-text', s.flip), track = cell('mt-track', null, s.flip), fill = el('span', 'mt-fill', null, 'mt-fill'), state = cell('mt-state', 'mt-state', s.flip); track.append(fill);
    const start = button('mt-start', null, 'mt-start', () => timer(id, g.running ? { do: 'stop' } : { do: 'start', group: id }));
    const add = button('mt-add', '+ min', 'mt-add', () => { if (box) shut(); else openBox(); }); add.title = 'Add minutes by hand. With a minus: take away'; let box = null;
    const shut = () => { box?.remove(); box = null; add.setAttribute('aria-expanded', 'false'); };
    function openBox() {
      box = el('input', 'mt-add-min mt-num', null, 'mt-add-min'); box.value = ''; box.setAttribute('inputmode', 'numeric'); box.setAttribute('aria-label', 'Minutes'); box.setAttribute('placeholder', 'min'); const mine = box;
      mine.addEventListener('keydown', async (ev) => { if (ev.key === 'Escape') { shut(); add.focus(); } if (ev.key !== 'Enter') return; ev.preventDefault?.(); const t = String(mine.value).trim(); if (!/^[+-]?\d+$/.test(t)) return refuse(id, 'write minutes, e.g. 15'); if (await timer(id, { do: 'add', group: id, min: Number(t) })) { if (box === mine) shut(); add.focus(); } });
      hand.append(mine); add.setAttribute('aria-expanded', 'true'); mine.focus();
    }
    const hand = el('span', 'mt-hand'); hand.append(start, add); shut();
    s.line.append(s.name, s.used, input, limitText, s.left, track, state, hand, s.openBtn); const ed = editor(id); s.detail.append(ed.node);
    return { node: s.node, limit: input, set(next) {
      g = next; const has = g.limitMin > 0; s.put(g, g.name); const today = isToday(), limitHm = has ? hm(g.limitMin * MIN) : ''; input.hidden = !today; limitText.hidden = today; if (today) limit.put(limitHm); else write(limitText, limitHm || '-'); write(s.left, has ? hm(g.leftMs) : '-');
      tip(s.left, has && g.usedMs > g.limitMin * MIN ? `${hm(g.usedMs - g.limitMin * MIN)} over` : ''); fill.style.width = `${has ? Math.min(100, Math.round(g.usedMs / (g.limitMin * MIN) * 100)) : 0}%`; fill.dataset.state = state.dataset.state = g.state; write(state, STATE_WORD[g.state] ?? g.state);
      hand.hidden = !today; write(start, g.running ? `Stop ${hm(view.now - g.running)}` : 'Start'); start.dataset.on = String(Boolean(g.running)); if (opened.has(id)) ed.set(g);
    } };
  }
  function editor(id) {
    const node = el('div', 'mt-edit'), chips = el('div', 'mt-members', null, 'mt-members'), line = el('div', 'mt-pair'), last = el('div', 'mt-pair'); let g = null;
    const kind = el('select', 'mt-member-kind', null, 'mt-member-kind'); kind.setAttribute('aria-label', 'Kind'); kind.append(...MEMBER.map(([v, t]) => option(v, t))); kind.value = 'repo';
    const name = el('input', 'mt-member-name', null, 'mt-member-name'); name.value = ''; name.setAttribute('aria-label', 'Add a part'); name.setAttribute('placeholder', 'Add'); name.setAttribute('autocomplete', 'off');
    const known = el('datalist'); known.id = `mtKnown-${id}`; name.setAttribute('list', known.id); let drawn = null;
    const offer = () => { const key = MEMBER.find(([k]) => k === kind.value)?.[2], all = list(view.names?.[key]), sign = JSON.stringify(all); if (sign !== drawn) { drawn = sign; known.replaceChildren(...all.map((n) => option(n))); } };
    kind.addEventListener('change', offer);
    name.addEventListener('keydown', async (ev) => { if (ev.key !== 'Enter') return; ev.preventDefault?.(); const typed = String(name.value).trim(), k = kind.value; if (!typed) return; const m = { kind: k, name: k === 'ticket' ? typed.toUpperCase() : typed }; if (await edit(id, (x) => ({ members: [...x.members, m] }))) name.value = ''; });
    const nameIn = el('input', 'mt-rename', null, 'mt-rename'); nameIn.setAttribute('aria-label', 'Name of the group'); const rename = field(nameIn, (v) => edit(id, () => ({ name: v })));
    const drop = button('mt-delete-group', 'Delete group', 'mt-delete-group', () => { if (win?.confirm?.(`Delete the group ${g.name}?`) !== true) return undefined; return groups(id, (all) => all.filter((x) => x.id !== id)); });
    line.append(kind, name, known); last.append(nameIn, drop); node.append(chips, line, last);
    return { node, set(next) { g = next; line.hidden = last.hidden = !isToday(); if (isToday()) rename.put(g.name); offer(); keep(chips, list(g.members), (m) => `${m.kind} ${m.name}`, (m) => {
      const chip = el('span', 'mt-member', null, 'mt-member'); chip.dataset.kind = m.kind; chip.title = MEMBER.find(([k]) => k === m.kind)?.[1] ?? m.kind;
      const x = button('mt-member-x', null, 'mt-member-x', async () => { if (await edit(id, (q) => ({ members: q.members.filter((y) => !(y.kind === m.kind && y.name === m.name)) }))) name.focus(); }); x.setAttribute('aria-label', `Take ${m.name} out`); chip.append(el('span', 'mt-chipname', m.name), x); return { node: chip, set() { x.hidden = !isToday(); } };
    }); } };
  }
  function otherRow() {
    const s = shell('other'); write(s.left, '-'); s.line.append(s.name, s.used, el('span', 'mt-num mt-nolimit', '-'), s.left, el('span'), el('span'), el('span'), s.openBtn);
    return { node: s.node, set(o) { s.put(o, 'Other'); } };
  }
  function newRow() {
    const node = el('div', 'mt-row', null, 'mt-row'); node.dataset.group = 'new'; const line = el('div', 'mt-line'), why = el('div', 'mt-why'), name = el('input', 'mt-rename', null, 'mt-rename'), note = alerts(why, 'new');
    name.value = ''; name.setAttribute('aria-label', 'Name of the new group'); name.setAttribute('placeholder', 'Name'); name.setAttribute('autocomplete', 'off'); const close = () => { adding = false; notes.delete('new'); draw(); };
    let sent = false; const go = async () => { const t = String(name.value).trim(); if (moving || sent || !adding) return undefined; if (!t) return close(); sent = true; try { return await addGroup(t); } finally { sent = false; } };
    name.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault?.(); return go(); } if (ev.key === 'Escape') close(); return undefined; }); name.addEventListener('blur', go);
    line.append(name); node.append(line, why); return { node, focus: () => name.focus(), set() { note(); } };
  }
  const emptyRow = () => ({ node: el('div', 'mt-empty', 'No groups yet', 'mt-empty'), set() {} });

  /* ---- the frame, made once ---- */
  function frame() {
    if (ui) return; const top = el('div', 'mt-top', null, 'mt-top'), info = el('div', 'mt-info'), acts = el('div', 'mt-acts'), body = el('div', 'mt-body'), head = el('div', 'mt-line mt-head'), rows = el('div', 'mt-rows'), table = el('div', 'mt-table');
    const total = el('span', 'mt-total', null, 'mt-total'), planned = el('span', 'mt-dim', null, 'mt-planned'), when = el('span', 'mt-day', null, 'mt-day'), back = button('link mt-today', 'Today', 'mt-today', () => pick(view?.today)), machines = el('span', 'mt-machines'), focus = el('span', 'mt-machines'), unnamed = el('span', 'mt-machines'), notseen = el('span', 'mt-dim', null, 'mt-notseen'), from = el('span', 'mt-dim', null, 'mt-since'), err = el('span', 'mt-alert', null, 'mt-error');
    total.title = 'Counted time of the day'; planned.title = 'The limits together'; err.setAttribute('role', 'alert'); info.append(total, planned, when, back, machines, focus, unnamed, notseen, from, err);
    const week = el('div', 'mt-week', null, 'mt-week'), settings = settingsBox(); week.hidden = true; settings.node.hidden = true; head.append(...[['Group', ''], ['Used', 'mt-num'], ['Limit', 'mt-num'], ['Left', 'mt-num'], ['', ''], ['State', ''], ['By hand', ''], ['', '']].map(([t, c]) => el('span', c, t)));
    const fold = (text, id, box, first) => { const b = button('', text, id, () => { box.hidden = !box.hidden; b.setAttribute('aria-expanded', String(!box.hidden)); draw(); if (!box.hidden) first()?.focus(); }); b.setAttribute('aria-expanded', 'false'); return b; };
    acts.append(fold('7 days', 'mt-week-btn', week, () => [...(kept.get(week)?.values() ?? [])].at(-1)?.node), button('', '+ Group', 'mt-new-group', () => { adding = true; draw(); kept.get(rows).get('new').focus(); }), fold('Settings', 'mt-settings-btn', settings.node, () => settings.first));
    top.append(info, acts); table.append(head, rows); body.append(table, week, settings.node); ui = { top, total, planned, when, back, machines, focus, unnamed, notseen, from, err, body, rows, week, settings }; for (const b of acts.children) b.disabled = true; ui.acts = acts; root.replaceChildren(top, body);
  }
  function settingsBox() {
    const node = el('div', 'mt-settings', null, 'mt-settings'), grid = el('div', 'mt-fields'), pause = el('div', 'mt-fields'), line = el('p', 'mt-gap-line', null, 'mt-gap-line'), at = {}, why = el('div', 'mt-why'), note = alerts(why, 'settings'), put = []; let first = null;
    const say = () => { const s = { ...view.settings }; for (const [key] of PAUSE) { const t = String(at[key].value).trim(); if (/^\d{1,3}$/.test(t)) s[key] = Number(t); } write(line, gapLine(s)); };
    for (const [key, label, title] of [...SETTINGS, ...PAUSE]) {
      const l = el('label', 'mt-field'), many = key === 'relayStarts', n = el(key === 'pageRule' ? 'select' : many ? 'textarea' : 'input', many ? 'mt-starts' : ''); n.dataset.key = key; n.setAttribute('name', key); l.title = title; l.append(el('span', '', label), n); (PAUSE.some(([k]) => k === key) ? pause : grid).append(l); at[key] = n; first ??= n;
      if (key === 'pageRule') { n.append(...PAGE_RULES.map(([v, t]) => option(v, t))); let was = null; n.addEventListener('change', async () => { if (!(await setting(key, n.value))) n.value = was; }); put.push((s) => { if (was !== s[key]) { was = s[key]; n.value = was; } }); continue; }
      n.setAttribute('autocomplete', 'off'); if (many) n.setAttribute('rows', '2');
      const read = { stagePcts: (v) => v.split(/[\s,]+/).filter(Boolean).map((x) => (/^\d+$/.test(x) ? Number(x) : x)), zone: (v) => v.trim() || null, dayStart: (v) => { const t = /^(\d{1,2})(?::(\d\d))?$/.exec(v.trim()); return t ? `${t[1].padStart(2, '0')}:${t[2] ?? '00'}` : v.trim(); }, relayStarts: (v) => v.split('\n').map((x) => x.trim()).filter(Boolean) }[key] ?? ((v) => (/^\d+$/.test(v.trim()) ? Number(v) : v)); // a word that is no number goes as it is: the desk says what it wants
      const show = { stagePcts: (v) => list(v).join(', '), relayStarts: (v) => list(v).join('\n') }[key] ?? ((v) => String(v ?? '')), f = field(n, (v) => setting(key, read(v)), { lines: many });
      put.push((s) => { f.put(show(s[key])); if (key === 'zone') n.setAttribute('placeholder', view.zone ?? 'UTC'); });
    }
    for (const [key] of PAUSE) at[key].addEventListener('input', say);
    const wipe = button('mt-delete', 'Delete my time data', 'mt-delete', async () => { if (win?.confirm?.('Delete all counted time? Groups and limits stay.') !== true) return; if (await change('settings', () => ['delete', { sure: 'delete' }])) { opened.clear(); day = null; } });
    node.append(grid, pause, line, why, wipe); return { node, first, set(s) { for (const f of put) f(s); say(); note(); } };
  }
  const pick = (d) => { if (!d) return undefined; day = d === view?.today ? null : d; return load(`${API}?day=${d}`); };

  // A past day is only read: what changes the set-up goes away, and an open Settings closes.
  function readOnly(past) {
    const [, add, set] = ui.acts.children; add.hidden = set.hidden = past; if (!past) return;
    adding = false; ui.settings.node.hidden = true; set.setAttribute('aria-expanded', 'false');
  }

  /* ---- drawing ---- */
  function draw() {
    if (!visible || !on) return; frame(); const bad = notes.get('top'); ui.err.hidden = !bad; write(ui.err, bad ?? ''); ui.back.hidden = isToday(); ui.body.hidden = !view; if (!view) return;
    const v = view, n = v.notSeen ?? {}; for (const b of ui.acts.children) b.disabled = false; readOnly(!isToday()); write(ui.total, hm(v.totalMs)); write(ui.planned, `${hm((v.planned?.min ?? 0) * MIN)} of 24:00 planned`); write(ui.when, dayWord(v.day));
    keep(ui.machines, list(n.machines).filter((m) => m.fault || m.stale || m.at === null), (m) => m.name, () => { const node = el('span', 'mt-machine', null, 'mt-machine'); return { node, set(m) { write(node, `${m.name}: ${m.fault ? 'file not taken' : m.at === null ? 'no data yet' : `no data since ${clock(m.at)}`}`); tip(node, m.fault ? `${node.textContent} (${m.fault})` : node.textContent); } }; });
    keep(ui.focus, list(n.focus).filter((m) => m.why), (m) => m.name, (m) => { const node = el('span', 'mt-machine', null, 'mt-focus'); node.dataset.machine = m.name; return { node, set(q) {
      const silent = Object.hasOwn(SILENT, q.why) ? SILENT[q.why] : null; write(node, `${q.name} focus: ${!silent ? 'file not taken' : q.since ? `no data since ${clock(q.since)}` : 'no data yet'}`);
      tip(node, silent ?? `file not taken (${q.why})${q.why === 'clock' ? ': the clock of that machine is off' : ''}`); } }; });
    const loose = new Set(list(v.other?.parts).filter((p) => p.kind === 'focus' && p.name && p.name !== NO_RULE).map((p) => p.name));
    keep(ui.unnamed, [...loose], (name) => name, (name) => { const node = el('span', 'mt-machine', `focus: no group named ${name}`, 'mt-focus-name'); tip(node, node.textContent); return { node, set() {} }; });
    write(ui.notseen, `${(n.relay ?? 0) + (n.unclear ?? 0) + (n.skipped ?? 0)} not counted`);
    tip(ui.notseen, [`relay ${n.relay ?? 0}`, `unclear ${n.unclear ?? 0}${n.unclearUntil ? ` until ${clock(n.unclearUntil)}` : ''}`, `skipped ${n.skipped ?? 0}`, `behind ${Math.ceil((n.behindBytes ?? 0) / 1048576)} MB`, n.focus ? 'calls: by hand' : 'question pages, calls, other machines: by hand', ...(n.relayLog === false ? ['tmux sessions: not counted'] : [])].join('\n'));
    ui.from.hidden = !v.since; if (v.since) { write(ui.from, `since ${since(v.since)}`); tip(ui.from, 'Nothing before this is counted'); }
    const other = v.other ?? { usedMs: 0, parts: [] }, rows = [...(v.groups.length || adding ? [] : [{ id: 'empty' }]), ...v.groups, ...(adding ? [{ id: 'new' }] : []), ...(other.usedMs > 0 || !v.groups.length ? [{ ...other, id: 'other' }] : [])];
    keep(ui.rows, rows, (g) => g.id, (g) => ({ empty: emptyRow, new: newRow, other: otherRow }[g.id] ?? groupRow)(g));
    if (!ui.week.hidden) keep(ui.week, list(v.week), (d) => d.day, (d) => {
      const node = button('mt-week-day', null, 'mt-week-day', () => pick(d.day)), text = el('span', 'mt-num'), line = el('span', 'mt-weekbar'), fill = el('span', 'mt-weekfill'); line.append(fill); node.dataset.day = d.day; node.append(el('span', '', weekday(d.day)), ' ', text, line);
      return { node, set(x) { write(text, `${hm(x.usedMs)}/${hm(x.plannedMin * MIN)}`); fill.style.width = `${x.plannedMin ? Math.min(100, Math.round(x.usedMs / (x.plannedMin * MIN) * 100)) : x.usedMs ? 100 : 0}%`; fill.dataset.over = String(x.plannedMin > 0 && x.usedMs > x.plannedMin * MIN); node.setAttribute('aria-pressed', String(x.day === view.day)); tip(node, [dayWord(x.day), ...list(x.groups).map((g) => `${g.name} ${hm(g.usedMs)}${g.limitMin ? `/${hm(g.limitMin * MIN)}` : ''}`)].join('\n')); } }; });
    if (!ui.settings.node.hidden) ui.settings.set(v.settings);
  }
  const saidAs = (b) => `${b.stage} of ${b.limitMin}`; // the same stage for another limit is another warning
  function paintBar(usedMs) {
    if (count && usedMs !== undefined) write(count, hm(usedMs));
    for (const [g, said] of closed) if (!bars.some((b) => b.group === g && saidAs(b) === said)) closed.delete(g); // the desk keeps it closed by itself now; the same stage of another day shows again
    const open = on ? bars.filter((b) => closed.get(b.group) !== saidAs(b)) : [];
    keep(bar, open, (b) => `${b.group} ${saidAs(b)}`, (b) => {
      const node = el('span', 'mt-bar-item', null, 'mt-bar-item'), text = el('span', 'mt-num'), word = el('span', 'mt-state'), go = button('mt-bar-go', null, null, () => tab.click()), name = el('span', 'mt-bar-name');
      const x = button('mt-bar-close', null, 'mt-bar-close', async () => { const said = saidAs(b); closed.set(b.group, said); paintBar(); try { await api('POST', `${API}/dismiss`, { group: b.group, stage: b.stage }); } catch { if (closed.get(b.group) === said) closed.delete(b.group); } }); x.setAttribute('aria-label', `Close ${b.name}`);
      go.append(name, '  ', text, '  ', word); node.append(go, x); return { node, set(q) { const over = q.usedMs >= q.limitMin * MIN; write(name, q.name); write(text, `${hm(q.usedMs)} of ${hm(q.limitMin * MIN)}`); word.dataset.state = over ? 'over' : 'near'; write(word, over ? STATE_WORD.over : STATE_WORD.near); } };
    });
    bar.hidden = open.length === 0;
  }

  /* ---- on and off ---- */
  async function readBar() {
    const who = turn, mine = changes; try { const got = await api('GET', `${API}/bar`); if (who !== turn || mine !== changes) return; bars = list(got.bars); paintBar(got.usedMs); }
    catch (e) { if (who === turn && (e?.status === 403 || e?.status === 404)) off(); } // not for this person any more; any other fault leaves the last bar
  }
  // Only a person looks: not a browser that a program drives, and not one where nobody was ever chosen.
  async function beat() { if (!on || !watching() || win?.navigator?.webdriver === true || !chosen() || lastInput === null || now() - lastInput >= IDLE_MS) return; try { await api('POST', `${API}/beat`, where()); } catch { /* the next one tells */ } }
  const heard = () => { lastInput = now(); };
  const poll = () => { if (!stopView) stopView = schedule(() => load(), VIEW_MS); };
  function off() {
    turn += 1; reads += 1; on = false; for (const s of stops) s(); stopView?.(); stops = []; stopView = null; view = null; day = null; bars = []; lastInput = null; adding = timing = false; opened.clear(); closed.clear(); notes.clear();
    if (tab) tab.hidden = true; if (count) count.textContent = ''; paintBar(); ui = null; root.replaceChildren();
  }
  function begin() {
    on = true; tab.hidden = false; for (const t of INPUT) win?.addEventListener(t, heard, { passive: true });
    stops = [schedule(readBar, BAR_MS), schedule(beat, BEAT_MS), () => { for (const t of INPUT) win?.removeEventListener(t, heard); }];
  }
  return {
    // At the start and when another person is chosen: hide first, then ask.
    async prime() { off(); const who = turn; let yes = false; try { yes = (await there()) === true; } catch { /* hidden */ } if (who !== turn || !yes) return; begin(); if (visible) { poll(); draw(); } await Promise.all([readBar(), visible ? load() : null]); },
    async show() { visible = true; if (!on) return; draw(); poll(); await load(); },
    hide() { visible = false; stopView?.(); stopView = null; },
  };
}
