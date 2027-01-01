// Δ 2026-12-19 (T-0143): the inbox door. A machine the desk cannot reach POSTs its agent snapshot
// to /api/inbox/<machine> on the public listener with its own bearer token; the collector reads the file like mac.json.
// Rules: config holds only a sha256 of each token, compared in constant time; no token set = the route is off (404);
// a token writes only its own machine file; two old names stop the start (one pushes over ssh, one was this machine), the other
// reserved names and the name of this machine are left out with one line (T-0425); body max 1 MB; strict shape; per-machine rate limit; write aside then rename; the answer carries no board data.
// The token is checked here only: every other route still needs a signed-in session, so the token opens nothing else.
import { createHash, timingSafeEqual, randomBytes } from 'node:crypto';
import { writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { homeless, redact } from './collector.mjs';
import { NOT_MACHINES } from './connectors-contract.mjs';

export const INBOX_PATH = /^\/api\/inbox\/([^/]*)$/;
const MACHINE = /^[a-z0-9-]{1,20}$/; // the same names collector.readInbox takes
const RESERVED = new Set(NOT_MACHINES); // Δ 2026-12-22 (T-0205): the reports list too
const STOPS = ['reports', 'reports-switch', 'reports-runs']; // refused before T-0425: a config with one still does not start; the old names of the config join them
const HEX64 = /^[0-9a-f]{64}$/i;
export const MAX_BODY = 1_000_000;
const MAX_AGENTS = 2000, RID = /^[A-Za-z0-9_-]{1,60}$/;
const TOP = new Set(['machine', 'at', 'agents']);
const AGENT = new Set(['id', 'session', 'parent', 'kind', 'project', 'model', 'title', 'ask', 'state', 'started', 'last', 'machine']);
const TEXT = { project: 60, model: 60, title: 100, ask: 100 };

const sha = (s) => createHash('sha256').update(s).digest();
const isText = (v) => v === null || v === undefined || typeof v === 'string';
const isTime = (v) => v === null || v === undefined || Number.isFinite(v);
// Mask secrets, then home folders, then cut. Windows folder separators stay (the page shows the path as typed).
const tidy = (v, n) => (typeof v === 'string' ? homeless(redact(v.slice(0, n + 256))).slice(0, n) : null);

// hashes: { <machine>: <sha256 hex of its token> }. Throws on a bad entry so a pasted token or a reserved name never runs.
// local: the name of this machine. old: its name of before and the one of the ssh reporter (siteOf(config).old): refused too.
export function openInbox({ dir, hashes = {}, perMinute = 6, now = Date.now, local = null, old = null, log = console.error } = {}) {
  const stops = new Set([...STOPS, old?.local, old?.reporter].filter(Boolean)), keys = new Map(), reserved = (m) => RESERVED.has(m) || m === local;
  for (const [m, h] of Object.entries(hashes ?? {})) {
    if (!MACHINE.test(m)) throw new Error(`inbox.tokenHashes: "${m}" is not a machine name (a-z, 0-9, -, max 20)`);
    if (reserved(m) && !stops.has(m)) { log(`inbox.tokenHashes: ${m} is reserved, left out`); continue; }
    if (stops.has(m)) throw new Error(`inbox.tokenHashes: ${m} is reserved and is never written through the inbox door`);
    if (typeof h !== 'string' || !HEX64.test(h)) throw new Error(`inbox.tokenHashes.${m}: give the sha256 hex of the token (64 characters), never the token`);
    keys.set(m, Buffer.from(h.toLowerCase(), 'hex'));
  }
  // Fixed one-minute windows: good sends per machine ('ok:<machine>'), wrong tokens per address ('bad:<ip>'), so a guesser
  // never uses up the real reporter's budget. One small record per key; old windows go once the map grows.
  const windows = new Map();
  const windowOf = (key) => {
    const t = now(); let w = windows.get(key);
    if (!w || t - w.start >= 60_000) {
      if (windows.size > 10_000) for (const [k, v] of windows) if (t - v.start >= 60_000) windows.delete(k);
      w = { start: t, n: 0 }; windows.set(key, w);
    }
    return w;
  };
  const tokenOk = (m, header) => {
    const got = /^Bearer ([\x21-\x7e]{16,512})$/.exec(String(header ?? ''));
    // Always hash and compare, so a missing header costs the same as a wrong one.
    const want = keys.get(m); const ok = timingSafeEqual(sha(got ? got[1] : ''), want);
    return Boolean(got) && ok;
  };
  const shape = (m, b) => {
    if (b === null || typeof b !== 'object' || Array.isArray(b)) return 'body is not an object';
    if (Object.keys(b).some((k) => !TOP.has(k))) return 'unknown key';
    if (b.machine !== m) return 'machine does not match the address';
    if (!Number.isFinite(b.at)) return 'at is not a time';
    if (!Array.isArray(b.agents) || b.agents.length > MAX_AGENTS) return 'agents is not a list (max 2000)';
    for (const a of b.agents) {
      if (a === null || typeof a !== 'object' || Array.isArray(a)) return 'agent is not an object';
      if (Object.keys(a).some((k) => !AGENT.has(k))) return 'unknown agent key';
      if (typeof a.id !== 'string' || !RID.test(a.id) || typeof a.session !== 'string' || !RID.test(a.session)) return 'agent id';
      if (!['parent', 'kind', 'project', 'model', 'title', 'ask', 'state', 'machine'].every((k) => isText(a[k]))) return 'agent text';
      if (!isTime(a.started) || !isTime(a.last)) return 'agent time';
    }
    return null;
  };
  // Rebuilt from allowed keys only: what lands on disk is never the sender's bytes.
  const rebuild = (m, b) => ({ machine: m, at: b.at, agents: b.agents.map((a) => ({
    id: a.id, session: a.session, parent: typeof a.parent === 'string' && RID.test(a.parent) ? a.parent : null,
    kind: a.kind === 'helper' ? 'helper' : 'lead', project: tidy(a.project, TEXT.project), model: tidy(a.model, TEXT.model),
    title: tidy(a.title, TEXT.title), ask: tidy(a.ask, TEXT.ask), state: a.state === 'active' ? 'active' : 'ended',
    started: Number.isFinite(a.started) ? a.started : null, last: Number.isFinite(a.last) ? a.last : null, machine: m })) });

  const readCapped = async (req) => {
    if (Number(req.headers['content-length'] ?? 0) > MAX_BODY) return { tooBig: true };
    const parts = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > MAX_BODY) return { tooBig: true }; parts.push(c); }
    return { raw: Buffer.concat(parts).toString('utf8') };
  };

  // 2027-01-01 (T-0425): close() = the module is disconnected. Nothing is waited for: a send that is still coming in finds the door closed and writes nothing.
  let closed = false;
  return {
    get on() { return !closed && keys.size > 0; },
    close() { closed = true; },
    // One answer per request: { status, error? }. Never any board data.
    // ip: the sender's address (the visitor's, behind the tunnel), for the wrong-token limit.
    async handle(req, machine, ip = '') {
      if (closed) return { status: 404, error: 'not_found' };
      if (req.method !== 'POST' || !MACHINE.test(machine) || reserved(machine) || !keys.has(machine)) return { status: 404, error: 'not_found' };
      if (!tokenOk(machine, req.headers.authorization)) {
        const bad = windowOf(`bad:${ip}`); if (bad.n >= perMinute) return { status: 429, error: 'rate_limited' };
        bad.n++; return { status: 401, error: 'bad_token' };
      }
      const ok = windowOf(`ok:${machine}`); if (++ok.n > perMinute) return { status: 429, error: 'rate_limited' };
      const got = await readCapped(req);
      if (closed) return { status: 404, error: 'not_found' };
      if (got.tooBig) return { status: 413, error: 'too_big' };
      let body; try { body = JSON.parse(got.raw); } catch { return { status: 400, error: 'bad_json' }; }
      const why = shape(machine, body); if (why) return { status: 400, error: 'bad_shape', message: why };
      const file = join(dir, `${machine}.json`); const part = `${file}.part-${randomBytes(6).toString('hex')}`;
      try { writeFileSync(part, JSON.stringify(rebuild(machine, body)), { mode: 0o600 }); renameSync(part, file); }
      catch (e) { try { unlinkSync(part); } catch { /* not written */ } throw e; }
      return { status: 204 };
    },
  };
}
