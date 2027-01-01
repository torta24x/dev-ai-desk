// T-0007 (built 2026-11-21, brought onto main 2027-01-01): the live stage strip of one task: its steps in order, which one it is on, since when, and why it is blocked.
// The board status gives the step; fields.step overrides it; recent tool calls in the transcript refine Build and
// Review (a test run is Test, git push is Push, gh pr is PR, CI checks are CI) but never move a step back.
export const DEFAULT_STEPS = ['Brief', 'Plan', 'Build', 'Test', 'Review', 'Push', 'PR', 'CI', 'Merge', 'Deploy'];
export const STEP_MAX = 24, STEPS_MAX = 14, REASON_MAX = 160;
const BY_STATUS = { inbox: 'Brief', ready: 'Plan', building: 'Build', paused: 'Build', review: 'Review', waiting_owner: 'Merge' };
const REFINED = new Set(['building', 'review']); // the agent's own steps; owner steps (Merge) take no transcript evidence
const EVIDENCE = { test: 'Test', push: 'Push', pr: 'PR', ci: 'CI' };
const PLAIN = /^(?:(?![\u200C\u200D])[^\p{Cc}\p{Zl}\p{Zp}\p{Cf}]|[\u200C\u200D])+$/u;

// A list of steps is 1 to 14 plain one-line names of up to 24 characters; anything else is not a list.
export const validSteps = (v) => Array.isArray(v) && v.length >= 1 && v.length <= STEPS_MAX
  && v.every((s) => typeof s === 'string' && s.trim() && s.length <= STEP_MAX && PLAIN.test(s));
export const stepList = (fields, configSteps) => (validSteps(fields?.steps) ? fields.steps : validSteps(configSteps) ? configSteps : DEFAULT_STEPS);

export function stepWords(ms) {
  if (ms == null || !Number.isFinite(ms)) return '';
  const m = Math.floor(ms / 60_000);
  if (m < 1) return 'under 1 min';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
  return h % 24 ? `${Math.floor(h / 24)} d ${h % 24} h` : `${Math.floor(h / 24)} d`;
}

const find = (steps, name) => (name ? steps.findIndex((s) => s.toLowerCase() === String(name).toLowerCase()) : -1);
// A step the list does not have (Review in Brief, Build, Ship): the last step before it that the list does have;
// a list with no default names at all (Design, Code, Ship): the place of the status in the board order.
const ORDER = ['inbox', 'ready', 'building', 'review', 'waiting_owner'];
function indexFor(steps, name, status) {
  const i = find(steps, name); if (i >= 0) return i;
  const want = DEFAULT_STEPS.indexOf(name); let best = -1;
  steps.forEach((s, j) => { const d = DEFAULT_STEPS.findIndex((x) => x.toLowerCase() === s.toLowerCase()); if (d >= 0 && d <= want) best = j; });
  if (best >= 0) return best;
  const o = ORDER.indexOf(status === 'paused' ? 'building' : status);
  return o < 0 ? 0 : Math.round((o / (ORDER.length - 1)) * (steps.length - 1));
}
const time = (v) => { const t = typeof v === 'number' ? v : Date.parse(v ?? ''); return Number.isFinite(t) ? t : null; };
function reasonOf(blocker, agentBlocked) {
  const what = blocker && typeof blocker === 'object' && typeof blocker.what === 'string' && blocker.what.trim() ? blocker.what
    : blocker ? 'blocked' : agentBlocked ? String(agentBlocked) : null;
  // one plain line: no controls or invisible format marks (bidi overrides could reorder the words on screen)
  return what == null ? null : what.replace(/(?:[\p{Cc}\p{Zl}\p{Zp}]|(?![\u200C\u200D])\p{Cf})+/gu, ' ').replace(/ {2,}/g, ' ').trim().slice(0, REASON_MAX) || 'blocked';
}

// ticket: { status, movedAt, fields } or null for a session with no ticket; evidence: { step, at } from the transcript.
export function stageFor({ ticket = null, evidence = null, agentBlocked = null, startedAt = null, configSteps = null, now = Date.now() } = {}) {
  const status = ticket?.status ?? null;
  if (status === 'duplicate') return null;
  const f = ticket?.fields ?? {};
  const names = stepList(f, configSteps);
  const done = status === 'done';
  let cur = indexFor(names, BY_STATUS[status] ?? 'Build', status ?? 'building'); let since = time(ticket?.movedAt) ?? time(startedAt); let source = ticket ? 'status' : 'transcript';
  const ev = EVIDENCE[evidence?.step];
  if (!done && (!ticket || REFINED.has(status)) && ev && find(names, ev) > cur) { cur = find(names, ev); since = time(evidence.at) ?? since; source = 'transcript'; }
  if (!done && find(names, f.step) >= 0) { cur = find(names, f.step); since = time(f.stepAt) ?? since; source = 'step'; }
  const reason = done ? null : reasonOf(f.blocker, agentBlocked);
  const steps = names.map((name, i) => ({ name, state: done || i < cur ? 'done' : i > cur ? 'next' : reason ? 'blocked' : 'current' }));
  const sinceMs = done || since == null ? null : Math.max(0, now - since);
  return { steps, current: done ? null : names[cur], sinceMs, sinceWords: stepWords(sinceMs), reason, source };
}
