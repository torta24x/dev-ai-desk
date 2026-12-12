// Mac reporter (owner 2026-12-03: "also even show the agents running on mac on the dev desk"). Runs on the Mac, reads
// the Mac's Claude transcripts with the board's own parser, and pushes a short snapshot over ssh into the board's
// inbox (data/inbox/mac.json), every 30 s. QServer cannot dial the Mac (its address changes), so the Mac pushes.
// Sent per agent: ids, project folder name, model, title and first ask line (100 chars), the whole prompt (up to
// PROMPT_MAX, all lines), state and times. Secrets and emails are masked, home folders become ~, IDE and hook blocks go.
// Δ 2026-12-06 (T-0105, owner: "prompts in dev desk nodes are not visibale ... identify the gap and fix this"): the
// 12-03 design sent no prompt; the whole prompt now travels Mac to QServer over ssh only, masked.
// Never sent: results, tool calls, files, tokens, emails.
// Run: node src/mac-reporter.mjs [--once] [--print] [--every 30] [--days 1] [--max-bytes 8000000] [--host Qserver_IP] [--inbox code/my-ops/dev-desk/data/inbox]
import { lstatSync, readdirSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { join, basename } from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parse, homeless, PROMPT_MAX } from './collector.mjs';

const MAX = 100, DAY = 86_400_000, MAX_BYTES = 8_000_000;
// The first line a person wrote: IDE and hook blocks go, command tags keep their text (/clear), home folders become ~.
const WRAPPED = /<(ide_selection|ide_opened_file|system-reminder|local-command-stdout|local-command-caveat|command-message|command-args)>[\s\S]*?<\/\1>/g;
const line1 = (s) => homeless(String(s ?? '').replace(WRAPPED, '').replace(/<\/?[a-z_-]+>/g, ''))
  .split('\n').map((l) => l.trim()).find(Boolean) ?? '';
const short = (s) => line1(s).slice(0, MAX) || null; // parse has already masked secrets and emails in names and prompts
// The whole prompt: only the wrapped blocks go and home folders fold (no generic tag strip: it would mangle code).
const whole = (s) => homeless(String(s ?? '').replace(WRAPPED, '')).trim().slice(0, PROMPT_MAX) || null;
const names = (d) => { try { return readdirSync(d); } catch { return []; } };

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

export async function snapshot(projectsDir, { now = Date.now(), activeMs = 90_000, sinceMs = DAY, tasksDir = null, machine = 'mac', maxBytes = MAX_BYTES } = {}) {
  const { agents } = await parse(projectsDir, now, { activeMs, since: now - sinceMs });
  const busy = busySessions(tasksDir, now, activeMs);
  const snap = { machine, at: now, agents: agents.map((a) => ({
    id: a.id, session: a.session, parent: a.parent, kind: a.kind,
    project: a.cwd ? basename(a.cwd) : a.project, model: a.model,
    title: short(a.kind === 'helper' ? a.description ?? a.name : a.name), ask: short(a.prompt), prompt: whole(a.prompt),
    state: a.state === 'active' || (a.kind === 'lead' && busy.has(a.session)) ? 'active' : 'ended',
    started: a.started ?? null, last: a.last ?? null, machine,
  })) };
  const dropped = fit(snap, maxBytes);
  if (dropped) Object.defineProperty(snap, 'dropped', { value: dropped, enumerable: false }); // for the log, never sent
  return snap;
}

// One push: the snapshot goes in on stdin and lands whole (written aside, then renamed), so the board never reads half.
function push(json, { host, inbox, machine }) {
  return new Promise((resolve) => {
    const dest = `${inbox}/${machine}.json`;
    const p = spawn('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', host, `mkdir -p ${inbox} && cat > ${dest}.part && mv ${dest}.part ${dest}`], { stdio: ['pipe', 'ignore', 'pipe'] });
    let err = ''; p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => resolve(code === 0 ? null : `ssh exit ${code}: ${err.trim().split('\n').pop()}`));
    p.on('error', (e) => resolve(e.message));
    p.stdin.end(json);
  });
}

async function main(argv) {
  const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
  const machine = opt('machine', 'mac'), host = opt('host', 'Qserver_IP'), inbox = opt('inbox', 'code/my-ops/dev-desk/data/inbox');
  const projectsDir = opt('projects', join(homedir(), '.claude', 'projects'));
  const tasksDir = opt('tasks', `/private/tmp/claude-${userInfo().uid}`);
  const every = Math.max(10, Number(opt('every', 30))) * 1000;
  const sinceMs = Math.max(1, Number(opt('days', 1)) || 1) * DAY; // --days 30: the one-off backfill
  const maxBytes = Number(opt('max-bytes', MAX_BYTES)) || MAX_BYTES;
  let lastErr, lastDropped = 0; // undefined, so the first push is logged either way
  const once = async () => {
    const s = await snapshot(projectsDir, { tasksDir, machine, sinceMs, maxBytes });
    const dropped = s.dropped ?? 0;
    if (dropped !== lastDropped) console.error(`mac reporter: ${dropped} ended agents sent without their prompt (over ${maxBytes} bytes)`);
    lastDropped = dropped;
    if (argv.includes('--print')) { process.stdout.write(JSON.stringify(s, null, 1) + '\n'); return; }
    const err = await push(JSON.stringify(s), { host, inbox, machine });
    if (err !== lastErr) console.error(err ? `mac reporter: push failed: ${err}` : `mac reporter: pushing ${s.agents.length} agents to ${host}`);
    lastErr = err;
  };
  if (argv.includes('--once') || argv.includes('--print')) return once();
  for (;;) { try { await once(); } catch (e) { console.error(`mac reporter: ${e.message}`); } await new Promise((r) => setTimeout(r, every)); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
