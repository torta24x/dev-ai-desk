// Claude account usage, one account (owner 2026-12-21: "also disaply current accpunt usage (claude)and details
// what has consume max token ,every 10s").
// Delta 2026-12-21 (T-0158): new leaf file. It imports nothing from the desk and no node:sqlite, so the Mac reporter
// can ship it next to mac-reporter.mjs. Three functions only: parseUsage, readAccountUsage, cleanAccounts.
// The upstream answer shape is ASSUMED, not probed: { five_hour: { utilization, resets_at }, seven_day: { ... } }.
// Any other shape, any non-200 answer, any network error = an account row with a note and null numbers; never a throw.
// The sign-in token is used only in the one request header. It is never returned, logged or put in an error text.

const NOTES = new Set(['sign-in expired', 'not readable', 'no answer']);
const LABEL = /^[A-Za-z0-9 -]{1,30}$/;
const MACHINE = /^[A-Za-z0-9._-]{1,30}$/;
const MAX_ACCOUNTS = 6;

// Δ 2026-12-21 (T-0158 fix r1): the one clock helper (claude-usage.mjs imports it): a function or a number, else the wall clock.
export const nowOf = (now) => { const t = typeof now === 'function' ? now() : now; return Number.isFinite(t) ? Math.round(t) : Date.now(); };
// Δ 2026-12-21 (T-0158 fix r1, C4): the sign-in token goes only to https on exactly this host (no port, no other host,
// no plain http). Any other address = no call and "not readable". Desk and Mac reporter both read usage through here.
const USAGE_HOST = 'api.anthropic.com';
const usageTarget = (url) => {
  let u; try { u = new URL(String(url)); } catch { return null; }
  return u.protocol === 'https:' && u.host === USAGE_HOST && !u.username && !u.password ? u : null;
};

// Δ 2026-12-21 (T-0158 rework r1, S4): over 100 is clamped to 100 (over the limit must show red, not "not readable");
// below 0, NaN and non-numbers are still refused.
const pctOf = (p) => (typeof p === 'number' && Number.isFinite(p) && p >= 0 ? Math.min(p, 100) : null);

// One block: utilization is a percent 0..100; resets_at an ISO time (null when absent or not a date).
function block(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return null;
  const pct = pctOf(b.utilization);
  if (pct === null) return null;
  const t = typeof b.resets_at === 'string' ? Date.parse(b.resets_at) : NaN;
  return { pct, resetsAt: Number.isFinite(t) ? t : null };
}

// -> { fiveHour, week, note }. Neither block readable = both null and note "not readable".
export function parseUsage(json) {
  const o = json && typeof json === 'object' && !Array.isArray(json) ? json : null;
  const fiveHour = o ? block(o.five_hour) : null; const week = o ? block(o.seven_day) : null;
  return { fiveHour, week, note: fiveHour || week ? null : 'not readable' };
}

// -> one account row (7.5). NEVER throws. No fetch given = no call and note "not readable".
export async function readAccountUsage({ oauth, url, fetch, now, label, machine, timeoutMs = 10000 } = {}) {
  const row = (u, note) => ({ label: String(label ?? ''), machine: String(machine ?? ''), fiveHour: u?.fiveHour ?? null,
    week: u?.week ?? null, at: nowOf(now), note: note ?? u?.note ?? null });
  try {
    if (typeof fetch !== 'function') return row(null, 'not readable');
    const at = nowOf(now);
    const token = oauth && typeof oauth === 'object' ? oauth.accessToken : null;
    const exp = oauth && typeof oauth === 'object' ? oauth.expiresAt : null;
    // An expiry that is not a plain future time counts as expired: nothing is sent (accounts.mjs askProfile rule).
    if (typeof token !== 'string' || !token || !(typeof exp === 'number' && Number.isFinite(exp) && exp > at)) return row(null, 'sign-in expired');
    const target = usageTarget(url); if (!target) return row(null, 'not readable');
    const ms = Number(timeoutMs) > 0 ? Number(timeoutMs) : 10000;
    // One race over the whole call (answer and body): a fetch that ignores the signal still ends at timeoutMs.
    const work = (async () => {
      const res = await fetch(target.href, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(ms),
        headers: { Authorization: `Bearer ${token}`, 'anthropic-beta': 'oauth-2025-04-20' } });
      if (!res || typeof res !== 'object') return { note: 'no answer' };
      if (res.status === 401) return { note: 'sign-in expired' };
      if (res.status !== 200) return { note: 'no answer' };
      let body; try { body = await res.json(); } catch { return { note: 'not readable' }; }
      return { body };
    })().catch(() => ({ note: 'no answer' })); // the error text is dropped: it is never shown or logged
    let timer;
    // Δ 2026-12-21 (T-0158 fix r2): the race timer stays ref'd so a hanging fetch still ends with a "no answer" row.
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve({ note: 'no answer' }), ms); });
    let got; try { got = await Promise.race([work, late]); } finally { clearTimeout(timer); }
    if (got.note) return row(null, got.note);
    const body = got.body;
    return row(parseUsage(body));
  } catch { return row(null, 'not readable'); }
}

const cleanBlock = (b) => {
  if (!b || typeof b !== 'object') return null;
  const pct = pctOf(b.pct); if (pct === null) return null; // Δ 2026-12-21 (T-0158 rework r1, S4): clamp, same rule
  const r = b.resetsAt;
  return { pct, resetsAt: typeof r === 'number' && Number.isFinite(r) && r >= 0 ? Math.round(r) : null };
};

// -> bounded account rows, max 6. A row whose label or machine is not plain (an email, a uuid, too long) is dropped.
export function cleanAccounts(list) {
  const out = [];
  for (const a of Array.isArray(list) ? list : []) {
    if (out.length >= MAX_ACCOUNTS) break;
    if (!a || typeof a !== 'object') continue;
    if (typeof a.label !== 'string' || !LABEL.test(a.label)) continue;
    if (typeof a.machine !== 'string' || !MACHINE.test(a.machine)) continue;
    if (typeof a.at !== 'number' || !Number.isFinite(a.at)) continue;
    const fiveHour = cleanBlock(a.fiveHour); const week = cleanBlock(a.week);
    const note = NOTES.has(a.note) ? a.note : fiveHour || week ? null : 'not readable';
    // Δ 2026-12-21 (T-0158 fix r1, C3): a stale remote row keeps stale: true (exactly true only) so the panel dims it.
    out.push({ label: a.label, machine: a.machine, fiveHour, week, at: Math.round(a.at), note, ...(a.stale === true ? { stale: true } : {}) });
  }
  return out;
}
