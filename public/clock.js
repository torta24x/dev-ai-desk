// Delta 2026-12-29 (T-0328, owner: "the whole dashboard need to refresh at a specific rate"): the one clock of the page.
// A plain script (no build step): the page and the tests read DeskClock. One interval starts the regular reads. A beat = a read
// phase, then one draw pass. Core parts (Board, Activity) are drawn together from one round of the desk's agent list, or not at all;
// a side part draws when its own answer lands. Nothing is read while the tab is hidden. This file sends no request.
(function (root) {
  const RATE = 10000, REREADS = 2, REREAD_MS = 300, AGENTS_OLD_MS = 90000, WAIT_MAX = 60000;
  const SLOW = 'Slow answer', SILENT = 'The desk did not answer', TWO_ROUNDS = 'Read of two rounds';
  const rateOf = (v) => (Number.isInteger(v) && v >= 2000 && v <= 60000 ? v : RATE);
  const two = (n) => String(n).padStart(2, '0');
  const hms = (ms) => { const d = new Date(ms); return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`; };

  // Words a person typed and has not sent. A search or filter box outside a dialog, a panel or the chat does not count.
  const NO_TEXT = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image', 'hidden']);
  function typed(document, edits = () => false) {
    if (edits() === true) return true;
    const all = (sel) => [...(document.querySelectorAll?.(sel) ?? [])];
    const shut = (el) => document.defaultView?.getComputedStyle?.(el)?.visibility === 'hidden'; // a closed panel keeps its old fields, out of sight
    const seen = (el) => !el.disabled && !el.closest?.('[hidden]') && !shut(el) && el.getClientRects?.()?.length !== 0;
    const inWindow = (el) => { for (const w of [el.closest?.('.panel'), el.closest?.('.chat'), el.closest?.('dialog')]) if (w && !(w.tagName === 'DIALOG' && !w.open)) return true; return false; };
    return all('textarea').some((el) => seen(el) && String(el.value ?? '').trim() !== '')
      || all('input').some((el) => !NO_TEXT.has(el.type) && seen(el) && inWindow(el) && String(el.value ?? '').trim() !== '')
      || all('[contenteditable]').some((el) => el.getAttribute('contenteditable') !== 'false' && seen(el) && String(el.textContent ?? '').trim() !== '');
  }

  // Before a redraw of the board: which card or filter chip has the focus, and how far each column is scrolled. restore() puts it back.
  function keepPlace(board, document) {
    const had = document.activeElement, card = had?.closest?.('[data-key]'), chip = had?.closest?.('[data-chip]');
    const key = card && board.contains(card) ? card.dataset.key : null, chipOf = chip?.dataset.chip ?? null;
    const tops = new Map([...board.children].map((c) => [c.dataset?.status, c.scrollTop ?? 0]));
    return () => {
      for (const c of board.children) { const top = tops.get(c.dataset?.status); if (top) c.scrollTop = top; }
      if (key === null && chipOf === null) return;
      const find = (from, sel, k, v) => [...(from?.querySelectorAll?.(sel) ?? [])].find((n) => n.dataset[k] === v);
      const again = key !== null ? find(board, '[data-key]', 'key', key) : find(document.getElementById('filters'), '[data-chip]', 'chip', chipOf);
      if (again && again !== document.activeElement) again.focus({ preventScroll: true });
    };
  }

  // hold() -> true while the page must not be redrawn (a card is dragged). edits() -> true while an edit is open that typed() cannot see.
  // loginHref() -> the sign-in address with the way back in it.
  function create({ document, win, rateMs = RATE, now = () => Date.now(), setTimer = (f, ms) => setInterval(f, ms), clearTimer = (t) => clearInterval(t),
    later = (f, ms) => setTimeout(f, ms), cancelLater = (t) => clearTimeout(t), hold = () => false, edits = () => false, loginHref = () => '/login' }) {
    let rate = rateOf(rateMs), timer = null, started = false, running = null, more = false, phase = null, calling = null, dropped = false;
    let at = null, round = null, failed = null, out = false, left = false, n = 0, patience = null, ripe = null;
    const parts = new Set(), timed = new Set(), hears = new Set();
    const hidden = () => document.visibilityState === 'hidden';
    // How long a beat waits for its reads: 0.9 of the rate. After a give-up the next one waits twice as long, up to a minute, so a slow desk is
    // drawn too, late and said so. A good beat that was quick sets it back; one that needed the longer time keeps it.
    const quick = () => 0.9 * rate, wait = () => Math.max(patience ?? 0, quick());
    const state = () => ({ at, round, rateMs: rate, failed, late: failed !== null || (at !== null && now() - at > 2.5 * rate), signedOut: out, n });
    const tell = () => { const s = state(); for (const fn of [...hears]) try { fn(s); } catch (e) { console.error(e); } };

    // ---- who is read ----
    // Never twice at once: a part still busy at the next beat is not asked again; a core part's old read is then waited for.
    function call(part) {
      if (part.busy) return part.busy;
      calling = part;
      let got; try { got = part.fn(); } catch (e) { got = Promise.reject(e); } finally { calling = null; }
      const done = Promise.resolve(got).then((v) => v !== false, (e) => { if (part.core && phase) phase.why ??= e?.message || null; return false; });
      part.busy = done; done.then(() => { if (part.busy === done) part.busy = null; });
      return done;
    }
    function every(fn, { core = false, each = 1 } = {}) {
      const part = { fn, core, each: Math.max(1, Math.round(each)), beats: 0, busy: null };
      parts.add(part); return Object.assign(() => { parts.delete(part); }, { part });
    }
    // The old `schedule` option of a page module. ms is kept: another rate gives another number of beats.
    function schedule(fn, ms) {
      const t = { fn, ms, stop: null }; timed.add(t); arrange(t);
      return () => { timed.delete(t); t.stop?.(); t.stop = null; };
    }
    function arrange(t) {
      const beats = t.ms >= rate ? Math.max(1, Math.round(t.ms / rate)) : 0; // 0: faster than the clock, an interval of its own
      if (beats && t.stop?.part) { t.stop.part.each = beats; return; }
      if (!beats && t.stop && !t.stop.part) return;
      t.stop?.();
      if (beats) t.stop = every(t.fn, { each: beats });
      else { const id = setTimer(() => { if (!hidden() && !out) t.fn(); }, t.ms); t.stop = () => clearTimer(id); }
    }

    // ---- the draw rule ----
    // A core part hands its drawing over here. In a read phase it waits for the one pass; a later one of the same part takes its place.
    // Outside a phase it runs now, but only when its numbers are of the round on the screen; else all core parts are read again.
    function land(draw, of = null, part = calling ?? Symbol('part')) {
      if (phase) { phase.lands.set(part, { draw, of }); return; }
      if (of === null || round === null || of === round) { if (round === null) round = of; drawOne(draw); return; }
      if (dropped) return;
      dropped = true; later(() => { dropped = false; beat(); }, 0);
    }
    const drawOne = (draw) => { try { draw(); return true; } catch (e) { console.error(e); return false; } };
    // Why a read failed, in words for the header; the first one of a beat counts.
    const why = (words) => { if (phase) phase.why ??= words; };
    // For one read of a part: a wrapper that gives its requests up when the beat's read time is over. Its signal goes with each request, so a
    // read that was given up is stopped and does not go on behind the next one.
    function flight() {
      const until = calling && phase ? phase.until : now() + wait(), stop = new AbortController();
      return Object.assign((promise) => new Promise((yes, no) => {
        const id = later(() => { no(new Error(SLOW)); stop.abort(); }, Math.max(0, until - now()));
        Promise.resolve(promise).then((v) => { cancelLater(id); yes(v); }, (e) => { cancelLater(id); no(e); });
      }), { signal: stop.signal });
    }

    // ---- the beat ----
    async function one() {
      n++; left = false; const began = now(), long = wait();
      const mine = phase = { lands: new Map(), why: null, until: began + long, out: false };
      let slow; const over = new Promise((r) => { slow = later(() => r('slow'), long); });
      const due = [...parts].filter((p) => p.beats++ % p.each === p.each - 1);
      const core = due.filter((p) => p.core); let bad = null, read = now(), gone = false;
      for (const p of due) if (!p.core) call(p);
      for (let tries = 0; ; tries++) {
        mine.lands.clear(); read = now();
        const got = await Promise.race([Promise.all(core.map(call)), over]);
        if (got === 'slow') { bad = SLOW; break; }
        if (got.includes(false)) { bad = mine.why ?? SILENT; break; }
        const rounds = new Set([...mine.lands.values()].map((l) => l.of).filter((r) => r !== null));
        if (rounds.size < 2) { bad = null; break; }
        bad = TWO_ROUNDS; if (tries === REREADS) break;
        let nap; const waited = await Promise.race([new Promise((r) => { nap = later(() => r('go'), REREAD_MS); }), over]);
        if (waited === 'slow') { cancelLater(nap); break; }
        if (hidden()) { gone = true; break; }
      }
      cancelLater(slow); phase = null;
      if (gone || (!bad && hold())) { tell(); return false; } // nothing drawn, nothing wrong: the next beat reads again
      if (bad === SLOW) patience = Math.min(WAIT_MAX, 2 * long); else if (!bad && now() - began <= quick()) patience = null;
      if (bad) { failed = mine.out ? 'Signed out' : bad; tell(); return false; }
      if (!mine.out) out = false; failed = null;
      const before = at; at = read; cancelLater(ripe); ripe = later(tell, Math.max(0, at + 2.5 * rate + 1 - now())); // the word turns late by itself, also between two beats
      const lands = [...mine.lands.values()]; if (lands.length) round = lands.find((l) => l.of !== null)?.of ?? null;
      const drawn = lands.map((l) => drawOne(l.draw)); // one synchronous run
      if (drawn.includes(false)) { at = before; failed = 'A part of the page was not drawn'; }
      tell(); return failed === null;
    }
    async function run() { let ok; for (;;) { more = false; ok = await one(); if (!more || hidden() || hold()) return ok; arm(); } }
    const arm = () => { if (timer !== null) clearTimer(timer); timer = started ? setTimer(tick, rate) : null; };
    // A person's act, or a return to the tab: one beat now; while one is in flight, one more after it. The timer starts again from it.
    function beat() {
      if (running) { more = true; return running; }
      if (hidden() || hold()) { tell(); return Promise.resolve(false); }
      arm(); return start1();
    }
    function start1() { running = run().finally(() => { running = null; }); return running; }
    function tick() { tell(); if (running || hidden() || hold() || out) return; start1(); }

    // ---- the one place that decides where a lost sign-in goes ----
    function signedOut() {
      if (phase) { phase.out = true; phase.why ??= 'Signed out'; }
      out = true;
      if (!typed(document, edits)) { if (!left) { left = true; win.location.href = loginHref() || '/login'; } }
      tell();
    }

    const onSight = () => { tell(); if (!hidden() && started) beat(); };
    const onFocus = () => { if (out && started) beat(); };
    return {
      every, schedule, land, beat, state, signedOut, why, flight,
      subscribe: (fn) => every(fn), // the CI view's name for it
      loginHref: () => loginHref() || '/login',
      onState(fn) { hears.add(fn); return () => { hears.delete(fn); }; },
      setRate(v) { const r = rateOf(v); if (r === rate) return; rate = r; for (const t of timed) arrange(t); arm(); },
      start() {
        if (started) return running ?? Promise.resolve(false);
        started = true; document.addEventListener('visibilitychange', onSight); win?.addEventListener?.('focus', onFocus);
        arm(); return beat();
      },
      stop() { started = false; arm(); cancelLater(ripe); document.removeEventListener?.('visibilitychange', onSight); win?.removeEventListener?.('focus', onFocus); for (const t of timed) t.stop?.(); timed.clear(); },
    };
  }

  // The header word: how old the numbers on the screen are. agents() -> { at, missing, sent }: when the desk last collected
  // the agents, true when it never did, and when the desk sent that answer. Both times are the desk's own and are never set against this browser's
  // clock: the age is what it was on the desk when it was first seen, and from there the time that went by here while it did not change.
  function mountStamp({ document, el, clock, agents = () => null }) {
    let link = null, seen = null, since = null, aged = 0;
    const word = (text, title, late) => {
      if (link) { link = null; el.replaceChildren(); el.textContent = text; } else if (el.textContent !== text) el.textContent = text;
      if (el.title !== title) el.title = title;
      mark(late);
    };
    // Read out to a screen reader only when something is wrong, not every ten seconds.
    const mark = (late) => { el.classList.toggle('late', late); el.setAttribute('aria-live', late ? 'polite' : 'off'); };
    function draw() {
      const s = clock.state(), a = agents() ?? {};
      if (s.signedOut) {
        if (!link) { link = document.createElement('a'); Object.assign(link, { target: '_blank', rel: 'noopener', textContent: 'Signed out: sign in' }); el.replaceChildren(link); }
        link.href = clock.loginHref(); el.title = 'Sign in there, then come back: what you typed is still here'; return mark(true);
      }
      if (s.at === null) return s.failed ? word('not updated yet', s.failed, true) : word('reading', '', false);
      if (s.late) return word(`not updated since ${hms(s.at)}`, s.failed ?? SILENT, true);
      if (since === null || (a.at ?? null) !== seen) { seen = a.at ?? null; since = s.at; aged = seen !== null && a.sent != null ? Math.max(0, a.sent - seen) : 0; }
      const every = `Every ${s.rateMs / 1000} s.`, old = a.at != null && aged + s.at - since > AGENTS_OLD_MS;
      const title = a.at != null ? `Agents collected ${hms(a.at)}. ${every}` : every;
      if (old || (a.at == null && a.missing)) return word(`updated ${hms(s.at)}, ${old ? `agents from ${hms(a.at)}` : 'agents not collected'}`, title, true);
      return word(`updated ${hms(s.at)}`, title, false);
    }
    draw(); return clock.onState(draw);
  }

  root.DeskClock = { create, rateOf, hms, typed: (document, edits) => typed(document, edits), keepPlace, mountStamp };
})(globalThis);
