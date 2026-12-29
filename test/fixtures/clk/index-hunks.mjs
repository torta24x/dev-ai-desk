// The hand-over of T-0328 as code: what the one clock (public/clock.js) asks of two files that NAV owns. No test in here.
// HUNKS  public/index.html, in this order; CARDS  public/cards.js. Each `find` stands exactly once in the text of 14a415b.
// place(text, hunks) puts them in, on 14a415b and on NAV's branch: there `location.href = '/login'` may already read `toLogin()`.
// An anchor that is gone or stands twice throws "hunk <id>: ...": the hunk is then moved by meaning, never the page.
// node test/fixtures/clk/index-hunks.mjs --write <index.html | cards.js>   changes a SCRATCH copy in place; a file of this checkout is refused.
// After CARD's H1 the place of H4c still stands (card.draggable). NAV's own line after render() ($('actBtn').hidden) stays inside the draw of H5.
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HUNKS = [
  { id: 'H1 script', find: `<script src="/condget.js"></script>\n`, put: `<script src="/condget.js"></script>\n<script src="/clock.js"></script><!-- Delta 2026-12-29 (T-0328): DeskClock -->\n` },
  { id: 'H2 style', find: `.count.quiet{position:absolute;`, put: `body > header .upd{order:4;flex:0 1 26ch;min-width:16ch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right;color:var(--muted);font-size:var(--fs-sm);font-variant-numeric:tabular-nums} body > header .upd.late{flex-basis:auto;color:var(--warn)} .upd a{color:inherit} /* Delta 2026-12-29 (T-0328) */\n.count.quiet{position:absolute;` },
  { id: 'H2 header', find: `<span class="count" id="count"></span>\n`, put: `<span class="count" id="count"></span>\n  <span class="upd" id="upd" role="status"></span><!-- Delta 2026-12-29 (T-0328): how old the numbers on the page are -->\n` },
  { id: 'H3 clock', find: `const api = async (method, path, body) => {\n`, put: `// Delta 2026-12-29 (T-0328, owner: "the whole dashboard need to refresh at a specific rate"): the one clock (clock.js). Board and Activity are read on
// its beat and drawn together. No clock.js: every part keeps the timer it had. signedOut(): the one place that decides where a lost sign-in goes.
const signIn = () => (typeof loginHref === 'function' ? loginHref() : '/login');
const clock = globalThis.DeskClock ? DeskClock.create({ document, win: window, hold: () => Boolean(drag), edits: () => panel.busy?.() === true, loginHref: signIn }) : null;
const land = (draw, round) => (clock ? clock.land(draw, round, 'board') : draw());
const signedOut = () => (clock ? clock.signedOut() : void (location.href = signIn()));
const api = async (method, path, body) => {\n` },
  { id: 'H8 api', find: `  if (res.status === 401) { location.href = '/login'; throw new Error('signed out'); }\n  const out = await res.json();`, put: `  if (res.status === 401) { signedOut(); throw new Error('signed out'); }\n  const out = await res.json();` },
  { id: 'H8 api signal', find: `const api = async (method, path, body) => {\n  const res = await cond.fetch(path, { method, headers:`, put: `const api = async (method, path, body, { signal } = {}) => { // signal: a read that is given up is stopped (T-0328)\n  const res = await cond.fetch(path, { ...(signal ? { signal } : {}), method, headers:` },
  { id: 'H4 columns', find: `function render() {\n`, put: `// Delta 2026-12-29 (T-0328): the Board number is the sum of its columns. A status without a column stands in Inbox, its word on the tile; a repeat is not counted.
const KNOWN = new Set(COLS.map((c) => c[0]));
const colOf = (t) => (KNOWN.has(t.status) ? t.status : t.status === 'duplicate' ? null : 'inbox');
function render() {\n` },
  { id: 'H4a done', find: `const done = shown.filter((t) => t.status === 'done').length;`, put: `const onBoard = shown.filter((t) => colOf(t) !== null); const done = onBoard.filter((t) => t.status === 'done').length;` },
  { id: 'H4a number', find: `$('boardN').textContent = String(shown.length);`, put: `$('boardN').textContent = String(onBoard.length);` },
  { id: 'H4a of n', find: 'Tasks done: ${done} of ${shown.length}', put: 'Tasks done: ${done} of ${onBoard.length}' },
  { id: 'H4b column', find: `const mine = shown.filter((t) => t.status === status);`, put: `const mine = onBoard.filter((t) => colOf(t) === status);` },
  { id: 'H4c tile', find: `      card.draggable = !viewOnly();\n`, put: `      card.dataset.key = t.key; // Delta 2026-12-29 (T-0328): keepPlace finds the focused card again by it
      if (t.status !== status) card.dataset.status = t.status; // the word itself is on the tile's first chip
      card.draggable = !viewOnly();\n` },
  { id: 'H5 head', find: `async function load() {
  if (drag) return; // never redraw the board under a card being dragged
  loadAgentRepos(); // asked beside the board, never awaited
  let res; try { res = await cond.fetch('/api/board', { headers: { 'x-desk-user': me() } }); } catch { return; } // Δ 2026-12-06 (T-0099): 304 when unchanged
`, put: `// Delta 2026-12-29 (T-0328): the Board's part of a beat. One read at a time: a call during a read shares it, and one more read follows. Resolves
// false when there is no new board (the clock then draws nothing of this beat). The same answer again draws nothing: no card is made new.
let boardRead = null; let boardMore = false; let drawnBoard = null; let boardSent = null; // boardSent: when the desk sent the last answer, by its own clock
function load() {
  if (drag) return Promise.resolve(true); // never redraw the board under a card being dragged
  if (boardRead) { boardMore = true; return boardRead; }
  boardRead = (async () => { let ok; do { boardMore = false; ok = await readBoard(); } while (boardMore && !drag); return ok; })().finally(() => { boardRead = null; });
  return boardRead;
}
const notRead = (words) => { clock?.why(words); return false; };
async function readBoard() {
  const cut = clock ? clock.flight() : (p) => p; const who = me(); // cut: gives the read up when the beat's time is over
  loadAgentRepos(); // asked beside the board, never awaited
  let res; try { res = await cut(cond.fetch('/api/board', { ...(cut.signal ? { signal: cut.signal } : {}), headers: { 'x-desk-user': who } })); } catch (e) { return notRead(e.message === 'Slow answer' ? e.message : 'The desk did not answer'); } // Δ 2026-12-06 (T-0099): 304 when unchanged
` },
  { id: 'H8 load', find: `  if (res.status === 401) { location.href = '/login'; return; } // signed out, or the session ended`, put: `  if (res.status === 401) { signedOut(); return false; } // signed out, or the session ended` },
  { id: 'H5 person', find: `    if (me()) return load(); $('count').className = 'count'; $('count').textContent = 'No person on this desk\\'s user list to pick.'; return; }`, put: `    if (me()) return readBoard(); $('count').className = 'count'; $('count').textContent = 'No person on this desk\\'s user list to pick.'; return notRead('No person to ask as'); }` },
  { id: 'H5 refused', find: `$('count').textContent = 'The desk refused: ' + (why || res.status); return; } // keep the last board on screen
  try { data = await res.json(); } catch { return; }
`, put: `$('count').textContent = 'The desk refused: ' + (why || res.status); return notRead('The desk refused: ' + (why || res.status)); } // keep the last board on screen
  let text, next = null; try { text = await cut(res.text()); } catch (e) { return notRead(e.message === 'Slow answer' ? e.message : 'The desk did not answer'); }
  const sent = Date.parse(res.headers?.get?.('date') ?? ''); boardSent = Number.isFinite(sent) ? sent : null;
  if (drawnBoard === who + '\\n' + text) { land(() => { if (!drag && $('count').className !== 'count quiet') { const keep = clock && DeskClock.keepPlace($('board'), document); render(); keep?.(); } syncPanel(); }, data.activity?.round ?? null); return true; }
  try { next = JSON.parse(text); } catch { return notRead('The desk sent no board'); }
  let V = null; if (next.viewer) try { V = await import('/viewer.js'); } catch {}
  land(() => {
  if (drag) return; // a card was picked up since: the beat after the drop draws
  data = next;
` },
  { id: 'H5 viewer', find: `  if (data.viewer) try { const V = await import('/viewer.js'); V.applyViewer(data.viewer, document); globalThis.DeskBoard.closed = (path) => V.closedTo(data.viewer, path); } catch {}`, put: `  if (V) { V.applyViewer(data.viewer, document); globalThis.DeskBoard.closed = (path) => V.closedTo(data.viewer, path); }` },
  { id: 'H5 draw', find: `  render(); boardDrawn = true; boardIn(); loadAgentRepos(); // the door knows the person only from this answer\n}\n`, put: `  const keep = clock && DeskClock.keepPlace($('board'), document); render(); keep?.();
  drawnBoard = me() + '\\n' + text; clock?.setRate(DeskClock.rateOf(data.config.clock?.rateMs)); syncPanel();
  boardDrawn = true; boardIn(); loadAgentRepos(); // the door knows the person only from this answer
  }, next.activity?.round ?? null);
  return true;
}\n` },
  { id: 'H6 panel', find: `// Moving a card: drag it to a column, or focus it and press M.`, put: `// Delta 2026-12-29 (T-0328): the open ticket panel follows the board. It always gets a whole ticket: the board's own copy has no pictures, so a ticket
// that changed is asked once by its key; else the held one goes back with the new running and tokens.
let panelAsk = false;
async function syncPanel() {
  const held = panel.ticket; if (!held || !panel.update) return;
  const t = data.tickets.find((x) => x.key === held.key); if (!t) return;
  const live = { running: t.running, tokensSpent: t.tokensSpent };
  if (t.updatedAt === held.updatedAt && (t.fields?.asksRev ?? 0) === (held.fields?.asksRev ?? 0)) { panel.update({ ...held, ...live }); return; }
  if (panelAsk) return; panelAsk = true;
  try { const whole = await api('GET', '/api/tickets/' + held.key); if (panel.ticket?.key === held.key) panel.update({ ...whole, ...live }); } catch { /* the next beat asks again */ } finally { panelAsk = false; }
}

// Moving a card: drag it to a column, or focus it and press M.` },
  { id: 'H7 threads', find: `\nsetInterval(refreshActivity, 30000);\n`, put: `\nif (clock) clock.schedule(refreshActivity, 30000); else setInterval(refreshActivity, 30000);\n` },
  { id: 'H7 start', find: `\nload(); setInterval(() => { if (!$('dlg').open) load(); }, 10000);\n`, put: `
// Delta 2026-12-29 (T-0328): the beat goes on under an open dialog (a dialog is never redrawn). agents: when the desk last collected them (R10).
if (clock) { clock.every(load, { core: true });
  DeskClock.mountStamp({ document, el: $('upd'), clock, agents: () => { const a = data.activity ?? {}, seen = a.figure?.at ?? null; return { at: seen, sent: boardSent, missing: Boolean(a.figure) && seen === null && (a.round ?? null) !== null }; } });
  clock.start();
} else { load(); setInterval(() => { if (!$('dlg').open) load(); }, 10000); } // only when clock.js did not load
` },
  { id: 'H9 board', find: `globalThis.DeskBoard = { acc: `, put: `globalThis.DeskBoard = { clock, signedOut, acc: ` },
  { id: 'H9 get', find: `get: (path) => api('GET', path),`, put: `get: (path, opts) => api('GET', path, undefined, opts),` },
  { id: 'H9 card', find: `bases: () => data.bases ?? [], isView: viewOnly, isGuest }`, put: `bases: () => data.bases ?? [], isView: viewOnly, isGuest, clock }` },
  { id: 'H9 schedule', find: `wireAccounts(B.acc);\n`, put: `wireAccounts(B.acc);\nconst beatSchedule = B.clock?.schedule; // Delta 2026-12-29 (T-0328): every part that polls hangs on the one clock; undefined = its own timer\n` },
  { id: 'H8 ciGet', find: `  if (res.status === 401) { location.href = '/login'; throw new Error('signed out'); }\n  let body = null;`, put: `  if (res.status === 401) { B.signedOut(); throw new Error('signed out'); }\n  let body = null;` },
  { id: 'H9 ci', find: `user: () => (meSel().disabled ? null : meSel().value || null)`, put: `user: () => (meSel().disabled ? null : meSel().value || null), schedule: beatSchedule` },
  { id: 'H8 deskApi', find: `out?.error !== 'bad_passcode') { location.href = '/login';`, put: `out?.error !== 'bad_passcode') { B.signedOut();` },
  { id: 'H9 usage', find: `root: document.getElementById('usageMain'), api: deskApi`, put: `root: document.getElementById('usageMain'), api: deskApi, schedule: beatSchedule` },
  { id: 'H9 system', find: `canRefresh, watching, win: window`, put: `canRefresh, schedule: beatSchedule, watching, win: window` },
  { id: 'H9 sysusage', find: `tokensRoot: sysPage.slots.tokens, document, api: deskApi,`, put: `tokensRoot: sysPage.slots.tokens, document, api: deskApi, schedule: beatSchedule,` },
  { id: 'H9 limits', find: `api: deskApi, visible: watching, win: window,`, put: `api: deskApi, schedule: beatSchedule, visible: watching, win: window,` },
  { id: 'H9 prompt', find: `count: document.getElementById('promptN'), api: deskApi,`, put: `count: document.getElementById('promptN'), api: deskApi, schedule: beatSchedule,` },
  { id: 'H9 deploy', find: `DeskDeploy.mount({ document, api: deskApi,`, put: `DeskDeploy.mount({ document, api: deskApi, schedule: beatSchedule,` },
  { id: 'H9 flow switch', find: `el: document.getElementById('flowSw'), call: B.call`, put: `el: document.getElementById('flowSw'), call: B.call, schedule: B.clock?.schedule, refreshMs: B.clock?.state().rateMs` },
];

// NAV's `mini: false, keys: false` stand beside C3 (R5). C5: with a clock the narrow Activity asks no list of its own.
export const CARDS = [
  { id: 'C1 clock', find: `  let dual = null;\n`, put: `  let dual = null;
  // Delta 2026-12-29 (T-0328): the page clock. Activity is a core part beside the Board: read on the same beat, drawn in the same moment.
  const clock = board.clock ?? null; const beat = clock ? (fn) => clock.every(fn, { core: true }) : schedule;
  const onClock = clock ? { land: clock.land, beatAt: () => clock.state().at, roundAt: () => clock.state().round, flight: clock.flight, why: clock.why, waitMs: Math.min(500, clock.state().rateMs / 20) } : {};\n` },
  { id: 'C2 activity', find: `createActivity({ document, api, now, schedule, refreshMs`, put: `createActivity({ document, api, now, schedule: beat, ...onClock, refreshMs` },
  { id: 'C3 dual', find: `busy: () => board.busy() || hidden(), schedule, overlay`, put: `busy: () => board.busy() || hidden(), schedule: clock ? clock.schedule : schedule, overlay` },
  { id: 'C4 word', find: `  return { dual, activity, destroy() { `, put: `  const deaf = clock?.onState((s) => activity.onClock(s));\n  return { dual, activity, destroy() { deaf?.(); ` },
  { id: 'C5 mini', find: `mini: (el) => activity.mini(el) }`, put: `mini: (el) => (clock ? undefined : activity.mini(el)) }` },
];

const OLD = `location.href = '/login'`;
export function place(text, hunks) {
  let out = text;
  for (const { id, find, put } of hunks) {
    const from = [find, find.replaceAll(OLD, 'toLogin()'), find.replaceAll(OLD, 'B.toLogin()')].find((f) => out.includes(f));
    if (!from) throw new Error(`hunk ${id}: its anchor is not there`);
    if (out.split(from).length !== 2) throw new Error(`hunk ${id}: its anchor stands ${out.split(from).length - 1} times`);
    out = out.replace(from, () => put); // a function: no $ in it is read as a pattern
  }
  return out;
}

const HERE = fileURLToPath(import.meta.url), ROOT = join(dirname(HERE), '..', '..', '..');
if (process.argv[1] && resolve(process.argv[1]) === HERE) {
  const at = process.argv.indexOf('--write'), file = at > 0 && process.argv[at + 1] ? resolve(process.argv[at + 1]) : null, hunks = { 'index.html': HUNKS, 'cards.js': CARDS }[basename(file ?? '')];
  if (!hunks) { console.error('use: index-hunks.mjs --write <scratch copy of index.html or cards.js>'); process.exit(2); }
  if (realpathSync(file).startsWith(realpathSync(ROOT) + '/')) { console.error('refused: that file is of this checkout; give a scratch copy'); process.exit(2); }
  writeFileSync(file, place(readFileSync(file, 'utf8'), hunks)); console.log(`${hunks.length} hunks in: ${file}`);
}
