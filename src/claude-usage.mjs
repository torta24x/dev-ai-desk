// Claude usage for the Machines tab (owner 2026-12-21: "also disaply current accpunt usage (claude)and details what
// has consume max token ,every 10s").
// Delta 2026-12-21 (T-0158): new file. watch() is called only by a viewer request (GET /api/system/usage): it reads the
// local sign-in and asks the usage address at most once per usageMs; view() never calls out. No viewer = no call.
// Also: "Top token use" over 5 h and 7 d from the session logs (activity.mjs topTokens), named from flow_agent by one
// read-only query, and the Mac share line from the relay-meter file (read only).
// The sign-in token stays inside readAccountUsage: never in an answer, a log or an error text. No refresh, no write.
import { readFileSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import { readAccountUsage, cleanAccounts, nowOf } from './claude-usage-read.mjs';
import { topTokens } from './activity.mjs';

const H5 = 5 * 3_600_000, D7 = 7 * 86_400_000;
// Δ 2026-12-22 (T-0218): 30 rows a group, so a higher Top token use card has more to show (the card shows 10 without a layout).
const TOP = 30, LABEL_MAX = 80, METER_TAIL = 65_536;
// Δ 2026-12-21 (T-0158 fix r1): usageMs floor 30000 (C5); the token scan is cached for max(10 s, refreshMs) (C6).
const USAGE_FLOOR_MS = 30_000, TOP_FLOOR_MS = 10_000, LEAD_CHUNK = 500;
const emptyGroups = () => ({ session: [], ticket: [], repo: [], model: [] });
const top = (rows) => rows.filter((r) => r.tokens > 0).sort((a, b) => b.tokens - a.tokens || a.id.localeCompare(b.id)).slice(0, TOP);

// The sign-in block of the credentials file, or null. Read errors are dropped (the path is never logged).
function readOauth(file) {
  if (!file) return null;
  try { const o = JSON.parse(readFileSync(file, 'utf8'))?.claudeAiOauth; return o && typeof o === 'object' ? { accessToken: o.accessToken, expiresAt: o.expiresAt } : null; }
  catch { return null; }
}

// The last line with days: 7 of the relay-meter file (JSON lines with at, macPct), or null. Only the tail is read.
export function readMacShare(file) {
  if (!file) return null;
  let text = '';
  try {
    const size = statSync(file).size; const len = Math.min(size, METER_TAIL); const buf = Buffer.alloc(len);
    const fd = openSync(file, 'r'); try { readSync(fd, buf, 0, len, size - len); } finally { closeSync(fd); }
    text = buf.toString('utf8');
  } catch { return null; }
  const lines = text.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    let d; try { d = JSON.parse(lines[i]); } catch { continue; }
    if (!d || typeof d !== 'object' || d.days !== 7) continue;
    const pct = d.macPct;
    if (typeof pct !== 'number' || !Number.isFinite(pct) || pct < 0 || pct > 100) return null;
    return { pct, at: typeof d.at === 'string' ? d.at.slice(0, 40) : d.at == null ? '' : String(d.at).slice(0, 40) };
  }
  return null;
}

// Lead rows of the given sessions: read-only queries, LEAD_CHUNK ids each (SQLite's bound-value limit); a missing table
// or a busy db = no names (rows still show).
// Δ 2026-12-21 (T-0158 fix r1): asked for EVERY session of the window, so the ticket group sums them all.
function leadRows(db, ids) {
  const out = new Map();
  if (!db || !ids.length) return out;
  try {
    for (let i = 0; i < ids.length; i += LEAD_CHUNK) {
      const part = ids.slice(i, i + LEAD_CHUNK);
      const rows = db.prepare(`SELECT id, session, name, ticket FROM flow_agent WHERE kind = 'lead' AND session IN (${part.map(() => '?').join(',')})`).all(...part);
      for (const r of rows) if (!out.has(r.session)) out.set(r.session, r);
    }
  } catch { /* no flow table yet */ }
  return out;
}

// sessions (topTokens rows) -> the four groups of 7.5, max TOP rows each, most tokens first.
function groupsOf(sessions, leads) {
  const g = emptyGroups(); const tickets = new Map(), repos = new Map(), models = new Map();
  const bump = (m, key, n) => { const r = m.get(key) ?? { id: key, label: key, tokens: 0, agent: null, ticket: null }; r.tokens += n; m.set(key, r); };
  for (const s of sessions) {
    const lead = leads.get(s.id);
    const name = typeof lead?.name === 'string' && lead.name.trim() ? lead.name.trim().slice(0, LABEL_MAX) : s.id.slice(0, 8);
    const ticket = typeof lead?.ticket === 'string' && lead.ticket ? lead.ticket : null;
    g.session.push({ id: s.id, label: name, tokens: s.tokens, agent: lead?.id ?? null, ticket });
    if (ticket) { bump(tickets, ticket, s.tokens); tickets.get(ticket).ticket = ticket; }
    if (s.repo) bump(repos, String(s.repo), s.tokens);
    for (const [m, n] of Object.entries(s.byModel ?? {})) bump(models, m, n);
  }
  g.session = top(g.session); g.ticket = top([...tickets.values()]); g.repo = top([...repos.values()]); g.model = top([...models.values()]);
  return g;
}

export function createClaudeUsage({ credentialsFile = null, label = 'Desk', machine = 'Desk', usageMs = 60000, limitPct = 91,
  usageUrl = null, activityDir = null, repos = null, flowDb = null, relayMeterFile = null, fetch = null,
  remoteAccounts = () => [], now = Date.now, refreshMs = 10000, scanTokens = topTokens,
  topSource = null, topStatus = null } = {}) {
  const every = Number(usageMs) > 0 ? Math.max(USAGE_FLOOR_MS, Number(usageMs)) : 60000;
  const topEvery = Math.max(TOP_FLOOR_MS, Number(refreshMs) > 0 ? Number(refreshMs) : 0);
  const scan = typeof scanTokens === 'function' ? scanTokens : topTokens; let lastTop = null;
  const limit = Number.isFinite(Number(limitPct)) ? Number(limitPct) : 91;
  let local = null; let lastAsk = null; let inFlight = null;
  let topNow = { h5: emptyGroups(), d7: emptyGroups(), ...(typeof topSource === 'function' ? { reading: true } : {}) }; let macShare = null;

  // The one upstream call, at most once per usageMs (from when it started), one in flight.
  function askLocal() {
    const t = nowOf(now);
    if (inFlight) return inFlight;
    if (lastAsk != null && t - lastAsk < every) return Promise.resolve(local);
    lastAsk = t;
    inFlight = readAccountUsage({ oauth: readOauth(credentialsFile), url: usageUrl, fetch: typeof fetch === 'function' ? fetch : undefined,
      now: () => nowOf(now), label, machine })
      .then((row) => { local = row; return row; })
      .catch(() => local) // readAccountUsage never throws; kept so a watch can never reject
      .finally(() => { inFlight = null; });
    return inFlight;
  }

  // One pass (5 h and 7 d) at most once per topEvery, from when it started; every watch in between, and parallel
  // watches, share the last result. The pass is synchronous, so two watches can never run it at once.
  // Δ 2026-12-22 (T-0215): with topSource (the activity reader's top) nothing is scanned here: null = no result yet, and a
  // result is grouped once per new at. topStatus (the reader's status, optional) says when the reading has failed.
  let topAt = null;
  function readSource() {
    try {
      const r = topSource();
      if (!r) { topNow = { ...topNow, reading: true, failed: Boolean(topStatus?.()?.failed) }; return; }
      const stale = Boolean(r.stale);
      if (r.at === topAt && topNow.stale === stale) return;
      const leads = leadRows(flowDb, [...new Set([...r.h5, ...r.d7].map((s) => s.id))]);
      topNow = { h5: groupsOf(r.h5, leads), d7: groupsOf(r.d7, leads), reading: false, failed: false, stale, partial: r.partial ?? 0, at: r.at }; topAt = r.at;
    } catch { /* keep the last list */ }
  }
  function readTop() {
    if (typeof topSource === 'function') return readSource();
    const t = nowOf(now);
    if (lastTop != null && t - lastTop < topEvery) return;
    lastTop = t;
    try {
      if (!activityDir) { topNow = { h5: emptyGroups(), d7: emptyGroups() }; return; }
      const list = Array.isArray(repos) ? repos : null;
      const h5 = scan(activityDir, { now: t, windowMs: H5, repos: list });
      const d7 = scan(activityDir, { now: t, windowMs: D7, repos: list });
      const ids = [...new Set([...h5, ...d7].map((s) => s.id))];
      const leads = leadRows(flowDb, ids);
      topNow = { h5: groupsOf(h5, leads), d7: groupsOf(d7, leads) };
    } catch { /* keep the last list */ }
  }

  function view() {
    let remote = [];
    try { const r = typeof remoteAccounts === 'function' ? remoteAccounts() : []; remote = Array.isArray(r) ? r : []; } catch { remote = []; }
    return { now: nowOf(now), limitPct: limit, accounts: cleanAccounts([...(local ? [local] : []), ...remote]), top: topNow, macShare };
  }

  async function watch() {
    await askLocal();
    readTop();
    macShare = readMacShare(relayMeterFile);
    return view();
  }

  return { watch, view };
}
