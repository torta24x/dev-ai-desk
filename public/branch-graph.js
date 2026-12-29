// Delta 2026-12-22 (T-0208 round 4): the life of one branch as a git graph, in the middle of the left window of the Branches page.
// Owner 12-22: "make teh line center as git graph , including pull , merge , etc and demote points in diff color".
// graphRows says which lines there are, graphLayout where the points, lanes and curves stand (both pure), drawGraph puts them on the page.
// The order is the one the desk gives (cut, then the first-parent line): times may go back and are never sorted. Text goes in with textContent.
import { letterOf } from './chainflow.js'; // Δ 2026-12-29 (T-0389): the one table of agent letters
import { mergeStage } from './branch-dial.js';
import { isBaseMerge, isComplete, STAGE_NAMES, stagesOf } from './branch-progress.js';

const SVG = 'http://www.w3.org/2000/svg';
export const STEP = 22; export const LANES = 84; // px: one line, at least; the width of the lanes
const ROOM = 330; const WIDEST = 34; // px: the height of 14 points and the line of what comes next; one line, at most
const BASE = 28; const BRANCH = 56; const OUTER = 78; const WORK = 76; // px in the lanes: the base, the branch, where another branch comes in, the steps of the agents
const X = { base: BASE, branch: BRANCH, work: WORK };
const FEW = 3; // more commits than this in a run are one point
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const HAPPENED = new Set(['good', 'run', 'bad', 'info']); // the tones of a stage where something happened
const OF_STAGE = { local: 'commit', proof: 'proof', pushed: 'push', pr: 'pr', ci: 'ci', review: 'review', dev: 'merge', deployed: 'deploy', main: 'merge' };
const ON_BASE = new Set(['dev', 'deployed', 'main']);
const WORD = { cut: 'Started', commit: 'Commit', pull: 'Took in', rebase: 'Rebase', push: 'Push', pr: 'Pull request', ci: 'CI tests', merge: 'Merge', deploy: 'Deploy', proof: 'Local check', review: 'Review' };
const RESULT = { good: 'passed', bad: 'failed', run: 'running', off: 'cancelled', unread: 'not read' };
const UNREAD = { gh: 'GitHub not read', reflog: 'pushes not read', git: 'git not read' };

const own = (map, key) => (Object.hasOwn(map, key) ? map[key] : undefined); // a kind comes from outside: "constructor" is only an unknown one
const two = (n) => String(n).padStart(2, '0');
export const stamp = (ms) => { if (ms == null) return ''; const d = new Date(ms); return `${d.getDate()} ${MONTH[d.getMonth()]} ${two(d.getHours())}:${two(d.getMinutes())}`; };
export const since = (at, now) => { const m = Math.floor((now - at) / 60000); return m < 1 ? 'now' : m < 60 ? `${m} m` : m < 2880 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} d`; };
export const ago = (at, now) => { const s = since(at, now); return s === 'now' ? s : `${s} ago`; };
export const safeUrl = (u) => (typeof u === 'string' && u.startsWith('https://github.com/') ? u : null);
const time = (v) => (Number.isFinite(v) ? v : null);
const took = (ms) => { const m = Math.round(ms / 60000); return ms < 60000 ? `${Math.round(ms / 1000)} s` : m < 60 ? `${m} m` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} m` : ''}`; };
const short = (sha) => String(sha).slice(0, 8);
const toneOf = (result) => (/^(success|green|pass|good)/i.test(result ?? '') ? 'good' : /^(fail|red|bad|time|start|error)/i.test(result ?? '') ? 'bad' : /^cancel/i.test(result ?? '') ? 'off' : result === 'unread' ? 'unread' : 'run');
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
// The note beside a word that already says its start: "Cut" + "cut from dev" = "Cut from dev".
const REST = { cut: /^cut /i, pull: /^fast-forward to /, merge: /^merged (?=\S)/, rebase: /^rebased /, pr: /^PR #\d+ / };
const rest = (kind, note, lane) => { const start = own(REST, kind); const t = start ? note.replace(start, '') : note; return kind === 'merge' && lane === 'branch' ? t.replace(/ in$/, '') : kind === 'pull' ? t.replace(/ merged in$/, '').replace(/^(\S+) [0-9a-f]{8}$/, '$1') : t; };

// A text with a branch name in it, as nodes: it breaks after "/", "-" and "_", never inside a date, and is never cut.
export function breaks(document, text) {
  const whole = (t) => { const n = document.createElement('span'); n.className = 'bgwhole'; n.textContent = t; return n; }; // a browser breaks a date at its own hyphens
  const words = String(text).match(/(?:\d{4}-\d{2}-\d{2}|[^/_-])+[/_-]*|[/_-]+/g) ?? [];
  return words.flatMap((w, i) => [...(i ? [document.createElement('wbr')] : []), ...w.split(/(\d{4}-\d{2}-\d{2}[/_-]*)/).filter(Boolean).map((t) => (/^\d{4}-\d{2}-\d{2}/.test(t) ? whole(t) : t))]);
}
const NAMED = new Set(['cut', 'pull', 'merge', 'pr', 'rebase']); // the lines whose note names a branch: they get as many rows as it needs

// ---- the lines ----
const sec = (ms) => (time(ms) == null ? null : Math.floor(ms / 1000)); // the trail counts in seconds, all else in ms
const ms = (s) => (time(s) == null ? null : s * 1000); const keyAt = (name, s) => `${name}:${s ?? 'none'}`;
function eventRow(e) {
  const inward = e.kind === 'merge' && e.lane === 'branch'; // another branch came in: a pull, not the merge of this one
  const ci = e.kind === 'ci'; const tone = ci ? toneOf(e.result ?? e.run?.result) : null; const many = e.kind === 'commit' && e.count > 1;
  const word = many ? `${e.count} commits` : ci ? `${WORD.ci} ${e.result === 'queued' ? 'queued' : RESULT[tone]}` : e.kind === 'pr' && e.pr?.number ? `${WORD.pr} #${e.pr.number}` : inward ? WORD.pull : own(WORD, e.kind) ?? String(e.kind);
  const full = String((e.kind === 'commit' ? e.subject || e.note : e.note || e.pr?.title || e.subject) || ''); const run = e.run ? [e.run.name, Number.isFinite(e.run.ms) ? took(e.run.ms) : ''].filter(Boolean).join(', ') : '';
  const note = ci ? run || full : e.kind === 'push' && e.count > 0 ? [plural(e.count, 'commit'), full].filter(Boolean).join(', ') : many ? full.replace(/,? ?\d+ (older )?commits?( of [0-9a-f]{40})?/, '') : rest(e.kind, full, e.lane) || (inward || e.kind === 'pull' ? 'other work' : ''); // the trail alone does not know whose
  // By its second, so the line of the trail and the line of the event are the same one.
  return { key: keyAt(e.kind, sec(e.at)), kind: many ? 'group' : inward ? 'pull' : e.kind, inward, tone, lane: e.kind === 'cut' || e.lane === 'base' ? 'base' : 'branch', at: time(e.at), word, note, full, off: tone === 'unread', how: e.how, events: [e], stages: [], ahead: false };
}
// The points of the dial as events: they stand until the desk has read the whole life. trail.git: [kind, at in seconds, x], oldest first.
const fromTrail = (row) => (row.trail?.git ?? []).map(([k, at, x], i) => ({ kind: k, ...(time(at) == null ? {} : { at: ms(at) }), lane: ['cut', 'deploy'].includes(k) || isBaseMerge(row, i) ? 'base' : 'branch', note: '', ...(k === 'ci' ? { result: x } : k === 'pr' && x ? { pr: { number: x } } : {}) }));
const stepKey = ([id, at]) => keyAt(`step:${id || '?'}`, at);
// s: [role, at in seconds, ms, state, model, who] (who: the agent's name, when the desk has one)
function stepRow(s) {
  const [id, at, lasted, state, model, who] = s; const known = own(STEP_ROLES, id); const long = Number.isFinite(lasted) && lasted > 0 ? took(lasted) : '';
  return { key: stepKey(s), kind: 'step', role: known ? id : '?', state, tone: null, lane: 'work', model, lasted, at: ms(at), word: known?.word ?? NOBODY.word, note: [who, state === 'done' ? '' : state, long].filter(Boolean).join(', '), events: [], stages: [], ahead: false, step: true };
}
function cellRow(row, id, label, ahead) {
  const c = row.cells?.[id] ?? { word: 'none', tone: 'none', at: null, note: '' }; const known = HAPPENED.has(c.tone); const kind = OF_STAGE[id]; const status = ['proof', 'ci', 'review'].includes(id);
  return { key: `stage:${id}`, stage: id, stages: [id], kind, tone: status ? (c.tone === 'info' ? 'off' : c.tone) : null, cellTone: c.tone, lane: ON_BASE.has(id) ? 'base' : 'branch', at: c.tone === 'na' ? null : time(c.at), read: id === 'deployed' || c.tone === 'unknown',
    label, word: !known && c.note?.startsWith(c.word) ? '' : c.word, note: c.note ?? '', url: c.url, off: !known, events: [], ahead };
}

const well = (row, id) => ['proof', 'review'].includes(id) && ['good', 'info'].includes(row.cells?.[id]?.tone) && row.stuck?.stage !== id;
const PLAIN = { green: 'passed', red: 'failed', live: 'in use', 'older sha': 'older commit', differs: 'differs from GitHub' };
// A word of the desk in plain words: "failed A3", "5 unpushed".
export const plainWord = (word) => own(PLAIN, word) ?? String(word ?? '').replace(/^failed (?=\S+$)/, 'failed at step ').replace(/\bunpushed$/, 'not pushed');
const wellWords = (row) => ['proof', 'review'].filter((id) => well(row, id)).map((id) => `${WORD[OF_STAGE[id]]} ${plainWord(row.cells[id].word)}`);

// The lines, top to bottom. row: the branch on the dial; events: as the desk gives them, or null while it reads (then its nine stages stand);
// base: 'dev' or 'main'; open: the keys of the groups that show their commits.
export function graphRows({ row, stages, events: read = null, base = 'dev', open = new Set() }) {
  const alarm = row.stuck?.stage ?? null; const events = read?.length ? read : fromTrail(row);
  if (!events.length) {
    const here = Math.max(0, stages.findIndex((s) => s.id === (mergeStage(row) ?? row.at)));
    const trunk = Object.values(row.cells ?? {}).some((c) => c.s === 'trunk'); // a base branch is dev or main: it has no line that says it came into them
    return stages.map((s, i) => ({ ...cellRow(row, s.id, s.label, i > here || (['dev', 'main'].includes(s.id) && !HAPPENED.has(row.cells?.[s.id]?.tone)) /* in use without a merge */), now: i === here, alarm: alarm === s.id ? row.stuck.word : null })).filter((r) => !trunk || (r.stage !== 'dev' && r.stage !== 'main'));
  }
  const list = events.map(eventRow); const mergeAt = base === 'main' ? 'main' : 'dev'; const cells = row.cells ?? {};
  const last = (f) => list.findLast(f); const has = (id) => list.some((r) => r.stages.includes(id));
  const claim = (id, r) => { if (r) r.stages.push(id); };
  claim('pushed', last((r) => r.kind === 'push')); claim('pr', last((r) => r.kind === 'pr')); claim('ci', last((r) => r.kind === 'ci'));
  claim(mergeAt, last((r) => r.kind === 'merge' && r.lane === 'base')); claim('deployed', last((r) => r.kind === 'deploy'));
  // What only the row knows (a failed local proof, a PR while GitHub is not read) comes in after the last point that is not later. Nothing else moves.
  // A local proof or a review that is well needs no line: wellWords says it above the graph.
  for (const s of stages) {
    const c = cells[s.id]; if (s.id === 'local' || has(s.id) || !c || !HAPPENED.has(c.tone) || c.s === 'trunk' /* it is that line, nothing came into it */ || (time(c.at) == null && s.id !== 'deployed') || well(row, s.id)) continue;
    const r = { ...cellRow(row, s.id, s.label, false), label: null }; r.word = s.id === 'main' && r.word === 'merged' ? 'Merged into main' : [WORD[r.kind], plainWord(r.word)].filter(Boolean).join(' '); if (s.id === 'deployed') r.at = null; // that time is the read
    const i = r.at == null ? -1 : list.findLastIndex((x) => x.at != null && x.at <= r.at); list.splice(r.at == null ? list.length : Math.max(i + 1, list[0].kind === 'cut' ? 1 : 0), 0, r);
  }
  // The steps of the agents, each after the last point that is not later than its start.
  for (const s of row.trail?.steps ?? []) { const r = stepRow(s); const i = list.findLastIndex((x) => x.at != null && r.at != null && x.at <= r.at); list.splice(Math.max(i + 1, list[0].kind === 'cut' ? 1 : 0), 0, r); }
  const seen = new Map(); for (const r of list) { const n = seen.get(r.key) ?? 0; seen.set(r.key, n + 1); if (n) r.key = `${r.key}#${n}`; }
  // A long run of commits is one point, and so is a long run of steps.
  const out = []; for (let i = 0; i < list.length;) {
    const like = (r) => (list[i].step ? r.step : r.kind === 'commit' || r.kind === 'group'); let n = i; while (n < list.length && like(list[n])) n++;
    if (n - i <= FEW) { out.push(list[i]); i++; continue; }
    const run = list.slice(i, n); const count = run.reduce((k, r) => k + (r.events[0]?.count > 1 ? r.events[0].count : 1), 0); const key = `group:${run[0].key}`; const shown = open.has(key);
    const end = run.at(-1); const steps = Boolean(end.step);
    out.push({ key, kind: 'group', ...(steps ? { step: true, role: end.role, state: end.state } : {}), tone: null, lane: end.lane, at: end.at, word: steps ? roundWord(run.map((r) => r.role)) : `${count} commits`, note: steps ? stepCount(count) : end.events[0].count > 1 ? '' : end.note, events: [], stages: [], ahead: false, group: true, shown, members: run.map((r) => r.key) }); if (shown) out.push(...run.map((r) => ({ ...r, inner: true }))); i = n;
  }
  const newest = out.findLast((r) => ['commit', 'group', 'push'].includes(r.kind) && !r.step && !(r.inner && r.kind === 'group')) ?? out[0]; const commit = out.findLast((r) => !r.step && (r.kind === 'commit' || r.kind === 'group')); (commit ?? newest).stages.unshift('local');
  // One line for all that comes next. A closed branch and a trunk have no next, a stage this project does not have is left out.
  const closed = row.state === 'closed'; const trunk = !list.some((r) => r.kind === 'cut' || r.lane === 'branch'); const order = stagesOf(row); const next = closed || trunk || isComplete(row) ? [] : stages.toSorted((a, b) => order.indexOf(a.id) - order.indexOf(b.id)).filter((s) => ['pr', 'ci', 'dev', 'deployed', 'main'].includes(s.id) && !out.some((r) => r.stages.includes(s.id)) && cells[s.id]?.tone !== 'na' && !(mergeStage(row) && ['pr', 'ci'].includes(s.id)));
  const mark = alarm && out.findLast((r) => r.stages.includes(alarm)); if (mark) mark.alarm = row.stuck.word;
  const late = alarm && !mark ? row.stuck.word : null;
  if (next.length || late) out.push({ key: 'next', kind: 'next', tone: null, lane: next.length && next.every((s) => ON_BASE.has(s.id)) ? 'base' : 'branch', at: null, word: '', note: next.length ? `Not yet: ${next.map((s) => own(STAGE_NAMES, s.id) ?? s.label).join(', ')}` : '', alarm: late, events: [], stages: next.map((s) => s.id), ahead: true });
  const newestDone = out.findLast((r) => !r.ahead); if (newestDone) newestDone.now = true; const timed = out.findLast((r) => !r.ahead && r.at != null); if (timed) timed.latest = true;
  for (const r of out) r.stage = r.stages[0];
  return out;
}

// ---- where all stands ----
// The height of one line for so many of them: it fills the room when there are few, and is never under STEP.
export const stepFor = (n) => Math.max(STEP, Math.min(WIDEST, Math.floor(ROOM / Math.max(1, n))));
// rows: from graphRows; extra: { key: px } more height under a line (its open detail). Gives px from the top left of the lanes.
export function graphLayout(rows, { step = STEP, extra = {} } = {}) {
  let y = 0; const points = rows.map((r) => { const p = { key: r.key, x: X[r.lane], y: y + step / 2, top: y }; y += step + (extra[r.key] ?? 0); return p; });
  const lines = []; const curves = []; const out = { step, height: y, baseX: BASE, branchX: BRANCH, points, lines, curves }; if (!rows.length) return out;
  const line = (lane, y0, y1, dash) => { if (y1 > y0) lines.push({ lane, x: X[lane], y0, y1, dash }); };
  const bend = (kind, x0, y0, x1, y1, dash) => { const m = (y0 + y1) / 2; curves.push({ kind, lane: kind === 'pull' ? 'pull' : kind === 'other' || kind === 'work' ? kind : 'branch', dash, d: `M${x0} ${y0}C${x0} ${m} ${x1} ${m} ${x1} ${y1}` }); };
  // forked: there is a branch lane; a trunk has only the base.
  const cut = rows.findIndex((r) => r.kind === 'cut'); const forked = cut >= 0 || rows.some((r) => r.lane === 'branch' && !r.ahead); let from = null; let to = null; let dashTo = null; let goes = false; // the branch lane: solid from..to, dashed to dashTo
  const reach = (at, ahead) => { if (from == null) from = at; if (ahead) dashTo = Math.max(dashTo ?? 0, at); else to = Math.max(to ?? 0, at); };
  rows.forEach((r, i) => {
    const p = points[i]; const before = p.y - step;
    if (r.lane === 'branch') reach(p.y, r.ahead);
    if ((r.kind === 'pull' && !r.inward) || (r.kind === 'rebase' && r.lane === 'branch')) bend('pull', BASE, before, BRANCH, p.y, false);
    if (r.inward || (r.kind === 'merge' && r.lane === 'branch')) bend('other', OUTER, before, BRANCH, p.y, false);
    // A squash took the changes, not the line: no curve.
    if ((r.kind === 'merge' || (r.kind === 'next' && from != null)) && r.lane === 'base' && !goes) { goes = true; if (i && forked && r.how !== 'squash') { reach(before, r.ahead); bend('merge', BRANCH, before, BASE, p.y, r.ahead); } }
  });
  if (cut >= 0 && (from != null || rows.length > 1)) { const p = points[cut]; const end = p.y + step; const all = Math.max(to ?? 0, dashTo ?? 0); if (all >= end) { const dash = to == null; bend('cut', BASE, p.y, BRANCH, end, dash); from = end; if (to != null) to = Math.max(to, end); } }
  // The work lane leaves the branch before the first step and comes back after the last one, when the branch goes on.
  const first = rows.findIndex((r) => r.lane === 'work'); const end = rows.findLastIndex((r) => r.lane === 'work');
  if (first >= 0) {
    const y0 = points[first].y; const y1 = points[end].y; const on = from != null && from <= y0 - step; bend('work', on ? BRANCH : BASE, y0 - step, WORK, y0, false); if (on) to = Math.max(to ?? 0, y0 - step); line('work', y0, y1, false);
    if ((to ?? 0) > y1 + step / 2) bend('work', WORK, y1, BRANCH, Math.min(to, y1 + step), false);
  }
  if (from != null) { const mid = to ?? from; line('branch', from, mid, false); if (dashTo != null) line('branch', mid, dashTo, true); }
  const solid = rows.findLastIndex((r) => !r.ahead); const baseAhead = rows.findLastIndex((r) => r.ahead && r.lane === 'base');
  if (solid >= 0) line('base', 0, points[solid].y, false); if (baseAhead >= 0) line('base', solid >= 0 ? points[solid].y : 0, points[baseAhead].y, true);
  return out;
}

// ---- the points: the ONE table of kinds for this graph, the dial and both legends ----
// colour: a css variable (branch-graph.css sets it on .branches); word: what a legend says.
const kind = (word, colour) => Object.freeze({ word, colour }); const role = (word, id) => Object.freeze({ word, letter: letterOf(id) ?? '?', colour: id ? `--gs-${id}` : '--text-muted' });
export const EVENT_KINDS = Object.freeze({
  cut: kind('started', '--gk-cut'), commit: kind('commit', '--gk-commit'), group: kind('commits', '--gk-commit'), pull: kind('took in', '--gk-pull'), rebase: kind('rebase', '--gk-pull'), push: kind('push', '--gk-push'), pr: kind('pull request', '--gk-pr'),
  passed: kind('passed', '--status-good'), failed: kind('failed', '--status-critical'), cancelled: kind('cancelled', '--status-warn'), running: kind('running', '--status-warn'),
  merge: kind('merge', '--gk-merge'), deploy: kind('deploy', '--gk-deploy'), next: kind('next', '--gk-next'),
});
// The steps of the agents. They share one shape, a tag; the letter says which agent, the word and the colour say which step.
export const STEP_ROLES = Object.freeze({
  plan: role('Plan', 'plan'), check: role('Plan check', 'check'), context: role('Code read', 'context'), rewrite: role('Task brief', 'rewrite'), build: role('Build', 'build'),
  test: role('Tests written', 'test'), run: role('Tests run', 'run'), review: role('Review', 'review'), final: role('Final check', 'final'), rework: role('Fixes', 'rework'),
});
const NOBODY = role('Agent step'); // a step whose role nobody knows: not in the table, so no legend lists it
// What a round of agent steps did, in a word: its one role, or what the roles do together. roles: the ids of its steps.
export function roundWord(roles) {
  const ids = [...new Set(roles)]; const has = (...any) => any.some((id) => ids.includes(id));
  if (ids.length === 1 && own(STEP_ROLES, ids[0])) return STEP_ROLES[ids[0]].word;
  return has('rework') && !has('build') ? STEP_ROLES.rework.word : has('plan', 'check', 'rewrite', 'context', 'build') ? 'Plan and build' : 'Agent work';
}
export const stepCount = (n) => plural(n, 'agent step');
const IS_RUN = ['ci', 'proof', 'review']; const SAYS = { good: 'passed', bad: 'failed', off: 'cancelled' };
// The name in the table for { kind, tone or result } or { role }. An unknown kind looks like a commit.
export function keyOf(p) {
  if (p.role != null) return own(STEP_ROLES, p.role) ? p.role : '?';
  if (p.ahead || p.off || p.kind === 'next') return 'next';
  if (IS_RUN.includes(p.kind)) return SAYS[p.tone ?? toneOf(p.result)] ?? 'running';
  return own(EVENT_KINDS, p.kind) ? p.kind : 'commit';
}
const DISC = 'M0 -6.8A6.8 6.8 0 1 1 0 6.8A6.8 6.8 0 1 1 0 -6.8Z'; const TAG = 'M-3.5 -6.6H3.5Q6.6 -6.6 6.6 -3.5V3.5Q6.6 6.6 3.5 6.6H-3.5Q-6.6 6.6 -6.6 3.5V-3.5Q-6.6 -6.6 -3.5 -6.6Z'; const DIAMOND = 'M0 -6.8L6.8 0L0 6.8L-6.8 0Z';
const RING = (r) => `M0 ${-r}A${r} ${r} 0 1 1 0 ${r}A${r} ${r} 0 1 1 0 ${-r}Z`;
// Each kind as [class, path] parts in a box of 14: bgfill = its colour, bghole = a line in its colour round the ground, bgsign = a sign on the fill.
const PARTS = {
  cut: [['bghole', RING(5)]], commit: [['bgfill', RING(4.2)]], group: [['bghole', RING(6.6)], ['bgfill', RING(3.6)]], next: [['bghole', RING(4.5)]],
  pull: [['bgfill', DIAMOND]], rebase: [['bghole', DIAMOND], ['bgfill', RING(1.8)]], push: [['bgfill', 'M0 -6.4L6.4 5H-6.4Z']], pr: [['bghole', 'M-5 -5H5V5H-5Z'], ['bgfill', 'M-2 -2H2V2H-2Z']],
  passed: [['bgfill', DISC], ['bgsign', 'M-3 .3L-.8 2.5L3.2 -2.3']], failed: [['bgfill', 'M-5.7 -5.7H5.7V5.7H-5.7Z'], ['bgsign', 'M-2.6 -2.6L2.6 2.6M2.6 -2.6L-2.6 2.6']], cancelled: [['bgfill', DISC], ['bgsign', 'M-3.2 0H3.2']], running: [['bghole', RING(5.5)], ['bgfill', RING(2.4)]],
  merge: [['bgfill', DISC], ['bgsign', 'M-2.4 -3.4V3.6M-2.4 -2.4Q-2 1.4 3 1.2']], deploy: [['bgfill', 'M-3.5 -6.2H3.5L7 0L3.5 6.2H-3.5L-7 0Z']],
};
// One point as an svg <g>, its middle at x, y and r px from there to its edge.
// p: { kind, result | tone } or { role, state: running | done | failed }; letter: the letter of a step inside; count: a number inside (many commits folded).
export function drawPoint(document, { x = 0, y = 0, r = 7, letter = false, count = null, ...p }) {
  const key = keyOf(p); const step = p.role != null; const look = step ? own(STEP_ROLES, key) ?? NOBODY : EVENT_KINDS[key]; const g = el0(document, 'g', { class: 'bgmark', transform: `translate(${x} ${y}) scale(${Math.round(r / 7 * 1000) / 1000})`, style: `--k:var(${look.colour})` });
  if (step) { g.dataset.step = look === NOBODY ? 'unknown' : key; if (p.state) g.dataset.state = p.state; } else g.dataset.point = key;
  const parts = step ? [[p.state === 'running' ? 'bghole' : 'bgfill', TAG]] : count != null ? [['bgfill', DISC]] : PARTS[key]; for (const [cls, d] of parts) g.append(el0(document, 'path', { class: cls, d }));
  const inside = count ?? (step && letter ? look.letter : null); if (inside != null) { const t = el0(document, 'text', { class: p.state === 'running' ? 'bgletter bgopen' : 'bgletter', y: 3.2, 'text-anchor': 'middle', 'font-size': String(inside).length > 2 ? 6 : String(inside).length > 1 ? 7.5 : 9 }); t.textContent = String(inside); g.append(t); }
  return g;
}
const el0 = (document, tag, attrs, ...kids) => { const n = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); n.append(...kids); return n; };
// The same as a picture of its own, in a box of 20 px; pulse: the slow ring of the newest point; letter: the letter of an agent step inside (the dial has them close up, so only its legend asks).
export function point(document, p, pulse = false, letter = false) {
  return el0(document, 'svg', { class: 'bgdot', viewBox: '-10 -10 20 20', 'aria-hidden': 'true' }, ...(pulse ? [el0(document, 'circle', { r: 9, class: 'bgpulse' })] : []), drawPoint(document, { kind: p.kind, role: p.role, tone: p.tone, result: p.result, state: p.state, ahead: p.ahead, off: p.off, letter }));
}
const LEGEND = [...Object.keys(EVENT_KINDS).filter((k) => k !== 'next' && k !== 'group')]; const LIKE = { passed: 'good', failed: 'bad', cancelled: 'off', running: 'run' };

// ---- on the page ----
// opts: { document, now(), win }. Gives { el (the part that scrolls), legend, note, set({ row, stages, events, base, whole, unread, tint, at }), homes(), relayout(), toEnd(), quiet(), destroy() }.
// set() keeps what is open and the place; the page asks for the end (the newest point) itself.
export function drawGraph(opts = {}) {
  const document = opts.document ?? globalThis.document; const now = opts.now ?? (() => Date.now());
  const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids.filter((k) => k != null && k !== '')); return n; };
  const box = el('div', 'bgbox'); const list = el('ol', 'bdline bglist'); const card = el('div', 'bgcard'); card.hidden = true; card.setAttribute('aria-hidden', 'true'); box.append(list, card);
  const legend = el('div', 'bglegend'); const quietNote = el('span', 'bgunread');
  let state = null; let rows = []; let drawn = []; let layout = null; let opened = null; const groups = new Set(); let stop = null; // opened: the key of the line whose detail shows; stop: the key that holds the tab stop
  let art = null; let pointed = null; let clicked = null; // the line of the clicked point; { spot, key }: its key, taken once, for a place in the trail moves when the oldest entry goes

  // The line of a point of the dial, { lane: 'git' | 'work', kind, i: its place in the trail }: by its time, else the same kind counted from the newest.
  // A folded one gives its group; null when it has no line.
  const byKey = (key) => rows.find((r) => r.key === key) ?? rows.find((r) => r.members?.includes(key)) ?? null;
  const keyOfSpot = ({ lane, i }) => {
    const trail = lane === 'work' ? state.row.trail?.steps : state.row.trail?.git; const p = trail?.[i]; if (!p) return null; const id = (q) => (lane === 'work' ? stepKey(q) : keyAt(q[0], q[1]));
    const twin = trail.slice(0, i).filter((q) => id(q) === id(p)).length; const key = `${id(p)}${twin ? `#${twin}` : ''}`; if (byKey(key)) return key;
    const back = trail.slice(i + 1).filter((q) => q[0] === p[0]).length; return rows.filter((r) => (lane === 'work' ? r.step && !r.group && r.role === (own(STEP_ROLES, p[0]) ? p[0] : '?') : r.kind === p[0])).at(-1 - back)?.key ?? null;
  };
  const find = (spot) => { const key = keyOfSpot(spot); return key == null ? null : byKey(key); };
  const facts = (r) => {
    const out = []; const add = (name, ...kids) => { const k = kids.filter((x) => x != null && x !== ''); if (k.length) out.push(el('div', 'bgfact', el('span', 'bgkey', name), el('span', '', ...k))); };
    const link = (text, url) => { const u = safeUrl(url); if (!u) return el('span', '', text); const a = el('a', '', text); a.setAttribute('href', u); a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); return a; };
    const e = r.events[0]; const text = r.full ?? r.note; if (text && !r.step && text !== e?.subject && !(e?.run && e.kind === 'ci')) out.push(el('div', 'bgfact', ...breaks(document, text)));
    if (r.url) add('Open', link('on GitHub', r.url)); if (r.step) { add('State', r.state); if (Number.isFinite(r.lasted)) add('Took', took(r.lasted)); add('Model', r.model); } if (!e) return out;
    if (e.subject) out.push(el('div', 'bgfact', e.subject)); if (e.pr) add('PR', link([e.pr.number && `#${e.pr.number}`, e.pr.title].filter(Boolean).join(' '), e.pr.url));
    if (e.run) { add('Run', link([e.run.name, RESULT[r.tone]].filter(Boolean).join(', '), e.run.url)); if (Number.isFinite(e.run.ms)) add('Took', took(e.run.ms)); }
    add('By', e.author); const sha = e.sha && el('span', 'bgsha', short(e.sha)); if (sha) sha.title = e.sha; add('Commit', sha);
    if (e.from && e.to) add('From', el('span', 'bgsha', short(e.from)), ' to ', el('span', 'bgsha', short(e.to))); else if (e.from) add('From', /^[0-9a-f]{12,}$/.test(e.from) ? el('span', 'bgsha', short(e.from)) : e.from);
    if (e.kind === 'push' && e.count > 0) add('Pushed', plural(e.count, 'commit'));
    const n = Array.isArray(e.files) ? e.files.length : e.files; if (Number.isFinite(n)) add('Changed', plural(n, 'file'));
    return out;
  };
  const said = (r) => [r.label, r.word, r.alarm].filter(Boolean).join(', ');
  const when = (r) => (r.at == null ? '' : `${r.read ? 'read ' : ''}${stamp(r.at)}`);
  const press = (r) => { quiet(); if (r.kind === 'next') return; if (r.group) { if (groups.has(r.key)) { groups.delete(r.key); if (r.members.includes(opened)) opened = null; } else groups.add(r.key); } else opened = opened === r.key ? null : r.key; stop = r.key; draw(true); const d = drawn.find((x) => x.r.key === r.key); d?.b.focus({ preventScroll: true }); d?.li.scrollIntoView?.({ block: 'nearest' }); };
  // Only a branch name gets places to break: a <wbr> breaks a line also where wrapping is off. Every other note is one row, cut, with its whole text as the tooltip.
  const titleOf = (r) => (r.step && !r.group ? [r.word, r.note, r.model].filter(Boolean).join(', ') : r.full || r.note); // the model of a step stands only here and in its detail
  const noteOf = (r, named) => { const n = el('span', 'bdnote', ...(named ? breaks(document, r.note) : [r.note])); if (!named) n.title = titleOf(r); return n; };
  const line = (r) => {
    const li = el('li', r.off ? 'bdoff' : ''); if (r.stage) li.dataset.stage = r.stage; if (r.cellTone) li.dataset.tone = r.cellTone; li.dataset.way = r.ahead ? 'ahead' : 'done'; li.dataset.kind = r.kind; if (r.inner) li.dataset.inner = '1'; if (r.step) li.dataset.step = r.role; const named = NAMED.has(r.kind) && !(r.events[0] && !r.events[0].note); if (named) li.dataset.wrap = '1';
    if (r.alarm) li.dataset.stuck = r.tone === 'bad' ? 'bad' : '1'; if (r.now) li.dataset.now = '1'; if (state.at && (typeof state.at === 'string' ? r.stages.includes(state.at) : r === pointed)) li.dataset.at = '1';
    const mine = point(document, r.step ? { role: r.role, state: r.state } : r, Boolean(r.now) || r.state === 'running');
    const b = el('button', 'bgrow', el('span', 'bdtime', when(r) ? el('span', 'bdwhen', when(r)) : null), mine,
      el('span', 'bdtext', r.label ? el('span', 'bdlabel', r.label) : null, r.label ? ' ' : null, r.word && !(r.alarm && r.kind === 'ci') && !(r.kind === 'commit' && r.events[0]?.subject) /* the mark says it, the subject needs the room */ ? el('span', 'bdword', r.label ? plainWord(r.word) : r.word) : null, r.alarm ? ' ' : null, r.alarm ? el('span', 'bgalarm', r.kind === 'ci' ? plainWord(r.word) : r.alarm /* how long it waits is in the sentence at the top */) : null, r.note ? ' ' : null, r.note ? noteOf(r, named) : null));
    b.setAttribute('type', 'button'); b.dataset.key = `g:${r.key}`; const shows = r.group ? r.shown : opened === r.key; if (r.kind !== 'next') b.setAttribute('aria-expanded', String(Boolean(shows)));
    b.setAttribute('aria-label', [said(r), when(r), r.note].filter(Boolean).join(', ')); if (r.step && !r.group) b.title = titleOf(r); b.addEventListener('click', () => press(r));
    li.append(b); let more = null; if (!r.group && opened === r.key) { const f = facts(r); more = el('div', 'bgmore', ...(f.length ? f : [el('div', 'bgfact', 'No more is known')])); li.append(more); }
    return { r, li, b, mine, more };
  };
  const drawArt = () => {
    const extra = {}; for (const d of drawn) if (d.more || d.li.dataset.wrap) extra[d.r.key] = d.li.offsetHeight > 0 ? d.li.offsetHeight - layout.step : d.more ? d.more.children.length * 18 + 8 : 0;
    layout = graphLayout(rows, { step: layout.step, extra }); const svg = el0(document, 'svg', { class: 'bgart', width: LANES, height: layout.height, 'aria-hidden': 'true' });
    for (const l of layout.lines) { const p = el0(document, 'path', { class: 'bglane', d: `M${l.x} ${l.y0}V${l.y1}` }); p.dataset.lane = l.lane; if (l.dash) p.dataset.dash = '1'; svg.append(p); }
    for (const c of layout.curves) { const p = el0(document, 'path', { class: 'bglane', d: c.d }); p.dataset.lane = c.lane; p.dataset.curve = c.kind; if (c.dash) p.dataset.dash = '1'; svg.append(p); }
    if (art) art.remove(); art = svg; list.append(svg);
  };
  const stopAt = (d) => { for (const x of drawn) x.b.setAttribute('tabindex', x === d ? '0' : '-1'); if (d) stop = d.r.key; };
  function draw(same = false) {
    const { row, stages, events, base } = state; const shut = graphRows({ row, stages, events, base }); rows = graphRows({ row, stages, events, base, open: groups });
    const step = same && layout ? layout.step : stepFor(shut.length); layout = { step }; list.style.setProperty('--step', `${step}px`); const lost = opened != null && !rows.some((r) => r.key === opened);
    if (lost) { const g = rows.find((r) => r.members?.includes(opened)); if (g) { groups.add(g.key); rows = graphRows({ row, stages, events, base, open: groups }); } else opened = null; } // one commit more folded its run: that group opens
    const spot = state.at && typeof state.at !== 'string' ? state.at : null; if (clicked?.spot !== (spot ?? undefined)) clicked = spot ? { spot, key: keyOfSpot(spot) } : null; pointed = clicked?.key != null ? byKey(clicked.key) : null; const top = box.scrollTop; drawn = rows.map(line); for (const [i, d] of drawn.entries()) d.mine.setAttribute('style', `--x:${X[rows[i].lane]}px`);
    art = null; list.replaceChildren(...drawn.map((d) => d.li)); drawArt(); box.scrollTop = top; stopAt(drawn.find((d) => d.r.key === stop) ?? drawn.find((d) => d.r.now) ?? drawn[0]);
    const real = events?.length || row.trail?.git?.length; const kinds = new Set(real ? drawn.map((d) => d.mine.querySelector('[data-point]')?.dataset.point).map((k) => (k === 'group' ? 'commit' : k)) : []);
    legend.replaceChildren(...LEGEND.filter((k) => kinds.has(k)).map((k) => { const s = el('span', 'bgsaid', point(document, LIKE[k] ? { kind: 'ci', tone: LIKE[k] } : { kind: k }), EVENT_KINDS[k].word); s.dataset.legend = k; return s; }), ...(real && rows.some((r) => r.step) ? [el('span', 'bgsaid', point(document, { role: 'build' }), 'agent step')] : []));
    const unread = (state.unread ?? []).map((u) => own(UNREAD, u)).filter(Boolean);
    const older = [['steps', 'steps'], ...(events?.length ? [] : [['git', 'points']])].filter(([k]) => row.trail?.more?.[k] > 0).map(([k, w]) => `${row.trail.more[k]} older ${w}`);
    quietNote.textContent = real ? [...wellWords(row), ...older, ...(unread.length ? unread : state.whole === false ? ['not all shown'] : [])].join(', ') : '';
  }

  // The small card of a point, with the whole note
  function quiet() { card.hidden = true; }
  const hover = (ev) => {
    const d = drawn.find((x) => x.b.contains(ev.target)); if (!d || d.more) { quiet(); return; }
    card.replaceChildren(el('div', 'bgcardh', point(document, d.r.step ? { role: d.r.role, state: d.r.state } : d.r), said(d.r) || 'Next'), ...(when(d.r) ? [el('div', '', when(d.r))] : []), ...(d.r.full || d.r.note ? [el('div', '', ...breaks(document, d.r.full || d.r.note))] : [])); card.hidden = false;
    const r = d.b.getBoundingClientRect(); const k = card.getBoundingClientRect(); const high = document.documentElement?.clientHeight ?? 1080; const under = r.bottom + 4;
    card.style.setProperty('left', `${Math.round(r.left + r.width / 2 + LANES / 2)}px`); card.style.setProperty('top', `${Math.round(under + k.height > high - 8 ? r.top - k.height - 4 : under)}px`);
  };
  list.addEventListener('pointerover', hover); list.addEventListener('pointerout', quiet); list.addEventListener('focusin', (ev) => { const d = drawn.find((x) => x.b.contains(ev.target)); if (d) stopAt(d); }); list.addEventListener('focusout', quiet); box.addEventListener('scroll', quiet);
  list.addEventListener('keydown', (ev) => {
    const i = drawn.findIndex((x) => x.b === ev.target); if (i < 0 || ev.altKey || ev.ctrlKey || ev.metaKey) return; const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: drawn.length - 1 }[ev.key]; if (to === undefined) return;
    ev.preventDefault(); ev.stopPropagation(); const d = drawn[Math.max(0, Math.min(drawn.length - 1, to))]; stopAt(d); d.b.focus({ preventScroll: true }); d.li.scrollIntoView?.({ block: 'nearest' }); hover({ target: d.b });
  });
  const Watch = opts.win?.ResizeObserver; let width = null; const watch = Watch ? new Watch(() => { const w = box.clientWidth; if (width != null && w !== width && state) drawArt(); width = w; }) : null; watch?.observe(box);

  return {
    el: box, list, legend, note: quietNote,
    lineOf(spot) { const r = find(spot); return drawn.find((d) => d.r === r) ?? null; },
    // Opens the detail of that point, and its group when it is folded.
    openAt(spot) { state.at = spot; clicked = { spot, key: keyOfSpot(spot) }; let r = find(spot); if (r?.group && !r.shown) { groups.add(r.key); rows = graphRows({ ...state, open: groups }); r = find(spot); } if (r && !r.group && r.kind !== 'next') opened = r.key; draw(true); drawn.find((d) => d.r === pointed)?.li.scrollIntoView?.({ block: 'nearest' }); }, set(next) { state = { ...state, ...next }; draw(); }, quiet,
    lanes: () => art, lines: () => drawn.map((d) => ({ li: d.li, mine: d.mine, stages: d.r.stages, r: d.r, d })),
    measure() { if (drawn.length) drawArt(); }, // an open detail and a long name have their height only on the page
    toEnd() { box.scrollTop = box.scrollHeight ?? 0; }, clear() { groups.clear(); opened = null; stop = null; }, destroy() { watch?.disconnect(); },
  };
}
