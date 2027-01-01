// T-0256: what a guest gets of system, Claude usage, pipeline, reports, trial usage and accounts. Reached only through
// GUEST_ROUTES (guest-view.mjs), which scrubs the text after the filter. Lead, 2026-12-25: "a guest ... gets nothing of
// private projects and no folder path, command or machine address, in any answer."
// Each filter is (body, see) -> new body: pure, never writes into `body` (it can be the desk's shared copy), and builds
// its answer from a list of known fields, so a field added later stays on the desk until it is named here.

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const bool = (v) => v === true;
const text = (v) => (typeof v === 'string' ? v : null);
const word = (...words) => (v) => (words.includes(v) ? v : null);
const nums = (v) => (Array.isArray(v) && v.every((x) => num(x) !== null) ? [...v] : []);
// Only the fields of `spec` that `row` holds, each through its own reader. A field the row does not hold stays away.
const pick = (row, spec) => Object.fromEntries(Object.entries(spec).filter(([k]) => row[k] !== undefined).map(([k, read]) => [k, read(row[k])]));
const shape = (spec) => (v) => (isObj(v) ? pick(v, spec) : null);

// The numbers of cleanSystem (system.mjs) and the row state of system-api.mjs. Not here on purpose: top, procs and groups
// (what runs on the machine), the card's name, and the real names of the machine and its disks.
const MACHINE = {
  at: num, seenAt: num, stale: bool, noSystem: bool, local: bool, state: word('live', 'waiting', 'offline', 'noSystem'), ceiling: num,
  refresh: shape({ askedAt: num, pending: bool, timedOut: bool }),
  cpu: num, cores: num, load: nums, perCore: nums, uptime: num, tasks: num, pressure: num,
  mem: shape({ used: num, total: num }), swap: shape({ used: num, total: num }), net: shape({ rx: num, tx: num }),
  disk: (v) => list(v).filter(isObj).map((d, i) => ({ mount: `Disk ${i + 1}`, ...pick(d, { used: num, total: num }) })),
  gpu: (v) => list(v).filter(isObj).map((g) => pick(g, { util: num, memUsed: num, memTotal: num, temp: num })),
};
const VIEW = { refreshMs: num, now: num, procN: num, loadLimit: num, watching: bool };

// GET /api/system (a guest may not refresh a machine: that row is 'refuse'). The pending strip counts the open tickets it
// lists. The desk lists 20 at most: when it held more, an open one can be among the rest, so the count is null, not too low.
// ci is null, not 0, because the desk's number counts the runs of every project.
export function guestSystem(body, see) {
  if (!isObj(body) || body.off) return { off: true, machines: [] };
  const tickets = list(body.pending?.tickets).filter((t) => isObj(t) && see.keyOpen(t.key)).map((t) => pick(t, { key: text, name: text }));
  const whole = num(body.pending?.ticketN) !== null && body.pending.ticketN <= list(body.pending.tickets).length;
  const n = whole ? tickets.length : null;
  return { ...pick(body, VIEW), machines: list(body.machines).filter(isObj).map((m, i) => ({ name: `Machine ${i + 1}`, ...pick(m, MACHINE) })),
    pending: { total: n, ci: null, tickets, ticketN: n } };
}

// The body the route gives on a desk without Claude usage (systemRoute): accounts, sessions and tokens are the owner's.
export const guestSystemUsage = () => ({ off: true, accounts: [] });

const NODE = { id: text, label: text, col: num, row: num, owner: text, jump: text, red: bool };
const EDGE = { from: text, to: text, label: text, back: bool, red: bool, cross: bool };
// The two graphs as a drawing. An item or a run names no project, so none is shown, and updatedAt (it moves with each of
// them) is null. An unreadable state file is not told: its error holds the path.
export function guestPipeline(body) {
  if (body?.off) return { off: true }; // T-0425: a desk with no graph has no Deploy tab, for a guest too
  const graphs = list(body?.graphs).filter(isObj).map((g) => ({ ...pick(g, { id: text, title: text }),
    nodes: list(g.nodes).filter(isObj).map((n) => pick(n, NODE)), edges: list(g.edges).filter(isObj).map((e) => pick(e, EDGE)) }));
  return { graphs, states: list(body?.states).filter((s) => typeof s === 'string'), items: [], runs: {}, red: { nodes: [], edges: [] }, updatedAt: null };
}

// A web page with a name. The scrub keeps https links whole, and a report on a private network is not for a guest.
const PRIVATE_HOST = /\.(?:local|localhost|lan|internal|arpa|corp|home|ts\.net)\.?$/i;
function pageUrl(v) {
  let u; try { u = new URL(v); } catch { return null; }
  const named = /\.[a-z][a-z0-9-]*\.?$/i.test(u.hostname) && !PRIVATE_HOST.test(u.hostname);
  return typeof v === 'string' && u.protocol === 'https:' && named ? v : null;
}
const REPORT = { id: text, name: text, what: text, url: pageUrl, schedule: text, lastPublished: text, share: text };
export const guestReports = (body) => ({ reports: list(body?.reports).filter((r) => isObj(r) && r.share === 'public').map((r) => pick(r, REPORT)) });

// Trial usage holds customers and their people; the accounts list holds the sign-ins. A guest gets the empty shape of each.
export const guestUsage = () => ({ off: true, orgs: [] });
export const guestLimits = () => ({ off: true }); // T-0248: how many sessions stopped, and on which account, is not told
export const guestAccounts = () => [];
