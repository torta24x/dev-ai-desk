// The CI tab (T-0112, T-0329): local and GitHub runs in one design, the way GitHub Actions shows them. The runs list is
// ci-list.js; here is the page of one run: Summary and the jobs on the left, then the Summary (facts, job graph,
// annotations) or one job with its steps, and per open step its log with error lines marked, previous and next error,
// live tail while the job runs, and downloads. Read-only, GET only.
// All text goes in with textContent; links are built only from ids and keys that passed the plan's rules, or are GitHub's own.
// Delta 2026-12-24 (T-0240): data-branch marks a branch name, so the page can show what the branch is for (branch-about.js).
// Delta 2026-12-29 (T-0329, owner: "This CI view need to be exactly like GitHub view"): the same parts for both sources.
import { SOURCE_WORD, isErrorLine, splitLines, fmtAge, fmtDuration, stateClass, stateLabel, iconOf, originOf, titleOf, workflowOf, numberOf,
  sha7, eventWords, githubUrl, every, makeH } from './ci-log.js';
import { branchChip, createList, onHere } from './ci-list.js';
import { ID_RE, KEY_RE, parseHash, hashFor } from './tabs.js';

const RUN_MS = 5000; const TAIL_MS = 2000; const TICK_MS = 1000;
const MAX_LINES = 5000;
const SUMMARY = '.summary'; // the key of the Summary view in the address; no job has it (src/ci-view.mjs)
const ASK_JOBS = 24; // how many times a finished GitHub run is asked again while its jobs are not read yet
const WAIT_MS = 60000; // the pace while the desk has no GitHub calls left for the jobs
const LIVE = new Set(['running', 'queued']);
const HOW = { passed: 'succeeded in ', failed: 'failed in ', cancelled: 'cancelled after ', running: 'running for ' };

// api(path, { etag }) -> { status, etag, body }: the page's GET (x-desk-user header, if-none-match when etag is given).
// user() -> the name for a download link's ?user= (local listener only; null on the public one, which uses its cookie).
// location: where the address hash lives (the run page writes #ci/<id>[/<job>]); schedule(fn, ms) -> cancel.
// navigate({ id, job }): when given, the page owns the addresses and nothing is written to location. show() is the way in.
// clock: { subscribe(fn) -> unsubscribe }: when given, the list asks on each tick and has no timer of its own.
// storage: keeps the filters of the list for this browser.
export function createCi({ document: doc, api, now = () => Date.now(), schedule = every, location = null, user = () => null, storage = null, clock = null, navigate = null }) {
  const h = makeH(doc);
  const icon = (state) => h('span', { className: iconOf(state), attrs: { 'aria-hidden': 'true' } });
  const pill = (state) => h('span', { className: `cipill ${stateClass(state)}`, data: { state } }, icon(state), stateLabel(state));
  const secondsOf = (x) => (LIVE.has(x.state) && x.startedAt ? Math.max(0, (now() - Date.parse(x.startedAt)) / 1000) : x.seconds);
  const took = (x) => { const d = fmtDuration(secondsOf(x)); return d ? (x.approx ? `~${d}` : d) : ''; };
  // A running duration ticks every second from the clock, without a request. A dash = the source has no value.
  let ticks = [];
  const dur = (x, into = ticks, none = '-') => {
    const el = h('span', { className: 'cidur', text: took(x) || none });
    if (LIVE.has(x.state) && x.startedAt) into.push({ el, x });
    return el;
  };
  const starterText = (s) => {
    if (!s || typeof s !== 'object') return '';
    const who = s.agent || (s.session ? `session ${String(s.session).slice(0, 8)}` : '') || s.user || '';
    return [s.via, s.ticket, who].filter(Boolean).join(', ');
  };
  const failText = (r) => r?.body?.message || r?.body?.error || (r?.status ? `The server answered ${r.status}` : 'The server did not answer');

  // Each list and run URL keeps its last ETag and body: a 304 reuses the body (plan D6; removed once T-0043 r2's
  // condget.js does this for every answer). The newest 30 are kept: each choice of filters is a URL of its own.
  const memo = new Map();
  async function getJson(path) {
    const had = memo.get(path);
    const r = await api(path, { etag: had?.etag ?? null });
    if (r?.status === 304 && had) return { status: 200, body: had.body, same: true };
    if (r?.status === 200 && r.etag) {
      memo.delete(path); memo.set(path, { etag: r.etag, body: r.body });
      if (memo.size > 30) memo.delete(memo.keys().next().value);
    }
    return r ?? { status: 0 };
  }

  const S = { shown: false, route: null, run: null, job: null, chosen: false, asks: 0, panes: new Map(), auto: new Set() };
  const timers = { tick: null, run: null };
  const stop = (k) => { timers[k]?.(); timers[k] = null; };
  const list = createList({ h, doc, getJson, now, schedule, storage, clock, dur, failText, open: (r) => go({ id: r.id }) });

  // available(): the tab strip asks once; 200 = this board has the CI tab. The answer warms the list.
  let probe = null;
  // Δ 2026-12-16 (ship): a 200 with { enabled: false } is off too
  const isOn = (r) => r.status === 200 && r.body?.enabled !== false;
  // Δ 2026-12-31 (T-0220): only a yes or a real no is kept (200 with enabled false, 403, 404). A failure, a 5xx or a bad answer gives null and is asked again
  // (again = true). A null is not a no: the tab strip asks until it knows.
  const available = (again = false) => { if (again) probe = null; return (probe ??= getJson('/api/ci/runs').then((r) => {
    if (isOn(r)) { list.warm(r.body); return true; }
    if (r.status === 200 || r.status === 403 || r.status === 404) return false;
    probe = null; return null;
  }, () => { probe = null; return null; })); };

  // ---- the run page ----
  const runView = h('section', { className: 'cirun', attrs: { 'aria-label': 'CI run' } }); runView.hidden = true;
  const runErr = h('div', { className: 'cierr', attrs: { role: 'status' } }); runErr.hidden = true;
  const runBody = h('div', { className: 'cirunbody' });
  runView.append(runErr, runBody);
  const root = h('div', { className: 'ci' }, list.el, runView);

  const isGithub = () => originOf(S.run) === 'github';
  const hubLink = (url, text) => {
    const href = githubUrl(url);
    return href ? h('a', { className: 'cilink', text, attrs: { href, target: '_blank', rel: 'noopener noreferrer' } }) : null;
  };
  const dlHref = (id, key) => {
    if (!ID_RE.test(id) || (key != null && !KEY_RE.test(key))) return null;
    const q = []; if (key != null) q.push(`job=${encodeURIComponent(key)}`);
    const u = user?.(); if (u) q.push(`user=${encodeURIComponent(u)}`);
    return `/api/ci/runs/${id}/log/download${q.length ? `?${q.join('&')}` : ''}`;
  };
  const dlLink = (id, key, text) => { const href = dlHref(id, key); return href ? h('a', { className: 'cidl', text, attrs: { href, download: `${id}${key ? `-${key}` : ''}.log` } }) : null; };

  // A GitHub run is answered before its jobs are read: it is asked again until they are there.
  const jobsMissing = () => isGithub() && !(S.run.jobs ?? []).length && S.run.total == null;
  // Why, and what happens next. hour: the desk's own share of calls for this hour is used. limit: GitHub's limit is low or not
  // known. The page then asks the desk each minute until the jobs are there;
  // after any other failure it asks at the usual pace and stops at ASK_JOBS.
  const waits = () => S.run.jobsWhy === 'hour' || S.run.jobsWhy === 'limit';
  const gaveUp = () => jobsMissing() && !LIVE.has(S.run.state) && !waits() && S.asks >= ASK_JOBS;
  function missingWords() {
    const why = S.run.jobsWhy; const say = (text) => `The jobs are not read from GitHub yet.${text ? ` ${text}` : ''}`;
    if (why === 'hour') return say('The desk has used its GitHub calls for jobs this hour. It reads them by itself later.');
    if (why === 'limit') return say("GitHub's call limit is low or not known. The desk waits and reads them by itself later.");
    const next = gaveUp() ? 'Open the run again to try again.' : 'The desk tries again.';
    return why ? `The jobs are not read from GitHub yet: ${why}. ${next}` : say(gaveUp() ? next : '');
  }
  async function loadRun(first = false) {
    const id = S.route?.id; if (!id) return;
    let r; try { r = await getJson(`/api/ci/runs/${id}`); } catch { r = { status: 0 }; }
    if (S.route?.id !== id || !S.shown) return;
    if (r.status === 200 && r.body) {
      runErr.hidden = true;
      const same = r.same && S.run; const hadJobs = S.run && jobsOf().length > 0;
      S.run = r.body;
      if (first || (!S.chosen && !hadJobs)) pickDefaults();
      else if (!same) followLiveStep();
      if (jobsMissing() && !waits()) S.asks++;
      const again = LIVE.has(S.run.state) || (jobsMissing() && !gaveUp());
      if (!same || first || gaveUp()) drawRun();
      if (!again) stop('run');
      else {
        const ms = jobsMissing() && waits() ? WAIT_MS : Number(S.run.timings?.runMs) > 0 ? Number(S.run.timings.runMs) : RUN_MS;
        if (timers.run && S.runEvery !== ms) stop('run');
        // nobody sees a hidden page: no question then
        if (!timers.run) { S.runEvery = ms; timers.run = schedule(() => { if (doc.visibilityState !== 'hidden') loadRun(); }, ms); }
      }
    } else {
      runErr.textContent = r.status !== 404 ? failText(r) : `This run is no longer ${/^gh-/.test(id) ? 'in the list' : onHere()}.`;
      runErr.hidden = false;
      if (first) { const back = h('button', { className: 'chip', text: 'Back to all runs', attrs: { type: 'button' }, on: { click: () => go({}) } }); runBody.replaceChildren(back); }
    }
  }
  const jobsOf = () => (S.run?.jobs ?? []).filter((j) => KEY_RE.test(String(j.key)) && j.key !== SUMMARY);
  const jobBy = (key) => jobsOf().find((j) => j.key === key) ?? null;
  // What an address opens: the asked job or Summary, else the first failed job, else the running one, else Summary.
  function pickDefaults() {
    const jobs = jobsOf(); const asked = S.route?.job ?? null;
    S.chosen = asked === SUMMARY || Boolean(asked && jobBy(asked));
    setJob(S.chosen ? asked : (jobs.find((j) => j.state === 'failed') ?? jobs.find((j) => j.state === 'running'))?.key ?? SUMMARY);
  }
  // Open by default in a job: its failed steps; in a running job the step that runs now, with its live tail.
  function setJob(key) {
    closePanes();
    S.job = key; S.auto = new Set();
    const job = jobBy(key); if (!job) return;
    const steps = job.steps ?? [];
    for (const st of steps) if (st.state === 'failed') S.auto.add(String(st.index));
    if (job.state === 'running') { const live = [...steps].reverse().find((st) => st.state === 'running'); if (live) S.auto.add(String(live.index)); }
    if (!steps.length && (job.state === 'failed' || job.state === 'running')) S.auto.add('log');
  }
  // A click on a job, a stage, a shard or an annotation: that view, and its address.
  function selectJob(key) {
    S.chosen = true; setJob(key); drawRun();
    if (S.route?.id) { S.route = { id: S.route.id, job: key }; writeAddress(); }
  }

  // While the selected job runs, the step that runs now opens with its tail as the run moves on.
  function followLiveStep() {
    const job = jobBy(S.job);
    if (!job || job.state !== 'running') return;
    const live = [...(job.steps ?? [])].reverse().find((st) => st.state === 'running');
    if (live) S.auto.add(String(live.index));
  }

  function drawRun() {
    const run = S.run; if (!run) return;
    ticks = [];
    // The open log panes move into the new tree; moving a node drops its scroll, so each pane keeps and restores its own.
    for (const p of S.panes.values()) p.keepScroll();
    const had = doc.activeElement; // Δ 2026-12-22 (T-0218): a move drops the focus too: a log box, or the handle under it
    const spot = had && runBody.contains(had) ? had.dataset?.fk : null;
    S.drawn = new Set();
    const job = jobBy(S.job);
    runBody.replaceChildren(crumb(run), runHead(run), h('div', { className: 'cicols' }, jobsList(run, job), job ? jobView(job) : summaryView(run)));
    // A pane no step drew any more (the job's whole-log pane once its steps appear) stops its tail and goes.
    for (const [idx, p] of S.panes) if (!S.drawn.has(idx)) { p.close(); S.panes.delete(idx); }
    for (const p of S.panes.values()) p.restoreScroll();
    if (had && doc.activeElement !== had && runBody.contains(had)) had.focus?.({ preventScroll: true });
    else if (spot) { // the same button, drawn anew
      [...runBody.querySelectorAll('[data-fk]')].find((n) => n.dataset.fk === spot)?.focus?.({ preventScroll: true });
    }
  }
  const crumb = (run) => h('nav', { className: 'cicrumb', attrs: { 'aria-label': 'Where you are' } },
    h('button', { className: 'crumb', text: 'CI', data: { fk: 'crumb' }, attrs: { type: 'button' }, on: { click: () => go({}) } }), ' / ', h('span', { text: workflowOf(run) || titleOf(run) }));

  function runHead(run) {
    const origin = originOf(run); const local = origin === 'local';
    return h('header', { className: 'cirunhead' },
      h('span', { className: `cibig ${stateClass(run.state)}`, title: stateLabel(run.state) }, icon(run.state), h('span', { className: 'cisr', text: stateLabel(run.state) })),
      h('h2', { text: titleOf(run), title: titleOf(run) }),
      h('span', { className: 'cinum', text: [run.repo, workflowOf(run), numberOf(run)].filter(Boolean).join(' ') }),
      h('span', { className: 'cisrc', text: SOURCE_WORD[origin], data: { origin } }),
      branchChip(h, run.branch ? String(run.branch) : '', run.repo, '0'),
      h('div', { className: 'ciheadside' }, attempts(run),
        run.logs === false ? h('span', { className: 'cinote cilocal', text: local ? `Logs are readable ${onHere()} only` : 'Read the logs on GitHub' }) : null,
        local ? null : hubLink(run.url, 'Open on GitHub'), local && run.logs !== false ? dlLink(run.id, null, 'Download all logs') : null));
  }
  function attempts(run) {
    const ids = (run.attemptIds ?? []).filter((id) => ID_RE.test(String(id)));
    if (!(run.attempts > 1) || ids.length < 2) return null;
    const sel = h('select', { className: 'cipicksel ciattempt', data: { fk: 'attempt' }, attrs: { 'aria-label': 'Attempt' },
      on: { change: () => { if (sel.value !== run.id) go({ id: sel.value }); } } },
      ...ids.map((id, i) => h('option', { value: id, text: `Attempt ${i + 1}${i === ids.length - 1 ? ' (latest)' : ''}` })));
    sel.value = run.id;
    return sel;
  }

  // ---- the left side: Summary, then the jobs; on a phone one select ----
  function jobsList(run, shown) {
    const jobs = jobsOf(); const total = Number(run.total) || 0;
    const entry = (key, state, ...kids) => h('li', {}, h('button', { className: `cijobbtn${state ? ` ${stateClass(state)}` : ''}`, data: { job: key, state, fk: `job:${key}` },
      attrs: { type: 'button', 'aria-current': key === (shown?.key ?? SUMMARY) ? 'true' : null }, on: { click: () => selectJob(key) } }, ...kids));
    const sel = h('select', { className: 'cipicksel cijobsel', data: { fk: 'jobsel' }, attrs: { 'aria-label': 'Summary or job' },
      on: { change: () => selectJob(sel.value) } },
      h('option', { value: SUMMARY, text: 'Summary' }), ...jobs.map((j) => h('option', { value: j.key, text: `${j.name ?? j.key} (${stateLabel(j.state)})` })));
    sel.value = shown?.key ?? SUMMARY;
    return h('div', { className: 'cijobs' }, sel, h('ul', { attrs: { 'aria-label': 'Summary and jobs' } },
      entry(SUMMARY, null, h('span', { className: 'cijobname', text: 'Summary' })),
      h('li', { className: 'cijobslabel', text: 'Jobs' }),
      ...jobs.map((j) => {
        const li = entry(j.key, j.state, icon(j.state), h('span', { className: 'cisr', text: stateLabel(j.state) }),
          h('span', { className: 'cijobname', text: j.name ?? j.key, title: j.name ?? j.key }), dur(j, ticks));
        if (j.expected) li.children[0].classList.add('expected');
        return li;
      }),
      total > jobs.length && jobs.length ? h('li', { className: 'cinote', text: `${jobs.length} of ${total} jobs, the rest on GitHub` }) : null));
  }

  // ---- Summary: the facts, the job graph, what failed ----
  function summaryView(run) {
    const local = !isGithub();
    // R9: what a local run does not record says so; for GitHub a dash. Never an invented value.
    const none = () => h('span', { className: 'cinone', text: local ? 'not recorded' : '-' });
    const cell = (label, ...v) => {
      const kids = v.filter(Boolean);
      return h('div', { className: 'cicell', data: { cell: label } }, h('dt', { className: 'cilabel', text: label }), h('dd', {}, ...(kids.length ? kids : [none()])));
    };
    const words = eventWords(run); const age = fmtAge(run.startedAt, now()); const pr = run.pr?.number ? `#${run.pr.number}` : null;
    const twin = run.twin && ID_RE.test(String(run.twin.id)) ? run.twin : null;
    const seconds = took(run);
    return h('div', { className: 'cijob cisumview', attrs: { 'aria-label': 'Summary' } },
      h('dl', { className: 'cicells' },
        cell('Triggered', words ? h('span', { text: words }) : none(), age ? h('span', { className: 'ciwhen', text: age, title: run.startedAt }) : null),
        cell('Actor', run.actor ? h('span', { text: run.actor }) : null),
        cell('Status', pill(run.state)),
        cell('Total duration', seconds ? dur(run, ticks) : null),
        cell('Branch', run.branch ? branchChip(h, String(run.branch), run.repo, '0') : null),
        cell('Commit', run.sha ? h('code', { text: sha7(run), title: String(run.sha) }) : null),
        cell('Pull request', pr ? hubLink(run.pr.url, pr) ?? h('span', { text: pr }) : null),
        cell('Same commit', twin ? h('button', { className: 'crumb citwin', data: { twin: twin.id, fk: 'twin' }, attrs: { type: 'button' }, on: { click: () => go({ id: twin.id }) } },
          icon(twin.state), `${SOURCE_WORD[originOf(twin)]} run, ${stateLabel(twin.state).toLowerCase()}`) : null)),
      jobsMissing() ? h('p', { className: 'ciempty', text: missingWords() }) : strip(run),
      annotations(), extras(run));
  }
  function annotations() {
    const rows = jobsOf().filter((j) => j.state === 'failed').flatMap((j) => {
      const bad = (j.steps ?? []).filter((st) => st.state === 'failed');
      return bad.length ? bad.map((st) => ({ j, text: `${j.name ?? j.key}: ${st.name ?? `step ${st.index}`}`, why: st.why })) : [{ j, text: String(j.name ?? j.key), why: j.why ?? j.note }];
    });
    if (!rows.length) return null;
    return h('section', { className: 'cianno', attrs: { 'aria-label': 'Annotations' } }, h('h3', { text: 'Annotations' }),
      h('p', { className: 'cinote', text: `${rows.length} error${rows.length === 1 ? '' : 's'}` }),
      h('ul', {}, ...rows.map((a, i) => h('li', {}, h('button', { className: 'ciannobtn', data: { annotation: a.j.key, fk: `anno:${i}` },
        attrs: { type: 'button' }, on: { click: () => selectJob(a.j.key) } },
        icon('failed'), h('span', { className: 'ciannot', text: a.text }), a.why ? h('span', { className: 'ciwhy', text: a.why }) : null)))));
  }
  // What only some runs have: the stamps, who started a local run, a note.
  function extras(run) {
    const by = starterText(run.starter); const stamps = run.stamps ?? {};
    const kids = [by ? h('span', { className: 'cinote', text: `Started by ${by}` }) : null, stamps.green ? h('span', { className: 'cistamp', text: 'replay stamp' }) : null,
      stamps.tried ? h('span', { className: 'cistamp', text: 'tried on GitHub' }) : null, run.note ? h('span', { className: 'cinote', text: run.note }) : null].filter(Boolean);
    return kids.length ? h('div', { className: 'ciextras' }, ...kids) : null;
  }
  function stagesOf(run) {
    if (Array.isArray(run.stages)) return run.stages;
    const m = new Map(); // the server always sends stages; this keeps the page drawable if one does not
    for (const j of run.jobs ?? []) { const g = j.group ?? j.name; if (!m.has(g)) m.set(g, { group: g, state: j.state, seconds: j.seconds, jobs: [], shards: [] }); m.get(g).jobs.push(j.key); }
    return [...m.values()];
  }
  function strip(run) {
    const stages = stagesOf(run); if (!stages.length) return h('p', { className: 'ciempty', text: 'This run has no job yet.' });
    return h('ol', { className: 'cistrip', attrs: { 'aria-label': 'Stages in order' } }, ...stages.map((s) => {
      const keys = s.jobs ?? [];
      const target = keys.map(jobBy).find((j) => j && (j.state === 'failed' || j.state === 'running')) ?? jobBy(s.fold) ?? jobBy(keys[0]);
      return h('li', { className: `cistage ${stateClass(s.state)}${s.expected ? ' expected' : ''}`, data: { stage: s.group, state: s.state, expected: s.expected ? 'true' : null } },
        h('button', { className: 'cistagebtn', data: { fk: `stage:${s.group}` },
          attrs: { type: 'button', 'aria-label': `${s.group}: ${stateLabel(s.state)}${s.expected ? ', expected' : ''}` }, on: { click: () => { if (target) selectJob(target.key); } } },
          h('span', { className: 'cistagename', text: s.group }),
          h('span', { className: 'cistagestate' }, icon(s.state), s.expected ? 'expected' : stateLabel(s.state)),
          dur({ ...s, startedAt: null }, ticks, '')),
        (s.shards ?? []).length ? h('span', { className: 'cishards' }, ...s.shards.map((p) => h('button', { className: `cishard ${stateClass(p.state)}`, text: `${p.index}/${p.total}`,
          data: { shard: `${p.index}/${p.total}`, state: p.state, fk: `shard:${p.key}` },
          title: `${s.group} shard ${p.index}/${p.total}: ${stateLabel(p.state)}${p.seconds != null ? `, ${fmtDuration(p.seconds)}` : ''}`,
          attrs: { type: 'button' }, on: { click: () => { if (jobBy(p.key)) selectJob(p.key); } } }))) : null);
    }));
  }

  // ---- one job: its steps, each opens its part of the log ----
  function jobView(job) {
    const logs = S.run.logs !== false && job.log != null; const how = HOW[job.state]; const took1 = took(job);
    const steps = (job.steps ?? []).length ? job.steps : [{ index: 'log', name: 'Job log', state: job.state, seconds: job.seconds, startedAt: job.startedAt, logFrom: null, logTo: null }];
    const later = isGithub() && S.run.logs !== false && !logs && ['queued', 'running', 'pending'].includes(job.state);
    return h('div', { className: 'cijob', attrs: { 'aria-label': `Job ${job.name ?? job.key}` } },
      h('div', { className: 'cijobhead' }, pill(job.state), h('h3', { text: job.name ?? job.key }),
        how && took1 ? h('span', { className: 'cihow' }, how, dur(job, ticks)) : null, job.note ? h('span', { className: 'cinote', text: job.note }) : null,
        h('span', { className: 'ciheadside' }, later ? h('span', { className: 'cinote', text: 'Log after the job ends' }) : null,
          logs ? dlLink(S.run.id, job.key, "Download this job's log") : null, isGithub() ? hubLink(job.url, 'Open on GitHub') : null)),
      h('div', { className: 'cisteps' }, ...steps.map((st) => step(job, st, logs))));
  }
  function step(job, st, logs) {
    const idx = String(st.index);
    const wrap = h('div', { className: `cistep ${stateClass(st.state)}`, data: { step: idx, state: st.state } });
    // A step that did not run has a log only when the log says where (a local replay writes why it skipped one).
    const can = logs && st.state !== 'pending' && !(st.state === 'skipped' && st.logFrom == null);
    const headKids = [h('span', { className: can ? 'ciarrow' : 'cinoarrow', attrs: { 'aria-hidden': 'true' } }),
      icon(st.state), h('span', { className: 'cisr', text: stateLabel(st.state) }),
      h('span', { className: 'cistepname', text: st.name ?? `step ${idx}` }), st.why ? h('span', { className: 'ciwhy', text: st.why }) : null, dur(st, ticks)];
    if (!can) { wrap.append(h('div', { className: 'cisteph' }, ...headKids)); return wrap; }
    const btn = h('button', { className: 'cisteph', data: { fk: `step:${idx}` }, attrs: { type: 'button', 'aria-expanded': 'false' } }, ...headKids);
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
    // A local log is read by the bytes of the step; GitHub's by the number of the step, which the server cuts (T-0329).
    const own = isGithub() ? { step: st.index === 'log' ? null : st.index } : null;
    const logPath = (o) => `/api/ci/runs/${S.run.id}/log?${q({ job: P.job, ...own, ...o })}`;
    const fail = (r) => { err.textContent = failText(r); err.hidden = false; };
    async function first() {
      let r; try { r = await api(logPath(own ? { tail: 1 } : { from: st.logFrom ?? null, to: st.logTo ?? null, tail: 1 })); } catch { r = { status: 0 }; }
      if (P.done) return;
      if (r?.status !== 200 || !r.body) { fail(r); return; }
      const b = r.body;
      P.head = b.from; P.next = b.to;
      if (own?.step != null && b.step === null) note.textContent = 'The whole log of the job: GitHub does not tell this step apart.';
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

  function tick() { for (const t of [...ticks, ...list.ticking()]) t.el.textContent = took(t.x); }
  // The address follows a click: through the page when it owns the addresses, else in the hash.
  function writeAddress() {
    const { id, job } = S.route ?? {};
    if (navigate) { navigate({ id, job }); return; }
    if (!location) return;
    const want = hashFor({ tab: 'ci', id, job }); if ((location.hash ?? '') !== want) location.hash = want;
  }

  // Inside the tab: a row, crumb or job click moves the address too, so a link opens the exact page.
  function go(route) { show(route); writeAddress(); }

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
      stop('run'); closePanes(); S.run = null; ticks = [];
      runView.hidden = true; list.el.hidden = false;
      list.show();
      return;
    }
    list.hide(); list.el.hidden = true; runView.hidden = false;
    if (was?.id === id && S.run) { pickDefaults(); drawRun(); return; } // back and forward: the address decides, nothing is written
    stop('run'); closePanes(); S.run = null; S.asks = 0; S.chosen = false; ticks = [];
    runErr.hidden = true; runBody.replaceChildren(h('p', { className: 'ciempty', text: 'Loading the run' }));
    loadRun(true);
  }

  function hide() { S.shown = false; stop('tick'); list.hide(); stop('run'); closePanes(); S.route = null; }
  // For the page's own clock or a Refresh button: asks for what is on the screen, and nothing while the tab is hidden.
  const refresh = () => (!S.shown ? Promise.resolve() : S.route?.id ? loadRun(!S.run) : list.refresh());

  return {
    render(el) { el.replaceChildren(root); },
    show,
    hide,
    refresh,
    available,
    destroy() { hide(); root.remove(); },
  };
}
