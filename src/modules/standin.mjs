// Stand-in of W0's registry (T-0425 r2, corrected by check r2), for W1 to W9 and their tests until W0 is merged. Same calls as src/modules/registry.mjs.
// No file, no route, no page: it holds the states in memory. W9 deletes this file; MOD-T100 is red while any file imports it.
// The rules that W0a's registry must keep, as they stand here: the order of a stop, the hold of a handover run, users start again, a need that nobody wants.
import { checkStarted, defineModule, isOpen, neededBy, reasonOf, startOrder, claimOf, partsOf, usersOf, LIMITS } from './contract.mjs';

const within = (ms, p, code) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(code)), ms); })]).finally(() => clearTimeout(t)); };
const OFF = { state: 'off', reason: null, fix: null };

// defs: what defineModule takes. base: the ctx of the desk (config, example, dataDir, home, site, store, dbFile, flowDb, inboxDir, chainFlow, connectors,
// passcodes, exec, held, kindOf, today, log); a test gives what its module reads. fresh: a new install (modules.json says fresh).
export function openModules({ defs, base = {}, want = {}, values = {}, secrets = {}, fresh = false } = {}) {
  const list = defs.map(defineModule), by = new Map(list.map((d) => [d.kind, d])), run = new Map();
  const order = startOrder(list), row = (kind) => run.get(kind) ?? OFF, log = base.log ?? (() => {});
  const old = (d) => d.legacy?.(base.config ?? {}, base.example ?? {}) ?? {};
  const wanted = (d) => d.fixed || (want[d.kind] ?? (fresh ? d.byDefault === 'on' : d.legacy ? Boolean(old(d).on) : d.byDefault === 'on'));
  function ctxOf(d, live) {
    return { ...base, kind: d.kind, fresh, values: { ...(values[d.kind] ?? {}), ...Object.fromEntries(Object.entries(old(d).values ?? {}).filter(([, v]) => v !== undefined)) }, // the file wins
      secret: (key) => secrets[`${d.kind}:${key}`] ?? null, part: (kind) => (isOpen(row(kind).state) ? row(kind).part : null),
      every: (name, ms, f) => { const t = setInterval(() => { Promise.resolve().then(f).catch((e) => log(`${d.kind} ${name}: ${reasonOf(e)}`)); }, ms); t.unref?.(); live.timers.add(t); return t; },
      child: (k) => { live.kids.add(k); return k; }, onStop: (f) => { live.ends.push(f); }, log: (text) => log(`${d.kind}: ${text}`) };
  }
  // The order of a stop: timers end, onStop (last added first), stop() with its time, then the children. A fault is kept and the rest still runs.
  async function endOf(live, stop) {
    let fault = null; const tryIt = async (f) => { try { await f(); } catch (e) { fault ??= e; } };
    for (const t of live.timers) clearInterval(t);
    for (const f of [...live.ends].reverse()) await tryIt(f);
    if (stop) await tryIt(() => within(LIMITS.stopMs, Promise.resolve().then(stop), 'stop took too long'));
    for (const k of live.kids) { try { k.kill?.(); k.terminate?.(); } catch { /* gone */ } }
    if (fault) throw fault;
  }
  async function startOne(kind) {
    const d = by.get(kind);
    const off = d.needs.filter((n) => !isOpen(row(n).state)); if (off.length) { run.set(kind, { state: 'failed', reason: `needs ${off.join(', ')}`, fix: `connect ${off[0]} first` }); return { ok: false, code: 'needs_off', needs: off }; }
    const live = { timers: new Set(), kids: new Set(), ends: [] }; run.set(kind, { state: 'starting', reason: null, fix: null });
    try { const got = checkStarted(kind, await within(LIMITS.startMs, Promise.resolve().then(() => d.start(ctxOf(d, live))), 'start took too long')); run.set(kind, { state: 'on', reason: null, fix: null, ...got, live }); return { ok: true, state: 'on' }; }
    catch (e) { try { await endOf(live, null); } catch { /* the desk goes on */ } run.set(kind, { state: 'failed', reason: reasonOf(e), fix: e?.fix ?? null }); return { ok: false, code: 'start_failed', reason: reasonOf(e) }; }
  }
  async function stopOne(kind) {
    const was = row(kind); run.set(kind, OFF); // closed to every request first
    try { if (was.live) await endOf(was.live, was.stop); } catch (e) { run.set(kind, { state: 'failed', reason: `did not stop clean: ${reasonOf(e)}`, fix: 'restart the desk' }); }
  }
  // After kind went on or off: each module that is on and holds something of it stops (last started first) and starts again (in the order of start).
  async function again(kind) {
    const users = usersOf(list, kind).filter((k) => row(k).state === 'on');
    for (const k of [...users].reverse()) await stopOne(k);
    for (const k of users) await startOne(k);
    return users;
  }
  const busy = () => { try { return base.held?.() ?? null; } catch { return 'unknown'; } }; // a handover run holds the accounts: no module changes under it
  async function connect(kind) {
    const d = by.get(kind); if (!d) return { ok: false, code: 'unknown_kind' };
    if (row(kind).state === 'on' || row(kind).state === 'starting') return { ok: true, state: row(kind).state };
    if (busy()) return { ok: false, code: 'held' };
    const r = await startOne(kind); return r.ok ? { ...r, again: await again(kind) } : r;
  }
  async function disconnect(kind, { withDependents = false } = {}) {
    const d = by.get(kind); if (!d) return { ok: false, code: 'unknown_kind' }; if (d.fixed) return { ok: false, code: 'fixed' };
    if (busy()) return { ok: false, code: 'held' };
    const held = neededBy(list, kind).filter((k) => row(k).state !== 'off'); if (held.length && !withDependents) return { ok: false, code: 'needed_by', neededBy: held };
    for (const k of [...held, kind]) await stopOne(k);
    return { ok: true, stopped: [...held, kind], again: await again(kind) };
  }
  return { connect, disconnect,
    // The start of the desk: no hold is asked (a desk may start during a run). A module whose need nobody wants stays off and says for what it waits.
    startAll: async () => { for (const k of order) { const d = by.get(k); if (!wanted(d)) continue; const idle = d.needs.filter((n) => !wanted(by.get(n))); if (idle.length) run.set(k, { state: 'off', reason: `waits for ${idle.join(', ')}`, fix: `connect ${idle[0]}` }); else await startOne(k); } },
    stopAll: async () => { for (const k of [...order].reverse()) if (row(k).state !== 'off') await stopOne(k); },
    state: (kind) => row(kind).state, part: (kind) => (isOpen(row(kind).state) ? row(kind).part : null),
    parts: (publicMode = false) => partsOf(order.map((k) => ({ kind: k, state: row(k).state, part: row(k).part })), publicMode),
    gate: (method, path) => { const c = claimOf(list, method, path); return !c || isOpen(row(c.kind).state) ? null : c.off; },
    list: () => order.map((k) => { const d = by.get(k), r = row(k); let status = null; if (r.state === 'on') { try { status = r.status(); } catch (e) { status = { ok: false, why: reasonOf(e) }; } }
      return { kind: k, label: d.label, state: r.state, reason: r.reason, fix: r.fix, status, needs: d.needs, uses: d.uses, neededBy: neededBy(list, k), live: d.live, fixed: d.fixed, tabs: d.tabs.map((t) => t.id) }; }) };
}
