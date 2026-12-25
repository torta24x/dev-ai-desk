// The Handover tab (T-0247): a change of the Claude account, from the look to the hand back. "Dry run" sends nothing to a session and
// switches nothing. A real run is steered here too, once the desk says that it is on; each of its buttons needs the desk passcode.
// The passcode stands in its one field until the press, then the field is empty: it is never kept, stored or put in an address.
// Δ 2026-12-25 (T-0247): the panel of a real run (what happens, what it waits for, what you do: public/handover-now.js) and its buttons.
// Δ 2026-12-24 (T-0247): new file. mountHandover({ document, root, tab, api, there, watching, win }) -> { prime, show, hide, shown, there }.
// The tab stays hidden until there() says that this desk has it for this person. All text goes in as text. A run that goes on is
// asked for every 2 s while the page is open and watched; else nothing is polled.
import { FLOW_LABELS } from './chainflow.js';
import { ACT, SESSION_ACT, actionsOf, continueWord, engineStopped, isOpen, liveLine, markOf, nowOf, ORDER_IN, stateOf, stepLines } from './handover-now.js';

const LIST = '/api/handover', POLL_MS = 2000, REST_MS = 10_000, SOON = 30; // a run that waits for the owner can be told to go on in a shell too
const RANK = ['FAIL', 'WAIT', 'WARN', 'SKIP', 'PASS'];
const PHASES = ['Look', 'Hold', 'Pause', 'Park', 'Switch', 'Resume', 'Verify'].map((label, i) => ({ n: i + 1, label, state: i ? 'next' : 'now' }));
const STATE = { done: 'done', now: 'now', next: 'not yet', fail: 'failed' };
// Why a session could not come back by its id, in short; the check of the same code says it in full.
const WHY = { two_claudes: 'two Claudes in one pane', ambiguous_session: 'conversation not clear', no_session: 'no saved conversation', stale_id: 'conversation id may be old', root_claude: 'window would close with Claude', args_hidden: 'secret in a start flag' };
// No check can say this one, for the engine is gone: the words of src/handover-contract.mjs again (the page cannot import src/); HND-T23 s7 pins them.
const STOPPED = { words: 'the engine stopped before the end', fix: 'start a new dry run' };
const NOT_ON = 'A real handover is not switched on yet. Dry run only looks.';

export function mountHandover({ document, root, tab, api, there = async () => false, watching = () => true, win = null, later = (fn, ms) => setTimeout(fn, ms), cancel = (id) => clearTimeout(id) }) {
  const el = (tag, cls, text, id) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null) n.textContent = text; if (id) n.dataset.testid = id; return n; };
  const two = (n) => String(n).padStart(2, '0');
  const when = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '-' : `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`; };
  // going = the id of the run that goes on; older = the shown run was picked in the history, so a new answer does not take it away.
  let ui = null, data = null, view = null, card = null, open = 'sessions', on = false, visible = false, turn = 0, poll = null, sending = false, error = null, going = null, older = false;
  let refusal = null, acting = false, sent = null, drawn = '', stepped = ''; // refusal = the answer to the last press: it stays until the next one ; sent = an order that the engine has not begun yet

  const goes = (v) => Boolean(v && !v.run.closedAt && v.alive);
  const real = (v) => v?.run.kind === 'real', openRun = () => (isOpen(view) ? view : isOpen(data?.last) ? data.last : null), dryGoes = () => Boolean(going) && going !== openRun()?.run.id;
  const looking = () => sending || (goes(view) && !real(view)); // from the press on, so that an old result never stands for the new run
  const checks = () => [...(view?.checks ?? [])].sort((a, b) => RANK.indexOf(a.level) - RANK.indexOf(b.level));
  function trouble() { // why the shown run itself did not come to its end
    const r = view?.run; if (!r || looking() || isOpen(view)) return null; if (!r.closedAt) return STOPPED;
    return r.failed ? view.checks?.find((c) => c.code === r.failed) ?? { words: `the run stopped: ${r.failed}`, fix: 'see the log of the run' } : null;
  }
  const TABS = [['sessions', 'Sessions', () => view?.sessions?.length ?? 0], ['checks', 'Checks', () => view?.checks?.length ?? 0], ['card', 'By hand', () => null], ['history', 'History', () => data?.runs?.length ?? 0]];

  /* ---- the frame, made once: a choice in the form is never lost to a redraw ---- */
  function frame() {
    if (ui) return;
    const pick = (label, id) => { const s = el('select', '', null, id); s.setAttribute('aria-label', label); s.addEventListener('change', ready); const l = el('label', 'hopick', label); l.append(s); return [l, s]; };
    const [fromL, from] = pick('From', 'handover-from'), [toL, to] = pick('To', 'handover-to'), [flowL, flow] = pick('Flow after', 'handover-flow');
    const go = el('button', 'go', 'Dry run', 'handover-dry'); go.type = 'button'; go.addEventListener('click', dryRun);
    const strip = el('div', 'hotabs'); strip.setAttribute('role', 'tablist'); strip.setAttribute('aria-label', 'Handover'); strip.addEventListener('keydown', keys);
    const tabs = TABS.map(([key]) => { const b = el('button', '', null, `handover-tab-${key}`); b.type = 'button'; b.dataset.view = key; b.id = `hoTab-${key}`; b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', 'hoBody'); b.addEventListener('click', () => show(key)); return b; });
    strip.append(...tabs); const form = el('div', 'hoform'); form.append(fromL, toL, flowL, go); const bar = el('div', 'hobar'); bar.append(strip, form);
    const phases = el('ol', 'hophases', null, 'handover-phases'), sum = el('span', 'hosum', null, 'handover-result'), row = el('div', 'horow'); phases.setAttribute('aria-label', 'Steps'); sum.setAttribute('role', 'status');
    const note = el('span', 'honote', NOT_ON, 'handover-not-on'); row.append(phases, sum, note);
    const now = panel();
    const alert = el('div', 'hoalert', null, 'handover-alert'); alert.setAttribute('role', 'alert'); alert.hidden = true;
    const body = el('div', 'hobody', null, 'handover-body'); body.id = 'hoBody'; body.tabIndex = 0; body.setAttribute('role', 'tabpanel');
    ui = { ...now, note, from, to, flow, go, tabs, phases, sum, alert, body }; root.replaceChildren(bar, row, now.now, alert, body);
  }
  // The passcode field is made once, so a redraw never takes away what is being typed.
  function panel() {
    const now = el('section', 'honow', null, 'handover-now'), words = el('div', 'howords'), hand = el('div', 'hohand'), acts = el('span', 'hoacts'); now.setAttribute('aria-label', 'What happens now'); words.setAttribute('role', 'status'); now.hidden = true;
    const line = (label, id) => { const p = el('p', ''), text = el('span', '', null, id); p.append(el('b', '', label), text); words.append(p); return text; };
    const what = line('Now', 'handover-what'), wait = el('div', 'howait', null, 'handover-wait'), waits = el('span', '', null, 'handover-waits'), you = el('span', '', null, 'handover-you');
    const a = el('p', ''), b = el('p', 'hoyou'); a.append(el('b', '', 'Waits for'), waits); b.append(el('b', '', 'You'), you); wait.append(a, b); const step = el('div', 'hostep', null, 'handover-owner-step'); const live = el('p', 'holive', null, 'handover-live'); words.append(wait, live, step);
    const limit = el('input', '', null, 'handover-at-limit'), limitL = el('label', 'hocheck'); limit.setAttribute('type', 'checkbox'); limitL.append(limit, ' From is at its limit'); limitL.title = 'No message is sent to the sessions. The desk writes their notes.';
    const pass = el('input', '', null, 'handover-passcode'); pass.setAttribute('type', 'password'); pass.setAttribute('autocomplete', 'new-password'); pass.setAttribute('placeholder', 'Desk passcode'); pass.setAttribute('aria-label', 'Desk passcode');
    hand.append(limitL, pass, acts); now.append(words, hand); return { now, what, waits, you, live, step, limit, limitL, pass, acts };
  }
  const show = (key) => { open = key; draw(); };
  function keys(ev) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[ev.key], at = TABS.findIndex(([k]) => k === open);
    const to = step ? (at + step + TABS.length) % TABS.length : ev.key === 'Home' ? 0 : ev.key === 'End' ? TABS.length - 1 : -1;
    if (to < 0) return; ev.preventDefault(); show(TABS[to][0]); ui.tabs[to].focus();
  }

  /* ---- the form ---- */
  function fill(select, list, first, words = (x) => x) {
    const had = select.value; const opt = (value, text) => { const o = el('option', '', text); o.value = value; return o; };
    select.replaceChildren(opt('', 'Choose'), ...list.map((x) => opt(x, words(x)))); select.value = list.includes(had) ? had : list.includes(first) ? first : '';
  }
  function form() { // the account to go to is never chosen for the owner
    const c = data?.choices; fill(ui.from, c?.slots ?? [], c?.live); fill(ui.to, c?.slots ?? [], null); fill(ui.flow, c?.flows ?? [], c?.flow, (f) => FLOW_LABELS[f]?.chip ?? f);
  }
  const wants = () => Boolean(ui.from.value && ui.to.value && ui.flow.value), busy = () => sending || dryGoes();
  function ready() { ui.acts.querySelectorAll('button').forEach((b) => { if (b.dataset.testid === 'handover-start') { b.disabled = acting || !wants(); b.title = wants() ? '' : 'Choose from, to and the flow'; } }); ui.go.disabled = busy() || !wants(); const word = busy() ? 'Looking' : 'Dry run'; if (ui.go.textContent !== word) ui.go.textContent = word; ui.go.title = busy() || wants() ? '' : 'Choose from, to and the flow'; }

  /* ---- drawing ---- */
  function table(id, heads, rows) {
    const t = el('table', 'hotable', null, id), head = el('thead'), top = el('tr'), body = el('tbody');
    top.append(...heads.map((h) => { const th = el('th', '', h); th.setAttribute('scope', 'col'); return th; })); head.append(top);
    body.append(...rows.map((cells) => { const tr = el('tr'); tr.append(...cells.map((c) => { const plain = c === null || c === undefined || typeof c === 'string', td = el('td', '', plain ? c ?? '-' : null); if (!plain) td.append(c); return td; })); return tr; }));
    t.append(head, body); return t;
  }
  const level = (word) => { const s = el('span', 'holevel', word ?? '-'); if (word) s.dataset.level = word; return s; };
  const say = (text) => el('p', 'hoempty', text);
  const clock = (iso) => (iso ? when(iso).slice(-5) : null), yes = (v, a, b) => (v === true ? a : v === false ? b : null);
  function progress() {
    const above = !isOpen(view) && !openRun(); // the panel shows the open run first: then the lines of this one stand on its card only
    return table('handover-progress', ['Session', 'State', 'Notes', 'Ended', 'Started', 'Answered', 'Conversation', 'What to do'], view.progress.map((p) => {
      const cell = el('div', 'hodo'), s = stateOf(view, p), text = s.todo ? `${s.todo}, lines ${above ? 'above' : 'under By hand'}.` : [p.words, p.fix].filter(Boolean).map((x) => `${x}.`).join(' '); if (text) cell.append(el('span', '', text));
      for (const a of p.actions ?? []) { const b = el('button', '', SESSION_ACT[a] ?? a); b.type = 'button'; b.dataset.act = a; b.dataset.name = p.name; b.disabled = acting; b.addEventListener('click', () => order(`${view.run.id}/session`, { name: p.name, action: a })); cell.append(b); }
      return [el('b', '', p.name), s.word, { own: 'its own', desk: 'by the desk' }[p.packet] ?? null, clock(p.parkedAt), clock(p.startedAt), yes(p.marker, 'yes', 'not yet'), yes(p.prefix, 'whole', 'changed'), cell]; }));
  }
  const resultOf = (r) => { if (r.kind !== 'real') return level(r.failed ? 'FAIL' : r.result); const s = level(r.closedAt ? { CLOSED: r.result === 'PASS' ? 'Done' : 'Ended', BACKED_OUT: 'Backed out' }[r.state] ?? 'Stopped' : 'Open'); s.dataset.level = r.closedAt ? (r.state === 'CLOSED' && r.result === 'PASS' ? 'PASS' : 'WARN') : 'WAIT'; return s; };
  const DRAW = {
    sessions() {
      if (view?.progress?.length) return [progress()];
      if (!view) return [say('No dry run yet. Choose the two accounts, then press Dry run.')];
      const rows = (view.sessions ?? []).map((s) => { const name = el('b', '', s.name), agents = s.agents ?? [], n = el('span', '', String(agents.length)); name.title = s.cwd ?? ''; n.title = agents.map((a) => a.description).join('\n');
        return [name, s.dialog ? 'question open' : s.status ?? 'not read', s.ticket, s.branch, n, String(s.children?.length ?? 0), s.model, s.sessionId?.slice(0, 8), s.why ? WHY[s.why] ?? s.why : 'fine']; });
      const others = view.snapshot?.others ?? [];
      return [rows.length ? table('handover-sessions', ['Session', 'Status', 'Ticket', 'Branch', 'Agents', 'Programs', 'Model', 'Conversation', 'Can come back'], rows) : say(goes(view) ? 'Looking at the sessions' : 'No sessions in this run.'),
        ...(others.length ? [el('p', 'homore', `Not touched ${others.length}: ${others.map((o) => o.name).join(', ')}`, 'handover-others')] : [])];
    },
    checks: () => (view?.checks?.length ? [table('handover-checks', ['Result', 'About', 'Found', 'What to do'], checks().map((c) => [level(c.level), c.about, c.words, c.level === 'PASS' ? '' : c.fix]))] : [say(goes(view) ? 'Looking' : 'No checks yet.')]),
    card: () => (card ? [el('pre', 'hocard', card, 'handover-card')] : [say('No card yet. A dry run writes the steps to do by hand, with the names of your sessions.')]),
    history: () => (data?.runs?.length ? [table('handover-history', ['Run', 'Kind', 'Started', 'From', 'To', 'By', 'Door', 'Sessions', 'Result'], data.runs.map((r) => {
      const b = el('button', 'link', r.id); b.type = 'button'; b.dataset.run = r.id; if (r.id === view?.run.id) b.setAttribute('aria-current', 'true'); b.addEventListener('click', () => pickRun(r.id));
      return [b, r.kind === 'real' ? 'handover' : 'dry run', when(r.createdAt), r.from, r.to, r.startedBy, r.door, r.counts ? String(r.counts.sessions) : null, resultOf(r)]; }))] : [say('No runs yet.')]),
  };
  function summary() {
    if (looking()) return 'Looking'; if (!view) return ''; if (real(view)) return `${when(view.run.createdAt)}, ${view.run.from} to ${view.run.to}: ${isOpen(view) ? (engineStopped(view) ? 'stopped' : view.waiting?.owner ? 'waits for you' : 'goes on') : nowOf(view).level === 'good' ? 'done' : 'ended'}`; const n = (l) => (view.checks ?? []).filter((c) => c.level === l).length;
    const parts = [[n('FAIL'), 'to fix'], [n('WAIT'), 'to wait for'], [n('WARN'), 'to know'], [n('SKIP'), 'not looked at']].filter(([k]) => k).map(([k, w]) => `${k} ${w}`);
    return `${when(view.run.createdAt)}, ${view.run.from} to ${view.run.to}: ${trouble() ? 'stopped' : parts.join(', ') || 'all fine'}`;
  }
  const write = (n, text) => { if (n.textContent !== text) n.textContent = text; }; // the same words are not read out twice
  const LEVEL = { good: 'PASS', bad: 'FAIL', wait: 'WAIT', run: '' };
  // The panel: the open run, else the ended real run that is shown, else the start of one.
  // A command stands alone in its line, with its own Copy: what is copied can be typed as it is.
  function lineNode(name, text, i) {
    const p = el('p', 'holine', null, 'handover-line'), code = el('code', '', text), b = el('button', '', 'Copy'); b.type = 'button'; b.setAttribute('aria-label', `Copy line ${i + 1} of ${name}`);
    b.addEventListener('click', async () => { let word = 'Copied'; try { await (win?.navigator ?? globalThis.navigator).clipboard.writeText(text); } catch { word = 'Not copied'; document.getSelection?.()?.selectAllChildren?.(code); } b.textContent = word; later(() => { b.textContent = 'Copy'; }, 1500); });
    p.append(el('span', 'holinen', `${i + 1}`), code, b); return p;
  }
  const stepNodes = (own) => [...(own.title ? [el('h3', '', own.title)] : []), ...(own.sessions ? [el('p', '', own.how), ...own.sessions.flatMap((s) => [el('p', 'holinename', s.note), ...s.lines.map((l, i) => lineNode(s.name, l, i))])] : (own.lines ?? []).map((l) => el('p', '', l)))];
  function drawNow() {
    const v = openRun() ?? (real(view) ? view : null), on = data?.real === true; ui.note.hidden = on || Boolean(v); ui.now.hidden = !on && !v; if (ui.now.hidden) return;
    const early = Boolean(sent && v && sent.id === v.run.id && sent.mark === markOf(v)), n = early ? ORDER_IN : v ? nowOf(v) : { what: 'No handover is open.', waits: 'Nothing.', you: 'Do a dry run and read Checks. Then type your desk passcode and press Start.', level: 'run' };
    write(ui.what, n.what); write(ui.waits, n.waits); write(ui.you, n.you); ui.now.dataset.level = LEVEL[n.level];
    const live = early ? null : liveLine(v); ui.live.hidden = !live; write(ui.live, live ?? '');
    const own = v && !early ? stepLines(v) : null, key = JSON.stringify(own); ui.step.hidden = !own; if (key !== stepped) { stepped = key; ui.step.replaceChildren(...(own ? stepNodes(own) : [])); } // made again only when it changes: a Copy keeps its word and the focus
    const start = on && !isOpen(v), names = v && !early ? actionsOf(v) : []; ui.limitL.hidden = !(start || names.includes('back')); ui.pass.hidden = !(start || names.length || v?.progress?.some((p) => p.actions?.length));
    const sign = JSON.stringify([v?.run.id, start, names, v && continueWord(v), acting]); if (sign === drawn) return; drawn = sign; // made again only when they change: the focus stays
    const had = document.activeElement?.dataset?.testid;
    const button = (id, text, fn, main) => { const b = el('button', main ? 'go' : '', text, id); b.type = 'button'; b.disabled = acting; b.addEventListener('click', fn); return b; };
    const made = names.map((a) => button(`handover-act-${a}`, a === 'continue' ? continueWord(v) : ACT[a] ?? a, () => order(`${v.run.id}/${a === 'continue_as_live' ? 'continue' : a.replaceAll('_', '-')}`, a === 'continue_as_live' ? { asLive: true } : a === 'back' ? { fromAtLimit: ui.limit.checked === true } : {}), a === 'continue' || a === 'back'));
    if (start) made.push(button('handover-start', 'Start', () => { if (wants()) order('start', { from: ui.from.value, to: ui.to.value, flowAfter: ui.flow.value, fromAtLimit: ui.limit.checked === true }); }, !names.includes('back')));
    ui.acts.replaceChildren(...made); made.find((b) => b.dataset.testid === had)?.focus(); ready();
  }
  function draw() {
    frame(); drawNow(); ready();
    TABS.forEach(([key, label, count], i) => { const b = ui.tabs[i], n = count(), sel = key === open; b.replaceChildren(label, ...(n === null ? [] : [' ', el('span', 'tabn', String(n))])); b.setAttribute('aria-selected', String(sel)); b.tabIndex = sel ? 0 : -1; if (sel) ui.body.setAttribute('aria-labelledby', b.id); });
    ui.phases.replaceChildren(...(view?.phases ?? PHASES.map((p) => ({ ...p, state: 'next' }))).map((p) => { const word = STATE[p.state] ?? p.state, li = el('li'); li.dataset.state = p.state; li.title = word; li.append(p.label, el('span', 'hosr', ` ${word}`)); return li; }));
    const stop = trouble(); write(ui.sum, summary()); ui.sum.title = ui.sum.textContent; ui.sum.dataset.level = looking() ? '' : real(view) ? LEVEL[nowOf(view).level] : stop ? 'FAIL' : view?.run.result ?? '';
    const bad = refusal ?? error ?? stop ?? (data && !data.choices ? { words: 'the saved accounts could not be read', fix: 'open Accounts, then come back' } : null);
    ui.alert.hidden = !bad; write(ui.alert, bad ? `${bad.words}.${bad.fix ? ` Fix: ${bad.fix}` : ''}` : '');
    const key = (b) => b?.dataset?.run ?? (b?.dataset?.act ? `${b.dataset.act} ${b.dataset.name}` : undefined), had = key(document.activeElement), place = ui.body.scrollTop; ui.body.replaceChildren(...DRAW[open]()); ui.body.scrollTop = place;
    if (had) [...ui.body.querySelectorAll('button')].find((b) => key(b) === had)?.focus();
  }

  /* ---- reading ---- */
  const NO_FIX = ['Not allowed', 'Owner only', 'No such ticket']; // what the desk adds to a refusal that has no fix of its own
  const wrong = (e) => ({ words: e?.message ?? 'the desk did not answer', fix: NO_FIX.includes(e?.reason) ? '' : e?.reason ?? '' });
  const arm = () => { cancel(poll); poll = visible && going ? later(tick, dryGoes() || goes(openRun()) || sent ? POLL_MS : REST_MS) : null; };
  // One question; the answer, or null when it failed (said on the page) or when it is no longer wanted.
  async function ask(path) {
    const mine = ++turn; try { const got = await api('GET', path); if (mine !== turn || !visible) return null; error = null; return got; }
    catch (e) { if (mine === turn && visible) { error = wrong(e); draw(); arm(); } return null; }
  }
  async function load() {
    const got = await ask(LIST); if (!got) return; data = got; going = goes(got.last) || isOpen(got.last) ? got.last.run.id : null;
    if (!older) { view = got.last; card = got.card; } frame(); form(); draw(); arm();
  }
  const take = ({ card: text, ...got }) => { view = got; card = text ?? null; };
  async function pickRun(id) { const got = await ask(`${LIST}/${id}`); if (!got) return; older = id !== data?.runs?.[0]?.id; take(got); draw(); arm(); }
  async function tick() {
    poll = null; if (!visible || !going) return; if (!watching()) return arm();
    const got = await ask(`${LIST}/${going}`); if (!got) return; if (view?.run.id === going) take(got);
    if (sent && (sent.mark !== markOf(got) || --sent.left <= 0)) sent = null;
    if (data?.last?.run.id === going) data.last = got;
    if (goes(got) || isOpen(got)) { draw(); arm(); } else { going = null; const mine = view?.run.id === got.run.id && real(got); if (mine) older = true; await load(); if (mine) older = data?.runs?.[0]?.id !== got.run.id; } // a newer dry run does not take the end of the run away
  }
  async function dryRun() {
    if (busy() || !wants()) return; sending = true; error = refusal = null; draw();
    try { const run = await api('POST', `${LIST}/dry-run`, { from: ui.from.value, to: ui.to.value, flowAfter: ui.flow.value }); turn++; older = false; going = run.id; if (data) data.runs = [run, ...(data.runs ?? []).filter((r) => r.id !== run.id)]; view = { run, phases: PHASES, alive: true, sessions: [], snapshot: null, checks: [] }; card = null; }
    catch (e) { error = wrong(e); }
    sending = false; if (visible && on) { draw(); arm(); }
  }

  // One order of a real run. The field is emptied before the desk answers, right or wrong.
  async function order(path, body) {
    if (acting) return; const passcode = ui.pass.value; refusal = null;
    if (!passcode) { refusal = { words: 'Type your desk passcode first', fix: '' }; draw(); ui.pass.focus(); return; }
    ui.pass.value = ''; acting = true; draw(); let no = null;
    const mark = markOf(openRun()); try { const run = await api('POST', `${LIST}/${path}`, { ...body, passcode }); older = false; sent = run?.id ? { id: run.id, mark, left: SOON } : null; } catch (e) { no = e; }
    acting = false; if (!ui) return; if (no) refusal = wrong(no); if (!visible || !on) return;
    await load(); draw(); if (no?.code === 'bad_passcode') ui.pass.focus();
  }

  const setHash = (h) => { const L = win?.location; if (L && (L.hash ?? '') !== h) try { win.history.replaceState(null, '', h || L.pathname + L.search); } catch { /* the address is no part of the page */ } };
  const stop = () => { turn++; cancel(poll); poll = null; };
  function wipe() { stop(); if (ui) ui.pass.value = ''; ui = data = view = card = error = refusal = going = sent = null; older = false; drawn = stepped = ''; root.replaceChildren(say('Handover is open to an owner of this desk only, at its local address.')); }
  return {
    // At the start and when another person is chosen: only then can the answer change.
    async prime() { let yes = false; try { yes = (await there()) === true; } catch { /* hidden */ } on = yes; if (tab) tab.hidden = !yes; if (!yes) return wipe(); if (visible) await load(); },
    async show() { visible = true; if (!on) return wipe(); draw(); await load(); },
    hide() { visible = false; if (ui) ui.pass.value = ''; stop(); },
    there: () => on,
    shown(v) { const mine = win?.location?.hash === '#handover'; if (v === 'handover') setHash('#handover'); else if (mine) setHash(''); },
  };
}
