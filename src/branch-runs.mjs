// Delta 2026-12-24 (T-0235): every local proof run and every GitHub CI attempt of a branch, each as one Run (one tick of the circle).
// Three parts: the reader of the proof files (openProofs), the rule that turns their results into runs (walkSha) and the kept log
// (state.runlog of branches-state.json) with the GitHub side. No child process starts here; src/branches.mjs owns the calls and the file.
//
// Times inside this file are whole seconds, because the log keeps seconds: a kept run must read the same before and after a restart.
//   entry (one proof run, as kept) = [sha8, result, startSec | null, endSec, failed, reds, parts]
//   part  = [id, result, endSec, from, src, guess]; from 0 = its own, k = carried from run k. A needed part without a result stands there
//           as [id, 'missing', 0, k, '', 0]; k = the earlier run that has it failed, or 0.
//           An ended part of a3 or a4 has a 7th field: its verdict, '<gates that did not run>:<seconds>:<hash>', by which the same log is known again.
//   src   = 'a3' | 'a4' | the stamp of a report | 'green' (a stamp file)
import { createHash } from 'node:crypto';
import { constants, promises as fsp } from 'node:fs';
import { basename, join, sep } from 'node:path';
import { MAX_ENTRIES, MAX_JSON, alive } from './ci-files.mjs';
import { RESULT_STATE, readReport } from './ci-replay.mjs';

export const RUN_KEY = /^(ci:\d{1,15}:\d{1,2}|proof:[0-9a-f]{8}:\d{1,12})$/;
export const RUNNING_SEC = 3 * 3600, MAX_FILES = 40, A3_BYTES = 32 * 1024, A4_BYTES = 4096;
export const MAX_REDS = 12, MAX_PARTS = 16, MAX_KEPT_RUNS = 40, MAX_ATTEMPTS = 10, MAX_BRANCHES = 400, MAX_COMMITS = 200, MAX_LOG_CHARS = 1_000_000;
const GAP_SEC = 30 * 60, MAX_LOGS = 5000, ROW_RUNS = 12, FULL_RUNS = 60, STEP_MS = 8;
const GATES = 'Gates', UNIT = 'Unit tests', CHANGED = 'Changed tests', WHOLE = 'Whole replay', OTHER = 'Other jobs', REPLAY = 'Replay';
const SHARD = /^(e2e|test) shard (\d{1,2})\/(\d{1,2})$/, SHA40 = /^[0-9a-f]{40}$/;
export const LINK = /^https:\/\/github\.com\/[\x21-\x7e]+$/;
const sec = (ms) => (Number.isFinite(ms) ? Math.floor(ms / 1000) : null), msOf = (v) => { const n = Date.parse(v ?? ''); return Number.isFinite(n) ? n : null; };
export const cleanName = (s, max = 80) => String(s ?? '').replace(/[^A-Za-z0-9 _.:/()#+-]/g, '').replace(/ +/g, ' ').trim().slice(0, max);
const pause = () => new Promise((ok) => { setImmediate(ok); });

// ---- the files: text in, facts out ----
const hash = (s) => createHash('sha1').update(s).digest('hex').slice(0, 8);
const ANSI = /\u001b\[[0-9;]*m/g;
export function parseA3(text) {
  const body = text.replace(ANSI, ''), hits = [...body.matchAll(/PREFLIGHT: (PASS|FAIL)\b([^\n]*)/g)], hit = hits.at(-1), words = [...body.matchAll(/^\W*vitest\W+(PASS|FAIL|SKIP)\b/gm)].map((m) => m[1]);
  const vitest = words.includes('SKIP') ? 'SKIP' : words.at(-1) ?? null;
  if (!hit) return { verdict: /^preflight: SIG(?:TERM|INT)\b/m.test(body) ? 'sigterm' : null, vitest, gates: [], secs: null, sig: `0::${hash([...body.matchAll(/^\W*\S+ +(?:PASS|FAIL|SKIP)\b.*$/gm)].join('\n'))}` }; // it has no seconds of its own: those of its gates
  const secs = /\((\d{1,7}(?:\.\d+)?)s\)/.exec(body.slice(hit.index))?.[1], names = hit[1] === 'FAIL' ? (/gate\(s\):(.*)/.exec(hit[2])?.[1] ?? '').split(',').map((x) => cleanName(x)).filter(Boolean) : [];
  const idle = /(\d{1,3}) gate\(s\) NOT RUN/.exec(hit[2])?.[1] ?? /DID NOT RUN\W+(\d{1,3}) gate\(s\)/.exec(body)?.[1] ?? '0';
  return { verdict: hit[1] === 'PASS' ? 'pass' : 'fail', vitest, gates: names, secs: secs === undefined ? null : Number(secs), sig: `${idle}:${secs ?? ''}:${hash(`${hit[1]} ${names}`)}` };
}
export function parseA4(text) {
  const body = text.replace(ANSI, ''), hit = [...body.matchAll(/^ *Test Files +(.*)$/gm)].at(-1); if (!hit) return { verdict: null, bad: 0 };
  const bad = /(\d{1,6}) failed/.exec(hit[1]), rest = body.slice(hit.index), secs = /^ *Duration +([\d.]{1,12}m?s)/m.exec(rest)?.[1] ?? '', sig = `0:${secs}:${hash(`${hit[1]} ${/^ *Start at +(\S+)/m.exec(rest)?.[1] ?? ''}`)}`;
  return bad ? { verdict: 'failed', bad: Number(bad[1]), sig } : /\d+ passed/.test(hit[1]) ? { verdict: 'passed', bad: 0, sig } : { verdict: null, bad: 0 };
}
function parseReport(report, stamp) {
  const sha = typeof report.sha === 'string' ? report.sha.toLowerCase() : ''; if (!SHA40.test(sha)) return null;
  return { sha, stamp, result: report.result ?? null, stamped: report.stamped === true, start: sec(msOf(report.startedAt)), ended: sec(msOf(report.endedAt)),
    jobs: report.jobs.filter((j) => j && typeof j.job === 'string').slice(0, 60).map((j) => [cleanName(j.job), j.result ?? null]) };
}

// ---- one file at one moment: a group of results that came to an end together ----
// sig = the verdict of a log by its own words (a file time moves: wrappers write lines after the verdict); null while it has none.
// { src, parts: [[id, result]], hold: ids whose place it keeps while it runs, start | null, from (its start, for the order and the 30 minutes), end, running, guess, reds, n: { e2e, test } }
const group = (src, parts, end, more = {}) => ({ src, parts, hold: [], start: end, end, running: false, guess: 0, reds: [], n: {}, sig: null, ...more, from: more.start ?? end });
const silent = (f, now) => now - f.at >= RUNNING_SEC;
function a3Group(f, now) {
  const { verdict, gates, vitest, secs, sig } = f.v;
  if (verdict === 'sigterm') return group('a3', [[GATES, 'stopped']], f.at, { sig });
  if (verdict === null) return silent(f, now) ? group('a3', [[GATES, 'stopped']], f.at, { guess: 1 }) : { ...group('a3', [[GATES, 'running']], f.at, { running: true, hold: [UNIT] }), start: null };
  const others = gates.filter((x) => x !== 'vitest'), red = verdict === 'fail' && (others.length > 0 || !gates.length), start = secs === null ? f.at : f.at - Math.round(secs);
  const unit = gates.includes('vitest') ? 'failed' : vitest === 'SKIP' ? null : verdict === 'pass' || vitest === 'PASS' ? 'passed' : null;
  return group('a3', [[GATES, red ? 'failed' : 'passed'], ...(unit ? [[UNIT, unit]] : [])], f.at, { start, sig, reds: verdict === 'fail' ? (gates.length ? gates : ['Other checks']) : [] });
}
function a4Group(f, now) {
  const { verdict, bad, sig } = f.v;
  if (verdict) return group('a4', [[CHANGED, verdict]], f.at, { sig, reds: verdict === 'failed' ? [`${CHANGED}: ${bad} file${bad === 1 ? '' : 's'} failed`] : [] });
  return silent(f, now) ? group('a4', [[CHANGED, 'unread']], f.at, { guess: 1 }) : { ...group('a4', [[CHANGED, 'running']], f.at, { running: true }), start: null };
}
// dead = last.json names this report and its process is gone: the only proof that a report without a verdict has stopped.
function reportGroup(f, now, dead) {
  const { v } = f, open = v.result === null, running = open && !dead && !silent(f, now), rest = running ? 'running' : 'stopped', parts = new Map(), reds = [], n = {};
  const add = (id, result) => { if (parts.get(id) !== 'failed') parts.set(id, result); };
  for (const [job, word] of v.jobs) {
    const m = SHARD.exec(job), state = word === null ? rest : RESULT_STATE[word] ?? 'unread'; if (m) n[m[1]] ??= Number(m[3]);
    if (state === 'skipped') continue;
    if (state === 'failed') { add(m ? job : OTHER, 'failed'); reds.push(job); } else if (m) add(job, state === 'cancelled' ? 'stopped' : state); else if (state !== 'passed') add(REPLAY, state === 'cancelled' ? 'stopped' : state);
  }
  const has = (word) => [...parts.values()].includes(word);
  if (open && !has(rest)) add(REPLAY, rest);
  if (v.result === 'red' && !has('failed')) { add(OTHER, 'failed'); reds.push('replay'); }
  if (v.result === 'interrupted' && !has('stopped')) add(REPLAY, 'stopped');
  if (!open && !Object.hasOwn(RESULT_STATE, v.result)) add(REPLAY, 'unread');
  if (v.result === 'green' && v.stamped && ![...parts.values()].some((x) => x !== 'passed')) add(WHOLE, 'passed');
  if (!parts.size) add(OTHER, 'passed'); // green jobs that no needed part asks for: a run, and no proof
  const end = open ? f.at : v.ended ?? f.at;
  return group(v.stamp, [...parts], end, { start: Math.min(v.start ?? end, end), running, guess: open && !running && !dead ? 1 : 0, reds, n });
}

// ---- from results to runs (plan 3.3) ----
const isUnit = (id) => id === UNIT || id.startsWith('test shard ');
const covers = (id) => id === GATES || isUnit(id) || id.startsWith('e2e shard ');
// The same part twice. An a3 with the unit tests and any test shard are one part; a whole replay is a second result of each needed one.
const clash = (a, b) => (a === b ? a !== REPLAY : (a === UNIT && isUnit(b)) || (b === UNIT && isUnit(a)) || (a === WHOLE && covers(b)) || (b === WHOLE && covers(a)));
const own = (run) => run.parts.filter((p) => p[3] === 0 && p[1] !== 'missing');
const ends = (run) => own(run).reduce((m, p) => Math.max(m, p[2]), run.end ?? 0);
const fits = (run, g) => { const has = [...own(run).map((p) => p[0]), ...run.hold]; return ![...g.parts.map((p) => p[0]), ...g.hold].some((id) => has.some((x) => clash(id, x))); };
const lets = (run, g) => fits(run, g) && g.from - ends(run) <= GAP_SEC;
// Runs whose parts are not all known (cut from the log, or a red that no part tells): nothing is carried over them.
const blank = (run) => !own(run).length || (run.result === 'failed' && !own(run).some((p) => p[1] === 'failed'));
const familyN = (list, fam) => { let hit = null; for (const p of list) { const m = SHARD.exec(p[0]); if (m?.[1] === fam && (!hit || p[2] >= hit.at)) hit = { n: Number(m[3]), at: p[2] }; } return hit?.n ?? null; };
const nOf = (run, fam) => familyN(own(run), fam) ?? run.n[fam] ?? familyN(run.parts, fam);

// The result of one run, its carried and its missing parts. before = the earlier runs of the commit, newest first.
function judge(run, before) {
  const mine = own(run), of = (id) => mine.find((p) => p[0] === id), carried = [], missing = [];
  const known = []; for (const r of before) { if (blank(r)) break; known.push(r); }
  // The newest earlier own result of a part. A test shard is also answered by an a3 that ran all of them, and the other way round only red.
  const last = (id, fam, n) => { for (const r of known) {
    const list = own(r), hit = list.find((p) => p[0] === id) ?? (fam === 'test' ? list.find((p) => p[0] === UNIT) : null); if (hit) return { r, hit };
    if (fam && list.some((p) => { const m = SHARD.exec(p[0]); return m?.[1] === fam && Number(m[3]) !== n; })) return null; // counted another way since
  } return null; };
  const need = (id, fam = null, n = 0) => {
    const has = of(id); if (has) return has[1] === 'passed'; const old = last(id, fam, n);
    if (old?.hit[1] === 'passed') { carried.push([id, 'passed', old.hit[2], old.r.k, old.hit[4], 0, ...old.hit.slice(6)]); return true; }
    missing.push([id, 'missing', 0, old?.hit[1] === 'failed' ? old.r.k : 0, '', 0]); return false;
  };
  const all = (fam, n) => Array.from({ length: n }, (_, i) => need(`${fam} shard ${i + 1}/${n}`, fam, n)).every(Boolean);
  const whole = of(WHOLE)?.[1] === 'passed'; let good = true;
  if (!whole) {
    good = need(GATES);
    const unitRun = known.find((r) => own(r).some((p) => isUnit(p[0]))), a3Way = of(UNIT) || !mine.some((p) => isUnit(p[0])) && (!unitRun || own(unitRun).some((p) => p[0] === UNIT));
    if (a3Way) good = need(UNIT) && good;
    else { const n = nOf(run, 'test') ?? nOf(unitRun, 'test'); // shards: none of its own = all from before
      const old = Array.from({ length: n }, (_, i) => last(`test shard ${i + 1}/${n}`, 'test', n)), red = old.find((x) => x?.hit[1] === 'failed');
      if (mine.some((p) => isUnit(p[0])) || old.every((x) => x?.hit[1] === 'passed')) good = all('test', n) && good;
      else { good = false; missing.push([UNIT, 'missing', 0, red ? red.r.k : 0, '', 0]); } }
    const n = nOf(run, 'e2e') ?? known.map((r) => nOf(r, 'e2e')).find(Boolean) ?? null;
    if (n) good = all('e2e', n) && good; else { good = false; missing.push(['e2e shards', 'missing', 0, 0, '', 0]); }
  }
  const newest = mine.reduce((m, p) => Math.max(m, p[2]), 0), has = (word) => mine.some((p) => p[1] === word);
  run.parts = [...mine, ...carried, ...missing];
  run.result = has('failed') ? 'failed' : has('running') ? 'running' : good && !has('stopped') && !has('unread') ? 'passed' : mine.some((p) => p[1] === 'stopped' && p[2] === newest) ? 'stopped' : 'partial';
  return run;
}
const runs = (run) => own(run).some((p) => p[1] === 'running');
const isLog = (g) => g.src === 'a3' || g.src === 'a4', tokenOf = (g) => (isLog(g) && g.sig ? `${g.src} ${g.sig}` : g.src); // by which an open run knows its results again
const least = (a, b) => (a === null || b === null ? null : Math.min(a, b));
function join1(run, g, parts = g.parts) { // the results of g go into the run
  const first = !own(run).length; run.parts = [...own(run), ...parts.map(([id, result]) => [id, result, g.end, 0, g.src, g.guess, ...(g.sig ? [g.sig] : [])])];
  run.start = first ? g.start : least(run.start, g.start); run.end = ends({ ...run, end: 0 }); run.reds = [...new Set([...run.reds, ...g.reds])]; run.failed += g.reds.length; run.hold = [...run.hold, ...g.hold]; run.n = { ...run.n, ...g.n }; run.tokens = [...(run.tokens ?? []), tokenOf(g)]; run.changed = true;
}
const fromEntry = (k, [, result, start, end, failed, reds, parts]) => ({ k, result, start, end, failed, reds, parts, hold: [], n: {}, kept: true, changed: false });
const toEntry = (sha8, r) => [sha8, r.result, r.start, r.end, r.failed, r.reds.slice(0, MAX_REDS), r.parts.slice(0, MAX_PARTS)];
const byEnd = (a, b) => a.running - b.running || (a.running ? a.from - b.from : a.end - b.end || a.from - b.from) || (a.parts[0][0] < b.parts[0][0] ? -1 : a.parts[0][0] > b.parts[0][0] ? 1 : 0) || (a.src < b.src ? -1 : 1);

// The runs of one commit. kept = { k: entry }, last = the highest number ever shown, after = used for the end of runs that were cut from the log,
// groups = its files now, held = results of a3 and a4 seen before that are in no kept run yet (their file may have been replaced since),
// open = { k: tokens } of the runs that were shown and are not kept: what stood in run k stays in run k, also when a later look would sort it another way.
// Out: list = [{ k, entry }] in number order, keep = the entries to write; last, held and open = what must be remembered.
export function walkSha({ sha8, kept = {}, last = 0, after = null, groups = [], held = [], open: seen = {} }) {
  const done = Object.entries(kept).map(([k, e]) => fromEntry(Number(k), e)).sort((a, b) => a.k - b.k), cutOff = !done.length && Object.keys(seen).length < last; // some number is neither kept nor open: that run was cut
  const limit = done.length ? Math.max(...done.map((r) => r.end)) : cutOff ? after : null;
  const placeOf = (g) => { const of = (token) => Object.keys(seen).find((k) => seen[k].includes(token)); const k = of(tokenOf(g)) ?? (isLog(g) ? of(g.src) : undefined); return k === undefined ? null : Number(k); };
  const old = (g) => !g.running && limit !== null && g.end <= limit && placeOf(g) === null; // older than what is kept and in no run
  const past = held.filter((x) => !old(x)), todo = [...past], put = (g) => { if (g.parts.length) todo.push(g); };
  for (const g of groups) {
    const again = isLog(g) && Object.values(seen).some((x) => x.includes(g.src)); // the desk saw this log run since: an equal verdict is a new one
    if (g.sig && !again && past.some((x) => x.src === g.src && x.sig === g.sig)) continue;
    const mine = done.flatMap((r) => own(r).filter((p) => p[4] === g.src).map((p) => ({ r, p }))), guess = mine.find((x) => x.p[5] === 1);
    if (guess) { // a stop that was only guessed takes what the same file says now
      if (g.guess && g.end <= guess.p[2]) continue;
      const { r } = guess; r.parts = own(r).filter((p) => !(p[4] === g.src && p[5] === 1)); const free = g.parts.filter(([id]) => !own(r).some((p) => clash(id, p[0])));
      if (free.length) { join1(r, { ...g, reds: free.length === g.parts.length ? g.reds : g.reds.filter((x) => free.some(([id]) => id === x)) }, free); if (free.length < g.parts.length) put({ ...g, parts: g.parts.filter((x) => !free.includes(x)), reds: g.reds.filter((x) => !free.some(([id]) => id === x)) }); continue; }
      put(g); continue;
    }
    if (isLog(g)) { if (g.running ? mine.some((x) => x.p[2] >= g.end) : (!again && mine.some((x) => g.sig && x.p[6] === g.sig)) || old(g)) continue; put(g); continue; }
    if (mine.some((x) => x.p[1] === 'stopped') || old(g)) continue; // a report is one execution: what it said once is not said again
    const parts = g.parts.filter(([id, result]) => !mine.some((x) => x.p[0] === id && x.p[1] === result));
    put(parts.length === g.parts.length ? g : { ...g, parts, reds: g.reds.filter((x) => parts.some(([id]) => id === x || id === OTHER)) });
  }
  const open = [], all = () => [...done, ...open], before = (r) => all().filter((x) => x.k < r.k).sort((a, b) => b.k - a.k);
  for (const r of done) if (r.changed) judge(r, before(r));
  let next = Math.max(last, 0, ...done.map((r) => r.k), ...Object.keys(seen).map(Number));
  const start = (k) => { const run = { k, result: null, start: null, end: 0, failed: 0, reds: [], parts: [], hold: [], n: {}, kept: false, changed: true }; open.push(run); open.sort((a, b) => a.k - b.k); return run; };
  const place = new Map(todo.map((g) => [g, placeOf(g)]));
  for (const g of todo.sort((a, b) => (place.get(a) === null) - (place.get(b) === null) || byEnd(a, b))) {
    const k = place.get(g), tail = done.at(-1), had = k === null ? null : all().find((r) => r.k === k) ?? start(k), first = tail && !blank(tail) ? [tail, ...open] : open, newest = first.at(-1);
    const run = (had && fits(had, g) ? had : first.find((r) => r.result !== 'passed' && lets(r, g))) // a running log does not tell when it began, so the 30 minutes do not part it from the newest run
      ?? (g.running && isLog(g) && newest && newest.result !== 'passed' && fits(newest, g) ? newest : start(next += 1));
    join1(run, g); judge(run, before(run));
  }
  for (const r of open) judge(r, before(r)); // a late part of an earlier run may be carried now
  // A run is kept when it and every run before it has ended, and when no open run holds a result that would then count as older than the log.
  const line = [...done.filter((r) => r.changed), ...open], stop = line.findIndex(runs); let n = stop < 0 ? line.length : stop;
  const safe = () => { const end = Math.max(...done.map((r) => (r.changed ? 0 : r.end)), ...line.slice(0, n).map((r) => r.end), 0); return !line.slice(n).some((r) => own(r).some((p) => p[1] !== 'running' && !(r.kept && kept[r.k][6].some((x) => x[0] === p[0] && x[4] === p[4] && x[3] === 0)) && p[2] <= end)); };
  while (n > 0 && !safe()) n -= 1;
  const rest = line.slice(n), waits = new Set(rest.flatMap((r) => r.tokens ?? [])), top = Math.max(last, 0, ...all().map((r) => r.k)), known = new Set(all().map((r) => r.k));
  return { list: all().map((r) => ({ k: r.k, entry: r.changed ? toEntry(sha8, r) : kept[r.k] })), keep: line.slice(0, n).map((r) => [r.k, toEntry(sha8, r)]), last: top,
    held: todo.filter((g) => isLog(g) && g.sig && waits.has(tokenOf(g))).slice(-8),
    open: Object.fromEntries([...Object.keys(seen).filter((k) => !known.has(Number(k))).map((k) => [k, []]), ...rest.map((r) => [r.k, r.tokens ?? []])]) }; // a run that went away leaves its number behind, never its results
}
// A held result as it stands in the log: [src, start, end, [[id, result], ...], reds, sig].
export const packHeld = (g) => [g.src, g.start, g.end, g.parts, g.reds.slice(0, MAX_REDS), g.sig];
export const openHeld = ([src, start, end, parts, reds, sig]) => group(src, parts, end, { start, reds, sig });

// ---- one kept or open entry as the page gets it ----
const at = (s) => (s === null ? null : s * 1000);
const idleOf = ([id, , , , , , sig]) => { const n = id === GATES ? Number.parseInt(sig, 10) || 0 : 0; return n ? `${n} gate${n === 1 ? '' : 's'} did not run` : ''; };
function partsOf(list) {
  const said = list.filter((p) => p[1] !== 'missing'), shards = said.filter((p) => p[0].startsWith('test shard ')), out = said.filter((p) => !shards.includes(p)).map((p) => [p, idleOf(p)]).map(([[id, result, , from, , guess], note]) => ({ id, result, note, from: from || null, guessed: guess === 1 && result === 'stopped' }));
  if (!shards.length) return out;
  const n = familyN(shards, 'test'), good = shards.filter((p) => p[1] === 'passed' && p[0].endsWith(`/${n}`)), red = shards.some((p) => p[1] === 'failed');
  if (red || good.length === n) return [...out, { id: UNIT, result: red ? 'failed' : 'passed', note: `test shards ${good.length} of ${n}`, from: shards.some((p) => p[3] === 0) ? null : Math.max(...shards.map((p) => p[3])), guessed: false }];
  return [...out, ...shards.map(([id, result, , from, , guess]) => ({ id, result, note: '', from: from || null, guessed: guess === 1 && result === 'stopped' }))];
}
export function proofRun(k, entry, { head = '', shaOf = () => null, here = new Set() } = {}) {
  const [sha8, result, start, end, failed, reds, parts] = entry, mine = parts.filter((p) => p[3] === 0 && p[1] !== 'missing').map((p) => p[4]);
  return { key: `proof:${sha8}:${k}`, kind: 'proof', sha8, head: head.startsWith(sha8), result, at: at(end), startedAt: at(start), n: 1, of: 1, id: null, name: 'Local proof', failed,
    sha: shaOf(sha8), ms: start === null || result === 'running' ? null : (end - start) * 1000, url: null, parts: partsOf(parts), missing: parts.filter((p) => p[1] === 'missing').map((p) => (p[3] ? `${p[0]}: failed in run ${p[3]}, not run again` : p[0])), reds,
    source: !mine.some((x) => here.has(`${sha8} ${x}`)) ? 'kept' : mine.every((x) => x === 'green') ? 'stamp' : 'files' };
}
// Oldest first. Runs of one commit stay in number order also when a later one ended first.
export function byTime(list) {
  const seen = new Map();
  return list.map((r) => { const t = Math.max(seen.get(r.sha8) ?? 0, r.at ?? 0); seen.set(r.sha8, t); return [t, r]; }).sort((a, b) => a[0] - b[0]).map(([, r]) => r);
}

// ---- GitHub: attempts ----
const DONE = { success: 'passed', failure: 'failed', timed_out: 'failed', startup_failure: 'failed', action_required: 'failed', cancelled: 'stopped', stale: 'stopped', skipped: 'skipped', neutral: 'skipped' };
const wordOf = (status, conclusion) => (String(status ?? '').toLowerCase() !== 'completed' ? 'running' : DONE[String(conclusion ?? '').toLowerCase()] ?? 'unread');
const settled = (a) => Boolean(a) && a[0] !== 'running' && a[0] !== 'unread';
// The runs of a list that belong to the branch go into its log. True = something changed.
export function mergeCi(ci, list, mine, names) {
  let moved = false;
  for (const x of list ?? []) {
    if (!x || !Number.isSafeInteger(x.databaseId) || x.databaseId < 1 || x.databaseId > 999_999_999_999_999 || !names.includes(x.workflowName) || !(ci[x.databaseId] ? ci[x.databaseId].sha === x.headSha : mine.has(x.headSha))) continue; // a run that is kept gets its end also after a rebase
    const n = Number.isInteger(x.attempt) && x.attempt > 0 && x.attempt < 100 ? x.attempt : 1, word = wordOf(x.status, x.conclusion), start = sec(msOf(x.startedAt) ?? msOf(x.createdAt)), id = String(x.databaseId);
    let run = ci[id];
    if (!run) { if (word === 'skipped' && n === 1) continue; run = ci[id] = { sha: x.headSha, name: cleanName(x.workflowName, 60) || 'CI', url: LINK.test(x.url ?? '') ? x.url : null, of: n, a: {}, tries: {}, reds: {} }; moved = true; }
    if (n > run.of) { run.of = n; moved = true; }
    if (!run.url && LINK.test(x.url ?? '')) { run.url = x.url; moved = true; }
    const next = [word, start, word === 'running' ? null : sec(msOf(x.updatedAt))];
    if (!settled(run.a[n]) && String(run.a[n]) !== String(next)) { run.a[n] = next; moved = true; } // an ended attempt never changes
  }
  return moved;
}
const firstOf = (run) => Math.max(1, run.of - MAX_ATTEMPTS + 1);
// The attempts below the newest that nobody has read yet.
export const dueAttempts = (ci) => Object.entries(ci).flatMap(([id, run]) => { const out = []; for (let n = run.of - 1; n >= firstOf(run); n--) if (!settled(run.a[n]) && !((run.tries[n] ?? 0) >= 3)) out.push({ id, n, start: run.a[run.of]?.[1] ?? 0 }); return out; });
// The answer of .../attempts/<n>, as it is kept, or null when it is not one.
export function parseAttempt(text, { n, sha }) {
  let v; try { v = JSON.parse(String(text)); } catch { return null; }
  if (!v || typeof v !== 'object' || v.run_attempt !== n || v.head_sha !== sha || v.status !== 'completed') return null;
  const word = wordOf(v.status, v.conclusion); return word === 'unread' ? null : [word, sec(msOf(v.run_started_at)), sec(msOf(v.updated_at))];
}
// The names of the failed jobs of .../attempts/<n>/jobs, or null.
export function parseJobs(text) {
  let v; try { v = JSON.parse(String(text)); } catch { return null; }
  return Array.isArray(v?.jobs) ? v.jobs.filter((j) => j?.conclusion === 'failure').map((j) => cleanName(j.name)).filter(Boolean).slice(0, MAX_REDS) : null;
}
export function ciRuns(ci, { head = '', listed = new Set() } = {}) {
  const out = [];
  for (const [id, run] of Object.entries(ci)) {
    let t = 0;
    for (let n = firstOf(run); n <= run.of; n++) {
      const [word, start, end] = settled(run.a[n]) || (n === run.of && run.a[n]) ? run.a[n] : ['unread', null, null]; if (word === 'skipped') continue;
      const next = start ?? Object.entries(run.a).find(([m, a]) => Number(m) > n && a[1])?.[1][1] ?? 0; t = Math.max(t, next);
      const reds = run.reds[n] ?? null, going = word === 'running';
      out.push([t, Number(id), { key: `ci:${id}:${n}`, kind: 'ci', sha8: run.sha.slice(0, 8), head: run.sha === head, result: word, at: at(going ? start : end), startedAt: at(start), n, of: run.of, id: Number(id), name: run.name, failed: reds?.length || null,
        sha: run.sha, ms: going || start === null || end === null || end < start ? null : (end - start) * 1000, url: run.url, reds, source: listed.has(id) ? 'gh' : 'kept' }]);
    }
  }
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2].n - b[2].n).map((x) => x[2]);
}

// ---- what the row and the events answer get ----
const slim = ({ key, kind, sha8, head, result, at: end, startedAt, n, of, id, name, failed }) => ({ key, kind, sha8, head, result, at: end, startedAt, n, of, id, name, failed });
export function rowRuns({ proof = [], ci = [] } = {}, known = { proof: 'off', ci: 'off' }) {
  const old = (list) => list.slice(0, Math.max(0, list.length - ROW_RUNS)), bad = (list) => old(list).filter((r) => r.result === 'failed').length;
  return { proof: proof.slice(-ROW_RUNS).map(slim), ci: ci.slice(-ROW_RUNS).map(slim), more: { proof: old(proof).length, ci: old(ci).length }, moreBad: { proof: bad(proof), ci: bad(ci) }, known };
}
export const fullRuns = ({ proof = [], ci = [] } = {}) => ({ proof: proof.slice(-FULL_RUNS), ci: ci.slice(-FULL_RUNS) });

// ---- the bounds of the log ----
export const newLog = (now) => ({ at: now, ci: {}, last: {}, proof: {} });
const cutTo = (of, max, age) => { const all = Object.entries(of); if (all.length > max) for (const [k] of all.sort((a, b) => age(a) - age(b)).slice(0, all.length - max)) delete of[k]; };
export function trimLog(log) {
  cutTo(log.ci, MAX_KEPT_RUNS, ([id]) => Number(id)); cutTo(log.proof, MAX_KEPT_RUNS, ([, e]) => e[3]);
  for (const run of Object.values(log.ci)) for (const of of [run.a, run.tries, run.reds]) for (const n of Object.keys(of)) if (Number(n) < firstOf(run)) delete of[n];
  const used = new Set([...Object.values(log.proof).map((e) => e[0]), ...Object.keys(log.open ?? {})]); cutTo(log.last, MAX_COMMITS, ([sha8]) => Number(used.has(sha8)));
  return log;
}
// Over the size: branches that are not drawn, then the parts of the oldest proof runs, then the oldest runs. Out: how many were cut.
export function cutRunlog(runlog, { drawn = new Set(), max = MAX_LOG_CHARS } = {}) {
  let cut = 0;
  for (const [name, of] of Object.entries(runlog)) { const n = Object.keys(of).length; if (n > MAX_BRANCHES) { cutTo(of, MAX_BRANCHES, ([b, x]) => x.at + (drawn.has(`${name}\n${b}`) ? 1e15 : 0)); cut += n - MAX_BRANCHES; } }
  let size = JSON.stringify(runlog).length; if (size <= max) return cut;
  const len = (v) => JSON.stringify(v).length, rows = Object.entries(runlog).flatMap(([name, of]) => Object.entries(of).map(([branch, log]) => ({ name, branch, log })));
  for (const { name, branch, log } of rows.filter((x) => !drawn.has(`${x.name}\n${x.branch}`)).sort((a, b) => a.log.at - b.log.at)) { if (size <= max) return cut; size -= len(log) + len(branch) + 1; delete runlog[name][branch]; cut += 1; }
  const left = rows.filter((x) => runlog[x.name][x.branch]), proofs = left.flatMap(({ log }) => Object.entries(log.proof).map(([key, e]) => ({ of: log.proof, key, e, end: e[3] }))).sort((a, b) => a.end - b.end);
  for (const { e } of proofs) { if (size <= max) return cut; if (e[6].length) { size -= len(e[6]) - 2; e[6] = []; cut += 1; } }
  const every = [...proofs, ...left.flatMap(({ log }) => Object.entries(log.ci).map(([key, e]) => ({ of: log.ci, key, e, end: e.a[e.of]?.[1] ?? 0 })))].sort((a, b) => a.end - b.end);
  for (const { of, key, e } of every) { if (size <= max) break; size -= len(e) + len(key) + 1; delete of[key]; cut += 1; }
  return cut;
}

// ---- the reader of the files ----
// round() lists the folders once per everyMs and reads at most 40 new or changed files; `waiting` = how many are left for the next round.
// onStep(ms, what) is told how long each piece of work between two awaits took; onRead(path, bytes) each file that was read.
export function openProofs({ preflightDir = null, replayRoots = [], replayHome = null, home = '', now = Date.now, everyMs = 0, procRoot = '/proc', maxFiles = MAX_FILES, onStep = null, onRead = null } = {}) {
  let files = [], listedAt = null, waiting = 0, lastRun = null, index = new Map(); const memo = new Map();
  const step = (what, fn) => { if (!onStep) return fn(); const t = performance.now(); try { return fn(); } finally { onStep(performance.now() - t, what); } };
  const names = async (dir) => { try { return await fsp.readdir(dir); } catch { return []; } };
  async function expand(root) {
    if (typeof root !== 'string' || !root) return []; const parts = (root === '~' || root.startsWith('~/') ? join(home, root.slice(1)) : root).split(sep); let found = [parts[0] || sep];
    let base = null;
    for (const part of parts.slice(1)) { if (!part) continue; if (part !== '*') { found = found.map((f) => join(f, part)); continue; }
      base ??= found[0]; const next = []; for (const f of found) next.push(...(await names(f)).sort().slice(0, MAX_ENTRIES).map((n) => join(f, n))); found = next; }
    if (base === null) return found;
    // Behind a star no link is followed: a folder counts only when it really stands under the folder before the star (as pinFolder of the CI tab).
    let real = null; try { real = await fsp.realpath(base); } catch { return []; }
    const out = []; for (let i = 0; i < found.length; i += 32) out.push(...(await Promise.all(found.slice(i, i + 32).map(async (f) => { try { return (await fsp.realpath(f)) === join(real, f.slice(base.length)) ? f : null; } catch { return null; } }))).filter(Boolean));
    return out;
  }
  async function list() {
    const out = [], take = (dir, all, kind, rule) => { for (const n of all) if (rule.test(n)) out.push({ kind, path: join(dir, n) }); };
    if (preflightDir) { const all = await names(preflightDir); step('list', () => { take(preflightDir, all, 'a3', /^[0-9a-f]{8}-a3\.log$/); take(preflightDir, all, 'a4', /^[0-9a-f]{8}-a4\.log$/); }); }
    for (const root of Array.isArray(replayRoots) ? replayRoots : []) { const dirs = await expand(root); for (let i = 0; i < dirs.length; i += 32) { const part = dirs.slice(i, i + 32), got = await Promise.all(part.map(names)); step('list', () => part.forEach((dir, j) => take(dir, got[j].filter((n) => n.startsWith('replay-')).sort().slice(-MAX_ENTRIES), 'report', /^replay-\d{8}-\d{6}\.json$/))); } }
    if (replayHome) { const dir = join(replayHome, 'green'), all = await names(dir); step('list', () => take(dir, all, 'green', /^[0-9a-f]{40}\.json$/)); }
    const found = [];
    for (let i = 0; i < out.length; i += 32) { const part = out.slice(i, i + 32), st = await Promise.all(part.map((f) => fsp.lstat(f.path).catch(() => null))); step('stat', () => part.forEach((f, j) => { if (st[j]?.isFile() && (st[j].size <= MAX_JSON || f.kind.startsWith('a'))) found.push({ ...f, st: st[j], id: `${st[j].size}:${st[j].mtimeMs}` }); })); }
    const logs = found.filter((f) => f.kind === 'a3' || f.kind === 'a4'); if (logs.length <= MAX_LOGS) return found;
    const keep = new Set(step('sort', () => logs.sort((a, b) => b.st.mtimeMs - a.st.mtimeMs).slice(0, MAX_LOGS))); return found.filter((f) => keep.has(f) || (f.kind !== 'a3' && f.kind !== 'a4'));
  }
  // The tail of the file, and its size and time after the read: a file that grew meanwhile is read again, never half believed.
  async function body(f) {
    const max = f.kind === 'a3' ? A3_BYTES : f.kind === 'a4' ? A4_BYTES : MAX_JSON; let fh;
    try {
      fh = await fsp.open(f.path, constants.O_RDONLY | constants.O_NOFOLLOW); const buf = Buffer.alloc(Math.min(f.st.size, max)), from = f.st.size - buf.length; let n = 0;
      while (n < buf.length) { const { bytesRead } = await fh.read(buf, n, buf.length - n, from + n); if (!bytesRead) break; n += bytesRead; }
      const st = await fh.stat(); onRead?.(f.path, n); return { buf: buf.subarray(0, n), same: st.size === f.st.size && st.mtimeMs === f.st.mtimeMs };
    } catch { return null; } finally { await fh?.close().catch(() => {}); }
  }
  function parse(f, buf) {
    const name = basename(f.path), base = { kind: f.kind, path: f.path, at: sec(f.st.mtimeMs) };
    if (f.kind === 'a3' || f.kind === 'a4') return { ...base, sha8: name.slice(0, 8), v: (f.kind === 'a3' ? parseA3 : parseA4)(buf.toString('utf8')) };
    if (f.kind === 'report') { const report = readReport(f.path, f.st, null, buf), v = report && parseReport(report, name.slice(7, 22)); return v ? { ...base, sha8: v.sha.slice(0, 8), v } : null; }
    let v = null; try { v = JSON.parse(buf.toString('utf8')); } catch { /* the stamp counts by its name */ }
    return { ...base, sha8: name.slice(0, 8), v: { sha: name.slice(0, 40), stamp: /^\d{8}-\d{6}$/.test(v?.stamp ?? '') ? v.stamp : null, ended: sec(msOf(v?.endedAt)) } };
  }
  async function readLast() { // which report the last detached runner writes, and whether that process is gone
    lastRun = null; if (!replayHome) return;
    try { const buf = await body({ kind: 'last', path: join(replayHome, 'last.json'), st: await fsp.lstat(join(replayHome, 'last.json')) }), v = JSON.parse(String(buf?.buf)); if (typeof v?.json === 'string') lastRun = { path: await fsp.realpath(v.json), dead: Number.isInteger(v.pid) && !alive(procRoot, v.pid, null) }; } catch { /* none, or being written: no proof of a stop */ }
  }
  async function round() {
    const t = now(); if (listedAt !== null && !waiting && t - listedAt < everyMs) return false;
    if (listedAt === null || t - listedAt >= everyMs) { listedAt = t; files = await list(); }
    const todo = step('sort', () => { const paths = new Set(files.map((f) => f.path)); for (const k of memo.keys()) if (!paths.has(k)) memo.delete(k); return files.filter((f) => memo.get(f.path)?.id !== f.id).sort((a, b) => b.st.mtimeMs - a.st.mtimeMs); });
    waiting = Math.max(0, todo.length - maxFiles);
    for (const f of todo.slice(0, maxFiles)) {
      let got = await body(f);
      if (got && !got.same) { try { f.st = await fsp.lstat(f.path); f.id = `${f.st.size}:${f.st.mtimeMs}`; } catch { /* gone */ } got = await body(f); } // it grew while it was read
      step(f.kind, () => {
        const v = got ? parse(f, got.buf) : null; if (!got || got.same) { memo.set(f.path, { id: f.id, v }); return; }
        const had = memo.get(f.path)?.v ?? null, going = v?.kind[0] === 'a' && v.v.verdict === null; // still written to: it runs, or the last whole answer stays
        if (going || had) memo.set(f.path, { id: '', v: going ? v : had }); else waiting += 1;
      }); await pause();
    }
    await readLast();
    for (const f of files) { const v = memo.get(f.path)?.v; if (v?.kind === 'report' && v.v.result === null) { let real = null; try { real = await fsp.realpath(v.path); } catch { /* gone */ } v.dead = Boolean(lastRun?.dead) && real === lastRun.path; } }
    step('index', () => { index = new Map(); for (const { v } of memo.values()) if (v) index.set(v.sha8, [...(index.get(v.sha8) ?? []), v]); });
    return true;
  }
  // The results of one commit as they stand now. A stamp file and the report that earned it are one result.
  function groupsOf(sha) {
    const all = (index.get(sha.slice(0, 8)) ?? []).filter((f) => f.kind[0] === 'a' || f.v.sha === sha), t = sec(now()), reports = new Map(all.filter((f) => f.kind === 'report').map((f) => [f.v.stamp, f]));
    return all.flatMap((f) => {
      if (f.kind === 'a3') return a3Group(f, t); if (f.kind === 'a4') return a4Group(f, t); if (f.kind === 'report') return reports.get(f.v.stamp) === f ? reportGroup(f, t, f.dead === true) : [];
      return (f.v.stamp ? reports.has(f.v.stamp) : [...reports.values()].some((r) => r.v.stamped)) ? [] : group('green', [[WHOLE, 'passed']], f.v.ended ?? f.at);
    });
  }
  return { round, groupsOf, get waiting() { return waiting; }, get ready() { return listedAt !== null && waiting === 0; } };
}

// The proof runs of one branch: walks its commits, writes what ended into its log. shas = its own commits. Out: the entries to show, and if the log moved.
export function walkBranch(log, shas, proofs) {
  const list = []; let moved = false; const here = new Set(), seen = new Set(), of = new Map();
  for (const [key, entry] of Object.entries(log.proof)) { const [, sha8, k] = key.split(':'); of.set(sha8, { ...of.get(sha8), [k]: entry }); }
  const oldest = Math.min(...Object.values(log.proof).map((e) => e[3])), after = Number.isFinite(oldest) ? oldest : sec(log.at);
  for (const sha of proofs?.ready ? shas : []) {
    const sha8 = sha.slice(0, 8), groups = proofs.groupsOf(sha), held = (log.held?.[sha8] ?? []).map(openHeld); if (seen.has(sha8) || (!groups.length && !held.length && !log.open?.[sha8])) continue; seen.add(sha8);
    for (const g of groups) here.add(`${sha8} ${g.src}`);
    const got = walkSha({ sha8, kept: of.get(sha8) ?? {}, last: log.last[sha8] ?? 0, after, groups, held, open: log.open?.[sha8] ?? {} });
    for (const [k, entry] of got.keep) { const key = `proof:${sha8}:${k}`; if (JSON.stringify(log.proof[key]) !== JSON.stringify(entry)) { log.proof[key] = entry; moved = true; } }
    if (got.last > (log.last[sha8] ?? 0)) { log.last[sha8] = got.last; moved = true; }
    for (const [name, v, none] of [['held', got.held.map(packHeld), []], ['open', got.open, {}]]) if (JSON.stringify(v) !== JSON.stringify(log[name]?.[sha8] ?? none)) { moved = true; log[name] = { ...log[name], [sha8]: v }; if (!Object.keys(v).length) delete log[name][sha8]; if (!Object.keys(log[name]).length) delete log[name]; }
    for (const x of got.list) list.push({ ...x, kept: Object.hasOwn(log.proof, `proof:${sha8}:${x.k}`) });
  }
  for (const [sha8, runsOf] of of) if (!seen.has(sha8)) for (const [k, entry] of Object.entries(runsOf)) list.push({ k: Number(k), entry, kept: true });
  return { list: list.sort((a, b) => a.k - b.k), here, moved };
}
export { STEP_MS, pause };
