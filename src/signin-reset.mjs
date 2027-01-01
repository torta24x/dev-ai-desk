// 2027-01-01 (T-0437): a reset link for a forgotten passcode, asked on the public sign-in page. The desk sends nothing itself: it hands the link to one
// command of the config, by stdin. The page says the same for every name. The link is good once, for 15 minutes; the disk keeps the sha256 of its token.
// The words typed, the link, the token and a passcode go into no row, no file, no log line and no error.
import { spawn as nodeSpawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { isAbsolute, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { saveWhole, setAside } from './auth.mjs';
import { personKind } from './signin-roles.mjs';
import { nameOf } from './signin-sessions.mjs';
import { isPerson } from './store.mjs';

const MINUTES = 15, LIFE_MS = MINUTES * 60_000, HOUR = 3600_000, NAME_MS = 20 * 60_000, PER_NET = 3, WRONG_PER_NET = 5, PER_DESK = 6, FAILED_PER_DESK = 6, KEEP_MS = 90 * 24 * HOUR, BRAKE = 300, MAX_LINKS = 50, COMMAND_MS = 10_000;
// The command did not take a link that was made for a person, as the audit says it.
const FAILED = "action = 'refused' AND name <> 'unknown' AND (reason IN ('no_address', 'command_timeout', 'command_missing', 'command_exit') OR reason GLOB 'command_exit_*')";
const TOKEN = /^[A-Za-z0-9_-]{43}$/, HASH = /^[0-9a-f]{64}$/;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const sha = (token) => createHash('sha256').update(token).digest('hex');
const isPath = (v) => typeof v === 'string' && isAbsolute(v);
const isOrigin = (x) => { if (typeof x !== 'string' || !/^https:\/\/[a-z0-9.-]+(:\d+)?$/.test(x)) return false; try { return new URL(x).origin === x; } catch { return false; } };
// The key that is wrong in public.reset, or null.
const wrongKey = (pub) => (!isObj(pub.reset) ? 'public.reset' : !isPath(pub.reset.command) ? 'public.reset.command'
  : pub.reset.urlFile !== undefined ? (isPath(pub.reset.urlFile) ? null : 'public.reset.urlFile') : isOrigin(pub.url) ? null : 'public.url');

// The address that is counted and kept: an IPv4 as it is, the /64 of an IPv6 (one home has all of it), else the word other.
function netOf(ip) {
  const text = String(ip ?? '').replace(/^::ffff:(?=\d+\.)/i, '').replace(/%.*$/, ''), kind = isIP(text); if (kind === 4) return text; if (kind !== 6) return 'other';
  const [head, tail] = text.toLowerCase().split('::').map((p) => (p ? p.split(':') : [])), size = (l) => l.length + (l.at(-1)?.includes('.') ? 1 : 0);
  const all = tail ? [...head, ...Array(8 - size(head) - size(tail)).fill('0'), ...tail] : head;
  return `${all.slice(0, 4).map((g) => g.padStart(4, '0')).join(':')}::/64`;
}

// What the sign-in page gets when the reset is on. Each anchor stands in public/login.html exactly once.
const BUTTON = '<button class="go" id="b">Sign in</button>', END = '</main>';
const LINK = '<p class="alt"><a href="#forgot" id="fl" data-testid="forgot-link">Forgot passcode?</a></p>';
const CARDS = `<form class="card" hidden novalidate id="fa" data-testid="forgot-form">
  <h1>Forgot passcode</h1>
  <label for="fu">Name or email</label>
  <input id="fu" data-testid="forgot-name" autocomplete="username" autocapitalize="none" spellcheck="false" required>
  <button class="go" id="fb" data-testid="forgot-send">Send reset link</button>
  <div class="note" id="fm" data-testid="forgot-note" role="status"></div>
  <p class="hint">The link works for 15 minutes. Nothing after 5 minutes? Ask the person who runs this desk.</p>
  <p class="alt"><a href="#sign-in" id="fk" data-testid="forgot-back">Back to sign in</a></p>
</form>
<form class="card" hidden novalidate id="fr" data-testid="reset-form">
  <h1>New passcode</h1>
  <label for="fp">New passcode</label>
  <input id="fp" data-testid="reset-new" type="password" autocomplete="new-password" required>
  <p class="hint">At least 12 characters.</p>
  <label for="fq">New passcode again</label>
  <input id="fq" data-testid="reset-again" type="password" autocomplete="new-password" required>
  <button class="go" id="fs" data-testid="reset-set">Set passcode</button>
  <div class="e" id="fx" data-testid="reset-error" role="alert"></div>
  <p class="alt"><a href="#forgot" id="fn" data-testid="reset-ask">Ask for a new link</a> <a href="#sign-in" id="fo" data-testid="reset-back">Back to sign in</a></p>
  <p class="hint">If this page closes, open the link again.</p>
</form>
<div class="note" id="fc" data-testid="changed-note" role="status"></div>
`;

// For an owner, on the row of the public address: when the newest send failed, its time in the zone of the desk, with the day when that is not today. Else null.
// Reads only, and makes no file and no table.
export function lastFailedSend({ dbFile, zone = 'UTC', now = Date.now }) {
  if (!dbFile || !existsSync(dbFile)) return null; let db = null;
  try {
    db = new DatabaseSync(dbFile, { readOnly: true, timeout: 1000 });
    const last = db.prepare(`SELECT ms, action FROM reset_audit WHERE action = 'sent' OR (${FAILED}) OR (reason = 'store' AND name <> 'unknown') ORDER BY rowid DESC LIMIT 1`).get(); if (last?.action !== 'refused') return null;
    const [day, time] = new Date(last.ms).toLocaleString('sv-SE', { timeZone: zone }).split(' '), today = new Date(now()).toLocaleString('sv-SE', { timeZone: zone }).split(' ')[0];
    return `${day === today ? '' : `${day} `}${time.slice(0, 5)}`;
  } catch { return null; } finally { db?.close(); } // no table yet = nothing was asked
}

// null = off. Else { ask, use, idle, page } for the public listener; the local one has no reset.
export function openReset({ config, dataDir, dbFile, passcodes, signInOn, publicOpens = true, now = Date.now, spawn = nodeSpawn, log = console.warn }) {
  const pub = config?.public; if (!publicOpens || !isObj(pub) || pub.reset === undefined) return null;
  const wrong = wrongKey(pub); if (wrong) { log(`sign-in reset is off: ${wrong}`); return null; }
  const { command, urlFile } = pub.reset, file = join(dataDir, 'reset-links.json');
  const told = new Map(), say = (code) => { const t = now(); if (Math.abs(t - (told.get(code) ?? -Infinity)) >= 60_000) { told.set(code, t); log(code); } };

  // ---- who may reset: a person who can sign in with a passcode. Tested at the ask and again at the use. ----
  const mayReset = (name) => { try { return Boolean(signInOn ? personKind(config, name) : isPerson(config, name)) && passcodes.has(name); } catch { say('reset_passcodes'); return false; } };
  function personOf(typed) {
    if (signInOn) return nameOf(config, typed);
    const name = typed.trim(), key = name.toLowerCase(), { emails } = config; return isObj(emails) && Object.hasOwn(emails, key) ? emails[key] : name;
  }

  // ---- the audit: also what the limits count, so a new start forgets none ----
  let db = null;
  function table() {
    if (db) return db; const open = new DatabaseSync(dbFile, { timeout: 5000 });
    open.exec(`CREATE TABLE IF NOT EXISTS reset_audit (ms INTEGER NOT NULL, at TEXT NOT NULL, name TEXT NOT NULL, net TEXT NOT NULL, action TEXT NOT NULL, reason TEXT);
      CREATE INDEX IF NOT EXISTS reset_audit_ms ON reset_audit (ms)`); return (db = open);
  }
  const row = (action, name, net, reason = null) => { const ms = now(); table().prepare('INSERT INTO reset_audit (ms, at, name, net, action, reason) VALUES (?,?,?,?,?,?)').run(ms, new Date(ms).toISOString(), name, net, action, reason); };
  const countIn = (span, where, ...values) => table().prepare(`SELECT count(*) AS n FROM reset_audit WHERE ms > ? AND ms <= ? AND (${where})`).get(now() - span, now(), ...values).n; // a row of a later time (the clock went back) does not count
  const count = (where, ...values) => countIn(HOUR, where, ...values);
  const braked = () => count("action = 'asked' OR reason IN ('limit_address', 'bad_link')") >= BRAKE;
  const tryRow = (...a) => { try { row(...a); } catch { say('reset_audit'); } }; // where the answer must not hang on the row

  // ---- the links: hash of the token -> { user, at, until }. dead: links that are over, but that the disk could not let go. ----
  const dead = new Set();
  function readLinks() {
    let text; try { text = readFileSync(file, 'utf8'); } catch (e) { return e.code === 'ENOENT' ? {} : null; }
    let all; try { all = JSON.parse(text); } catch { return undefined; } if (all?.v !== 1 || !isObj(all.links)) return undefined;
    const rows = Object.entries(all.links); if (!rows.every(([k, l]) => HASH.test(k) && isObj(l) && typeof l.user === 'string' && Number.isFinite(l.at) && Number.isFinite(l.until))) return undefined;
    return Object.fromEntries(rows.filter(([k]) => !dead.has(k)));
  } // null = cannot be read, undefined = broken
  const saveLinks = (links) => saveWhole(file, JSON.stringify({ v: 1, links }));
  function drop(links, gone) {
    try { if (!links) throw new Error('no list to write back'); saveLinks(Object.fromEntries(Object.entries(links).filter(([k]) => !gone.includes(k)))); } catch { for (const k of gone) dead.add(k); say('reset_store'); }
  }

  // ---- the command, one at a time, after the answer ----
  // -> null, or why it did not go. The limit of time is spawn's own, so a command that hangs is ended.
  const send = (words) => new Promise((done) => {
    const failed = (e) => done(['ENOENT', 'EACCES', 'EPERM'].includes(e?.code) ? 'command_missing' : 'command_exit');
    try {
      const child = spawn(command, [], { shell: false, timeout: COMMAND_MS, killSignal: 'SIGKILL', stdio: ['pipe', 'ignore', 'ignore'], env: { PATH: process.env.PATH, HOME: process.env.HOME } });
      child.on('error', failed); child.on('close', (code, signal) => done(code === 0 ? null : signal === 'SIGKILL' ? 'command_timeout' : Number.isInteger(code) ? `command_exit_${code}` : 'command_exit'));
      child.stdin.on('error', () => {}); child.stdin.end(`${JSON.stringify({ v: 1, ...words })}\n`);
    } catch (e) { failed(e); }
  });
  let tail = Promise.resolve(); const waiting = []; // the names whose link is on its way
  const later = (job) => { tail = tail.then(job).catch(() => say('reset_job')); };
  const addressNow = () => { let x = pub.url; if (urlFile !== undefined) try { x = readFileSync(urlFile, 'utf8').trim(); } catch { return null; } return isOrigin(x) ? x : null; };
  async function sendLink({ name, net, token, until }) {
    const origin = addressNow();
    const why = origin ? await send({ kind: 'link', name, link: `${origin}/login#reset=${token}`, expires: new Date(until).toISOString(), minutes: MINUTES }) : 'no_address';
    if (why) { drop(readLinks(), [sha(token)]); say(`reset_${why}`); }
    row(why ? 'refused' : 'sent', name, net, why);
  }

  // ---- an ask. It says nothing back: the answer has gone out. Each name costs the same here: one row, one save, one job. ----
  const ask = (asked) => { try { askNow(asked); } catch { say('reset_ask'); } }; // no row can be written = nothing is sent
  function askNow({ typed, ip, jwtUser = null, accessOn = false }) {
    const net = netOf(ip); if (braked()) return;
    table().prepare('DELETE FROM reset_audit WHERE ms < ?').run(now() - KEEP_MS);
    const asks = count("net = ? AND (action = 'asked' OR reason = 'limit_address')", net); if (asks > PER_NET) return;
    if (asks === PER_NET) { row('refused', 'unknown', net, 'limit_address'); return; }
    const person = personOf(typeof typed === 'string' ? typed : ''), known = mayReset(person), may = known && (!accessOn || person === jwtUser), name = may ? person : 'unknown';
    const token = randomBytes(32).toString('base64url'), at = now(), until = at + LIFE_MS;
    row('asked', name, net);
    // One sent link for a name in 20 minutes; the link of before stays good. A send that failed costs the name nothing and has a limit of its own for the whole desk.
    const ofName = countIn(NAME_MS, "action = 'sent' AND name = ?", name) + waiting.filter((n) => n === name).length, sent = count("action = 'sent'") + waiting.length, lost = count(FAILED) + waiting.length;
    let why = !known ? 'unknown' : !may ? 'access' : ofName > 0 ? 'limit_name' : sent >= PER_DESK ? 'limit_desk' : lost >= FAILED_PER_DESK ? 'limit_failed' : null;
    try {
      const read = readLinks(); if (read === null) throw new Error('unreadable'); if (read === undefined) setAside(file);
      const links = Object.fromEntries(Object.entries(read ?? {}).filter(([, l]) => l.at <= at && at < l.until));
      if (!why) { if (Object.keys(links).length >= MAX_LINKS) throw new Error('full'); links[sha(token)] = { user: name, at, until }; }
      saveLinks(links);
    } catch { why = 'store'; say('reset_store'); }
    if (why) return later(() => row('refused', name, net, why));
    waiting.push(name); later(() => sendLink({ name, net, token, until }).finally(() => { waiting.shift(); }));
  }

  // ---- a use. No await from the look at the link to its end, so of two at once one wins. ----
  const answer = (status, error, message) => ({ status, body: { error, message } });
  function use({ token, passcode, again, ip, jwtUser = null, accessOn = false, locked, failed, forgive }) {
    const net = netOf(ip), at = now(), keys = new Set([net, ip]); let links = null, name = null; // the lock counts the net; the address itself too, for the sign-in looks there
    if (typeof token === 'string' && TOKEN.test(token)) {
      links = readLinks(); if (!links) { if (links === null) say('reset_store'); links = {}; }
      const key = sha(token), link = Object.hasOwn(links, key) ? links[key] : null;
      if (link && link.at <= at && at < link.until && mayReset(link.user) && (!accessOn || link.user === jwtUser)) name = link.user;
    }
    if (name === null) {
      if ([...keys].some((k) => locked(k))) return answer(429, 'locked', 'too many wrong tries; wait 15 minutes');
      for (const k of keys) failed(k);
      try { if (!braked() && count("reason = 'bad_link' AND net = ?", net) < WRONG_PER_NET) row('refused', 'unknown', net, 'bad_link'); } // five rows an hour for one connection, so that it cannot pull the brake
      catch { say('reset_audit'); }
      return answer(401, 'bad_link', 'This link is not good any more. Ask for a new one.');
    }
    const bad = typeof passcode !== 'string' || passcode.length < 12 ? 'A passcode needs at least 12 characters.' : passcode.length > 1000 ? 'A passcode has at most 1,000 characters.' : passcode !== again ? 'The two passcodes differ.' : null;
    if (bad) return answer(400, 'bad_passcode', bad);
    try { passcodes.set(name, passcode); } catch (e) { if (!e?.unsure) { say('reset_not_saved'); tryRow('refused', name, net, 'not_saved'); return answer(503, 'not_saved', 'Not saved. Try again.'); } }
    drop(links, Object.keys(links).filter((k) => links[k].user === name));
    for (const k of keys) forgive(k); tryRow('used', name, net);
    later(async () => { if (await send({ kind: 'changed', name, at: new Date(at).toISOString() })) { say('reset_note_failed'); row('refused', name, net, 'note_failed'); } });
    return { status: 200, body: { ok: true, message: 'Passcode changed. Sign in.' } };
  }

  return {
    ask, use,
    async idle() { let seen; do { seen = tail; await seen; } while (seen !== tail); },
    page(html) { if ([BUTTON, END].some((a) => html.split(a).length !== 2)) { say('reset_page'); return html; } return html.replace(BUTTON, () => BUTTON + LINK).replace(END, () => CARDS + END); },
  };
}
