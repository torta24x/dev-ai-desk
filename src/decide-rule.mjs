// Delta 2027-01-02 (T-0450): which ticket waits on an owner, and the one page where he decides. Pure: no file, no clock, no network.

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = (v) => typeof v === 'string' && v.trim() !== '';
const QUESTION_MAX = 160;
const CONTROL = /[\p{Cc}\p{Zl}\p{Zp}]/u;
const oneLine = (v) => (text(v) ? v.replace(new RegExp(CONTROL, 'gu'), ' ').trim().slice(0, QUESTION_MAX) : '');

// The address as the browser will open it, or null. The host is compared whole: a name that only ends the same is another host.
export function okUrl(url, hosts) {
  if (typeof url !== 'string' || url.length > 500 || /[\s\\]/.test(url) || CONTROL.test(url)) return null;
  // the written port and name too: new URL() drops ":443" and an empty name
  if (/^https:\/*[^/?#]*[:@]/i.test(url)) return null;
  let u; try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
  return Array.isArray(hosts) && hosts.includes(u.hostname) ? u.href : null;
}

// fields.decide: null, or { url, question? }. The answer is null or why it is refused.
export function decideError(value, hosts) {
  if (value === null) return null;
  if (!plain(value)) return 'must be { url, question } or null';
  const other = Object.keys(value).find((k) => k !== 'url' && k !== 'question');
  if (other !== undefined) return 'holds only url and question';
  if (!okUrl(value.url, hosts)) return 'url must be an https address on an allowed host';
  const q = value.question;
  if (q !== undefined && (typeof q !== 'string' || q.length > QUESTION_MAX || CONTROL.test(q))) return `question must be one line of at most ${QUESTION_MAX} characters`;
  return null;
}

const entryOf = (list, key) => (list ?? []).find((x) => x.key === key);
const notBefore = (at, moved) => { const a = Date.parse(at); return Number.isFinite(a) && !(Date.parse(moved) > a); };
const dated = (at) => typeof at === 'string' && Number.isFinite(Date.parse(at));

function answeredIn(row, key, movedAt) {
  if (row.notice || (row.archived && !dated(row.archivedAt))) return false;
  const a = entryOf(row.answered, key); if (a && (!dated(a.at) || notBefore(a.at, movedAt))) return true;
  const t = entryOf(row.tickets, key); if (!t) return false;
  return row.open === 0 || t.open === 0 || (row.archived && !(row.open > 0) && !(t.open > 0) && notBefore(row.archivedAt, movedAt)); // put away with questions open = nothing answered
}

function countOf(row, entry) {
  if (entry.open >= 1) return entry.open;
  const keys = new Set([...row.tickets, ...(row.answered ?? [])].map((x) => x.key));
  return keys.size === 1 && row.open >= 1 ? row.open : undefined;
}

export function waitsOnOwner(ticket, rows, { hosts, movedAt } = {}) {
  const { key, status } = ticket; if (status === 'done' || status === 'duplicate') return null;
  const fields = ticket.fields ?? {}; const blocker = plain(fields.blocker) ? fields.blocker : null;
  const known = (rows ?? []).map((row) => ({ row, url: okUrl(row.url, hosts) })).filter((x) => x.url);
  const say = (...words) => { const q = words.map(oneLine).find(Boolean); return q ? { question: q } : {}; };

  const own = plain(fields.decide) ? okUrl(fields.decide.url, hosts) : null;
  if (own && !known.some((x) => x.url === own && (x.row.archived || x.row.open === 0)))
    return { waits: 'page', state: 'link', url: own, ...say(fields.decide.question, blocker?.what) };
  const live = known.findLast(({ row }) => { const e = entryOf(row.tickets, key); return e && e.open !== 0 && !row.archived && !row.notice && row.open !== 0; });
  if (live) {
    const e = entryOf(live.row.tickets, key); const count = countOf(live.row, e);
    return { waits: 'page', state: 'link', url: live.url, ...(count ? { count } : {}), ...say(e.question, blocker?.what, live.row.title) };
  }

  const waits = status === 'waiting_owner' ? 'status' : text(blocker?.word) ? 'blocker' : null; if (!waits) return null;
  const state = waits === 'blocker' && fields.limitStop ? 'desk' : known.some((x) => answeredIn(x.row, key, movedAt)) ? 'answered' : 'missing';
  return { waits, state, ...say(blocker?.what) };
}

export function decisionsFor(tickets, rows, { hosts, movedAt = {} } = {}) {
  const out = {};
  for (const t of tickets) { const e = waitsOnOwner(t, rows, { hosts, movedAt: movedAt[t.key] }); if (e) out[t.key] = e; }
  return out;
}
