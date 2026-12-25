// Delta 2026-12-22 (T-0210): the chat of a branch's Claude session, in the right-hand slot of the Branches page.
// Owner 12-22: "rigth side show that vscode like claude chat wndow ... option to tracka nd maintain deatils and promtps and outpu there".
// Every text goes in with textContent or chat-md.js. The passcode lives in one variable here: never stored, never in an address.
import { renderMarkdown } from './chat-md.js';

const INFO_MS = 10000; // how often the session list and the send switch are read again
const KEEP_ROWS = 1200; // more than this while following: the page starts again from the newest part
const KEEP_PANELS = 8;
const PASS_MS = 15 * 60000; // a passcode nobody used for this long is forgotten
const SEARCH_FROM = 9; // this many sessions get a search box
const FOLD_KEY = 'desk-chat-folded'; // the only thing kept in the browser
const SVG = 'http://www.w3.org/2000/svg';
const ICON = {
  down: ['M6 9l6 6 6-6'], up: ['M12 19V5', 'M5 12l7-7 7 7'], toEnd: ['M12 5v14', 'M19 12l-7 7-7-7'], x: ['M18 6L6 18', 'M6 6l12 12'],
  lock: ['M7 11V7a5 5 0 0 1 10 0v4', 'M5 11h14v10H5z'], check: ['M20 6L9 17l-5-5'], stop: ['M7 7h10v10H7z'],
  clock: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7v5l3 2'], alert: ['M12 3L2 20h20z', 'M12 10v4', 'M12 17v.5'], off: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M6 6l12 12'],
};
const STATE = { idle: 'Idle', busy: 'Working', waiting: 'Needs an answer', ended: 'Not running' };
const SEND = {
  queued: ['Queued', 'clock'], sending: ['Sending', 'clock'], sent: ['Sent', 'up'], confirmed: ['Sent', 'up'], answered: ['Answered', 'check'], not_confirmed: ['Not confirmed', 'alert'],
  stopped: ['Stopped', 'alert'], failed: ['Failed', 'alert'], cancelled: ['Cancelled', 'off'],
};
const LIVE = new Set(['queued', 'sending', 'sent']);
const CLEAR_BOX = 'Clear the box in the terminal';
const WHY = { busy: 'The session is working', draft: 'Someone is typing there', blocked: 'Waiting for a permission answer', waiting: 'Waiting for a permission answer', not_running: 'The session is not running', handover_open: 'An account handover is open. It is sent when the handover has ended', send_off: 'Sending is off', not_proven: 'Sending is not proven yet' };
const ERRORS = {
  marked_text: 'This text holds a mark that only Claude or the desk may use. Take it out and send again.',
  too_long: 'Too long', rate_limited: 'Wait a minute', day_limit: 'Daily limit', bad_passcode: 'Wrong passcode', locked: 'Locked 15 min', queue_full: 'Queue full', not_busy: 'Not busy',
  send_off: 'Sending is off', not_proven: 'Sending is not proven on this machine yet', not_running: 'Not running', handover_open: 'An account handover is open', not_found: 'Not running', not_queued: 'Too late, it is being sent', person_only: 'Refused', owner_only: 'Owner only', bad_origin: 'Refused',
};
const READ_ERROR = 'The chat could not be read';
// The Log of the owners: the switch, Stop, and passcodes that were wrong. Prompts are in the list above it.
const LOGGED = { chat_switch: 'Switch', chat_stop: 'Stop', chat_send: 'Prompt' };
const inLog = (l) => l.action === 'chat_switch' || l.action === 'chat_stop' || (l.action === 'chat_send' && ['bad_passcode', 'locked'].includes(l.reason));
const logWords = (l) => (l.result === 'refused' ? `${LOGGED[l.action]} refused: ${ERRORS[l.reason] ?? 'Not allowed'}` : l.action === 'chat_stop' ? 'Stopped the work' : `Switched sending ${l.reason === 'on' ? 'on' : 'off'}`);
const BACK_IN_BOX = "Stopped. The prompt is back in the session's box, so the next prompt waits until it is sent or cleared there.";
const WAITING = 'Waiting for a permission answer in the terminal';

const two = (n) => String(n).padStart(2, '0');
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const stamp = (at) => { const d = new Date(at ?? NaN); return Number.isNaN(d.getTime()) ? '' : `${d.getDate()} ${MONTH[d.getMonth()]} ${two(d.getHours())}:${two(d.getMinutes())}`; };
const bytes = (n) => (!(n > 0) ? '' : n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const letters = (s) => [...String(s ?? '')].length;
// crypto.randomUUID is missing on a plain http address of the local network; getRandomValues is not.
const newNonce = () => [...globalThis.crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

export function mountChat({ document, api, board = () => api('GET', '/api/board'), win = globalThis, visible = () => document.visibilityState !== 'hidden', startFolded = false }) { // startFolded: only until the person opens or closes it
  let on = false; let elsewhere = false; let last = null; // elsewhere: the desk has a chat, but not at this address; last: the row and slot of the last call
  let person = 0; let pass = ''; let current = null;
  let folded = startFolded; try { folded = (win.localStorage?.getItem(FOLD_KEY) ?? (startFolded ? '1' : '0')) === '1'; } catch { /* storage blocked: as the page says */ }
  const panels = new Map(); // row id -> its panel: the root node, the draft and the place in the chat stay

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const icon = (name) => {
    const s = document.createElementNS(SVG, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'chti');
    for (const d of ICON[name]) { const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', d); s.append(p); } return s;
  };
  const tid = (n, id) => { n.dataset.testid = id; return n; };
  const button = (cls, text, id) => { const b = el('button', cls, text); b.setAttribute('type', 'button'); return id ? tid(b, id) : b; };
  const later = (f, ms) => { const t = win.setTimeout(f, ms); t?.unref?.(); return t; };
  const show = (n, yes) => { if (n.hidden === yes) n.hidden = !yes; };
  const say = (n, text) => { if (n.textContent !== text) n.textContent = text; }; // no needless redraw, so a text selection stays

  async function toClipboard(text, from) {
    try { await win.navigator.clipboard.writeText(text); return true; } catch { /* plain http has no clipboard: the old way below */ }
    const t = el('textarea', 'chtoffscreen'); t.value = text; document.body.append(t); t.select?.();
    let done = false; try { done = document.execCommand('copy'); } catch { /* the button says so */ }
    t.remove(); from?.focus?.({ preventScroll: true }); return done;
  }
  const copyButton = (text) => {
    const b = button('chtcopy', 'Copy'); b.setAttribute('aria-label', 'Copy this code');
    b.addEventListener('click', async () => { say(b, (await toClipboard(text, b)) ? 'Copied' : 'Not copied'); later(() => say(b, 'Copy'), 1500); });
    return b;
  };
  const markdown = (text) => { const n = el('div', 'chtmd'); n.append(...renderMarkdown(document, text, { copy: copyButton })); return n; };
  const sendChip = (state, why) => {
    const [word, sign] = SEND[state] ?? [String(state), 'clock']; const c = el('span', 'chtchip'); c.dataset.send = state; c.append(icon(sign), el('span', '', word));
    const more = state === 'stopped' || state === 'not_confirmed' ? CLEAR_BOX : LIVE.has(state) ? WHY[why] : null;
    if (!more) return [c]; return [c, el('span', 'chtwhy', more)];
  };
  // A long prompt shows its first lines; the rest opens on demand.
  const longText = (text) => {
    const box = el('div', 'chtuser-text', text); if (letters(text) < 600 && String(text).split('\n').length < 9) return [box];
    box.dataset.cut = '1'; const more = button('chtmore', 'Show all');
    more.addEventListener('click', () => { const cut = box.dataset.cut === '1'; if (cut) delete box.dataset.cut; else box.dataset.cut = '1'; say(more, cut ? 'Show less' : 'Show all'); });
    return [box, more];
  };

  // The page beside the slot has another space now: it measures itself again on a resize, as for a window.
  const resized = () => { try { win.dispatchEvent?.(new Event('resize')); } catch { /* no window */ } };
  // Folded: a thin strip that asks the server nothing. The page's slot follows data-folded on the root.
  function fold(yes) { folded = yes; try { win.localStorage?.setItem(FOLD_KEY, yes ? '1' : '0'); } catch { /* works, not kept */ } if (yes) current?.leave(); current?.enter(); resized(); }

  let passAt = 0; let passTimer = null;
  function setPass(v) { pass = v; passAt = Date.now(); current?.passcode(); watchPass(); }
  function watchPass() {
    if (passTimer != null) win.clearTimeout(passTimer); passTimer = null; if (!pass) return; const left = PASS_MS - (Date.now() - passAt);
    if (left <= 0) { setPass(''); current?.redraw(); } else passTimer = later(watchPass, left);
  }

  function turnOff() { on = elsewhere = false; const p = current; current = null; p?.leave(); panels.clear(); if (p) { p.root.remove(); p.slot?.remove(); resized(); } }

  function createPanel(row) {
    const base = `row=${encodeURIComponent(row.id)}`; const mine = person;
    const panel = { slot: null, leave, enter, setRow, root: tid(el('section', 'cht'), 'chat-panel'), hasDraft: () => [text.value, ...drafts.values()].some((t) => String(t ?? '').trim()) };
    const root = panel.root; root.setAttribute('aria-label', 'Chat'); root.setAttribute('tabindex', '-1');
    let live = false; let timer = null; let loading = null; let run = 0; // run: a pick or another session makes older answers void
    let info = null; let infoAt = 0; let ref = null; let ended = false; let seen = null; // seen: the last rows answer, without its rows
    let before = null; let after = null; let hasMore = false; let failed = false; let firstError = false;
    let rows = []; const nodes = new Map(); const data = new Map(); let turns = [];
    let tab = 'chat'; let follow = true; let keptTop = 0; let menuOpen = false;
    let sending = false; let stopping = false; let picking = false; let nonce = null; let nonceText = null;
    const drafts = new Map(); let offer = null; // drafts: session -> its unsent words; offer: the session the branch points to now, when the reader is held at another
    const sent = new Map(); const gone = new Set(); // prompts sent from this page (id -> text, state); closed notices
    let hist = null; let histRun = 0; let histTimer = null; const openItems = new Set();

    // Header
    const head = el('header', 'chthead'); const line1 = el('div', 'chtline'); const title = tid(el('h2', 'chttitle'), 'chat-title'); const state = tid(el('span', 'chtstate'), 'chat-state');
    const hide = button('chtmore', 'Hide', 'chat-hide'); hide.setAttribute('aria-label', 'Hide chat'); line1.append(title, state, hide);
    const strip = button('chtstrip', 'Chat with the session', 'chat-show'); strip.title = "Chat of this branch's session"; // all that is left when folded: chat.css hides the rest
    const line2 = el('div', 'chtline chtsub'); const picker = button('chtpick', null, 'chat-picker'); const pickName = el('span', 'chtname'); picker.append(pickName, icon('down'));
    picker.setAttribute('aria-haspopup', 'menu'); picker.setAttribute('aria-expanded', 'false'); const scope = el('span', 'chtscope', 'Whole chat of this session, not only this branch'); 
    const menu = tid(el('div', 'chtmenu'), 'chat-menu'); menu.hidden = true; line2.append(picker, scope, menu);
    const tabs = tid(el('div', 'chttabs'), 'chat-tabs'); tabs.setAttribute('role', 'tablist'); tabs.hidden = true;
    const tabChat = button('chttab', 'Chat', 'chat-tab-chat'); const tabHist = button('chttab', null, 'chat-tab-history'); const histN = el('span', 'chtn'); tabHist.append(el('span', '', 'Sent from the desk'), histN);
    for (const b of [tabChat, tabHist]) b.setAttribute('role', 'tab'); tabs.append(tabChat, tabHist);
    head.append(line1, line2, tabs);

    // The chat
    const stage = el('div', 'chtstage'); const scroller = tid(el('div', 'chtlist'), 'chat-list'); scroller.setAttribute('role', 'log'); scroller.setAttribute('aria-label', 'Messages'); scroller.setAttribute('tabindex', '0');
    const earlier = button('chtearlier', 'Earlier messages', 'chat-earlier'); earlier.hidden = true;
    const list = el('div', 'chtturns'); const tail = el('div', 'chttail'); const working = tid(el('div', 'chtworking'), 'chat-working'); working.append(el('i', 'chtpulse'), el('span', '', 'Working')); working.hidden = true;
    scroller.append(earlier, list, tail, working);
    const blankBox = tid(el('div', 'chtblank'), 'chat-blank'); const retry = button('', 'Retry', 'chat-retry');
    const jump = button('chtjump', null, 'chat-jump'); const jumpWord = el('span', '', 'New messages'); jump.append(icon('toEnd'), jumpWord); jump.hidden = true;
    stage.append(scroller, blankBox, jump);

    // Sent from the desk
    const past = tid(el('div', 'chtpast'), 'chat-history'); past.hidden = true; const find = tid(el('input', 'chtfind'), 'chat-search'); find.setAttribute('type', 'search'); find.setAttribute('placeholder', 'Search prompts and answers'); find.setAttribute('aria-label', 'Search prompts and answers'); find.setAttribute('maxlength', '80');
    const pastList = el('div', 'chtitems'); past.append(find, pastList);

    // The foot: the prompt box is always there; a line inside it says why it waits
    const foot = el('footer', 'chtfoot'); const alert = tid(el('div', 'chterr'), 'chat-error'); alert.setAttribute('role', 'alert'); alert.hidden = true;
    const box = tid(el('form', 'chtbox'), 'chat-composer'); const notice = tid(el('div', 'chtnotice'), 'chat-notice'); const noticeIcon = el('span', 'chtnoticei'); const noticeWord = el('span', 'chtnoticew');
    const turnOnPass = tid(el('input', 'chtpass'), 'chat-switch-pass'); const turnOn = button('', 'Switch on', 'chat-switch'); const other = button('', 'Pick a session', 'chat-open-picker'); notice.append(noticeIcon, noticeWord, turnOnPass, turnOn, other); notice.hidden = true;
    const text = tid(el('textarea', 'chttext'), 'chat-text'); text.setAttribute('rows', '1'); text.setAttribute('aria-label', 'Prompt'); text.value = '';
    const tools = el('div', 'chttools'); const passBox = tid(el('input', 'chtpass'), 'chat-pass'); const count = tid(el('span', 'chtcount'), 'chat-count');
    const stop = button('chtround chtstop', null, 'chat-stop'); stop.append(icon('stop')); stop.setAttribute('aria-label', 'Stop'); stop.title = 'Stop'; stop.hidden = true;
    const send = button('chtround chtsend', null, 'chat-send'); send.append(icon('up')); send.setAttribute('aria-label', 'Send'); send.title = 'Send (Enter)';
    for (const p of [passBox, turnOnPass]) { p.value = pass; p.setAttribute('type', 'password'); p.setAttribute('autocomplete', 'new-password'); p.setAttribute('placeholder', 'Passcode'); p.setAttribute('aria-label', 'Passcode'); p.addEventListener('input', () => { setPass(String(p.value ?? '')); drawBox(); }); }
    tools.append(passBox, el('span', 'chtgap'), count, stop, send); box.append(notice, text, tools);
    const under = el('div', 'chtunder'); const proof = el('span', ''); const offBtn = button('chtmore', 'Switch sending off', 'chat-switch-off'); under.append(proof, el('span', 'chtgap'), offBtn); under.hidden = true;
    const offerLine = tid(el('div', 'chtoffer'), 'chat-offer'); const offerWord = el('span', ''); const offerOpen = button('', null, 'chat-offer-open'); offerLine.append(offerWord, offerOpen); offerLine.hidden = true; offerOpen.addEventListener('click', () => { setInfo(info, true); restore(); reload(); text.focus?.({ preventScroll: true }); });
    foot.append(alert, offerLine, box, under);
    root.append(strip, head, stage, past, foot);
    hide.addEventListener('click', () => { fold(true); strip.focus?.({ preventScroll: true }); });
    strip.addEventListener('click', () => { fold(false); hide.focus?.({ preventScroll: true }); });

    // The branch's own sessions (running first), then the rest; a picked one may come in both lists.
    const everyone = (from = info) => [...new Map([...(from?.others ?? []), ...(from?.sessions ?? [])].map((s) => [s.ref, s])).values()];
    const session = () => { const s = everyone().find((x) => x.ref === ref); return s ? { ...s, ...(seen?.session ?? {}) } : seen?.session ?? null; };
    const stateNow = () => (ended ? 'ended' : session()?.state ?? null);
    const owner = () => info?.viewer?.owner === true;
    const needsPass = () => info?.viewer?.passcode === true;
    const mayType = () => Boolean(ref) && !ended && info?.send === 'on' && info?.proof?.ok === true;
    const error = (word, tone) => { if (tone) alert.dataset.tone = tone; else delete alert.dataset.tone; say(alert, word ?? ''); show(alert, Boolean(word)); };
    const withPass = (body) => { if (!needsPass()) return body; setPass(pass); return { ...body, passcode: pass }; }; // a use starts the 15 minutes again

    // Drawing
    // Delta 2026-12-24 (T-0240): a title that is the branch name is marked for the branch card. The row's own text wins over the
    // rule of the lists; markAbout is asked for late, so the chat works without the card's module.
    function markTitle() {
      if (!row.branch || title.textContent !== row.branch) { delete title.dataset.branch; title.removeAttribute('tabindex'); return; }
      title.dataset.branch = row.branch; title.setAttribute('tabindex', '0'); globalThis.DeskBoard?.markAbout?.(title, row.about ?? null); // null: a row that lost its text shows the one of the board
    }
    function drawHead() {
      const s = session(); const word = STATE[stateNow()] ?? '';
      say(title, seen?.session?.title || s?.name || row.branch || 'Chat'); title.title = title.textContent; markTitle();
      show(state, Boolean(word)); if (word) { state.dataset.state = stateNow(); if (state.textContent !== word) state.replaceChildren(el('i', 'chtlamp'), el('span', '', word)); }
      const many = everyone().length > 1; show(line2, Boolean(ref)); say(pickName, s?.name ?? ''); say(scope, s?.tied === false ? 'Not a session of this branch' : 'Whole chat of this session, not only this branch'); picker.disabled = !many || picking; picker.dataset.many = many ? '1' : '0';
      const some = Boolean(hist?.total); const withTabs = info?.send === 'on' && info?.proof?.ok === true || some; show(tabs, withTabs); if (!withTabs && tab !== 'chat') tab = 'chat';
      show(tabHist, withTabs); say(histN, some ? String(hist.total) : ''); show(histN, some);
      tabChat.setAttribute('aria-selected', String(tab === 'chat')); tabHist.setAttribute('aria-selected', String(tab === 'history'));
      tabChat.setAttribute('tabindex', tab === 'chat' ? '0' : '-1'); tabHist.setAttribute('tabindex', tab === 'chat' ? '-1' : '0');
      show(past, tab === 'history'); show(stage, tab === 'chat');
    }
    const sessionButton = (s) => {
      const b = button('chtsession'); b.dataset.pick = s.ref; b.dataset.find = `${s.name} ${s.ticket ?? ''}`.toLowerCase(); b.setAttribute('role', 'menuitemradio'); b.setAttribute('aria-checked', String(s.ref === ref));
      const lamp = el('span', 'chtstate'); lamp.dataset.state = s.state; lamp.append(el('i', 'chtlamp'), el('span', '', STATE[s.state] ?? String(s.state)));
      const more = el('span', 'chtwhen', [s.ticket, stamp(s.at)].filter(Boolean).join(', ')); const top = el('span', 'chtline'); top.append(el('span', 'chtname', s.name || 'No name'), lamp); const low = el('span', 'chtline'); low.append(more);
      if (s.picked) { const p = el('span', 'chtchip'); p.dataset.send = 'picked'; p.append(icon('check'), el('span', '', 'Picked')); low.append(el('span', 'chtgap'), p); }
      b.append(top, low); b.disabled = picking; b.addEventListener('click', () => pick(s.ref)); return b;
    };
    // One picker for the menu and for a branch without a chat. -> { nodes, first }: first = where the focus goes.
    function pickerParts() {
      const all = everyone(); const groups = [['Works on this branch', all.filter((s) => s.tied !== false && s.state !== 'ended')], ['Not running', all.filter((s) => s.tied !== false && s.state === 'ended')], ['Other sessions', all.filter((s) => s.tied === false)]].filter(([, l]) => l.length);
      const box2 = el('div', 'chtgroups'); box2.setAttribute('role', 'menu'); box2.setAttribute('aria-label', 'Sessions'); const made = groups.map(([word, l]) => ({ head: el('div', 'chtgroup', word), items: l.map(sessionButton) }));
      const none = el('p', 'chtnone', 'No match'); none.hidden = true; for (const g of made) box2.append(g.head, ...g.items); box2.append(none);
      const items = made.flatMap((g) => g.items); const seenNow = () => items.filter((b) => !b.hidden); let q = null;
      if (items.length >= SEARCH_FROM) {
        q = tid(el('input', 'chtfind'), 'chat-pick-search'); q.setAttribute('type', 'search'); q.setAttribute('placeholder', 'Search name or ticket'); q.setAttribute('aria-label', 'Search name or ticket');
        q.addEventListener('input', () => { const w = String(q.value ?? '').trim().toLowerCase(); for (const g of made) { for (const b of g.items) b.hidden = !b.dataset.find.includes(w); g.head.hidden = g.items.every((b) => b.hidden); } none.hidden = seenNow().length > 0; });
        q.addEventListener('keydown', (e) => { const l = seenNow(); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); l.at(e.key === 'ArrowDown' ? 0 : -1)?.focus(); } else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); l[0]?.click(); } });
      }
      box2.addEventListener('keydown', (e) => {
        const l = seenNow(); const i = l.indexOf(document.activeElement); const go = { ArrowDown: i + 1, ArrowUp: i - 1 + l.length, Home: 0, End: l.length - 1 }[e.key];
        if (go !== undefined && l.length) { e.preventDefault(); l[go % l.length].focus(); } else if (q && e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) q.focus(); // the letter then lands in the search box
      });
      return { nodes: q ? [q, box2] : [box2], first: q ?? items.find((b) => b.dataset.pick === ref) ?? items[0] };
    }
    let blankKey = null;
    function drawBlank() {
      let key = null; const none = info?.mode !== 'pick';
      if (info && !ref) key = `pick:${picking}:${none}:${JSON.stringify(everyone())}`; else if (firstError) key = 'error'; else if (!seen) key = 'loading'; else if (!rows.length && !tail.children.length && !hasMore) key = 'empty';
      show(blankBox, Boolean(key)); show(scroller, !key); if (key === blankKey) return;
      if (key?.startsWith('pick:false') && blankKey?.startsWith('pick:false') && blankBox.contains(document.activeElement)) return; // not under the reader's hands: drawn again when the focus is out
      blankKey = key; if (!key) return;
      if (info && !ref) {
        const any = everyone().length > 0; blankBox.dataset.kind = any ? 'pick' : 'none'; const line = el('p', 'chtlead', none ? 'No session has worked on this branch yet' : 'Pick a session');
        blankBox.replaceChildren(...(any ? [line, ...pickerParts().nodes] : [icon('off'), line])); return;
      }
      blankBox.dataset.kind = key;
      if (key === 'loading') { const bars = el('div', 'chtbars'); bars.setAttribute('aria-hidden', 'true'); bars.append(...[1, 2, 3, 4].map(() => el('i'))); blankBox.replaceChildren(bars, el('p', '', 'Reading the chat')); return; }
      if (key === 'error') { blankBox.replaceChildren(icon('alert'), el('p', '', READ_ERROR), retry); return; }
      blankBox.replaceChildren(icon('clock'), el('p', '', 'No messages yet'));
    }
    function drawBox() {
      const st = stateNow(); const can = mayType(); let word = ''; const to = offer && everyone().find((s) => s.ref === offer); show(offerLine, Boolean(to)); if (to) { say(offerWord, `This branch now points to ${to.name}`); say(offerOpen, `Open ${to.name}`); }
      if (ended) word = 'Not running, read only'; else if (info && info.send !== 'on') word = owner() && info.proof?.ok !== true ? 'Sending is off. It is not proven on this machine yet' : 'Sending is off'; else if (info && info.proof?.ok !== true) word = 'Sending is not proven on this machine yet'; else if (st === 'waiting') word = WAITING;
      show(notice, Boolean(word)); notice.dataset.kind = st === 'waiting' && word === WAITING ? 'ask' : 'off';
      if (noticeWord.textContent !== word) { say(noticeWord, word); noticeIcon.replaceChildren(icon(word === WAITING ? 'alert' : ended ? 'off' : 'lock')); }
      const canTurnOn = !ended && owner() && info?.send !== 'on' && info?.proof?.ok === true; show(turnOn, canTurnOn); show(other, ended && everyone().length > 1); show(turnOnPass, canTurnOn && needsPass());
      box.dataset.off = can ? '0' : '1'; const n = letters(text.value); const max = Number(info?.viewer?.maxChars) || 2000; const over = n > max;
      text.disabled = !ref || ended || st === 'waiting'; text.setAttribute('placeholder', info && !ref ? 'Pick a session first' : st === 'busy' && can ? 'Queue another message' : `Prompt ${session()?.name || 'this session'}`);
      const has = Boolean(String(text.value ?? '').trim()); const canStop = can && owner() && st === 'busy';
      show(count, n >= max * 0.8); say(count, `${n} / ${max}`); count.dataset.over = over ? '1' : '0';
      send.disabled = sending || !has || over || st === 'waiting' || !can; show(send, has || !(canStop || stopping)); show(stop, canStop || (can && stopping)); stop.disabled = stopping; if (stopping) stop.dataset.busy = '1'; else delete stop.dataset.busy; stop.title = stopping ? 'Stopping' : 'Stop'; stop.setAttribute('aria-label', stop.title);
      show(passBox, needsPass() && can); show(under, can && owner()); say(proof, info?.proof?.claude ? `Paste proven on ${info.proof.claude}` : '');
      growBox();
    }
    function growBox() { if (text.style && 'height' in text.style && live) { text.style.height = 'auto'; text.style.height = `${Math.min(text.scrollHeight, 200)}px`; } }
    const rowNode = (r) => {
      const n = el('div', 'chtrow'); n.dataset.kind = r.kind; n.dataset.rowId = r.id; const when = stamp(r.at); if (when) n.title = when;
      if (r.kind === 'user') {
        const b = el('div', 'chtuser'); b.append(...longText(r.text)); if (r.cut) b.append(el('div', 'chtwhy', 'Cut here'));
        if (r.from) { const f = el('div', 'chtfrom'); f.append(el('span', '', `From the desk, ${r.from.who}`), ...sendChip('confirmed')); b.append(f); const d = data.get(r.id); if (d) { d.chip = f; d.answered = false; } }
        n.append(b);
      } else if (r.kind === 'text') { n.append(markdown(r.md)); if (r.cut) n.append(el('div', 'chtwhy', 'Cut here, the full answer is in the terminal')); }
      else if (r.kind === 'think') n.append(el('div', 'chtthink', Number(r.seconds) > 0 ? `Thought for ${r.seconds} s` : 'Thought'));
      else if (r.kind === 'tool') {
        n.dataset.state = r.ok === false ? 'bad' : r.ok === true ? 'good' : 'run'; const line = r.cmd ? button('chttool') : el('div', 'chttool');
        const sum = el('span', 'chtsum'); sum.append(el('span', 'chtname', r.name)); if (r.summary) sum.append(el('span', '', ` ${r.summary}`)); line.append(sum, el('span', 'chtsize', r.ok === false ? 'Failed' : r.ok === true ? bytes(r.size) : 'Running')); n.append(line);
        if (r.cmd) {
          line.append(icon('down')); const pre = el('pre', 'chtcmd', r.cmd); pre.setAttribute('tabindex', '0'); const wrap = el('div', 'chtcode'); wrap.append(copyButton(r.cmd), pre);
          const set = (yes) => { wrap.hidden = !yes; line.setAttribute('aria-expanded', String(yes)); }; set(data.get(r.id)?.open === true);
          line.addEventListener('click', () => { const yes = wrap.hidden; set(yes); const d = data.get(r.id); if (d) d.open = yes; }); n.append(wrap);
        }
      } else n.append(el('div', 'chtnote', r.word ?? ''));
      return n;
    };
    const place = (r, first = false) => { // one block per prompt, so the prompt can stay on top while its answer scrolls
      let t = turns.at(-1); if (!t || r.kind === 'user') { t = el('div', 'chtturn'); turns.push(t); if (!first) list.append(t); } t.append(nodes.get(r.id));
    };
    const keep = (r) => {
      const old = nodes.get(r.id); const json = JSON.stringify(r); const was = data.get(r.id); if (old && was.json === json) return true;
      data.set(r.id, { json, open: was?.open, from: r.from?.id }); const n = rowNode(r); nodes.set(r.id, n); if (!old) return false;
      if (old.parentNode) { old.parentNode.insertBefore(n, old); old.remove(); } return true;
    };
    const regroup = () => { turns = []; for (const r of rows) place(r, true); list.replaceChildren(...turns); };
    function putRows(add, how) {
      if (how === 'all') {
        const ids = new Set(add.map((r) => r.id)); for (const id of [...nodes.keys()]) if (!ids.has(id)) { nodes.delete(id); data.delete(id); }
        for (const r of add) keep(r); rows = add.map(({ id, kind }) => ({ id, kind })); regroup(); return add.length;
      }
      const fresh = []; for (const r of add) if (!keep(r)) fresh.push({ id: r.id, kind: r.kind });
      if (how === 'before') { rows = [...fresh, ...rows]; regroup(); } else for (const r of fresh) { rows.push(r); place(r); }
      return fresh.length;
    }
    let tailKey = null;
    function drawTail() {
      const listed = new Map((seen?.sends ?? []).map((s) => [s.id, s])); for (const [id, s] of sent) { if (listed.has(id)) s.state = listed.get(id).state; else if (s.ref === ref) listed.set(id, s); }
      const shownIds = new Set([...data.values()].map((d) => d.from).filter(Boolean));
      const recent = (s) => LIVE.has(s.state) || sent.has(s.id) || Date.now() - Date.parse(s.at) < 3600000;
      const open = [...listed.values()].filter((s) => !shownIds.has(s.id) && !gone.has(s.id) && s.state !== 'confirmed' && s.state !== 'cancelled' && recent(s)).sort((a, b) => String(a.at).localeCompare(String(b.at)) || String(a.id).localeCompare(String(b.id)));
      const key = JSON.stringify(open.map((s) => [s.id, s.state, s.why])); if (key === tailKey) return false; const grew = open.length > tail.children.length; tailKey = key;
      tail.replaceChildren(...open.map((s) => {
        const b = el('div', 'chtuser chtpending'); b.dataset.send = s.state; b.dataset.prompt = s.id; const words = sent.get(s.id)?.text; if (words) b.append(...longText(words));
        const f = el('div', 'chtfrom'); f.append(el('span', '', words ? s.id : `${s.id} from ${s.who}`), ...sendChip(s.state, s.why), el('span', 'chtgap'));
        if (s.state === 'queued' && (owner() || sent.has(s.id) || (info?.viewer?.who && info.viewer.who === s.who))) { const c = button('chtmore', 'Cancel', 'chat-cancel'); c.addEventListener('click', () => cancelSend(s.id, c)); f.append(c); }
        if (!LIVE.has(s.state)) { const c = button('chtclose', null, 'chat-dismiss'); c.append(icon('x')); c.setAttribute('aria-label', `Hide ${s.id}`); c.addEventListener('click', () => { gone.add(s.id); drawTail(); }); f.append(c); }
        b.append(f); return b;
      }));
      return grew;
    }
    // A desk prompt is answered when text follows it and the session went on to another prompt or works no more.
    function drawAnswered() {
      let has = false; let done = stateNow() !== 'busy';
      for (let i = rows.length - 1; i >= 0; i--) {
        if (rows[i].kind === 'text') has = true; if (rows[i].kind !== 'user') continue;
        const d = data.get(rows[i].id); const yes = has && done; if (d?.chip && d.answered !== yes) { d.answered = yes; d.chip.querySelector('.chtchip').remove(); d.chip.append(...sendChip(yes ? 'answered' : 'confirmed')); }
        has = false; done = true;
      }
    }
    const drawWorking = () => { show(working, stateNow() === 'busy'); };
    function draw() { drawHead(); drawBlank(); drawWorking(); drawAnswered(); drawBox(); show(earlier, hasMore && rows.length > 0); }

    // Following: new rows pull the view down only when the reader is at the end
    const atEnd = () => !(scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight > 40);
    const listSize = () => `${scroller.offsetWidth}x${scroller.offsetHeight}`; let sizeWas = listSize(); // T-0218: another size of the slot is no scroll up
    const toEnd = () => { follow = true; show(jump, false); scroller.scrollTop = scroller.scrollHeight ?? 0; };
    scroller.addEventListener('scroll', () => { if (!live) return; follow = atEnd() || (follow && listSize() !== sizeWas && scroller.scrollTop >= keptTop); keptTop = scroller.scrollTop; sizeWas = listSize(); if (follow) show(jump, false); if (hasMore && !olderFailed && scroller.scrollTop < 120) loadOlder(); });
    jump.addEventListener('click', () => { toEnd(); scroller.focus?.({ preventScroll: true }); });

    // Reading
    const clearRows = () => { run++; error(''); rows = []; nodes.clear(); data.clear(); turns = []; list.replaceChildren(); tail.replaceChildren(); tailKey = null; seen = null; before = after = null; hasMore = false; olderFailed = false; follow = true; firstError = failed = false; show(jump, false); };
    // The reader is at this session: words in the box, the focus in it, or a prompt of this page that still waits.
    const held = () => sending || Boolean(String(text.value ?? '').trim()) || box.contains(document.activeElement) || [...sent.values()].some((s) => s.ref === ref && LIVE.has(s.state));
    // byReader: he asked for it. Else a held session never changes by itself; the new one is offered in a line.
    function setInfo(next, byReader = false) {
      info = next; infoAt = Date.now(); const all = next.sessions ?? []; let want = null; let over = next.mode === 'ended';
      if (next.mode === 'one' || next.mode === 'ended') want = (all.find((s) => s.picked) ?? all[0])?.ref ?? null;
      offer = null;
      if (ref && want !== ref && !byReader && (held() || (want === null && rows.length))) { offer = want; want = ref; over = !everyone(next).some((s) => s.ref === ref && s.state !== 'ended'); } // the chat on screen stays, also when its session ended
      if (want !== ref) { if (ref) drafts.set(ref, String(text.value ?? '')); clearRows(); ref = want; text.value = drafts.get(ref) ?? ''; }
      ended = Boolean(want) && over; if (live) draw(); // the header and the box name the new session before its rows are read
    }
    async function read() {
      const mineRun = run; const stale = () => run !== mineRun || mine !== person || current !== panel;
      if (!info || Date.now() - infoAt >= INFO_MS || (!ref && Date.now() - infoAt >= 5000)) { const next = await api('GET', `/api/chat/sessions?${base}`); if (stale()) return; if (next.on === false) return turnOff(); setInfo(next); }
      if (!ref || (ended && seen)) return;
      const now = run; const whole = !after || (follow && rows.length > KEEP_ROWS);
      const out = await api('GET', `/api/chat/rows?${base}&session=${encodeURIComponent(ref)}${whole ? '' : `&after=${encodeURIComponent(after)}`}`);
      if (run !== now || mine !== person || current !== panel) return;
      const all = whole || out.reset === true; const pinned = follow; const { rows: add = [], ...rest } = out; const first = !seen; const oldTitle = seen?.session?.title; seen = rest; if (seen.session && !seen.session.title) seen.session.title = oldTitle; after = out.after ?? after;
      if (all) { before = out.before ?? null; hasMore = out.more === true; }
      const fresh = putRows(add, all ? 'all' : 'after'); const grew = drawTail(); firstError = false; draw();
      if (pinned || first) toEnd(); else if (fresh || grew) show(jump, true);
      if (first) readHistory(true);
    }
    function load() {
      loading ??= read().then(() => { failed = false; if (alert.dataset.read) { delete alert.dataset.read; error(''); } }, (e) => {
        if (mine !== person || current !== panel) return; if (e?.code === 'chat_off') { turnOff(); return; }
        if (e?.code === 'not_found') infoAt = 0; // the session is gone or hidden: ask for the list on the next turn
        if (!seen && !(info && !ref)) firstError = true; else if (failed) { alert.dataset.read = '1'; error(e?.code === 'rate_limited' ? ERRORS.rate_limited : READ_ERROR); }
        failed = true;
      }).finally(() => { loading = null; if (live) draw(); });
      return loading;
    }
    function arm() {
      if (timer != null) win.clearTimeout(timer); timer = null; if (!live) return;
      timer = later(async () => { timer = null; if (!live) return; if (panel.slot?.isConnected === false) { leave(); return; } if (visible()) await load(); if (timer == null) arm(); }, (Number(info?.pollMs) || 1500) * (failed ? 4 : 1));
    }
    const reload = async () => { infoAt = 0; if (loading) await loading; await load(); };
    let older = false; let olderFailed = false; // after a refusal only the button asks again, not the scroll
    async function loadOlder() {
      if (older || !before || !ref) return; older = true; earlier.disabled = true; const now = run;
      try {
        const out = await api('GET', `/api/chat/rows?${base}&session=${encodeURIComponent(ref)}&before=${encodeURIComponent(before)}`); if (run !== now || mine !== person) return;
        const height = scroller.scrollHeight; const top = scroller.scrollTop; before = out.before ?? null; hasMore = out.more === true && Boolean(before); putRows(out.rows ?? [], 'before'); drawAnswered(); show(earlier, hasMore); if (olderFailed) error(''); olderFailed = false; scroller.scrollTop = top + (scroller.scrollHeight - height);
      } catch (e) { if (run === now && mine === person) { if (e?.code === 'chat_off') turnOff(); else { olderFailed = true; error(e?.code === 'rate_limited' ? ERRORS.rate_limited : READ_ERROR); } } } finally { older = false; earlier.disabled = false; }
    }
    earlier.addEventListener('click', loadOlder);
    retry.addEventListener('click', () => { firstError = false; draw(); reload(); });

    // Session picker
    const closeMenu = (back) => { if (!menuOpen) return false; menuOpen = false; show(menu, false); picker.setAttribute('aria-expanded', 'false'); if (back) picker.focus?.({ preventScroll: true }); return true; };
    panel.closeMenu = closeMenu; panel.menuHas = (n) => menu.contains(n) || picker.contains(n);
    function openMenu() {
      if (closeMenu(true)) return; menuOpen = true; const parts = pickerParts(); menu.replaceChildren(...parts.nodes); show(menu, true); picker.setAttribute('aria-expanded', 'true'); parts.first?.focus?.();
    }
    picker.addEventListener('click', openMenu); other.addEventListener('click', openMenu);
    menu.addEventListener('keydown', (e) => { if (e.key === 'Tab') closeMenu(false); });
    async function pick(want) {
      closeMenu(true); if (want === ref && everyone().find((s) => s.ref === want)?.picked) return; picking = true; draw();
      try { const next = await api('POST', '/api/chat/pick', { row: row.id, session: want }); if (mine !== person) return; run++; setInfo(next, true); error(''); } catch (e) { error(ERRORS[e?.code] ?? 'Not picked'); }
      picking = false; draw(); if (loading) await loading; await load();
    }

    // Sending
    const askPass = (field) => { if (!needsPass() || pass) return false; error('Type the passcode'); field.focus?.(); return true; };
    function refused(e, word) {
      if (e?.code === 'chat_off') { turnOff(); return; }
      if (e?.code === 'bad_passcode') { setPass(''); (turnOnPass.hidden ? passBox : turnOnPass).focus?.(); }
      error(ERRORS[e?.code] ?? word); if (['send_off', 'not_proven', 'not_running', 'not_busy'].includes(e?.code)) reload();
    }
    async function submit() {
      drawBox(); if (!turnOnPass.hidden && !sending) { turnOnPass.focus?.(); return; } // the box is off: the way on is the passcode
      if (send.disabled || askPass(passBox)) return;
      const body = String(text.value); const to = ref; if (nonceText !== `${to} ${body}`) { nonce = newNonce(); nonceText = `${to} ${body}`; } // one nonce per draft: a retry of the same words is the same prompt
      sending = true; error(''); drawBox();
      try {
        const out = await api('POST', '/api/chat/send', withPass({ row: row.id, session: to, text: body, nonce })); if (mine !== person) return;
        sent.set(out.id, { who: 'you', ...out, text: body, ref: to }); nonce = nonceText = null; if (drafts.get(to) === body) drafts.delete(to); if (ref === to && String(text.value) === body) text.value = '';
        drawTail(); draw(); toEnd(); hist = hist && { ...hist, old: true }; if (!hist?.total) readHistory(true);
      } catch (e) { if (mine === person) refused(e, 'Not sent'); }
      sending = false; if (on) drawBox();
    }
    async function cancelSend(id, b) {
      b.disabled = true;
      try { await api('POST', '/api/chat/cancel', { id }); if (sent.has(id)) sent.get(id).state = 'cancelled'; if (seen) seen.sends = (seen.sends ?? []).map((s) => (s.id === id ? { ...s, state: 'cancelled' } : s)); error(''); drawTail(); draw(); } catch (e) { b.disabled = false; refused(e, 'Not cancelled'); }
    }
    box.addEventListener('submit', (e) => { e.preventDefault?.(); submit(); });
    send.addEventListener('click', submit);
    text.addEventListener('input', drawBox);
    text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault?.(); submit(); } });
    passBox.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault?.(); submit(); } });
    turnOnPass.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault?.(); setSwitch('on'); } });
    stop.addEventListener('click', async () => {
      if (stopping || askPass(passBox)) return; stopping = true; error(''); drawBox(); const now = run;
      try { const out = await api('POST', '/api/chat/stop', withPass({ row: row.id, session: ref })); if (out.box === true && run === now && mine === person) error(BACK_IN_BOX, 'plain'); } catch (e) { refused(e, 'Not stopped'); }
      stopping = false; if (on) drawBox();
    });
    async function setSwitch(to) {
      if (to === 'on' && askPass(turnOnPass)) return; turnOn.disabled = offBtn.disabled = true;
      try { await api('POST', '/api/chat/switch', to === 'on' ? withPass({ send: to }) : { send: to }); error(''); await reload(); } catch (e) { refused(e, 'Not switched'); }
      turnOn.disabled = offBtn.disabled = false;
    }
    turnOn.addEventListener('click', () => setSwitch('on')); offBtn.addEventListener('click', () => setSwitch('off'));

    // Sent from the desk: each prompt and its answer
    const query = () => { const q = String(find.value ?? '').trim(); return letters(q) >= 2 ? q : ''; };
    async function readHistory(quiet = false, more = false) {
      const now = ++histRun; const q = quiet ? '' : query(); const last = more ? hist?.items?.at(-1)?.id : null;
      try {
        const out = await api('GET', `/api/chat/history?${base}${q ? `&q=${encodeURIComponent(q)}` : ''}${last ? `&before=${encodeURIComponent(last)}` : ''}`); if (now !== histRun || mine !== person) return;
        const total = q || more ? hist?.total ?? 0 : out.count ?? out.items.length; hist = { items: more ? [...hist.items, ...out.items] : out.items, more: out.more === true, q, total };
      } catch (e) { if (now !== histRun || mine !== person) return; if (e?.code === 'chat_off') { turnOff(); return; } if (!quiet) { hist = { items: [], total: 0, ...hist, failed: true }; } }
      if (live) { drawHead(); drawPast(); }
    }
    const pastItem = (it) => {
      const n = el('article', 'chtitem'); n.dataset.item = it.id; const b = button('chtitemhead'); const top = el('span', 'chtitemtop'); top.append(el('span', '', it.who), el('span', 'chtwhen', stamp(it.at)), el('span', 'chtto', it.session ? `to ${it.session}` : ''), el('span', 'chtgap'), ...sendChip(it.state === 'confirmed' && it.answer?.md && it.answer.done !== false ? 'answered' : it.state).slice(0, 1));
      b.append(top, el('span', 'chtitemtext', it.prompt || 'The text is no longer kept')); n.append(b); const body = el('div', 'chtitembody');
      const fill = () => {
        const kids = [el('div', 'chtuser', it.prompt || 'The text is no longer kept')]; if (it.state === 'stopped' || it.state === 'not_confirmed') kids.push(el('div', 'chtwhy', CLEAR_BOX));
        if (it.answer?.md) kids.push(markdown(it.answer.md)); else kids.push(el('div', 'chtwhy', LIVE.has(it.state) || (it.answer && !it.answer.done) ? 'No answer yet' : 'No answer kept'));
        const facts = [it.answer?.tools > 0 ? `${it.answer.tools} tools used` : '', it.answer?.md && it.answer.done === false ? 'Still answering' : '', it.answer?.cut ? 'Cut here' : ''].filter(Boolean); if (facts.length) kids.push(el('div', 'chtwhy', facts.join(', '))); body.replaceChildren(...kids);
      };
      const set = (yes) => { body.hidden = !yes; b.setAttribute('aria-expanded', String(yes)); if (yes) { openItems.add(it.id); fill(); } else openItems.delete(it.id); }; set(openItems.has(it.id));
      b.addEventListener('click', () => set(body.hidden)); n.append(body); return n;
    };
    const log = el('section', 'chtlog'); const logBtn = button('chtlogbtn', null, 'chat-log'); logBtn.append(el('span', '', 'Log'), icon('down')); logBtn.setAttribute('aria-expanded', 'false'); const logList = el('div', 'chtloglist'); logList.hidden = true; log.append(logBtn, logList);
    logBtn.addEventListener('click', async () => {
      const yes = logList.hidden; logList.hidden = !yes; logBtn.setAttribute('aria-expanded', String(yes)); if (!yes) return; const words = (w) => logList.replaceChildren(el('p', 'chtnone', w)); words('Reading the log');
      try {
        const lines = ((await api('GET', '/api/chat/audit?limit=50')).lines ?? []).filter(inLog); if (mine !== person) return; if (!lines.length) { words('Nothing in the log'); return; }
        logList.replaceChildren(...lines.map((l) => { const n = el('div', 'chtlogline'); n.append(el('span', 'chtwhen', stamp(l.at)), el('span', 'chtname', l.who ?? 'Nobody'), el('span', 'chtlogword', logWords(l))); if (l.result === 'refused') n.dataset.bad = '1'; return n; }));
      } catch (e) { if (mine !== person) return; if (e?.code === 'chat_off') turnOff(); else words('The log could not be read'); }
    });
    function drawPast() {
      if (tab !== 'history') return; const kids = (hist?.items ?? []).map(pastItem);
      if (hist?.failed) kids.unshift(el('p', 'chtnone', 'The list could not be read')); else if (!kids.length) kids.push(el('p', 'chtnone', !hist ? 'Reading the list' : hist.q ? 'No match' : 'Nothing sent from the desk yet'));
      if (hist?.more) { const m = button('chtearlier', 'Show more'); m.addEventListener('click', () => { m.disabled = true; readHistory(false, true); }); kids.push(m); }
      if (owner()) kids.push(log);
      pastList.replaceChildren(...kids);
    }
    const setTab = (to) => { if (tab === to) return; if (tab === 'chat') keptTop = scroller.scrollTop; tab = to; drawHead(); if (to === 'history') { drawPast(); readHistory(); } else restore(); };
    tabChat.addEventListener('click', () => setTab('chat')); tabHist.addEventListener('click', () => setTab('history'));
    tabs.addEventListener('keydown', (e) => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault(); setTab(tab === 'chat' ? 'history' : 'chat'); (tab === 'chat' ? tabChat : tabHist).focus(); });
    find.addEventListener('input', () => { if (histTimer != null) win.clearTimeout(histTimer); histTimer = later(() => { histTimer = null; if (live) readHistory(); }, 300); });

    const restore = () => { if (follow) toEnd(); else scroller.scrollTop = keptTop; };
    function setRow(next) { row = next; if (live) draw(); }
    function enter() { if (folded) root.dataset.folded = '1'; else delete root.dataset.folded; if (live || folded) return; live = true; draw(); Promise.resolve().then(() => { if (live) { restore(); drawBox(); } }); load().finally(() => { if (live && timer == null) arm(); }); } // the slot joins the page after this call
    function leave() { live = false; if (timer != null) win.clearTimeout(timer); timer = null; closeMenu(false); }
    // Esc in a box only leaves the box; the draft stays and the next Esc is the page's.
    panel.leaveBox = (n) => { if (!root.contains(n) || !['TEXTAREA', 'INPUT'].includes(n.tagName)) return false; root.focus?.({ preventScroll: true }); return true; };
    panel.wake = () => { if (live && panel.slot?.isConnected !== false && visible()) { load(); } };
    panel.redraw = () => { if (live) drawBox(); };
    // T-0218: the slot has another size: the box fits its lines, and who read the last line still sees it.
    panel.sized = () => { if (!live) return; growBox(); if (follow && tab === 'chat') toEnd(); };
    panel.passcode = () => { passBox.value = turnOnPass.value = pass; };
    return panel;
  }

  let closed = null; const closedPanel = () => { if (!closed) { closed = tid(el('section', 'cht'), 'chat-panel'); closed.setAttribute('aria-label', 'Chat'); const b = el('div', 'chtblank'); b.append(el('p', '', 'The chat is not open at this address')); closed.append(b); } return closed; };

  document.addEventListener?.('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !e.isComposing && (current?.closeMenu(true) || current?.leaveBox(e.target))) e.preventDefault?.(); }, true);
  document.addEventListener?.('mousedown', (e) => { if (current && !current.menuHas(e.target)) current.closeMenu(false); }, true);
  document.addEventListener?.('visibilitychange', () => current?.wake());
  win.addEventListener?.('resize', () => current?.sized());

  return {
    // Is the chat on, asked at page load and for another person. A new person starts clean: no draft, no passcode, no text of the last one.
    async prime() {
      const now = ++person; setPass(''); const p = current; current = null; p?.leave(); p?.root.remove(); panels.clear();
      let c = null; try { c = (await board())?.chat; } catch { /* unknown is off */ }
      if (now !== person) return on;
      on = c?.on === true; elsewhere = !on && c?.why === 'address'; const shown = last && last.slot.isConnected !== false && (p || closed?.parentNode === last.slot);
      if (shown && (on || elsewhere)) this.side(last.row, last.slot); else if (shown) { closed?.remove(); last.slot.remove(); resized(); }
      return on;
    },
    // The slot of the open row (branches.js): called when a row opens, for another row and after every redraw, always with the same element.
    side(row, slot) {
      if (!row?.id || !slot || !(on || elsewhere)) return false;
      last = { row, slot }; if (elsewhere) { if (closedPanel().parentNode !== slot) slot.replaceChildren(closedPanel()); return true; }
      let p = panels.get(row.id); if (!p) { p = createPanel(row); panels.set(row.id, p); }
      panels.delete(row.id); panels.set(row.id, p); // newest last
      for (const [id, old] of panels) { if (panels.size <= KEEP_PANELS) break; if (old !== p && !old.hasDraft()) panels.delete(id); }
      if (current !== p) current?.leave(); current = p; p.slot = slot; p.setRow(row); p.passcode();
      if (p.root.parentNode !== slot) slot.replaceChildren(p.root);
      p.enter(); return true;
    },
  };
}
