// T-0248 steps 2-5 (Tell, Save, Switch gate, Resume plan): pure functions over the stop record (PLAN 6).
// Owner words (2026-12-24): "I'll ... reset the account for this." / "no need for us dedicatedly right now
// changing the account for now."
// Pure: no command, no file, no network. Imports node:crypto and the sibling leaf ./limit-detect.mjs (judgeResume).
// Gate (PLAN 8.1 + check-r1 C1, C2, C5): desk door = signed-in owner, no word, no code; skill door only when
// POLICY.skillSwitch is true (default false: answers desk_only). The code hash may be null until `tell`.
import crypto from 'node:crypto';
import { classify, BUSY } from './limit-detect.mjs';

// The one place for F3a (warnPct null), the tell rules and G1 (skillSwitch). Callers may pass { policy } instead.
export const POLICY = {
  tellKinds: ['usage-limit', 'expiry'],
  tellAfterPasses: { 'rate-limit': 3, other: 3 },
  warnPct: null,
  codeTtlMs: 12 * 3600_000,
  skillSwitch: false,
};
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const WORD_RE = /^\s*switch account ([A-Za-z0-9_-]{1,40}) ([A-HJ-NP-Z2-9]{6})\s*$/i;
export const STEPS = ['Detect', 'Tell', 'Save', 'Switch', 'Resume'];
export const STATES = ['open', 'saved', 'told', 'switch_asked', 'switched', 'resumed', 'closed'];
export const OWNER_SWITCH_FIX = 'Owner: open the desk, Machines, Limits, Switch';
export const FIXES = {
  owner_word_missing: 'The owner types: switch account <slot> <code shown in chat> (run tell first for a code)',
  bad_word: 'Use the exact form: switch account <slot> <6-character code>',
  wrong_code: 'Use the code of the last tell message for this stop',
  expired: 'The code is older than 12 h: run tell --stop <id> for a new code',
  used: 'The code was used once already: run tell --stop <id> for a new code',
  no_stop: 'No open stop record: run check, then save',
  unknown_slot: 'Pick a slot from cc-account list',
  same_slot: 'That slot is the current account: pick another slot, or wait for the reset',
  slot_mismatch: 'The --to slot and the slot in the owner word differ: use the slot of the word',
  rotate_on: 'Watchdog rotate is on: unset CC_WATCHDOG_ROTATE and remove it from the crontab line',
  desk_only: OWNER_SWITCH_FIX,
};
export const REFUSALS = Object.keys(FIXES);

const RANK = { 'usage-limit': 4, expiry: 3, 'rate-limit': 2, other: 1 };
const OPEN_STATES = ['saved', 'told', 'switch_asked'];
const SHELLS = ['bash', 'zsh', 'sh', 'fish', 'dash'];
const LINE_OK = /^[A-Za-z0-9 -]{1,80}$/;
const NOTE_MAX = 100, BLOCK_MAX = 300;
const OWNER = '\u{1F477}', STUCK = '\u{1F6AB}';

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
export const hashCode = (code) => sha256(`limit-code:${String(code).toUpperCase()}`);
const cut = (s, n) => { const t = String(s ?? ''); return t.length <= n ? t : `${t.slice(0, n - 3)}...`; };

// Banned strings (PLAN 3), built from parts so this file does not hold them.
const BANNED = [['.creden', 'tials.json'], ['claude-acc', 'ounts'], ['access', 'Token'], ['refresh', 'Token'],
  ['claudeAi', 'Oauth'], ['Bear', 'er '], ['find-generic-', 'password'], ['account ', 'next']].map((p) => p.join(''));
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const HOME_PATH = /^\/(?:home|Users)\/[^/]+/;

// One open record per key: sha256 of sorted session|kind|scope|resetText.
export function stopKey(hits) {
  const lines = (Array.isArray(hits) ? hits : []).map((h) => [h?.session, h?.kind, h?.scope, h?.resetText].map((v) => v ?? '').join('|'));
  return sha256(lines.sort().join('\n'));
}

// Should this hit be told now? Tell kinds at once; rate-limit and other after their pass count.
export function shouldTell(hit, passes = 1) {
  if (!hit || hit.stopped !== true) return false;
  if (POLICY.tellKinds.includes(hit.kind)) return true;
  const need = POLICY.tellAfterPasses[hit.kind];
  return Number.isFinite(need) && passes >= need;
}

export function issueCode(rand = crypto.randomInt) {
  let code = '';
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[rand(CODE_ALPHABET.length)];
  return { code, hash: hashCode(code) };
}

function bestHit(hits) {
  let best = null;
  for (const h of hits) if (!best || (RANK[h.kind] ?? 0) > (RANK[best.kind] ?? 0)) best = h;
  return best;
}

const pad2 = (n) => String(n).padStart(2, '0');
function idOf(now, key) {
  const d = new Date(now);
  return `LS-${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}-${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}-${key.slice(0, 4)}`;
}
// The run's home becomes ~/...; any other /home/<u> or /Users/<u> becomes ~other/... (no user name kept).
const tilde = (dir, home) => {
  if (typeof dir !== 'string') return dir ?? null;
  if (home && (dir === home || dir.startsWith(`${home}/`))) return `~${dir.slice(home.length)}`;
  return dir.replace(HOME_PATH, '~other');
};
const USAGE_KEYS = ['fiveHourPct', 'weekPct', 'fiveHourResetsAt', 'weekResetsAt', 'at', 'note'];

// hits: classify results plus session facts -> the record of PLAN 6 (state saved).
export function buildRecord({ machine, slot = null, hits = [], usage = null, now = Date.now(), codeHash = null, id = null, home = null } = {}) {
  const list = (Array.isArray(hits) ? hits : []).filter(Boolean);
  const key = stopKey(list);
  const best = bestHit(list) ?? {};
  const sessions = list.map((h) => ({
    session: h.session ?? null, pane: h.pane ?? null, dir: tilde(h.dir, home), branch: h.branch ?? null,
    head: h.head ?? null, dirty: Number.isFinite(h.dirty) ? h.dirty : null, sessionId: h.sessionId ?? null,
    paneCommand: h.paneCommand ?? null, ticket: h.ticket ?? null, line: h.line ?? null,
    agents: (Array.isArray(h.agents) ? h.agents : []).map((a) => ({ id: a?.id ?? null, description: a?.description ?? null })),
    state: 'stopped', resume: null,
  }));
  const tickets = new Set(sessions.map((s) => s.ticket).filter(Boolean)).size;
  return {
    v: 1, id: id ?? idOf(now, key), machine: machine ?? null, state: 'saved', key,
    kind: best.kind ?? null, scope: best.scope ?? null, detectedAt: now,
    resetText: best.resetText ?? null, resetTz: best.resetTz ?? null, resetsAt: best.resetsAt ?? null,
    usage: usage ? Object.fromEntries(USAGE_KEYS.map((k) => [k, usage[k] ?? null])) : null,
    account: { slot: slot ?? null },
    sessions,
    told: null,
    gate: { codeHash: codeHash ?? null, issuedAt: codeHash ? now : null, expiresAt: codeHash ? now + POLICY.codeTtlMs : null,
      usedAt: null, door: null, relayedBy: null },
    switch: null, resume: null,
    log: [{ at: now, step: 3, note: `saved ${sessions.length} session${sessions.length === 1 ? '' : 's'}, ${tickets} ticket${tickets === 1 ? '' : 's'}` }],
  };
}

const SHAPE = {
  top: ['v', 'id', 'machine', 'state', 'key', 'kind', 'scope', 'detectedAt', 'resetText', 'resetTz', 'resetsAt', 'usage',
    'account', 'sessions', 'told', 'gate', 'switch', 'resume', 'log'],
  usage: USAGE_KEYS, account: ['slot'],
  session: ['session', 'pane', 'dir', 'branch', 'head', 'dirty', 'sessionId', 'paneCommand', 'ticket', 'line', 'agents', 'state', 'resume'],
  agent: ['id', 'description'], told: ['at', 'via', 'passes'],
  gate: ['codeHash', 'issuedAt', 'expiresAt', 'usedAt', 'door', 'relayedBy'],
  switch: ['from', 'to', 'at', 'door', 'verified', 'problem'], resume: ['at', 'results'],
  result: ['session', 'pane', 'result', 'why'], log: ['at', 'step', 'note'],
};
const RESULTS = ['running', 'still_stopped', 'skipped_busy', 'manual', 'failed'];
const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
const numOrNull = (v) => v === null || Number.isFinite(v);

// -> list of error strings ([] = valid).
export function validateRecord(rec) {
  const errs = [];
  if (!isObj(rec)) return ['record is not an object'];
  const keys = (o, allowed, where) => { for (const k of Object.keys(o)) if (!allowed.includes(k)) errs.push(`${where}: key ${k} not allowed`); };
  const sub = (o, allowed, where, nullable = true) => {
    if (o === null && nullable) return false;
    if (!isObj(o)) { errs.push(`${where}: not an object`); return false; }
    keys(o, allowed, where); return true;
  };
  keys(rec, SHAPE.top, 'record');
  for (const k of SHAPE.top) if (!(k in rec)) errs.push(`record: key ${k} missing`);
  if (rec.v !== 1) errs.push('v: must be 1');
  if (typeof rec.id !== 'string' || !/^LS-\d{8}-\d{4}-[0-9a-f]{4}$/.test(rec.id)) errs.push('id: bad form');
  if (!STATES.includes(rec.state)) errs.push('state: unknown');
  if (typeof rec.key !== 'string' || !/^[0-9a-f]{64}$/.test(rec.key)) errs.push('key: not sha256');
  if (!(rec.kind in RANK)) errs.push('kind: unknown');
  if (rec.scope !== null && rec.scope !== 'account' && !(typeof rec.scope === 'string' && /^model:.+/.test(rec.scope))) errs.push('scope: bad');
  for (const k of ['detectedAt', 'resetsAt']) if (!numOrNull(rec[k])) errs.push(`${k}: not a number`);
  sub(rec.usage, SHAPE.usage, 'usage');
  if (sub(rec.account, SHAPE.account, 'account', false) && rec.account.slot !== null && !/^[A-Za-z0-9_-]{1,40}$/.test(String(rec.account.slot))) errs.push('account.slot: not a slot name');
  if (!Array.isArray(rec.sessions)) errs.push('sessions: not a list');
  else rec.sessions.forEach((s, i) => {
    if (!sub(s, SHAPE.session, `sessions[${i}]`, false)) return;
    if (typeof s.dir === 'string' && HOME_PATH.test(s.dir)) errs.push(`sessions[${i}].dir: home path, use ~`);
    if (!Array.isArray(s.agents)) errs.push(`sessions[${i}].agents: not a list`);
    else s.agents.forEach((a, j) => sub(a, SHAPE.agent, `sessions[${i}].agents[${j}]`, false));
  });
  sub(rec.told, SHAPE.told, 'told');
  sub(rec.gate, SHAPE.gate, 'gate', false);
  if (sub(rec.switch, SHAPE.switch, 'switch') && !['skill', 'desk'].includes(rec.switch.door)) errs.push('switch.door: unknown');
  if (sub(rec.resume, SHAPE.resume, 'resume')) {
    if (!Array.isArray(rec.resume.results)) errs.push('resume.results: not a list');
    else rec.resume.results.forEach((r, i) => { if (sub(r, SHAPE.result, `resume.results[${i}]`, false) && !RESULTS.includes(r.result)) errs.push(`resume.results[${i}].result: unknown`); });
  }
  if (!Array.isArray(rec.log)) errs.push('log: not a list');
  else rec.log.forEach((l, i) => sub(l, SHAPE.log, `log[${i}]`, false));
  const walk = (v, where) => {
    if (typeof v === 'string') {
      if (BANNED.some((b) => v.includes(b))) errs.push(`${where}: banned text`);
      if (EMAIL.test(v)) errs.push(`${where}: email`);
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${where}[${i}]`));
    else if (isObj(v)) for (const [k, x] of Object.entries(v)) { walk(k, `${where}.key`); walk(x, `${where}.${k}`); }
  };
  walk(rec, 'record');
  return errs;
}

// Wall time of an epoch in a zone: "14:30" or "Sat 09:00".
function wall(ts, tz, withDay = false) {
  if (!Number.isFinite(ts)) return null;
  const opt = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...(withDay ? { weekday: 'short' } : {}) };
  try { return new Intl.DateTimeFormat('en-GB', { ...opt, ...(tz ? { timeZone: tz } : {}) }).format(new Date(ts)).replace(',', ''); }
  catch { return new Intl.DateTimeFormat('en-GB', opt).format(new Date(ts)).replace(',', ''); }
}
const resetWord = (rec) => wall(rec?.resetsAt, rec?.resetTz) ?? rec?.resetText ?? 'unknown';
const pctWord = (n) => (Number.isFinite(n) ? `${n}%` : 'n/a');
function figures(rec) {
  const u = rec?.usage ?? {};
  const five = wall(u.fiveHourResetsAt, rec?.resetTz), week = wall(u.weekResetsAt, rec?.resetTz, true);
  return `5 h ${pctWord(u.fiveHourPct)}${five ? ` (resets ${five})` : ''}, 7 d ${pctWord(u.weekPct)}${week ? ` (resets ${week})` : ''}`;
}
const LEADS = { 'usage-limit': 'Usage limit hit', expiry: 'Sign-in expired', 'rate-limit': 'Rate limit hit', other: 'API stop' };

// Step 2: the one owner message. code = the code from issueCode at `tell` (skill door only), else null.
export function ownerMessage(rec, code = null, { policy = POLICY } = {}) {
  const sessions = (rec?.sessions ?? []).filter((s) => s.state === 'stopped');
  const n = sessions.length;
  const names = sessions.map((s) => s.session).filter(Boolean).join(', ') || '-';
  const time = resetWord(rec);
  const skill = policy?.skillSwitch === true;
  const word = skill ? `switch account <slot> ${code ?? '<code shown in chat>'}` : OWNER_SWITCH_FIX;
  const lead = `${LEADS[rec?.kind] ?? 'Usage limit hit'}: ${n} session${n === 1 ? '' : 's'} stopped on ${rec?.machine ?? '-'}. Same account kept.`;
  const row = {
    '#': 1, item: cut(`Usage limit: ${names}`, 60), branch: sessions[0]?.branch ?? '-', who: OWNER, state: STUCK,
    note: cut(`Fix: wait for reset ${time} or say the word (steps below)`, NOTE_MAX),
    notes: [cut(sessions[0]?.line ?? '', NOTE_MAX), cut(figures(rec), NOTE_MAX)],
  };
  const options = [{ option: 'A', what: `Wait for reset ${time}`, say: 'nothing', star: true }];
  if (typeof rec?.scope === 'string' && rec.scope.startsWith('model:')) options.push({ option: 'B', what: 'Change model with /model', say: '/model in the stopped session', star: false });
  options.push({ option: 'C', what: 'Change account', say: word, star: false });
  const steps = [
    { step: 1, do: skill ? `Type in chat: ${word}` : 'Open the desk, Machines, Limits. Pick the slot. Press Switch.' },
    { step: 2, do: `Sessions restarted: ${names}` },
    { step: 3, do: 'Check: cc-account list shows the new slot and the Limits card shows Resume' },
    { step: 4, do: 'Press Resume (desk) or run resume --stop <id> (skill). The same sessions continue.' },
  ];
  return { lead, row, steps, options, word };
}

// The ticket blocker for one stopped session. Never holds the code.
export function ticketBlocker(rec, hit, { policy = POLICY } = {}) {
  const h = hit ?? rec?.sessions?.[0] ?? {};
  const u = rec?.usage ?? {};
  const skill = policy?.skillSwitch === true;
  return {
    what: cut(`Claude usage limit: ${h.session ?? '-'} stopped`, BLOCK_MAX),
    evidence: cut(`${h.line ?? '-'}; 5 h ${pctWord(u.fiveHourPct)}, 7 d ${pctWord(u.weekPct)}`, BLOCK_MAX),
    solution: cut(`Wait for reset ${resetWord(rec)}, or the owner ${skill ? 'says the word' : 'switches on the desk'}`, BLOCK_MAX),
    word: cut(skill ? 'switch account <slot> <code shown in chat>' : OWNER_SWITCH_FIX, BLOCK_MAX),
  };
}

const no = (code) => ({ ok: false, code, fix: FIXES[code] });
function rotateOn(env, crontab) {
  if (String(env?.CC_WATCHDOG_ROTATE ?? '') === '1') return true;
  return String(crontab ?? '').split('\n').some((l) => !/^\s*#/.test(l) && /cc-watchdog/.test(l) && /\bCC_WATCHDOG_ROTATE=["']?1\b/.test(l));
}
function sameHash(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// Pure gate for step 4. door 'desk' = signed-in owner (no word, no code); door 'skill' = owner word + code,
// only when policy.skillSwitch is true (opts.policy, default POLICY). crontab = text of `crontab -l` (optional).
export function gateCheck(rec, { door = 'skill', word = null, slot = null, now = Date.now(), slots = [], current = null, env = {}, crontab = '', policy = POLICY } = {}) {
  if (door !== 'desk' && door !== 'skill') return no('bad_word');
  if (door === 'skill' && policy?.skillSwitch !== true) return no('desk_only');
  if (!rec || !OPEN_STATES.includes(rec.state)) return no('no_stop');
  let target = slot;
  if (door === 'skill') {
    if (word == null || String(word).trim() === '') return no('owner_word_missing');
    const m = WORD_RE.exec(String(word));
    if (!m) return no('bad_word');
    if (slot != null && slot !== m[1]) return no('slot_mismatch');
    target = m[1];
    const g = rec.gate ?? {};
    if (!g.codeHash) return no('owner_word_missing');
    if (g.usedAt != null) return no('used');
    if (!Number.isFinite(g.expiresAt) || now > g.expiresAt) return no('expired');
    if (!sameHash(hashCode(m[2]), g.codeHash)) return no('wrong_code');
  }
  if (!target || !(Array.isArray(slots) && slots.includes(target))) return no('unknown_slot');
  if (current != null && target === current) return no('same_slot');
  if (rotateOn(env, crontab)) return no('rotate_on');
  return { ok: true, slot: target };
}

// Step 5 plan: one entry per session of the record. Only fixed lines; anything else is manual.
export function resumePlan(rec) {
  const list = rec?.sessions ?? [];
  return list.map((s) => {
    let line = null;
    if (s.sessionId) line = `claude --resume ${s.sessionId}`;
    else if (s.dir && list.filter((o) => o.dir === s.dir).length === 1) line = 'claude --continue';
    if (line && !LINE_OK.test(line)) line = null;
    const shell = SHELLS.includes(String(s.paneCommand ?? '').toLowerCase());
    const how = !line ? 'manual' : shell ? 'type' : 'restart';
    return { session: s.session ?? null, pane: s.pane ?? null, how, line };
  });
}

const PROMPT = /^\s*(?:>|❯)\s*/;
// The screen after a resume -> running | still_stopped | unknown.
export function judgeResume(screenText) {
  const c = classify(screenText);
  if (c.stopped) return 'still_stopped';
  if (c.busy) return 'running';
  const lines = String(screenText ?? '').split(/\r?\n/).filter((l) => l.trim()).slice(-15);
  if (lines.some((l) => BUSY.test(l) || PROMPT.test(l))) return 'running';
  return 'unknown';
}

// Next step to show: 1 Detect .. 5 Resume. liveHits = classify results of the current scan.
export function nextStep(rec, liveHits = [], now = Date.now()) {
  const at = (step) => ({ step, label: STEPS[step - 1] });
  const stopped = (Array.isArray(liveHits) ? liveHits : []).some((h) => h?.stopped === true);
  if (!rec || rec.state === 'resumed' || rec.state === 'closed') return at(stopped ? 2 : 1);
  if (rec.state === 'open') return at(3);
  if (rec.state === 'saved') return at(2);
  if (rec.state === 'switched') return at(5);
  if ((rec.state === 'told' || rec.state === 'switch_asked') && Number.isFinite(rec.resetsAt) && now >= rec.resetsAt) return at(5);
  return at(4);
}
