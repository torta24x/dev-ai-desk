// T-0215: the worker against the code before it, on a frozen copy of real session logs. Private data: the copy is 0700 in the
// scratch folder and removed at the end; only counts and session ids are printed. Not part of the suite.
//   node --no-warnings scripts/t0215-parity.mjs <scratch folder> [projects folder]
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, utimesSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import * as frozen from '../test/fixtures/frz/activity-ba8d5d0.mjs';
import { createActivityReader } from '../src/activity-reader.mjs';

const [scratch, projects = join(homedir(), '.claude', 'projects')] = process.argv.slice(2);
if (!scratch || !existsSync(scratch)) { console.error('usage: t0215-parity.mjs <scratch folder> [projects folder]'); process.exit(2); }
const LOGS = 40, CAP = 300 * 1024 * 1024; const ls = (d) => { try { return readdirSync(d); } catch { return []; } }; const st = (f) => { try { return statSync(f); } catch { return null; } };
const all = ls(projects).flatMap((p) => ls(join(projects, p)).filter((f) => f.endsWith('.jsonl')).map((f) => ({ p, id: f.slice(0, -6), s: st(join(projects, p, f)) }))).filter((x) => x.s?.isFile()).sort((a, b) => b.s.mtimeMs - a.s.mtimeMs);
const root = mkdtempSync(join(scratch, 't0215-sample-')); chmodSync(root, 0o700); let bytes = 0, logs = 0, helpers = 0, r = null;
const copy = (rel) => { const from = join(projects, rel), to = join(root, rel); const s = st(from); if (!s) return; mkdirSync(dirname(to), { recursive: true, mode: 0o700 }); copyFileSync(from, to); utimesSync(to, s.atimeMs / 1000, s.mtimeMs / 1000); bytes += s.size; };
try {
  for (const x of all) { if (logs >= LOGS) break;
    const sub = join(x.p, x.id, 'subagents'); const subs = ls(join(projects, sub)).filter((f) => f.endsWith('.jsonl')).map((f) => join(sub, f)); const size = x.s.size + subs.reduce((n, f) => n + (st(join(projects, f))?.size ?? 0), 0);
    if (bytes + size > CAP) continue; copy(join(x.p, `${x.id}.jsonl`)); subs.forEach(copy); logs++; helpers += subs.length; }
  const now = Date.now(); const plain = (v) => JSON.stringify(v); const H = 3_600_000;
  const old = { activity: frozen.scanActivity(root, { now }), h5: frozen.topTokens(root, { now, windowMs: 5 * H }), d7: frozen.topTokens(root, { now, windowMs: 168 * H }) };
  r = createActivityReader({ dir: root }); await r.ready(); await r.refresh({ now }); const t = r.top(); const neu = { activity: r.activity(), h5: t.h5, d7: t.d7 };
  const differ = []; const cmp = (where, a, b) => { const m = new Map(b.map((s) => [s.id, s])); for (const s of a) if (plain(s) !== plain(m.get(s.id))) differ.push(`${where} ${s.id}: ${s.total ?? s.tokens} before, ${m.get(s.id)?.total ?? m.get(s.id)?.tokens ?? 'none'} now`); };
  cmp('sessions', old.activity.sessions, neu.activity.sessions); cmp('5 h', old.h5, neu.h5); cmp('7 d', old.d7, neu.d7);
  const equal = plain(old) === plain(neu);
  console.log(JSON.stringify({ equal, logs, helpers, mb: Math.round(bytes / 1048576), sessions: neu.activity.sessions.length, tokens: neu.activity.summary.total, rows5h: neu.h5.length, rows7d: neu.d7.length, differ }, null, 1)); process.exitCode = equal ? 0 : 1;
} finally { await r?.stop(); rmSync(root, { recursive: true, force: true }); }
