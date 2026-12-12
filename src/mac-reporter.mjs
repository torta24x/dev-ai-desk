// Mac reporter (owner 2026-12-03: "also even show the agents running on mac on the dev desk"). Runs on the Mac, reads
// the Mac's Claude transcripts with the board's own parser, and pushes a short snapshot over ssh into the board's
// inbox (data/inbox/mac.json), every 30 s. QServer cannot dial the Mac (its address changes), so the Mac pushes.
// Sent per agent: ids, project folder name, model, title and first ask line (100 chars, secrets masked), state and
// times. Never sent: paths, prompts, results, tool calls, files, tokens, emails.
// Sent also: the one chain-flow word. Read back: the desk's chain-flow word (medium|advanced only).
// Run: node src/mac-reporter.mjs [--once] [--print] [--every 30] [--host Qserver_IP] [--inbox code/my-ops/dev-desk/data/inbox]
import { lstatSync, readdirSync, readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { join, basename, dirname } from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parse } from './collector.mjs';

const MAX = 100, DAY = 86_400_000;
// The first line a person wrote: IDE and hook blocks go, command tags keep their text (/clear), home folders become ~.
const WRAPPED = /<(ide_selection|ide_opened_file|system-reminder|local-command-stdout|local-command-caveat|command-message|command-args)>[\s\S]*?<\/\1>/g;
const line1 = (s) => String(s ?? '').replace(WRAPPED, '').replace(/<\/?[a-z_-]+>/g, '').replace(/\/(?:Users|home)\/[^/\s]+(\/|\b)/g, '~$1')
  .split('\n').map((l) => l.trim()).find(Boolean) ?? '';
const short = (s) => line1(s).slice(0, MAX) || null; // parse has already masked secrets and emails in names and prompts
const names = (d) => { try { return readdirSync(d); } catch { return []; } };

const readWord = (file) => { try { const w = readFileSync(file, 'utf8').trim(); return w === 'medium' || w === 'advanced' ? w : null; } catch { return null; } };

export function pushCommand(inbox, machine) {
  const dest = `${inbox}/${machine}.json`;
  return `mkdir -p ${inbox} && cat > ${dest}.part && mv ${dest}.part ${dest}; rc=$?; cat ${inbox}/chain-flow 2>/dev/null; exit $rc`;
}

// The desk's flow word onto the Mac's own file; nothing but the two words is ever written.
export function applyFlow(word, file) {
  const w = String(word ?? '').trim();
  if (w !== 'medium' && w !== 'advanced') return 'ignored';
  let cur = null; try { cur = readFileSync(file, 'utf8').trim(); } catch { /* none yet */ }
  if (cur === w) return 'same';
  mkdirSync(dirname(file), { recursive: true }); writeFileSync(file + '.part', w + '\n'); renameSync(file + '.part', file);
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

export async function snapshot(projectsDir, { now = Date.now(), activeMs = 90_000, sinceMs = DAY, tasksDir = null, machine = 'mac', flowFile = null } = {}) {
  const { agents } = await parse(projectsDir, now, { activeMs, since: now - sinceMs });
  const busy = busySessions(tasksDir, now, activeMs);
  return { machine, at: now, chainFlow: readWord(flowFile), agents: agents.map((a) => ({
    id: a.id, session: a.session, parent: a.parent, kind: a.kind,
    project: a.cwd ? basename(a.cwd) : a.project, model: a.model,
    title: short(a.kind === 'helper' ? a.description ?? a.name : a.name), ask: short(a.prompt),
    state: a.state === 'active' || (a.kind === 'lead' && busy.has(a.session)) ? 'active' : 'ended',
    started: a.started ?? null, last: a.last ?? null, machine,
  })) };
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
  let lastErr; // undefined, so the first push is logged either way
  const once = async () => {
    const s = await snapshot(projectsDir, { tasksDir, machine, flowFile });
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
