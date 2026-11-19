// Activity: who is working where, read from the Claude session logs on this machine
// (~/.claude/projects/<project>/<session>.jsonl, subagents in <session>/subagents/*.jsonl).
// Nothing here reads message text; only timestamps, model, folder, branch and token counts.
// "Total" means fresh tokens (input, output, cache writes). Cache reads are cheap and reported apart.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';

const cache = new Map(); // file -> { key, parsed } so an unchanged log is not read twice
// Claude writes and deletes these logs while we read them: a file gone between listing and reading is skipped,
// and so is a folder that turns out to be a plain file.
const gone = (e) => { if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') throw e; return null; };
const names = (d) => { try { return readdirSync(d); } catch (e) { gone(e); return []; } };

function parseFile(file) {
  try { return readLog(file); } catch (e) { cache.delete(file); return gone(e); }
}
function readLog(file) {
  const st = statSync(file); const key = `${st.size}:${st.mtimeMs}`;
  const hit = cache.get(file); if (hit?.key === key) return hit.parsed;
  const parsed = { replies: new Map(), first: null, last: null, cwd: null, branch: null };
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue; let d; try { d = JSON.parse(line); } catch { continue; }
    const t = Date.parse(d.timestamp); if (Number.isFinite(t)) { parsed.first ??= t; parsed.last = Math.max(parsed.last ?? t, t); }
    if (d.cwd) parsed.cwd = d.cwd; if (d.gitBranch) parsed.branch = d.gitBranch;
    const m = d.message; const u = m?.usage;
    if (u && m.model && m.id) parsed.replies.set(m.id, { model: m.model, input: u.input_tokens ?? 0, output: u.output_tokens ?? 0,
      cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 });
  }
  cache.set(file, { key, parsed }); return parsed;
}

const fresh = (t) => t.input + t.output + t.cacheWrite;
const add = (into, r) => { for (const k of ['input', 'output', 'cacheRead', 'cacheWrite']) into[k] = (into[k] ?? 0) + r[k]; return into; };

// repos: folders this board may see (a company's board never shows another company's sessions); null = all.
export function scanActivity(dir, { now = Date.now(), activeMinutes = 5, repos = null } = {}) {
  const sessions = [];
  const mine = (cwd) => !repos || Boolean(cwd && repos.some((r) => cwd === r || cwd.startsWith(r.replace(/\/$/, '') + '/')));
  for (const project of names(dir)) {
    const pdir = join(dir, project); let isDir; try { isDir = statSync(pdir).isDirectory(); } catch (e) { gone(e); continue; }
    if (!isDir) continue;
    for (const f of names(pdir).filter((x) => x.endsWith('.jsonl'))) {
      const id = f.slice(0, -6); const main = parseFile(join(pdir, f)); if (!main) continue;
      const subDir = join(pdir, id, 'subagents');
      const subs = names(subDir).filter((x) => x.endsWith('.jsonl')).map((x) => parseFile(join(subDir, x))).filter(Boolean);
      const tokens = {}; let last = main.last ?? 0; let subsRunning = 0;
      for (const part of [main, ...subs]) for (const r of part.replies.values()) add(tokens[r.model] ??= {}, r);
      for (const s of subs) { last = Math.max(last, s.last ?? 0); if (now - (s.last ?? 0) <= activeMinutes * 60_000) subsRunning++; }
      const running = now - last <= activeMinutes * 60_000;
      const cwd = main.cwd ?? subs.find((s) => s.cwd)?.cwd ?? null;
      if (!mine(cwd)) continue;
      sessions.push({ id, repo: cwd ? basename(cwd).replace(/^personal-/, '') : project, cwd, branch: main.branch ?? subs.find((s) => s.branch)?.branch ?? null,
        startedAt: main.first && new Date(main.first).toISOString(), lastAt: last ? new Date(last).toISOString() : null,
        running, subagents: subs.length, subagentsRunning: subsRunning, tokens,
        total: Object.values(tokens).reduce((n, t) => n + fresh(t), 0) });
    }
  }
  sessions.sort((a, b) => (b.lastAt ?? '').localeCompare(a.lastAt ?? ''));
  const summary = { sessions: sessions.length, agentsRunning: 0, byRepo: {}, byModel: {}, cacheRead: 0, total: 0 };
  const byBranch = {};
  for (const s of sessions) {
    if (s.running) summary.agentsRunning += 1 + s.subagentsRunning;
    summary.byRepo[s.repo] = (summary.byRepo[s.repo] ?? 0) + s.total; summary.total += s.total;
    for (const [m, t] of Object.entries(s.tokens)) { summary.byModel[m] = (summary.byModel[m] ?? 0) + fresh(t); summary.cacheRead += t.cacheRead; }
    if (s.branch) { const b = (byBranch[s.branch] ??= { total: 0, sessions: 0 }); b.total += s.total; b.sessions++; }
  }
  return { summary, sessions, byBranch };
}
