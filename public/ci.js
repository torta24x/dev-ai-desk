// The CI tab (T-0112): QServer CI runs the way GitHub Actions shows them. The runs list (summary, filters, one row per
// run), then a run page: header, stage strip with shard pills, jobs, steps, and per open step its log with error lines
// marked, previous and next error, live tail while the job runs, and downloads. Read-only, GET only (plan sections 4, 5).
// All text goes in with textContent; links are built only from ids and keys that passed the plan's rules.
// Delta 2026-12-24 (T-0240): data-branch marks a branch name, so the page can show what the branch is for (branch-about.js).
import { isErrorLine, splitLines, fmtDuration, fmtWhen, stateLabel, stageSquares, every, makeH } from './ci-log.js';
import { ID_RE, KEY_RE, parseHash, hashFor } from './tabs.js';

const LIST_MS = 10000; const RUN_MS = 5000; const TAIL_MS = 2000; const TICK_MS = 1000;
const MAX_LINES = 5000;
const KINDS = ['replay', 'nightly', 'prepush', 'preflight', 'gate', 'other'];
const FILTERS = [['', 'All'], ['running', 'Running'], ['failed', 'Failed'], ['passed', 'Passed'], ['cancelled', 'Cancelled']];
const ICON = { passed: '✓', failed: '✗', running: '●', queued: '◌', pending: '○', cancelled: '⊘', skipped: '–', warned: '!' };
const LIVE = new Set(['running', 'queued']);

// api(path, { etag }) -> { status, etag, body }: the page's GET (x-desk-user header, if-none-match when etag is given).
// user() -> the name for a download link's ?user= (local listener only; null on the public one, which uses its cookie).
// location: where the address hash lives (the run page writes #ci/<id>[/<job>]); schedule(fn, ms) -> cancel.
// storage is accepted from callers and not used: the CI view keeps no per-viewer state yet.
export function createCi({ document: doc, api, now = () => Date.now(), schedule = every, location = null, user = () => null }) {
  const h = makeH(doc);
  const pill = (state) => h('span', { className: `cipill ${state}`, data: { state } },
    h('span', { className: 'ciicon', text: ICON[state] ?? '?', attrs: { 'aria-hidden': 'true' } }), stateLabel(state));
  const secondsOf = (x) => (LIVE.has(x.state) && x.startedAt ? Math.max(0, (now() - Date.parse(x.startedAt)) / 1000) : x.seconds);
  const took = (x) => { const d = fmtDuration(secondsOf(x)); return d ? (x.approx ? `~${d}` : d) : ''; };
  // A running duration ticks every second from the clock, without a request.
  let ticks = [];
  const dur = (x, className = 'cidur') => {
    const el = h('span', { className, text: took(x) });
    if (LIVE.has(x.state) && x.startedAt) ticks.push({ el, x });
    return el;
  };
  const when = (iso) => h('span', { className: 'ciwhen', text: fmtWhen(iso, now()), title: iso ?? '' });
  const starterText = (s) => {
    if (!s || typeof s !== 'object') return 'not recorded';
    const who = s.agent || (s.session ? `session ${String(s.session).slice(0, 8)}` : '') || s.user || '';
    const parts = [s.via, s.ticket, who].filter(Boolean);
    return parts.length ? parts.join(' · ') : 'not recorded';
  };
  const failText = (r) => r?.body?.message || r?.body?.error || (r?.status ? `The server answered ${r.status}` : 'The server did not answer');

  // Each list and run URL keeps its last ETag and body: a 304 reuses the body (plan D6; removed once T-0043 r2's
  // condget.js does this for every answer).
  const memo = new Map();
  async function getJson(path) {
    const had = memo.get(path);
    const r = await api(path, { etag: had?.etag ?? null });
    if (r?.status === 304 && had) return { status: 200, body: had.body, same: true };
    if (r?.status === 200 && r.etag) memo.set(path, { etag: r.etag, body: r.body });
    return r ?? { status: 0 };
  }

  const S = { shown: false, route: null, filter: { state: '', kind: '', q: '' }, list: null, run: null, job: null, panes: new Map(), auto: new Set(), seq: 0 };
  const timers = { tick: null, list: null, run: null };
  const stop = (k) => { timers[k]?.(); timers[k] = null; };

  // ---- the runs list ----
  const sumRunning = h('span', { className: 'cisum' }); const sumQueued = h('span', { className: 'cisum' });
  const sumLoad = h('span', { className: 'cisum ciload', data: { ci: 'load' } }); const sumAt = h('span', { className: 'cisum ciat' });
  const summary = h('div', { className: 'cisummary', data: { ci: 'summary' }, attrs: { 'aria-live': 'polite' } }, sumRunning, sumQueued, sumLoad, sumAt);
  const chips = h('div', { className: 'cichips', attrs: { role: 'group', 'aria-label': 'Show runs' } },
    ...FILTERS.map(([v, label]) => h('button', { className: 'chip', text: label, data: { filter: v }, attrs: { type: 'button', 'aria-pressed': v === '' ? 'true' : 'false' },
      on: { click: () => { S.filter.state = v; paintChips(); loadList(); } } })));
  const paintChips = () => { for (const b of chips.children) b.setAttribute('aria-pressed', b.dataset.filter === S.filter.state ? 'true' : 'false'); };
  const kindSel = h('select', { className: 'cikindsel', attrs: { 'aria-label': 'Kind of run' }, on: { change: () => { S.filter.kind = kindSel.value; loadList(); } } },
    h('option', { value: '', text: 'All kinds' }), ...KINDS.map((k) => h('option', { value: k, text: k })));
  const search = h('input', { className: 'cisearch', attrs: { type: 'search', placeholder: 'Name, branch, sha, ticket', 'aria-label': 'Search runs: name, branch, sha, ticket' },
    on: { input: () => { S.filter.q = search.value.trim(); loadList(); } } });
  const listErr = h('div', { className: 'cierr', attrs: { role: 'status' } }); listErr.hidden = true;
  const COLS = ['State', 'Name', 'Repo', 'Branch', 'Sha', 'Started by', 'Started', 'Running for / took', 'Stages'];
  const tbody = h('tbody');
  const table = h('table', { className: 'citable' }, h('thead', {}, h('tr', {}, ...COLS.map((c) => h('th', { text: c, attrs: { scope: 'col' } })))), tbody);
  const empty = h('div', { className: 'ciempty' }); empty.hidden = true;
  const listView = h('section', { className: 'cilist', attrs: { 'aria-label': 'CI runs' } },
    summary, h('div', { className: 'citools' }, chips, kindSel, search), listErr, h('div', { className: 'citablewrap' }, table), empty);

  const listUrl = () => {
    const q = []; const f = S.filter;
    if (f.state) q.push(`state=${encodeURIComponent(f.state)}`);
    if (f.kind) q.push(`kind=${encodeURIComponent(f.kind)}`);
    if (f.q) q.push(`q=${encodeURIComponent(f.q)}`);
    return '/api/ci/runs' + (q.length ? `?${q.join('&')}` : '');
  };
  // available(): the tab strip asks once; 200 = this board has the CI tab. The answer warms the list.
  let probe = null;
  // Δ 2026-12-16 (ship): a 200 with { enabled: false } is off too
  const isOn = (r) => r.status === 200 && r.body?.enabled !== false;
  const available = () => (probe ??= getJson('/api/ci/runs').then((r) => { if (isOn(r)) S.list = r.body; return isOn(r); }, () => false));

  // The list poll follows the server: timings.listMs of the last list answer when a finite number over 0, else LIST_MS.
  let listEvery = LIST_MS;
  const listMs = () => { const m = Number(S.list?.timings?.listMs); return Number.isFinite(m) && m > 0 ? m : LIST_MS; };
  const startList = (ms) => { stop('list'); listEvery = ms; timers.list = schedule(() => loadList(), ms); };
  async function loadList() {
    const seq = ++S.seq;
    let r; try { r = await getJson(listUrl()); } catch { r = { status: 0 }; }
    if (seq !== S.seq) return; // a newer filter asked since
    // A 304 keeps the last rows and load, but the list was checked now: "updated" follows the clock.
    if (r.status === 200 && r.body) {
      S.list = r.same ? { ...r.body, at: new Date(now()).toISOString() } : r.body; listErr.hidden = true;
      if (!r.same || !tbody.children.length) drawList(); else drawSummary();
    } else { listErr.textContent = failText(r); listErr.hidden = false; } // the last list stays
    if (timers.list && listEvery !== listMs()) startList(listMs());
  }
  function drawSummary() {
    const L = S.list ?? {};
    sumRunning.textContent = `Running ${L.running ?? 0}`;
    sumQueued.textContent = `Queued ${L.queued ?? 0}`;
    const load = Array.isArray(L.load) ? L.load : [];
    const limit = L.loadLimit ?? 18;
    sumLoad.textContent = load.length ? `Load ${load.map((n) => Number(n).toFixed(2)).join(' / ')} of ${L.threads ?? '?'} threads, limit ${limit}` : '';
    sumLoad.classList.toggle('over', Number(load[0]) > limit);
    sumAt.textContent = L.at ? `updated ${fmtWhen(L.at, now())}` : '';
    sumAt.title = L.at ?? '';
  }
  function drawList() {
    drawSummary();
    ticks = ticks.filter((t) => !tbody.contains(t.el));
    const runs = (S.list?.runs ?? []).filter((r) => ID_RE.test(String(r.id)));
    tbody.replaceChildren(...runs.map(row));
    const filtered = S.filter.state || S.filter.kind || S.filter.q;
    empty.textContent = filtered ? 'No run matches these filters.' : `No CI run on QServer in the last ${Number(S.list?.days) > 0 ? Number(S.list.days) : 14} days.`;
    empty.hidden = runs.length > 0;
    table.hidden = runs.length === 0;
  }
  function row(r) {
    const open = () => go({ id: r.id });
    const cell = (label, ...kids) => h('td', { data: { label } }, ...kids);
    const sha = r.sha ? String(r.sha) : '';
    return h('tr', { className: `cirow ${r.state}`, data: { run: r.id, state: r.state, branchRow: '' }, attrs: { tabindex: '0' },
      on: { click: open, keydown: (ev) => { if (ev.key === 'Enter') { ev.preventDefault?.(); open(); } } } },
    cell('State', pill(r.state)),
    cell('Name', h('span', { className: 'ciname', text: r.name ?? r.id }), h('span', { className: 'cikind', text: r.kind ?? '' }),
      r.source && r.source !== 'qserver' ? h('span', { className: 'cikind', text: r.source }) : null),
    cell('Repo', r.repo ?? ''),
    cell('Branch', h('span', { className: 'cibranch', text: r.branch ?? '', data: { branch: r.branch || null, branchRepo: (r.branch && r.repo) || null } })),
    cell('Sha', h('code', { text: sha.slice(0, 7), title: sha })),
    cell('Started by', starterText(r.starter)),
    cell('Started', when(r.startedAt)),
    cell('Running for / took', dur(r)),
    cell('Stages', h('span', { className: 'cisquares' }, ...stageSquares(r.stages).map((s) =>
      h('span', { className: `cisq ${s.state}`, data: { stage: s.group, state: s.state }, title: s.title, attrs: { 'aria-label': s.title } })))));
  }

  // ---- the run page ----
  const runView = h('section', { className: 'cirun', attrs: { 'aria-label': 'CI run' } }); runView.hidden = true;
  const runErr = h('div', { className: 'cierr', attrs: { role: 'status' } }); runErr.hidden = true;
  const runBody = h('div', { className: 'cirunbody' });
  runView.append(runErr, runBody);
  const root = h('div', { className: 'ci' }, listView, runView);

  const dlHref = (id, key) => {
    if (!ID_RE.test(id) || (key != null && !KEY_RE.test(key))) return null;
    const q = []; if (key != null) q.push(`job=${encodeURIComponent(key)}`);
    const u = user?.(); if (u) q.push(`user=${encodeURIComponent(u)}`);
    return `/api/ci/runs/${id}/log/download${q.length ? `?${q.join('&')}` : ''}`;
  };
  const dlLink = (id, key, text) => { const href = dlHref(id, key); return href ? h('a', { className: 'cidl', text, attrs: { href, download: `${id}${key ? `-${key}` : ''}.log` } }) : null; };

  async function loadRun(first = false) {
    const id = S.route?.id; if (!id) return;
    let r; try { r = await getJson(`/api/ci/runs/${id}`); } catch { r = { status: 0 }; }
    if (S.route?.id !== id || !S.shown) return;
    if (r.status === 200 && r.body) {
      runErr.hidden = true;
      const same = r.same && S.run;
      S.run = r.body;
      if (first) pickDefaults();
      else if (!same) followLiveStep();
      if (!same || first) drawRun();
      if (!LIVE.has(S.run.state)) stop('run');
      else if (!timers.run) timers.run = schedule(() => loadRun(), Number(S.run.timings?.runMs) > 0 ? Number(S.run.timings.runMs) : RUN_MS);
    } else {
      runErr.textContent = r.status === 404 ? 'This run is no longer on QServer.' : failText(r);
      runErr.hidden = false;
      if (first) { const back = h('button', { className: 'chip', text: 'Back to all runs', attrs: { type: 'button' }, on: { click: () => go({}) } }); runBody.replaceChildren(back); }
    }
  }
  const jobsOf = () => (S.run?.jobs ?? []).filter((j) => KEY_RE.test(String(j.key)));
  const jobBy = (key) => jobsOf().find((j) => j.key === key) ?? null;
  // Open by default (plan 5): the asked job, else the first failed job, else the running one; its failed steps open,
  // a running job's running step opens with its live tail, a passed run opens nothing.
  function pickDefaults() {
    const jobs = jobsOf();
    const asked = S.route?.job ? jobBy(S.route.job) : null;
    const job = asked ?? jobs.find((j) => j.state === 'failed') ?? jobs.find((j) => j.state === 'running') ?? jobs.find((j) => !j.expected) ?? jobs[0] ?? null;
    selectJob(job?.key ?? null, false);
  }
  function selectJob(key, draw = true) {
    closePanes();
    S.job = key; S.auto = new Set();
    const job = key ? jobBy(key) : null;
    if (job && S.run?.logs !== false) {
      const steps = job.steps ?? [];
      for (const st of steps) if (st.state === 'failed') S.auto.add(String(st.index));
      if (job.state === 'running') { const live = [...steps].reverse().find((st) => st.state === 'running'); if (live) S.auto.add(String(live.index)); }
      if (!steps.length && (job.state === 'failed' || job.state === 'running')) S.auto.add('log');
    }
    if (draw) { drawRun(); if (location && S.route?.id) { S.route = { id: S.route.id, job: key ?? undefined }; setHash(); } }
  }

  // While the selected job runs, the step that runs now opens with its tail as the run moves on.
  function followLiveStep() {
    const job = S.job ? jobBy(S.job) : null;
    if (!job || job.state !== 'running' || S.run?.logs === false) return;
    const live = [...(job.steps ?? [])].reverse().find((st) => st.state === 'running');
    if (live) S.auto.add(String(live.index));
  }

  function drawRun() {
    const run = S.run; if (!run) return;
    ticks = ticks.filter((t) => !runBody.contains(t.el));
    const sha = run.sha ? String(run.sha) : '';
    const crumb = h('nav', { className: 'cicrumb', attrs: { 'aria-label': 'Where you are' } },
      h('button', { className: 'crumb', text: 'CI', attrs: { type: 'button' }, on: { click: () => go({}) } }), ' / ', h('span', { text: run.name ?? run.id }));
    const meta = (label, ...v) => h('div', { className: 'cimeta' }, h('span', { className: 'cilabel', text: label }), ...v);
    const stamps = run.stamps ?? {};
    const head = h('header', { className: 'cirunhead' },
      h('div', { className: 'cititle' }, pill(run.state), h('h2', { text: run.name ?? run.id })),
      h('div', { className: 'cimetas' },
        meta('Repo', run.repo ?? ''),
        meta('Branch', h('span', { className: 'cibranch', text: run.branch ?? '', data: { branch: run.branch || null, branchRepo: (run.branch && run.repo) || null },
          attrs: { tabindex: run.branch ? '0' : null } })),
        meta('Sha', h('code', { text: sha.slice(0, 12), title: sha })),
        meta('Started by', starterText(run.starter)), meta('Started', when(run.startedAt)), meta(LIVE.has(run.state) ? 'Running for' : 'Took', dur(run))),
      h('div', { className: 'cichipsrow' },
        stamps.green ? h('span', { className: 'cistamp', text: 'replay stamp' }) : null,
        stamps.tried ? h('span', { className: 'cistamp', text: 'tried on GitHub' }) : null,
        run.source && run.source !== 'qserver' ? h('span', { className: 'cistamp', text: run.source }) : null),
      run.note ? h('p', { className: 'cinote', text: run.note }) : null,
      run.logs === false ? h('p', { className: 'cinote cilocal', text: 'Logs are readable on QServer only' }) : h('div', { className: 'cidls' }, dlLink(run.id, null, 'Download all logs')));
    // The open log panes move into the new tree; moving a node drops its scroll, so each pane keeps and restores its own.
    for (const p of S.panes.values()) p.keepScroll();
    const had = doc.activeElement; // Δ 2026-12-22 (T-0218): a move drops the focus too: a log box, or the handle under it
    S.drawn = new Set();
    runBody.replaceChildren(crumb, head, strip(run), h('div', { className: 'cicols' }, jobsList(), jobView()));
    // A pane no step drew any more (the job's whole-log pane once its steps appear) stops its tail and goes.
    for (const [idx, p] of S.panes) if (!S.drawn.has(idx)) { p.close(); S.panes.delete(idx); }
    for (const p of S.panes.values()) p.restoreScroll();
    if (had && doc.activeElement !== had && runBody.contains(had)) had.focus?.({ preventScroll: true });
  }
  function stagesOf(run) {
    if (Array.isArray(run.stages)) return run.stages;
    const m = new Map(); // the server always sends stages; this keeps the page drawable if one does not
    for (const j of run.jobs ?? []) { const g = j.group ?? j.name; if (!m.has(g)) m.set(g, { group: g, state: j.state, seconds: j.seconds, jobs: [], shards: [] }); m.get(g).jobs.push(j.key); }
    return [...m.values()];
  }
  function strip(run) {
    return h('ol', { className: 'cistrip', attrs: { 'aria-label': 'Stages in order' } }, ...stagesOf(run).map((s) => {
      const keys = s.jobs ?? [];
      const target = keys.map(jobBy).find((j) => j && (j.state === 'failed' || j.state === 'running')) ?? jobBy(s.fold) ?? jobBy(keys[0]);
      return h('li', { className: `cistage ${s.state}${s.expected ? ' expected' : ''}`, data: { stage: s.group, state: s.state, expected: s.expected ? 'true' : null } },
        h('button', { className: 'cistagebtn',
          attrs: { type: 'button', 'aria-label': `${s.group}: ${stateLabel(s.state)}${s.expected ? ', expected' : ''}` }, on: { click: () => { if (target) selectJob(target.key); } } },
          h('span', { className: 'cistagename', text: s.group }),
          h('span', { className: 'cistagestate' }, h('span', { className: 'ciicon', text: ICON[s.state] ?? '?', attrs: { 'aria-hidden': 'true' } }), s.expected ? 'expected' : stateLabel(s.state)),
          dur({ ...s, startedAt: null })),
        (s.shards ?? []).length ? h('span', { className: 'cishards' }, ...s.shards.map((p) => h('button', { className: `cishard ${p.state}`, text: `${p.index}/${p.total}`,
          data: { shard: `${p.index}/${p.total}`, state: p.state }, title: `${s.group} shard ${p.index}/${p.total}: ${stateLabel(p.state)}${p.seconds != null ? ` · ${fmtDuration(p.seconds)}` : ''}`,
          attrs: { type: 'button' }, on: { click: () => { if (jobBy(p.key)) selectJob(p.key); } } }))) : null);
    }));
  }
  function jobsList() {
    return h('div', { className: 'cijobs' }, h('ul', { attrs: { 'aria-label': 'Jobs' } }, ...jobsOf().map((j) => h('li', {},
      h('button', { className: `cijobbtn ${j.state}${j.expected ? ' expected' : ''}`, data: { job: j.key, state: j.state }, attrs: { type: 'button', 'aria-current': j.key === S.job ? 'true' : null },
        on: { click: () => selectJob(j.key) } },
      h('span', { className: 'ciicon', text: ICON[j.state] ?? '?', attrs: { 'aria-hidden': 'true' } }), h('span', { className: 'cijobname', text: j.name ?? j.key }), dur(j))))));
  }
  function jobView() {
    const job = S.job ? jobBy(S.job) : null;
    if (!job) return h('div', { className: 'cijob' }, h('p', { className: 'ciempty', text: 'This run has no job yet.' }));
    const logs = S.run.logs !== false;
    const steps = (job.steps ?? []).length ? job.steps : [{ index: 'log', name: 'Job log', state: job.state, seconds: job.seconds, startedAt: job.startedAt, logFrom: null, logTo: null }];
    return h('div', { className: 'cijob', attrs: { 'aria-label': `Job ${job.name ?? job.key}` } },
      h('div', { className: 'cijobhead' }, pill(job.state), h('h3', { text: job.name ?? job.key }), dur(job), job.note ? h('span', { className: 'cinote', text: job.note }) : null,
        logs ? dlLink(S.run.id, job.key, "Download this job's log") : null),
      h('div', { className: 'cisteps' }, ...steps.map((st) => step(job, st, logs))));
  }
  function step(job, st, logs) {
    const idx = String(st.index);
    const wrap = h('div', { className: `cistep ${st.state}`, data: { step: idx, state: st.state } });
    const why = st.why ? h('span', { className: 'ciwhy', text: st.why }) : null;
    const headKids = [
      h('span', { className: 'ciicon', text: ICON[st.state] ?? '?', attrs: { 'aria-hidden': 'true' } }),
      h('span', { className: 'cistepname', text: st.name ?? `step ${idx}` }), why, dur(st)];
    if (!logs) { wrap.append(h('div', { className: 'cisteph' }, ...headKids)); return wrap; }
    const btn = h('button', { className: 'cisteph', attrs: { type: 'button', 'aria-expanded': 'false' } }, ...headKids);
    wrap.append(btn);
    const open = (yes) => {
      btn.setAttribute('aria-expanded', yes ? 'true' : 'false');
      if (yes) { let p = S.panes.get(idx); if (!p || p.job !== job.key) { p?.close(); p = pane(job, st); S.panes.set(idx, p); } else p.update(st, job); wrap.append(p.el); S.drawn?.add(idx); }
      else { S.panes.get(idx)?.close(); S.panes.delete(idx); }
    };
    btn.addEventListener('click', () => { const yes = btn.getAttribute('aria-expanded') !== 'true'; if (yes) S.auto.add(idx); else S.auto.delete(idx); open(yes); });
    if (S.auto.has(idx)) open(true);
    return wrap;
  }
  function closePanes() { for (const p of S.panes.values()) p.close(); S.panes.clear(); }

  // ---- one step's log: lines with numbers, error marks, load earlier, live tail, follow ----
  function pane(job, st) {
    const P = {
      job: job.key, st, jobState: job.state, lines: [], base: 1, head: null, next: null, partial: false, following: true, cancel: null, busy: false, errAt: -1, done: false, errN: 0, scroll: null };
    const errCount = h('span', { className: 'cierrn' });
    const prev = h('button', { className: 'chip', text: 'Previous error', attrs: { type: 'button' }, on: { click: () => jump(-1) } });
    const next = h('button', { className: 'chip', text: 'Next error', attrs: { type: 'button' }, on: { click: () => jump(1) } });
    const earlier = h('button', { className: 'chip', text: 'Load earlier', attrs: { type: 'button' }, on: { click: () => loadEarlier() } }); earlier.hidden = true;
    const follow = h('button', { className: 'chip', text: 'Follow', attrs: { type: 'button' }, on: { click: () => { P.following = true; follow.hidden = true; toEnd(); } } }); follow.hidden = true;
    const note = h('span', { className: 'cilognote' });
    const box = h('div', { className: 'cilogbox', data: { log: P.job }, attrs: { role: 'log', tabindex: '0', 'aria-label': `Log of ${st.name ?? 'the job'}` } });
    const err = h('div', { className: 'cierr', attrs: { role: 'status' } }); err.hidden = true;
    const el = h('div', { className: 'cilog' }, h('div', { className: 'ciloghead' }, errCount, prev, next, earlier, follow, note), err,
      h('div', { className: 'cilogwin', data: { win: 'cilog' } }, box));
    box.addEventListener('scroll', () => {
      const atEnd = (box.scrollTop ?? 0) + (box.clientHeight ?? 0) >= (box.scrollHeight ?? 0) - 8;
      P.following = atEnd; follow.hidden = atEnd || !tailing();
    });
    const tailing = () => Boolean(P.cancel);
    const toEnd = () => { if (P.following) box.scrollTop = box.scrollHeight ?? 0; };
    const lineEl = (text) => h('div', { className: isErrorLine(text) ? 'cil lerr' : 'cil', text });
    const isErr = (x) => x.classList.contains('lerr');
    // Numbers: all lines after a prepend (everyone shifts), only the new ones on a tail append. The error count is kept, not recounted.
    const number = (from = 0) => { for (let i = from; i < P.lines.length; i++) P.lines[i].dataset.n = String(P.base + i); };
    const recount = () => { P.errN = P.lines.filter(isErr).length; };
    const paintErrors = () => { const n = P.errN; errCount.textContent = `${n} error line${n === 1 ? '' : 's'}`; prev.disabled = next.disabled = n === 0; };
    function jump(dir) {
      const errs = P.lines.filter((x) => x.classList.contains('lerr'));
      if (!errs.length) return;
      P.errAt = (P.errAt + dir + errs.length) % errs.length;
      for (const x of errs) x.classList.remove('cur');
      const at = errs[P.errAt]; at.classList.add('cur');
      P.following = false; follow.hidden = !tailing();
      at.scrollIntoView?.({ block: 'center' });
    }
    function append(text) {
      const parts = splitLines(text);
      if (!parts.length) return;
      if (P.partial && P.lines.length) {
        const last = P.lines[P.lines.length - 1]; const was = isErr(last);
        last.textContent += parts.shift(); last.className = isErrorLine(last.textContent) ? 'cil lerr' : 'cil';
        P.errN += Number(isErr(last)) - Number(was);
      }
      const made = parts.map(lineEl);
      const start = P.lines.length;
      P.lines.push(...made); box.append(...made);
      P.errN += made.filter(isErr).length;
      P.partial = !/\n$/.test(text);
      let from = start;
      if (P.lines.length > MAX_LINES) {
        const drop = P.lines.length - MAX_LINES;
        const gone = P.lines.splice(0, drop);
        P.errN -= gone.filter(isErr).length;
        for (const x of gone) x.remove();
        P.base += drop; from = Math.max(0, start - drop);
        note.textContent = `Older lines left out to keep the page fast: the first ${P.base - 1} are in the download.`;
      }
      number(from); paintErrors(); toEnd();
    }
    function prepend(text) {
      const made = splitLines(text).map(lineEl);
      if (!made.length) return;
      P.base = Math.max(1, P.base - made.length);
      P.lines.unshift(...made); box.prepend(...made);
      P.errN += made.filter(isErr).length;
      number(); paintErrors();
    }
    const q = (o) => Object.entries(o).filter(([, v]) => v != null).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
    const logPath = (o) => `/api/ci/runs/${S.run.id}/log?${q({ job: P.job, ...o })}`;
    const fail = (r) => { err.textContent = failText(r); err.hidden = false; };
    async function first() {
      let r; try { r = await api(logPath({ from: st.logFrom ?? null, to: st.logTo ?? null, tail: 1 })); } catch { r = { status: 0 }; }
      if (P.done) return;
      if (r?.status !== 200 || !r.body) { fail(r); return; }
      const b = r.body;
      P.head = b.from; P.next = b.to;
      earlier.hidden = !b.truncatedHead;
      append(b.text ?? '');
      if (P.st.state === 'failed') { P.following = false; jump(1); }
      if (live() && !b.eof) P.cancel = schedule(poll, Number(S.run?.timings?.tailMs) > 0 ? Number(S.run.timings.tailMs) : TAIL_MS);
      follow.hidden = P.following || !tailing();
    }
    // The step is still writing while its job runs and the step has no end byte yet.
    const live = () => (P.st.state === 'running' || P.jobState === 'running') && P.st.logTo == null;
    async function poll() {
      if (P.busy || P.done) return;
      P.busy = true;
      try {
        const r = await api(logPath({ from: P.next ?? 0, to: P.st.logTo ?? null }));
        if (P.done) return;
        if (r?.status !== 200 || !r.body) { fail(r); return; }
        err.hidden = true;
        const b = r.body;
        if (typeof b.size === 'number' && P.next != null && b.size < P.next) { // the file was rewritten smaller: start again
          for (const x of P.lines) x.remove(); P.lines = []; P.base = 1; P.partial = false; P.next = 0; P.head = 0; recount(); paintErrors(); return;
        }
        append(b.text ?? '');
        if (typeof b.to === 'number') P.next = b.to;
        if (b.eof || (P.st.logTo != null && P.next >= P.st.logTo)) stopTail();
      } catch { fail({ status: 0 }); } finally { P.busy = false; }
    }
    function stopTail() { P.cancel?.(); P.cancel = null; follow.hidden = true; }
    async function loadEarlier() {
      if (P.head == null) return;
      let r; try { r = await api(logPath({ from: st.logFrom ?? 0, to: P.head, tail: 1 })); } catch { r = { status: 0 }; }
      if (P.done) return;
      if (r?.status !== 200 || !r.body) { fail(r); return; }
      P.head = r.body.from; earlier.hidden = !r.body.truncatedHead;
      prepend(r.body.text ?? '');
    }
    paintErrors();
    first();
    return {
      el, job: P.job,
      // A newer run answer: the step may have ended (its end byte known) or its job finished; the tail then runs to the end.
      update(st2, job2) { P.st = st2; P.jobState = job2.state; },
      keepScroll() { P.scroll = { top: box.scrollTop ?? 0, left: box.scrollLeft ?? 0 }; },
      restoreScroll() {
        if (!P.scroll) return;
        if (P.following && tailing()) box.scrollTop = box.scrollHeight ?? 0; else box.scrollTop = P.scroll.top;
        box.scrollLeft = P.scroll.left; P.scroll = null;
      },
      close() { P.done = true; stopTail(); el.remove(); },
    };
  }

  function tick() { ticks = ticks.filter((t) => root.contains(t.el)); for (const t of ticks) t.el.textContent = took(t.x); }
  const setHash = () => { if (!location) return; const want = hashFor({ tab: 'ci', ...(S.route ?? {}) }); if ((location.hash ?? '') !== want) location.hash = want; };

  // Inside the tab: a row, crumb or job click moves the address too, so a link opens the exact page.
  function go(route) { show(route); setHash(); }

  // route: { id?, job? } or a hash such as '#ci/<id>/<job>'. An id or key that fails its rule shows the list.
  function show(route = {}) {
    const r = typeof route === 'string' ? parseHash(route) : route ?? {};
    const id = r.id && ID_RE.test(String(r.id)) ? String(r.id) : null;
    const job = id && r.job && KEY_RE.test(String(r.job)) ? String(r.job) : null;
    const was = S.route; const wasShown = S.shown;
    S.shown = true;
    if (!timers.tick) timers.tick = schedule(tick, TICK_MS);
    if (wasShown && was && was.id === (id ?? undefined) && (was.job ?? null) === job) return; // already here
    S.route = id ? { id, ...(job ? { job } : {}) } : {};
    if (!id) {
      stop('run'); closePanes(); S.run = null;
      runView.hidden = true; listView.hidden = false;
      if (S.list) drawList();
      loadList();
      if (!timers.list) startList(LIST_MS);
      return;
    }
    stop('list');
    listView.hidden = true; runView.hidden = false;
    if (was?.id === id && S.run) { selectJob(job ?? S.job); return; }
    closePanes(); S.run = null; runBody.replaceChildren(h('p', { className: 'ciempty', text: 'Loading the run…' }));
    loadRun(true);
  }

  function hide() { S.shown = false; stop('tick'); stop('list'); stop('run'); closePanes(); S.route = null; }

  return {
    render(el) { el.replaceChildren(root); },
    show,
    hide,
    available,
    destroy() { hide(); root.remove(); },
  };
}
