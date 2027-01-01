// The runs list of the CI tab (T-0329), laid out as GitHub Actions has it: workflows on the left, the count and the menus on
// top, one row for each run. Local and GitHub runs share every cell; the Source column and the Source buttons tell them apart.
// Owner 2026-12-29: "there need to be dedicated column and a filter for local CI and for GitHub CI". All text goes in as text.
import { SOURCE_WORD, eventWords, fmtAge, fmtWhen, githubLine, iconOf, originOf, runLine2, sha7, stateClass, stateLabel, titleOf } from './ci-log.js';
import { ID_RE } from './tabs.js';

// T-0425: where the local runs and their logs are: the name of this machine in the board answer, else plain words.
export const onHere = () => { const m = globalThis.DeskSite?.machine; return `on ${m?.label && m.id !== 'local' ? m.label : 'this machine'}`; };
const LIST_MS = 10000; const STEP = 200; const MAX = 500; // of each source; the server takes no more than 500
const KEEP = 'desk-ci-filter';
const SOURCES = [['', 'All'], ['local', SOURCE_WORD.local], ['github', SOURCE_WORD.github]];
const STATES = [['noskip', 'All but skipped'], ['', 'All'], ['running', 'Running'], ['queued', 'Queued'], ['failed', 'Failed'],
  ['passed', 'Passed'], ['cancelled', 'Cancelled'], ['skipped', 'Skipped'], ['unknown', 'Unknown']];
const PICKS = [['repo', 'Repo', 'repos'], ['event', 'Event', 'events'], ['state', 'Status', null], ['branch', 'Branch', 'branches'], ['actor', 'Actor', 'actors']];
const COLS = [['Status', 'cicstate'], ['Run', 'cicrun'], ['Source', 'cicsrc'], ['Branch', 'cicbranch'], ['Started', 'cicwhen']];
const FRESH = Object.freeze({ source: '', workflow: '', repo: '', event: '', state: 'noskip', branch: '', actor: '' });
const KEYS = Object.keys(FRESH);

// The choice this browser kept; anything that is not a short text of a known key is left out.
function kept(storage) {
  let had = null; try { had = JSON.parse(storage?.getItem(KEEP) ?? 'null'); } catch { /* blocked, or not ours */ }
  const f = { ...FRESH };
  for (const k of KEYS) if (typeof had?.[k] === 'string' && had[k].length <= 200) f[k] = had[k];
  if (!SOURCES.some(([v]) => v === f.source)) f.source = '';
  if (!STATES.some(([v]) => v === f.state)) f.state = FRESH.state;
  return f;
}

// h: makeH; getJson(path) -> { status, body, same }; open(run): a row was chosen; dur(x, ticks): a duration that follows the clock.
export function createList({ h, doc, getJson, now, schedule, storage = null, clock = null, open, dur, failText }) {
  const S = { filter: kept(storage), q: '', limit: STEP, list: null, seq: 0, on: false };
  let ticks = []; let ages = []; let stopTimer = null; let every = LIST_MS;
  const isFresh = () => !S.q && KEYS.every((k) => S.filter[k] === FRESH[k]);

  // ---- the line on top ----
  const sum = (extra = '') => h('span', { className: `cisum${extra}` });
  const sumRunning = sum(); const sumQueued = sum(); const sumLoad = h('span', { className: 'cisum ciload', data: { ci: 'load' } });
  const sumAt = sum(' ciat'); const sumGithub = h('span', { className: 'cisum cigithub', data: { ci: 'github' } });
  const summary = h('div', { className: 'cisummary', data: { ci: 'summary' }, attrs: { 'aria-live': 'polite' } }, sumRunning, sumQueued, sumLoad, sumAt, sumGithub);

  // ---- the filters: one change = one question to the server, from the first page ----
  function pick(key, value) {
    if (S.filter[key] === value) return undefined;
    S.filter[key] = value; return changed();
  }
  function changed() {
    S.limit = STEP;
    try { storage?.setItem(KEEP, JSON.stringify(S.filter)); } catch { /* storage may be blocked */ }
    drawFilters(); return load();
  }
  const sourceBtns = SOURCES.map(([v]) => h('button', { className: 'ciseg', data: { source: v }, attrs: { type: 'button' }, on: { click: () => pick('source', v) } }));
  const picker = (key, label, extra = '') => {
    const sel = h('select', { className: 'cipicksel', data: { pick: key }, attrs: { 'aria-label': label } });
    sel.addEventListener('change', () => pick(key, sel.value));
    return { key, sel, el: h('label', { className: `cipick${extra}` }, h('span', { className: 'cilabel', text: label, attrs: { 'aria-hidden': 'true' } }), sel) };
  };
  const picks = PICKS.map(([key, label]) => picker(key, label));
  const phoneFlow = picker('workflow', 'Workflow', ' ciphone');
  const search = h('input', { className: 'cisearch', attrs: { type: 'search', placeholder: 'Search runs', 'aria-label': 'Search runs: title, workflow, branch, sha, ticket', maxlength: '200' },
    on: { input: () => { S.q = search.value.trim(); S.limit = STEP; drawFilters(); return load(); } } });
  const clear = h('button', { className: 'chip ciclear', text: 'Clear', attrs: { type: 'button', 'aria-label': 'Clear all filters' },
    on: { click: () => { S.filter = { ...FRESH }; S.q = ''; search.value = ''; return changed(); } } });
  const count = h('b', { className: 'cicount' });
  const rail = h('nav', { className: 'cirail', attrs: { 'aria-label': 'Workflows' } });
  rail.addEventListener('keydown', (ev) => {
    const all = [...rail.children]; const at = all.indexOf(ev.target?.closest?.('.ciflow'));
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[ev.key];
    if (at < 0 || to === undefined || !all[to]) return;
    ev.preventDefault?.(); all.forEach((b, i) => b.setAttribute('tabindex', i === to ? '0' : '-1')); all[to].focus?.();
  });

  // ---- the rows ----
  const listErr = h('div', { className: 'cierr', attrs: { role: 'status' } }); listErr.hidden = true;
  const tbody = h('tbody');
  const table = h('table', { className: 'citable' }, h('thead', {}, h('tr', {}, ...COLS.map(([c, cls]) => h('th', { className: cls, text: c, attrs: { scope: 'col' } })))), tbody);
  const empty = h('div', { className: 'ciempty' }); empty.hidden = true;
  const more = h('button', { className: 'chip cimore', text: 'Load more', attrs: { type: 'button' }, on: { click: () => { S.limit = Math.min(MAX, S.limit + STEP); return load(); } } });
  const rest = h('span', { className: 'cinote' });
  const foot = h('div', { className: 'cifoot' }, more, rest); foot.hidden = true;
  const head = h('div', { className: 'cilisthead' }, count, h('div', { className: 'cisegs', attrs: { role: 'group', 'aria-label': 'Source' } }, ...sourceBtns),
    phoneFlow.el, ...picks.map((p) => p.el));
  const el = h('section', { className: 'cilist', attrs: { 'aria-label': 'CI runs' } }, h('div', { className: 'citop' }, summary, clear, search), h('div', { className: 'cilistbody' }, rail,
    h('div', { className: 'cilistmain' }, listErr, h('div', { className: 'citablewrap' }, head, table, empty, foot))));

  tbody.addEventListener('keydown', (ev) => { // the arrows walk the rows
    const step = { ArrowDown: 1, ArrowUp: -1 }[ev.key]; const rows = [...tbody.children]; const at = rows.indexOf(ev.target);
    if (!step || at < 0 || !rows[at + step]) return;
    ev.preventDefault?.(); rows[at + step].focus?.();
  });

  const url = () => {
    const q = [];
    for (const k of KEYS) if (S.filter[k]) q.push(`${k}=${encodeURIComponent(S.filter[k])}`);
    if (S.q) q.push(`q=${encodeURIComponent(S.q)}`);
    if (S.limit !== STEP) q.push(`limit=${S.limit}`);
    return '/api/ci/runs' + (q.length ? `?${q.join('&')}` : '');
  };

  // The poll follows the server: timings.listMs of the last answer when a finite number over 0, else LIST_MS. With the
  // page's own clock (T-0335) there is no timer here: each tick asks once while the list shows.
  const listMs = () => { const m = Number(S.list?.timings?.listMs); return Number.isFinite(m) && m > 0 ? m : LIST_MS; };
  const start = (ms) => { stopTimer?.(); every = ms; stopTimer = clock ? clock.subscribe(() => load()) : schedule(() => load(), ms); };

  async function load() {
    const seq = ++S.seq; // the newest question wins
    let r; try { r = await getJson(url()); } catch { r = { status: 0 }; }
    if (seq !== S.seq) return;
    // A 304 keeps the last rows and load, but the list was checked now: "updated" follows the clock.
    if (r.status === 200 && r.body) {
      const drawn = S.drawnFrom === r.body; S.list = r.same ? { ...r.body, at: new Date(now()).toISOString() } : r.body; listErr.hidden = true;
      if (!drawn) { S.drawnFrom = r.body; draw(); } else { drawSummary(); drawAges(); }
    } else { listErr.textContent = failText(r); listErr.hidden = false; } // the last list stays
    if (S.on && !clock && every !== listMs()) start(listMs());
  }

  function drawSummary() {
    const L = S.list ?? {};
    sumRunning.textContent = `Running ${L.running ?? 0}`; sumQueued.textContent = `Queued ${L.queued ?? 0}`;
    const loads = Array.isArray(L.load) ? L.load : []; const limit = L.loadLimit ?? 18;
    sumLoad.textContent = loads.length ? `Load ${loads.map((n) => Number(n).toFixed(2)).join(' / ')} of ${L.threads ?? '?'} threads, limit ${limit}` : '';
    sumLoad.classList.toggle('over', Number(loads[0]) > limit);
    sumAt.textContent = L.at ? `updated ${fmtWhen(L.at, now())}` : ''; sumAt.title = L.at ?? '';
    sumGithub.textContent = githubLine(L.github, now()); sumGithub.title = L.github?.readAt ?? '';
    sumGithub.classList.toggle('late', ['slow', 'paused', 'failed'].includes(L.github?.state));
  }
  const drawAges = () => { for (const a of ages) a.el.textContent = fmtAge(a.iso, now()) || '-'; };

  // A menu is written again only when its entries changed: an open one is not closed by a refresh.
  const drawn = new Map();
  function options(p, entries) {
    const want = S.filter[p.key];
    const list = entries.some(([v]) => v === want) ? entries : [...entries, [want, want]];
    const mark = JSON.stringify(list);
    if (drawn.get(p.sel) !== mark) { drawn.set(p.sel, mark); p.sel.replaceChildren(...list.map(([value, text]) => h('option', { value, text }))); }
    if (p.sel.value !== want) p.sel.value = want;
    p.el.classList.toggle('on', want !== FRESH[p.key]);
  }
  function drawFilters() {
    const f = S.filter; const L = S.list ?? {}; const facets = L.facets ?? {};
    const values = (name) => (facets[name] ?? []).filter((x) => x?.value).map((x) => [String(x.value), String(x.value)]);
    for (const p of picks) { const from = PICKS.find(([k]) => k === p.key)[2]; options(p, from ? [['', 'All'], ...values(from)] : STATES); }
    options(phoneFlow, [['', 'All'], ...values('workflows')]);
    const runs = L.runs ?? []; const n = L.counts ?? { all: runs.length, local: runs.filter((r) => originOf(r) === 'local').length, github: runs.filter((r) => originOf(r) === 'github').length };
    for (const b of sourceBtns) {
      const v = b.dataset.source; b.textContent = `${SOURCES.find(([x]) => x === v)[1]} ${n[v || 'all'] ?? 0}`;
      b.setAttribute('aria-pressed', String(v === f.source));
    }
    const total = n[f.source || 'all'] ?? 0; count.textContent = `${total.toLocaleString('en-US')} workflow run${total === 1 ? '' : 's'}`;
    clear.hidden = isFresh();
    drawRail((facets.workflows ?? []).filter((x) => x?.value));
  }
  function drawRail(flows) {
    const want = S.filter.workflow; const list = want && !flows.some((x) => x.value === want) ? [...flows, { value: want, n: 0 }] : flows;
    const mark = JSON.stringify([want, list]); if (drawn.get(rail) === mark) return; drawn.set(rail, mark);
    const had = rail.contains(doc.activeElement) ? doc.activeElement.dataset.workflow : null;
    const btn = (value, text, n) => h('button', { className: 'ciflow', data: { workflow: value }, title: text, on: { click: () => pick('workflow', value) },
      attrs: { type: 'button', 'aria-current': value === want ? 'true' : null, tabindex: value === want ? '0' : '-1' } },
    h('span', { className: 'ciflowname', text }), n == null ? null : h('span', { className: 'ciflown', text: n }));
    rail.replaceChildren(btn('', 'All workflows', null), ...list.map((x) => btn(String(x.value), String(x.value), x.n ?? 0)));
    if (had != null) [...rail.children].find((b) => b.dataset.workflow === had)?.focus?.({ preventScroll: true });
  }

  function draw() {
    drawSummary(); drawFilters();
    const had = tbody.contains(doc.activeElement) ? doc.activeElement.closest?.('.cirow')?.dataset.run : null;
    ticks = []; ages = [];
    const runs = (S.list?.runs ?? []).filter((r) => ID_RE.test(String(r.id)));
    tbody.replaceChildren(...runs.map(row));
    if (had) [...tbody.children].find((r) => r.dataset.run === had)?.focus?.({ preventScroll: true });
    const days = Number(S.list?.days) > 0 ? Number(S.list.days) : 14;
    empty.textContent = isFresh() ? `No CI run${S.list?.github ? '' : ` ${onHere()}`} in the last ${days} days.` : 'No run matches these filters.';
    empty.hidden = runs.length > 0; table.hidden = runs.length === 0;
    const m = S.list?.more ?? {}; const left = S.filter.source ? m[S.filter.source] ?? 0 : (m.local ?? 0) + (m.github ?? 0);
    foot.hidden = left <= 0; more.hidden = S.limit >= MAX;
    rest.textContent = S.limit >= MAX ? `${left} older run${left === 1 ? '' : 's'}: use the filters to find them` : `${left} more`;
  }
  // The second line, with the commit as code: its whole id is in the title.
  function line2(r) {
    const text = runLine2(r); const sha = sha7(r); const words = eventWords(r);
    const at = sha && words.includes(sha) ? text.lastIndexOf(words) + words.indexOf(sha) : -1;
    return h('span', { className: 'cisub', title: text }, ...(at < 0 ? [text] : [text.slice(0, at), h('code', { text: sha, title: String(r.sha) }), text.slice(at + sha.length)]));
  }
  function row(r) {
    const go = () => open(r); const origin = originOf(r); const branch = r.branch ? String(r.branch) : '';
    const cell = (i, ...kids) => h('td', { className: COLS[i][1], data: { label: COLS[i][0] } }, ...kids);
    const age = h('span', { className: 'ciwhen', text: fmtAge(r.startedAt, now()) || '-', title: r.startedAt ?? '' }); if (r.startedAt) ages.push({ el: age, iso: r.startedAt });
    return h('tr', { className: `cirow ${stateClass(r.state)}`, data: { run: r.id, state: r.state, origin, branchRow: '' }, attrs: { tabindex: '0' },
      on: { click: go, keydown: (ev) => { if (ev.key === 'Enter') { ev.preventDefault?.(); go(); } } } },
    cell(0, h('span', { data: { state: r.state }, title: stateLabel(r.state) }, h('span', { className: iconOf(r.state), attrs: { 'aria-hidden': 'true' } }),
      h('span', { className: 'cisr', text: stateLabel(r.state) }))),
    cell(1, h('span', { className: 'ciname', text: titleOf(r), title: titleOf(r) }), line2(r)),
    cell(2, h('span', { className: 'cisrc', text: SOURCE_WORD[origin], data: { origin } })),
    cell(3, branchChip(h, branch, r.repo), branch ? null : h('span', { className: 'cinone', text: '-' })),
    cell(4, age, dur(r, ticks)));
  }

  return {
    el,
    // The first answer (the tab strip's question) is drawn at once when it is what the filters ask for.
    warm(body) { if (isFresh()) S.list = { ...body, runs: (body.runs ?? []).filter((r) => r.state !== 'skipped') }; },
    show() { S.on = true; if (S.list && !tbody.children.length) draw(); load(); if (!stopTimer) start(listMs()); },
    hide() { S.on = false; stopTimer?.(); stopTimer = null; },
    refresh: load,
    ticking: () => ticks,
  };
}

// A branch name cut in its middle by the page's style: its text stays whole, for a copy, the hover card and a reader.
export function branchChip(h, branch, repo, tab = null) {
  const cut = branch.length > 24 ? branch.length - 12 : branch.length;
  return h('span', { className: 'cibranch', title: branch, data: { branch: branch || null, branchRepo: (branch && repo) || null }, attrs: { tabindex: branch ? tab : null } },
    h('span', { className: 'cibrhead', text: branch.slice(0, cut) }), cut < branch.length ? h('span', { className: 'cibrtail', text: branch.slice(cut) }) : null);
}
