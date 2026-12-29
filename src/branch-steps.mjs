// Delta 2026-12-22 (T-0208): the agent steps of each branch (plan, check, build, ...) for the work lane of the dial. Read
// from the collector's own flow_agent table: no transcript is opened and nothing is written.
//
// forRows(rows) -> Map(row id -> { steps: [[role, at, ms, state, model], ...], more }), oldest first. at is in seconds. ms is
// null while the agent runs, so that an unchanged answer stays the same. state = running | done, or failed when the record
// is blocked (it ended on an API error). T-0389: a 6th value, the agent's name ("D2 Dev agent"), only when the table flow_name exists and names
// the agent and its words still fit; else 5 values and no error line. flow_name is only read here, never written.
//
// One branch per step: the agent's own branch when it is a row of its ticket and agents of no other ticket sit there; else
// the row the ticket's branch or finalBranch names; else the newest row whose name holds the key; else the step is dropped.
// Ticket numbers repeat between projects: only rows of the ticket's own repo count; when the ticket names none, a row counts
// only while all that match are of one project.
import { loopRole, whoOf } from './flow-chain.mjs';
import { rowId, ticketIndex, ticketOf } from './branch-stages.mjs';

const KEPT_MS = 15_000, MAX_READ = 5000, MAX_STEPS = 60, PORTION = 300;
const ANY_KEY = { byBranch: new Map(), byKey: { get: (key) => ({ key }) } }; // ticketOf by the name alone, for a ticket of any board
const plain = (repo) => String(repo ?? '').toLowerCase().replace(/[\s_-]+/g, ''); // one project, however it is spelled
const shortModel = (m) => (/^[\w.:-]{1,60}$/.test(m ?? '') ? m.replace(/^claude-/, '').replace(/-\d{8}$/, '').replace(/-(?=\d)/, ' ').replace(/(\d)-(?=\d)/g, '$1.') : null);

export function openBranchSteps({ db, tickets = () => [], repos = [], now = Date.now } = {}) {
  // The project of a row: its `repo`, else the name in `repos` (the projects of the config) that its id was made from.
  const homes = new Map();
  const homeOf = (r) => {
    if (r.repo) return plain(r.repo);
    if (!homes.has(r.id)) homes.set(r.id, plain(repos.find((name) => rowId(name, r.branch) === r.id)));
    return homes.get(r.id);
  };
  let kept = null, readAt = null, said = false, busy = null;
  const stale = () => !kept || now() - readAt >= KEPT_MS;
  // The agents after `id`, by id: a portion for fresh(), or all of them (limit -1) for the first answer.
  function portion(id, limit) {
    const named = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='flow_name'").get() != null;
    const who = named ? ", (SELECT letter || ':' || n || ':' || ticket FROM flow_name f WHERE f.id = flow_agent.id) AS who" : '';
    return db.prepare(`SELECT id, name, description, branch, model, state, blocked, started, last${who} FROM flow_agent WHERE id > ? AND kind = 'helper' AND started > 0 ORDER BY id LIMIT ?`).all(id, limit);
  }
  const stepOf = (a) => {
    const r = loopRole(a.description) ?? loopRole(a.name); if (!r) return { started: a.started };
    const going = a.state === 'active', [letter, n, ticket] = String(a.who ?? '').split(':'), w = a.who ? whoOf({ letter, n: Number(n), ticket }, a)?.long : null;
    return { started: a.started, ticket: r.ticket, branch: a.branch, step: [r.role, Math.floor(a.started / 1000), going || !(a.last >= a.started) ? null : a.last - a.started, going ? 'running' : a.blocked ? 'failed' : 'done', shortModel(a.model), ...(w ? [w] : [])] };
  };
  // The newest MAX_READ agents, oldest first, under their tickets.
  function keep(all) {
    const byKey = new Map(); for (const { ticket, branch, step } of all.sort((x, y) => x.started - y.started).slice(-MAX_READ)) if (step) { const list = byKey.get(ticket); if (list) list.push({ branch, step }); else byKey.set(ticket, [{ branch, step }]); }
    kept = byKey; said = false;
  }
  const failed = (e) => { if (!said) console.error(`branches: agent steps: ${e.code ?? 'not read'}`); said = true; kept ??= new Map(); };
  function read() { if (stale()) { readAt = now(); try { keep(portion('', -1).map(stepOf)); } catch (e) { failed(e); } } return kept; }
  // Delta 2026-12-29 (T-0237): the same read in portions, with a turn for the others between two. The route waits for it, so forRows() finds the steps fresh.
  function fresh() {
    if (busy || !stale()) return busy ?? Promise.resolve();
    busy = (async () => {
      const all = []; try { for (let id = ''; ;) { const some = portion(id, PORTION); for (const a of some) all.push(stepOf(a)); if (some.length < PORTION) break; id = some.at(-1).id; await new Promise((r) => { setImmediate(r); }); } readAt = now(); keep(all); } catch (e) { readAt = now(); failed(e); }
    })().finally(() => { busy = null; });
    return busy;
  }
  // rows = every row of every project, hidden and completed ones too: a step belongs to one branch, so all must be known.
  function forRows(rows) {
    const byKey = read(), byName = new Map(), held = new Map(), sits = new Map(), of = new Map();
    const newest = (list) => list.reduce((a, b) => (!a || (b.tipAt ?? 0) > (a.tipAt ?? 0) ? b : a), null);
    const pick = (list, repo) => { // the newest row of the right project
      if (repo) return newest(list.filter((r) => !homeOf(r) || homeOf(r) === repo));
      return new Set(list.map(homeOf)).size === 1 ? newest(list) : null;
    };
    const add = (map, key, v) => { const had = map.get(key); if (had) had.push(v); else map.set(key, [v]); };
    for (const r of rows) if (r.cells?.local?.s !== 'trunk') { add(byName, r.branch, r); const key = ticketOf(r.branch, ANY_KEY)?.key; if (key) add(held, key, r); }
    for (const [key, list] of byKey) for (const { branch } of list) if (branch) sits.set(branch, (sits.get(branch) ?? new Set()).add(key));
    let board; try { board = ticketIndex(tickets()).byKey; } catch { board = new Map(); }
    for (const [key, list] of byKey) {
      const t = board.get(key), names = `${t?.branch ?? ''} ${t?.finalBranch ?? ''}`.split(/[\s,+]+/), repo = plain(t?.repo);
      const other = pick(names.flatMap((b) => byName.get(b) ?? []), repo) ?? pick(held.get(key) ?? [], repo);
      for (const { branch, step } of list) {
        const own = sits.get(branch)?.size === 1 ? pick((byName.get(branch) ?? []).filter((r) => names.includes(branch) || r.ticket?.key === key || held.get(key)?.includes(r)), repo) : null;
        const r = own ?? other; if (r) add(of, r.id, step);
      }
    }
    return new Map([...of].map(([id, all]) => {
      all.sort((a, b) => a[1] - b[1]);
      const going = all.filter((x) => x[3] === 'running').slice(-MAX_STEPS), over = all.length - MAX_STEPS;
      if (over <= 0) return [id, { steps: all, more: 0 }];
      const room = MAX_STEPS - going.length, ended = all.filter((x) => x[3] !== 'running'), keep = new Set([...going, ...(room ? ended.slice(-room) : [])]);
      return [id, { steps: all.filter((x) => keep.has(x)), more: over }];
    }));
  }
  return { forRows, fresh };
}
