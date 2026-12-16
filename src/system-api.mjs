// GET /api/system (T-0122): this machine's last sample plus every inbox machine's, cleaned. Rules for the numbers live in system.mjs.
// Δ 2026-12-13 (T-0122): new file; the System tab reads this every refreshMs.
// Δ 2026-12-14 (T-0134): view() also carries now (for "N s ago") and procN (rows the page shows); config.system.procN 1..25.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';
import { DeskError } from './store.mjs';
import { createSampler, cleanSystem } from './system.mjs';

export function openSystem({ config = {}, inboxDir = null, sampler = null, now = Date.now, setTimer = setInterval, clearTimer = clearInterval, hostname = os.hostname, readFile = (p) => readFileSync(p, 'utf8') } = {}) {
  const c = config.system ?? {};
  const refreshMs = Math.max(2000, Number(c.refreshMs) > 0 ? Number(c.refreshMs) : 30000);
  const topN = Math.min(50, Math.max(1, Number.isFinite(Number(c.topN)) && Number(c.topN) > 0 ? Math.floor(Number(c.topN)) : 10));
  const pn = Math.floor(Number(c.procN)); // Δ 2026-12-14 (T-0134): rows in the process table, 1..25, default 25
  const procN = pn >= 1 && pn <= 25 ? pn : 25;
  const staleMs = Number(c.staleMs) > 0 ? Number(c.staleMs) : 90000;
  const name = typeof c.name === 'string' && c.name ? c.name : hostname();
  const smp = sampler ?? createSampler({ topN, procN });
  let last = null, timer = null;
  const parsed = new Map(); // file path -> { at: mtimeMs, clean }; mac.json can be MBs, so parse only when its mtime moves

  async function sample() { try { last = await smp.sample(); } catch { /* keep the earlier sample */ } return last; }

  function local() {
    const clean = last ? cleanSystem(last, { topN }) : null;
    if (!clean) return { name, at: null, stale: true, noSystem: true };
    const at = Number.isFinite(last.at) ? last.at : now();
    return { name, at, stale: now() - at > staleMs, ...clean };
  }

  function inbox() {
    if (!inboxDir) return [];
    let files = []; try { files = readdirSync(inboxDir); } catch { return []; }
    const out = [];
    for (const f of files) {
      const m = /^([a-z0-9-]{1,20})\.json$/.exec(f);
      if (!m || m[1].toLowerCase() === name.toLowerCase()) continue;
      try {
        const p = join(inboxDir, f), at = statSync(p).mtimeMs;
        let hit = parsed.get(p);
        if (!hit || hit.at !== at) { hit = { at, clean: cleanSystem(JSON.parse(readFile(p))?.system, { topN }) }; parsed.set(p, hit); }
        const clean = hit.clean, stale = now() - at > staleMs;
        out.push(clean ? { name: m[1], at, stale, ...clean } : { name: m[1], at, stale, noSystem: true });
      } catch { /* unreadable or not json: skipped */ }
    }
    return out.sort((a, b) => (a.name < b.name ? -1 : 1));
  }

  return {
    sample, view: () => ({ refreshMs, now: now(), procN, machines: [local(), ...inbox()] }),
    start() { sample(); timer = setTimer(sample, refreshMs); timer?.unref?.(); },
    stop() { if (timer != null) clearTimer(timer); timer = null; },
  };
}

export function systemRoute({ method, path, system }) {
  if (method === 'GET' && path === '/api/system') return system ? system.view() : { off: true, machines: [] };
  throw new DeskError('not_found', 'no such route');
}
