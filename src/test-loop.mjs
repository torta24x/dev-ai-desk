// Delta 2026-12-29 (T-0391): the test loop. A ticket holds a sheet of expected lines; testers add one result row for
// each line in each round; the verdict is worked out here, by the desk, in the same write. Pure: no store, no file,
// no clock. A refusal is thrown as plain data { code, message, reason }; the store turns it into its DeskError.

const blankText = (s) => !/[\p{L}\p{N}\p{P}\p{S}\p{Co}]/u.test(String(s ?? '').replace(/[\p{Default_Ignorable_Code_Point}⠀\u{1d159}]/gu, ''));
const OPEN_MAX = 10; // rounds a ticket may hold
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const whole = (v) => Number.isInteger(v);
const throwing = (code, message, reason) => { throw { code, message, reason }; };
// One plain line: no controls, no line breaks, no invisible format marks except the two joiners.
const PLAIN = /\p{Cc}|\p{Zl}|\p{Zp}|(?![‌‍])\p{Cf}/u;
const line = (v) => typeof v === 'string' && !blankText(v) && v.length <= 200 && !PLAIN.test(v);

export const SHEET_KEYS = ['expectedSheet', 'testRuns', 'testVerdict'];
export const RUN_KEYS = ['round', 'item', 'sheetRev', 'actual', 'match', 'shot'];

export function checkSheet(list) {
  const bad = (m, reason = 'Value not allowed') => throwing('bad_value', m, reason);
  if (!Array.isArray(list) || list.length < 1 || list.length > 20) bad('fields.expectedSheet holds 1 to 20 lines');
  const seen = new Set();
  for (const r of list) {
    if (!isObject(r) || Object.keys(r).length !== 2 || !('n' in r) || !('expected' in r)) bad('fields.expectedSheet rows are {n, expected}');
    if (!whole(r.n) || r.n < 1 || r.n > 99 || seen.has(r.n)) bad('fields.expectedSheet line numbers are whole, 1 to 99, and do not repeat');
    seen.add(r.n);
    if (!line(r.expected)) bad(`fields.expectedSheet line ${r.n}: expected must be one plain line, 1 to 200 characters`);
  }
  return list;
}

// k: the place of the row in the list, from 1. Form only; the round, the item and the sheet revision need the ticket.
export function checkRun(row, k = 1) {
  const bad = (m, reason = 'Value not allowed') => throwing('bad_value', `addRuns row ${k}: ${m}`, reason);
  if (!isObject(row) || Object.keys(row).some((x) => !RUN_KEYS.includes(x)))
    bad('rows are {round, item, sheetRev, actual, match, shot}; expected, by and at are set by the desk');
  for (const x of ['round', 'item', 'sheetRev']) if (!whole(row[x]) || row[x] < 0) bad(`${x} is a whole number`);
  if (!line(row.actual)) bad('actual must be one plain line, 1 to 200 characters');
  if (row.match !== 'y' && row.match !== 'n') bad('match is y or n');
  if ('shot' in row && row.shot !== undefined) {
    if (typeof row.shot !== 'string' || row.shot.length > 300 || !/^(\/|~\/)\S+\.png$/i.test(row.shot) || PLAIN.test(row.shot))
      bad('shot is a .png path from / or ~/, at most 300 characters');
  } else if (row.match === 'y') bad('match y needs its picture (shot)', 'Needs its picture');
  return row;
}

const newestOf = (runs) => runs.reduce((m, r) => Math.max(m, r.round), 0);

// The round that is open: 1 for none; the newest while it is on the sheet of now and not full; else the next one.
// 11 means: no round is left (the store refuses it).
export function openRound(sheet, runs, rev) {
  const newest = newestOf(runs); if (!newest) return 1;
  const rows = runs.filter((r) => r.round === newest);
  const onNow = rows.every((r) => r.sheetRev === rev);
  const full = sheet.every((l) => rows.some((r) => r.item === l.n));
  return onNow && !full ? newest : newest + 1;
}

// A y counts only with its picture and the seen text.
const good = (r) => r.match === 'y' && typeof r.shot === 'string' && r.shot !== '' && !blankText(r.actual);

export function verdictOf(sheet, runs, rev, prev, at) {
  const round = newestOf(runs), of = sheet.length;
  const cur = runs.filter((r) => r.round === round && r.sheetRev === rev);
  const matched = sheet.filter((l) => cur.some((r) => r.item === l.n && good(r))).length;
  const state = of > 0 && matched === of ? 'matched' : cur.some((r) => r.match === 'n') ? 'mismatch' : 'open';
  const cleared = state === 'matched' ? round : (whole(prev?.cleared) ? prev.cleared : 0);
  const stuck = state !== 'matched' && runs.some((r) => r.match === 'n' && r.round >= 4 && r.round > cleared);
  return { state, round, open: openRound(sheet, runs, rev), matched, of, sheetRev: rev, stuck, cleared, at: prev?.state === state && prev.at ? prev.at : at };
}

// R1: the badge is counted again where it is drawn. True only when the stored verdict says matched AND every line has,
// in the verdict's round and sheet revision, a y row with its picture, its seen text and the line's text of now.
export function adds(sheet, runs, verdict) {
  if (!Array.isArray(sheet) || !Array.isArray(runs) || !isObject(verdict) || verdict.state !== 'matched') return false;
  if (!sheet.length || !sheet.every((l) => isObject(l) && whole(l.n) && typeof l.expected === 'string')) return false;
  return sheet.every((l) => runs.some((r) => isObject(r) && r.round === verdict.round && r.sheetRev === verdict.sheetRev && r.item === l.n
    && good(r) && r.expected === l.expected));
}

// The sheet, runs and verdict of a ticket's fields when they have their form, else null (counts as none).
export function loopOf(fields) {
  const f = fields ?? {};
  if (!Array.isArray(f.expectedSheet) || !isObject(f.testVerdict)) return null;
  const runs = f.testRuns === undefined ? [] : f.testRuns;
  return Array.isArray(runs) ? { sheet: f.expectedSheet, runs, verdict: f.testVerdict } : null;
}

// What the graph gets: { state, round, matched, of }, or null with no sheet. A matched verdict that does not add up reads open.
export function testingSummary(fields) {
  const l = loopOf(fields); if (!l) return null;
  const { verdict } = l; const state = verdict.state === 'matched' && !adds(l.sheet, l.runs, verdict) ? 'open' : verdict.state;
  return { state, round: verdict.round, matched: verdict.matched, of: verdict.of };
}

// A ticket is stuck (needs the owner) when its stored verdict says so and it has a sheet.
export const stuckOf = (fields) => { const l = loopOf(fields); return Boolean(l && l.verdict.stuck === true && l.verdict.state !== 'matched'); };

// beforeAfter after a run write: pictures of the newest round of each line, the older run pictures taken out.
// Returns the new value (a list), or undefined when there is nothing to keep and no beforeAfter was there.
export function shotsKept(beforeAfter, runs) {
  const shots = runs.filter((r) => typeof r.shot === 'string');
  const runShots = new Set(shots.map((r) => r.shot));
  const newest = new Map(); // item -> row of its newest round with a picture
  for (const r of shots) if (!newest.has(r.item) || r.round >= newest.get(r.item).round) newest.set(r.item, r);
  const keep = [...newest.entries()].sort((a, b) => a[0] - b[0]).map(([, r]) => r.shot);
  const keepSet = new Set(keep);
  const had = beforeAfter !== undefined && beforeAfter !== null && !(Array.isArray(beforeAfter) && beforeAfter.length === 0);
  let list = Array.isArray(beforeAfter) ? [...beforeAfter] : had ? [beforeAfter] : [];
  list = list.filter((x) => !(typeof x === 'string' && runShots.has(x) && !keepSet.has(x)));
  for (const p of keep) if (!list.includes(p)) list.push(p);
  return list.length || had ? list : undefined;
}
