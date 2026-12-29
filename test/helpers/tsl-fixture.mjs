// T-0391 fixture for TSL-T1..T11: a real ticket store on a temp SQLite file, the example ticket of the plan (section 13),
// and real picture files under the test's own temp folder. Every name, ticket and text here is made up.
// Delta 2026-12-29 (T-0391): written from the plan and rulings R1 to R13, not from the code.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../../src/store.mjs';

export const CONFIG = { users: ['zz-owner', 'zz-agent1', 'zz-agent2', 'zz-viewer'], owners: ['zz-owner'], agents: ['zz-agent1', 'zz-agent2'],
  maxBuilding: 8, similarAt: 0.5, models: {} };
export const OWNER = 'zz-owner', AGENT = 'zz-agent1', AGENT2 = 'zz-agent2', VIEWER = 'zz-viewer';

// Example T-9001 "Lamp list gets an Add button" (plan section 13).
export const L1 = 'The Add button stands right of the filter';
export const L2 = 'Add with a name puts one row in the list and the count reads 4';
export const L3 = 'Add with no name shows "Name is needed" and adds no row';
export const SHEET = [{ n: 1, expected: L1 }, { n: 2, expected: L2 }, { n: 3, expected: L3 }];
export const SEEN = ['Add button right of the filter', 'one row more, the count still reads 3', 'Name is needed shown, no row added'];
export const SEEN_OK = ['one row more, the count reads 4'];

export function tempDir(t) { const d = mkdtempSync(join(tmpdir(), 'tsl-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d; }

// A PNG-looking file (the store checks a plain file of 1 byte to 4 MB, not the picture inside).
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
export const writePng = (file) => { writeFileSync(file, PNG); return file; };

// One rig: a real store on a file, a pictures folder, helpers for the write path (the real update(), as an agent).
export function rig(t, { config = CONFIG, file = null } = {}) {
  const dir = tempDir(t); const store = openStore(file ?? join(dir, 'desk.sqlite'), config); t.after(() => { try { store.close(); } catch { /* closed by the test */ } });
  const pics = join(dir, 'pics'); const shot = (round, item) => join(pics, `r${round}-${item}.png`);
  const g = { dir, store, pics, shot, file: file ?? join(dir, 'desk.sqlite') };
  g.makePics = (rounds = 12, items = 8) => { mkdirSync(pics, { recursive: true });
    for (let r = 1; r <= rounds; r++) for (let i = 1; i <= items; i++) writePng(shot(r, i)); };
  g.ticket = (more = {}) => store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Lamp list gets an Add button', ownerWords: 'Add button on the lamp list',
    prompt: 'Do it', repo: 'zzopen', ...more }, OWNER).key;
  g.get = (key) => store.get(key);
  g.sheetOf = (key) => store.get(key).fields.expectedSheet;
  g.verdict = (key) => store.get(key).fields.testVerdict;
  g.need = (key) => { const v = store.get(key).fields.testVerdict; assert.ok(v && typeof v === 'object', `${key} holds a testVerdict made by the desk`); return v; };
  g.runs = (key) => store.get(key).fields.testRuns ?? [];
  // A sheet write as the desk command sends it: base = the sheetRev of now (0 when none).
  g.sheet = (key, list = SHEET, who = AGENT) => store.update(key, { sheetBase: g.verdict(key)?.sheetRev ?? 0, fields: { expectedSheet: list } }, who);
  g.row = (round, item, match, over = {}) => ({ round, item, sheetRev: g.verdict(over.key ?? 'T-0001')?.sheetRev ?? 1, actual: match === 'y' ? `seen ${item} ok` : `seen ${item} wrong`, match,
    ...(match === 'y' || over.shot ? { shot: shot(round, item) } : {}) });
  g.add = (key, rows, who = AGENT) => store.update(key, { addRuns: rows }, who);
  // A whole ticket with the 3-line sheet, rev 1.
  g.example = (more) => { const key = g.ticket(more); g.sheet(key); return key; };
  // Rows of one round for the items given, in one call. matches: { 1: 'y', 2: 'n' }.
  g.round = (key, round, matches, who = AGENT) => {
    const rev = g.need(key).sheetRev;
    return g.add(key, Object.entries(matches).map(([item, match]) => ({ round, item: Number(item), sheetRev: rev, actual: `r${round} line ${item} ${match === 'y' ? 'as expected' : 'not as expected'}`, match,
      ...(match === 'y' || (match === 'n' && item % 2 === 0) ? { shot: shot(round, Number(item)) } : {}) })), who);
  };
  return g;
}

// A refusal: the call throws a DeskError with this code (and words, when given), and the ticket reads exactly as before.
export function refused(g, key, fn, code, words, reason) {
  const before = JSON.stringify(g.get(key));
  let err = null; try { fn(); } catch (e) { err = e; }
  assert.ok(err, `expected the refusal ${code}, but the call went through`);
  assert.equal(err.name === 'TypeError' || err instanceof TypeError, false, `a crash (${err.message}), not a refusal`);
  assert.equal(err.code, code, `${err.code}: ${err.message}`);
  if (words !== undefined) assert.equal(err.message, words);
  if (reason !== undefined) assert.equal(err.reason, reason);
  assert.equal(JSON.stringify(g.get(key)), before, 'nothing is stored after a refusal');
  return err;
}

// Strip the live desk's names, keep the test folder name: the children and servers a test starts.
export const cleanEnv = (extra = {}) => { const env = { ...process.env, ...extra };
  for (const k of Object.keys(env)) if (/^DESK_/.test(k) && !/^DESK_TEST_TMP/.test(k) && !(k in extra)) delete env[k]; return env; };
