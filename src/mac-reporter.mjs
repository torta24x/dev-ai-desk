// Mac reporter (owner 2026-12-03: "also even show the agents running on mac on the dev desk"). Runs on the Mac, reads
// the Mac's Claude transcripts with the board's own parser, and pushes a short snapshot over ssh into the board's
// inbox (data/inbox/mac.json), every 30 s. QServer cannot dial the Mac (its address changes), so the Mac pushes.
// Sent per agent: ids, project folder name, model, title and first ask line (100 chars), the whole prompt (up to
// PROMPT_MAX, all lines), state and times. Secrets and emails are masked, home folders become ~, IDE and hook blocks go.
// Δ 2026-12-06 (T-0105, owner: "prompts in dev desk nodes are not visibale ... identify the gap and fix this"): the
// 12-03 design sent no prompt; the whole prompt now travels Mac to QServer over ssh only, masked.
// Sent also (T-0122): system = cpu, RAM, load and the top 10 command names (never their arguments).
// Δ 2026-12-14 (T-0105 r14): --backfill sends every ended agent's whole prompt in batches (mac.bf-<run>-<n>.json), never over the size guard.
// Never sent: results, tool calls, files, tokens, emails.
// Run: node src/mac-reporter.mjs [--once] [--print] [--backfill] [--every 30] [--days 1] [--max-bytes 8000000] [--host Qserver_IP] [--inbox code/my-ops/dev-desk/data/inbox]
// Sent also: the one chain-flow word. Read back: the desk's chain-flow word (medium|advanced only).
import { lstatSync, readdirSync, readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { join, basename, dirname, win32 } from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parse, homeless, PROMPT_MAX } from './collector.mjs';
import { createSampler } from './system.mjs'; // Δ 2026-12-13 (T-0122): system numbers

const MAX = 100, DAY = 86_400_000, MAX_BYTES = 8_000_000;
// The first line a person wrote: IDE and hook blocks go, command tags keep their text (/clear), home folders become ~.
const WRAPPED = /<(ide_selection|ide_opened_file|system-reminder|local-command-stdout|local-command-caveat|command-message|command-args)>[\s\S]*?<\/\1>/g;
const line1 = (s) => homeless(String(s ?? '').replace(WRAPPED, '').replace(/<\/?[a-z_-]+>/g, ''))
  .split('\n').map((l) => l.trim()).find(Boolean) ?? '';
const short = (s) => line1(s).slice(0, MAX) || null; // parse has already masked secrets and emails in names and prompts
// The whole prompt: only the wrapped blocks go and home folders fold (no generic tag strip: it would mangle code).
const whole = (s) => homeless(String(s ?? '').replace(WRAPPED, '')).trim().slice(0, PROMPT_MAX) || null;
const names = (d) => { try { return readdirSync(d); } catch { return []; } };

// Δ 2026-12-21 (T-0172): timed "fable" flow. The until (epoch seconds) sits in <file>-until; fable counts only while it
// is a plain number in the future, else the word reads "advanced" (the guard's own reading). Deletes go through
// process.getBuiltinModule so the import line stays as it is (T-0158 rewrites it).
const readTrim = (f) => { try { return readFileSync(f, 'utf8').trim(); } catch { return null; } };
const dropFile = (f) => { try { process.getBuiltinModule('node:fs').rmSync(f, { force: true }); } catch { /* a folder or gone: left as is */ } };
const putFile = (f, text) => {
  mkdirSync(dirname(f), { recursive: true }); writeFileSync(f + '.part', text);
  try { renameSync(f + '.part', f); } catch (e) { dropFile(f + '.part'); throw e; }
};
const readWord = (file, now = Date.now()) => {
  const w = readTrim(file);
  if (w === 'medium' || w === 'advanced') return w;
  if (w !== 'fable') return null;
  const u = readTrim(file + '-until');
  return u !== null && /^\d{1,11}$/.test(u) && Number(u) > now / 1000 ? 'fable' : 'advanced';
};

export function pushCommand(inbox, machine) {
  const dest = `${inbox}/${machine}.json`;
  return `mkdir -p ${inbox} && cat > ${dest}.part && mv ${dest}.part ${dest}; rc=$?; cat ${inbox}/chain-flow 2>/dev/null; exit $rc`;
}

// The desk's flow line onto the Mac's own file: "medium", "advanced" or "fable <epoch>"; any other text writes nothing.
// Δ 2026-12-21 (T-0172): "fable <epoch>" (9-11 digits, after now, at most FABLE_MAX_AHEAD_S ahead) writes the until
// file first, then the word, both by .part + rename with canonical bytes. medium/advanced also remove the until file.
export const FABLE_MAX_AHEAD_S = 25 * 3600;
export function applyFlow(word, file, { now = Date.now } = {}) {
  const w = String(word ?? '').trim(), untilFile = file + '-until';
  if (w === 'medium' || w === 'advanced') {
    dropFile(untilFile);
    if (readTrim(file) === w) return 'same';
    putFile(file, w + '\n');
    return 'written';
  }
  const m = /^fable (\d{9,11})$/.exec(w);
  if (!m) return 'ignored';
  const until = Number(m[1]), nowS = now() / 1000;
  if (!(until > nowS && until <= nowS + FABLE_MAX_AHEAD_S)) return 'ignored';
  const untilSame = readTrim(untilFile) === String(until), wordSame = readTrim(file) === 'fable';
  if (untilSame && wordSame) return 'same';
  if (!untilSame) putFile(untilFile, until + '\n');
  if (!wordSame) putFile(file, 'fable\n');
  return 'written';
}

// Sessions with a background task output (not a link to a helper transcript) written in the last activeMs.
// tasksDir is Claude's temp folder: <tasksDir>/<project>/<session>/tasks/<task>.output
function busySessions(tasksDir, now, activeMs) {
  const busy = new Set();
  if (!tasksDir) return busy;
  for (const p of names(tasksDir)) for (const s of names(join(tasksDir, p))) for (const f of names(join(tasksDir, p, s, 'tasks'))) {
    try { const st = lstatSync(join(tasksDir, p, s, 'tasks', f)); if (st.isFile() && now - st.mtimeMs <= activeMs) busy.add(s); } catch { /* gone */ }
  }
  return busy;
}

// Size guard (T-0105): over maxBytes, ended agents lose their whole prompt (keep the ask line), oldest first.
// Returns how many lost it.
function fit(snap, maxBytes) {
  let size = Buffer.byteLength(JSON.stringify(snap)), dropped = 0;
  if (!(maxBytes > 0) || size <= maxBytes) return dropped;
  const ended = snap.agents.filter((a) => a.state !== 'active' && a.prompt != null).sort((x, y) => (x.last ?? 0) - (y.last ?? 0));
  for (const a of ended) {
    if (size <= maxBytes) break;
    size -= Buffer.byteLength(JSON.stringify(a.prompt)) - 4; // "prompt":<text> becomes "prompt":null
    a.prompt = null; dropped++;
  }
  return dropped;
}

// Δ 2026-12-19 (T-0143): keep(agent) sends only the agents it passes (the AG reporter's --project); withPrompt: false sends no
// whole prompt (the AG server keeps the 12-03 rule: title and first ask line only). A Windows folder name is its last part.
const folderName = (p) => (p.includes('\\') ? win32.basename(p) : basename(p));
export async function snapshot(projectsDir, { now = Date.now(), activeMs = 90_000, sinceMs = DAY, tasksDir = null, machine = 'mac', maxBytes = MAX_BYTES, flowFile = null, sampler = null, keep = null, withPrompt = true } = {}) {
  const parsed = (await parse(projectsDir, now, { activeMs, since: now - sinceMs })).agents;
  const agents = keep ? parsed.filter(keep) : parsed;
  const busy = busySessions(tasksDir, now, activeMs);
  const snap = { machine, at: now, chainFlow: readWord(flowFile), agents: agents.map((a) => ({
    id: a.id, session: a.session, parent: a.parent, kind: a.kind,
    project: a.cwd ? folderName(a.cwd) : a.project, model: a.model,
    title: short(a.kind === 'helper' ? a.description ?? a.name : a.name), ask: short(a.prompt), prompt: whole(a.prompt),
    state: a.state === 'active' || (a.kind === 'lead' && busy.has(a.session)) ? 'active' : 'ended',
    started: a.started ?? null, last: a.last ?? null, machine,
  })) };
  if (!withPrompt) for (const a of snap.agents) delete a.prompt;
  if (sampler) snap.system = await sampler.sample(); // Δ 2026-12-13 (T-0122): before fit, which never drops it
  const dropped = fit(snap, maxBytes);
  if (dropped) Object.defineProperty(snap, 'dropped', { value: dropped, enumerable: false }); // for the log, never sent
  return snap;
}

// Backfill batches (T-0105 r14): ended agents with a prompt, newest first, each batch within maxBytes (an agent too big alone
// gets its own batch), under 500 agents; no prompt is dropped or cut. n and of are sized at 5 digits so the real size is never over.
export function backfillBatches(snap, maxBytes) {
  const eligible = snap.agents.filter((a) => a.state !== 'active' && a.prompt != null).sort((x, y) => (y.last ?? 0) - (x.last ?? 0));
  const head = (agents) => ({ machine: snap.machine, at: snap.at, backfill: { run: snap.at, n: 99999, of: 99999 }, agents });
  const groups = []; let cur = [];
  for (const a of eligible) {
    if (cur.length && (cur.length >= 499 || Buffer.byteLength(JSON.stringify(head([...cur, a]))) > maxBytes)) { groups.push(cur); cur = []; }
    cur.push(a);
  }
  if (cur.length) groups.push(cur);
  return groups.map((agents, i) => ({ machine: snap.machine, at: snap.at, backfill: { run: snap.at, n: i + 1, of: groups.length }, agents }));
}

// One push: the snapshot goes in on stdin and lands whole (written aside, then renamed), so the board never reads half.
function push(json, { host, inbox, machine }) {
  return new Promise((resolve) => {
    const p = spawn('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', host, pushCommand(inbox, machine)], { stdio: ['pipe', 'pipe', 'pipe'] });
    let err = '', out = ''; p.stderr.on('data', (d) => { err += d; }); p.stdout.on('data', (d) => { if (out.length < 64) out = (out + d).slice(0, 64); });
    p.on('close', (code) => resolve({ err: code === 0 ? null : `ssh exit ${code}: ${err.trim().split('\n').pop()}`, flow: out.trim() }));
    p.on('error', (e) => resolve({ err: e.message, flow: '' }));
    p.stdin.end(json);
  });
}

async function main(argv) {
  const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
  const machine = opt('machine', 'mac'), host = opt('host', 'Qserver_IP'), inbox = opt('inbox', 'code/my-ops/dev-desk/data/inbox');
  const projectsDir = opt('projects', join(homedir(), '.claude', 'projects'));
  const tasksDir = opt('tasks', `/private/tmp/claude-${userInfo().uid}`);
  const flowFile = opt('flow-file', join(homedir(), '.claude', 'hooks', 'chain-flow'));
  const every = Math.max(10, Number(opt('every', 30))) * 1000;
  const backfill = argv.includes('--backfill');
  const sinceMs = Math.max(1, Number(opt('days', backfill ? 30 : 1)) || 1) * DAY; // --days 30: the one-off backfill
  const maxBytes = Number(opt('max-bytes', MAX_BYTES)) || MAX_BYTES;
  const sampler = createSampler({ topN: Math.max(1, Number(opt('top', 10)) || 10) }); // Δ 2026-12-13 (T-0122)
  if (backfill) { // one run, never the loop; the flow word is ignored
    const batches = backfillBatches(await snapshot(projectsDir, { tasksDir, machine, sinceMs, maxBytes: 0, flowFile }), maxBytes);
    if (argv.includes('--print')) { process.stdout.write(JSON.stringify(batches, null, 1) + '\n'); return; }
    if (!batches.length) { console.error('mac reporter: nothing to backfill'); return; }
    let sent = 0;
    for (const b of batches) {
      const { err } = await push(JSON.stringify(b), { host, inbox, machine: `${machine}.bf-${b.backfill.run}-${b.backfill.n}` });
      if (err) { console.error(`mac reporter: backfill batch ${b.backfill.n} of ${b.backfill.of} failed: ${err}; safe to run again`); process.exitCode = 1; return; }
      sent += b.agents.length;
    }
    console.error(`mac reporter: backfill sent ${sent} prompts in ${batches.length} batches`); return;
  }
  let lastErr, lastDropped = 0; // undefined, so the first push is logged either way
  const once = async () => {
    const s = await snapshot(projectsDir, { tasksDir, machine, sinceMs, maxBytes, flowFile, sampler });
    const dropped = s.dropped ?? 0;
    if (dropped !== lastDropped) console.error(`mac reporter: ${dropped} ended agents sent without their prompt (over ${maxBytes} bytes)`);
    lastDropped = dropped;
    if (argv.includes('--print')) { process.stdout.write(JSON.stringify(s, null, 1) + '\n'); return; }
    const { err, flow } = await push(JSON.stringify(s), { host, inbox, machine });
    if (err !== lastErr) console.error(err ? `mac reporter: push failed: ${err}` : `mac reporter: pushing ${s.agents.length} agents to ${host}`);
    if (!err && applyFlow(flow, flowFile) === 'written') console.error(`mac reporter: chain flow now ${flow.trim()}`);
    lastErr = err;
  };
  if (argv.includes('--once') || argv.includes('--print')) return once();
  for (;;) { try { await once(); } catch (e) { console.error(`mac reporter: ${e.message}`); } await new Promise((r) => setTimeout(r, every)); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
