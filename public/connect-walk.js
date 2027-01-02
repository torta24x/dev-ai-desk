// T-0448: the Connect window of Settings: one dialog, numbered steps, one desk passcode, and the test at the end.
//   stepsOf(...) -> the steps that a kind needs; callsOf(...) -> the calls that are still to send, in order. Both are pure.
//   connectWalk({ kit, document, win, later }) -> { open(subject) }. kit = passcodeDialog(...) of the screen: the same dialog, one at a time.
// A subject is made by a screen: what it shows (title, about, fields, secrets) and how it sends (save, secret, connect, test, refresh). No path stands here.
// The passcode stands in ONE variable of an open window, and a secret in one map: no attribute, no text, no storage. Both go at every way out.

// blocked: the names of what must be connected first. typed: the boxes a person can type in. secrets: the count of secret fields.
export function stepsOf({ blocked = [], typed = 0, secrets = 0 } = {}) {
  if (blocked.length) return ['about'];
  if (!typed && !secrets) return ['pass', 'test'];
  return ['about', ...(typed > 0 ? ['fields'] : []), ...(secrets > 0 ? ['secret'] : []), 'pass', 'test'];
}
// A module takes its secret first, for connect starts it. A connector has no id before it is saved.
export function callsOf({ type, dirty = false, secrets = [], module = false }) {
  const keys = secrets.map((k) => `secret:${k}`), save = dirty ? ['save'] : [];
  return type === 'module' ? [...keys, ...save, 'test'] : [...save, ...keys, ...(module ? ['module'] : []), 'test'];
}

const NAMES = { about: 'About', fields: 'Fields', secret: 'Secret', pass: 'Passcode', test: 'Test' };
const DOOR = ['bad_passcode', 'locked', 'no_passcode', 'passcodes_unreadable', 'tries_unknown'];
const IDLE_MS = 300_000, NO_ANSWER = 'The desk did not answer', NEXT = 'Takes effect at the next start';
const upper = (t) => (t ? t[0].toUpperCase() + t.slice(1) : '');
// An error that no route of the desk made: no answer, signed out, a fault of the server. Its text is never shown.
const unknown = (e) => typeof e?.code !== 'string' || ['failed', 'server_error'].includes(e.code);

export function connectWalk({ kit, document, win = globalThis, later }) {
  const { el, button, input, hidden, take, frame, place, closeDialog, icon } = kit;

  function open(subject) {
    let s = subject, step = null, pass = '', pressed = false, running = false, closed = false, leaving = null, epoch = 0, arms = 0, draws = 0;
    let sent = null, id = null, moduleOk = false, next = false, unsure = null, doubt = null, primary = null; // sent: the fields as the desk answered them last; unsure: a first save without an answer; doubt: a later one, so what the desk has is not known
    const typed = new Map(), taken = new Set(), lost = new Set(); // secrets by key: typed and not sent; taken by the desk; typed once and dropped before they were sent

    /* ---- what is known ---- */
    const snap = () => JSON.stringify(s.fields.map((f) => s.vals[f.key] ?? null)), address = (text) => JSON.stringify(s.fields.map((f, i) => (f.address ? JSON.parse(text)[i] : 0)));
    const moved = () => id !== null && sent !== null && (doubt?.moved === true || address(snap()) !== address(sent)); // the desk takes a secret out when the address of its connector changes
    const skipped = () => s !== subject;
    const steps = () => stepsOf({ blocked: s.blocked, typed: s.fields.length, secrets: s.secrets.length });
    const wantsModule = () => { const m = s.module?.(); return Boolean(m && !m.on && !moduleOk); };
    const rest = () => callsOf({ type: s.type, dirty: sent === null || doubt !== null || snap() !== sent, secrets: s.secrets.map((x) => x.key).filter((k) => typed.has(k)), module: wantsModule() });
    const labelOf = (k) => s.secrets.find((x) => x.key === k).label, lostWords = () => `Type the ${[...lost].map(labelOf).join(' and the ')} again, or go on without it`;

    /* ---- the passcode and the secrets go ---- */
    const empty = (sel) => { for (const n of dlg.querySelectorAll(sel)) n.value = ''; };
    function dropPass() { pass = ''; empty('[data-testid="con-pass"]'); }
    function dropSecrets() { epoch++; for (const k of typed.keys()) lost.add(k); typed.clear(); for (const x of s.secrets) { empty(`[data-testid="con-s-${x.key}"]`); mark(x); } if (lost.size && step === 'pass') say([lostWords()]); }
    // From the connector to the module alone, or back: what was typed or taken for the one is nothing to the other.
    function turnTo(other) { for (const x of s.secrets) empty(`[data-testid="con-s-${x.key}"]`); typed.clear(); lost.clear(); taken.clear(); s = other; }
    function leave(why) { if (why !== 'gone' && running) { leaving = leaving === 'idle' ? leaving : why; return; } dropPass(); if (why !== 'hidden') dropSecrets(); } // a running chain ends its calls first
    const seen = () => { if (document.visibilityState === 'hidden' || document.hidden === true) leave('hidden'); }, gone = () => leave('gone');
    function arm() { if (closed) return; const mine = ++arms; later(() => { if (!closed && mine === arms) leave('idle'); }, IDLE_MS); }

    /* ---- the window ---- */
    const dlg = frame({ title: s.title, back: s.back, enter: () => primary?.click(), drop: () => { closed = true; pass = ''; typed.clear(); lost.clear(); epoch++; document.removeEventListener?.('visibilitychange', seen); win.removeEventListener?.('pagehide', gone); } });
    const count = el('span', 'walkn', '', { role: 'status', 'data-testid': 'walk-count' }), trail = el('ol', 'walksteps', undefined, { 'data-testid': 'walk-steps' }), also = el('p', 'consay', '', { 'data-testid': 'walk-module' });
    const body = el('div', 'walkstep', undefined, { 'data-testid': 'walk-step' }), fault = el('div', 'confault', undefined, { role: 'alert', 'data-testid': 'con-fault' }), foot = el('div', 'conacts'), head = el('div', 'walkhead');
    const say = (lines) => { fault.replaceChildren(...lines.filter(Boolean).map((t) => el('p', '', t))); if (lines.some(Boolean)) dlg.insertBefore(fault, foot); else fault.remove(); }, why = (e) => [upper(e.message), upper(e.reason)];
    const box = (key) => dlg.querySelector(`[data-testid="${key}"]`);
    const stateOf = (x) => (typed.has(x.key) ? 'typed' : taken.has(x.key) ? 'set' : x.state);
    function mark(x) { const n = box(`walk-s-state-${x.key}`); if (n) { const w = stateOf(x); n.textContent = w === 'again' ? 'must be entered again' : w; n.setAttribute('data-state', w); } }

    function about() {
      const a = el('div', 'walkabout', undefined, { 'data-testid': 'walk-about' }); a.append(el('p', '', s.about || s.label));
      for (const f of s.fixed ?? []) { const p = el('p', 'walkfixed'); p.append(el('span', '', `${f.label}: `), el('b', '', f.value), el('span', 'modfrom', ` ${f.from}`)); a.append(p); }
      const needs = s.blocked?.length ? `Connect ${s.blocked.join(', ')} first` : s.needs; return [a, ...(needs ? [el('p', s.blocked?.length ? 'confault' : 'consay', needs, { 'data-testid': 'walk-needs' })] : [])];
    }
    function fieldLine(f) {
      const v = Object.hasOwn(s.vals, f.key) ? s.vals[f.key] : f.value, name = `${f.label}${f.required ? ' *' : ''}`, keep = (n) => () => { s.vals[f.key] = f.type === 'flag' ? n.checked === true : n.value; };
      if (f.type !== 'choice') { const { line, n } = input(f.type === 'flag' ? 'checkbox' : 'text', `con-f-${f.key}`, name, v, f.hint); for (const t of ['input', 'change']) n.addEventListener(t, keep(n)); return line; }
      const line = el('label', 'confield'), n = el('select', '', undefined, { 'data-testid': `con-f-${f.key}` }); for (const o of f.options) n.append(el('option', '', o, { value: o })); n.value = v; n.addEventListener('change', keep(n)); line.append(el('span', '', name), n); return line;
    }
    function secretLine(x) { const { line, n } = hidden(`con-s-${x.key}`, x.label), row = el('span', 'walksecret'); n.setAttribute('aria-label', x.label); row.append(n, el('b', '', '', { 'data-testid': `walk-s-state-${x.key}` })); line.append(row); return line; }
    const keepSecrets = () => { for (const x of s.secrets) { const n = box(`con-s-${x.key}`), v = n ? take(n) : ''; if (v) { typed.set(x.key, v); lost.delete(x.key); } } };

    // at: the test id that gets the focus. result: what the last step shows.
    function go(to, { lines = [], at = null, result = null } = {}) {
      step = to; draws++; primary = null; const list = steps(), n = list.indexOf(to), mod = s.module?.(), parts = [], acts = [];
      count.textContent = `Step ${n + 1} of ${list.length}`; trail.replaceChildren(...list.map((k, i) => el('li', i < n ? 'done' : '', NAMES[k], { 'data-step': k, ...(k === to ? { 'aria-current': 'step' } : {}) })));
      also.textContent = mod && !skipped() ? `Connects ${mod.label} too` : ''; if (wantsModule() && to !== 'test') dlg.insertBefore(also, trail); else also.remove();
      const cancel = button(pressed ? 'Close' : 'Cancel', 'con-cancel', closeDialog, 'walkout'), onward = (text, tid, fn) => { primary = button(text, tid, fn, 'go'); return primary; };
      const back = () => button('Back', 'walk-back', () => { if (skipped() && !n) { turnTo(subject); return go('fields'); } if (to === 'secret') keepSecrets(); return go(list[n - 1]); });
      if (to === 'about') { parts.push(...about()); if (skipped()) acts.push(back()); if (list.length > 1) acts.push(onward('Next', 'walk-next', () => go(list[n + 1]))); at ??= list.length > 1 ? 'walk-next' : 'con-cancel'; }
      if (to === 'fields') { parts.push(...s.fields.map(fieldLine)); if (s.skip && sent === null) acts.push(button('Connect without one', 'walk-skip', () => { turnTo(s.skip()); go(steps().find((x) => x !== 'about')); })); acts.push(back(), onward('Next', 'walk-next', fieldsDone)); at ??= `con-f-${s.fields[0].key}`; }
      if (to === 'secret') { parts.push(...s.secrets.map(secretLine)); acts.push(back(), onward('Next', 'walk-next', () => { keepSecrets(); lost.clear(); onwards(); })); at ??= `con-s-${s.secrets[0].key}`; }
      if (to === 'pass') { if (!list.includes('about')) parts.push(...about()); if (s.next) parts.push(el('p', 'consay', NEXT, { 'data-testid': 'walk-later' })); parts.push(hidden('con-pass', 'Desk passcode').line); if (n > 0 || skipped()) acts.push(back()); acts.push(onward(s.go, 'con-save', start)); at ??= 'con-pass'; }
      if (to === 'test') at = resultOf(result, parts, acts, list, at);
      body.setAttribute('data-step', to); body.replaceChildren(...parts); foot.replaceChildren(cancel, ...acts); say(lines); for (const x of to === 'secret' ? s.secrets : []) mark(x); box(at)?.focus();
    }
    function resultOf({ kind, text = '', fix = '', wait = false, stop = false }, parts, acts, list, at) {
      const r = el('p', 'walkresult', undefined, { role: 'status', 'data-testid': 'walk-result', 'data-result': kind }); r.append(icon({ run: 'dots', works: 'check', next: 'check', fails: 'cross' }[kind]), el('span', '', { run: 'Connecting', works: 'Connected', next: `Saved. ${NEXT}`, fails: 'Fails' }[kind])); parts.push(r);
      if (kind !== 'fails') return 'con-cancel';
      parts.push(el('p', 'conwhy', text, { 'data-testid': 'walk-why', role: 'alert' })); if (fix) parts.push(el('p', 'confix', upper(fix), { 'data-testid': 'walk-fix' })); if (stop) return 'con-cancel';
      const open = s.secrets.find((x) => !typed.has(x.key) && stateOf(x) !== 'set'); // a test can fail for the secret that was left out
      if (open && list.includes('secret')) acts.push(button(`Back to ${open.label}`, 'walk-back', () => go('secret'))); if (list.includes('fields')) acts.push(button('Back to fields', 'walk-fields', () => go('fields')));
      const again = button('Test again', 'walk-again', onwards, 'go'); again.disabled = wait; acts.push(again); if (wait) { const mine = draws; later(() => { if (!closed && mine === draws) again.disabled = false; }, s.gapMs); } return wait ? 'con-cancel' : at ?? 'walk-again';
    }

    /* ---- from step to step ---- */
    function fieldsDone() {
      const empty = s.fields.find((f) => f.required && f.type !== 'flag' && String((Object.hasOwn(s.vals, f.key) ? s.vals[f.key] : f.value) ?? '').trim() === ''); if (empty) { say([`${empty.label} is missing`]); return box(`con-f-${empty.key}`).focus(); }
      if (sent === null && !pass) return go(steps()[steps().indexOf('fields') + 1]); // nothing is done yet: one step after the other
      return onwards();
    }
    // What is left to send: over the passcode when a change is in it and the passcode is gone.
    function onwards() { if (lost.size) return go('secret', { lines: [lostWords()] }); return rest().length > 1 && !pass ? go('pass') : run(); }
    function start() {
      const n = box('con-pass'); if (!n.value) { say(['Type your desk passcode']); return n.focus(); }
      if (lost.size) { take(n); return go('secret', { lines: [lostWords()] }); }
      pass = take(n); pressed = true; return run();
    }

    /* ---- the chain: one call after the other, and it stops at the first one that fails ---- */
    const fails = (text, fix, more = {}) => { go('test', { result: { kind: 'fails', text, fix, ...more } }); return true; };
    async function run() {
      if (running) return; running = true; go('test', { result: { kind: 'run' } });
      try {
        if (unsure && !skipped() && !(await settled())) { dropPass(); if (!closed) fails(NO_ANSWER, 'Look whether the desk runs, then try again'); return; }
        for (let over = false; !over && !closed;) { const call = rest()[0]; if (call !== 'test' && !pass) { go('pass'); return; } over = await (call === 'test' ? test() : act(call)); }
      } finally { running = false; if (closed) await s.refresh(); else if (leaving) { const w = leaving; leaving = null; leave(w); } }
    }
    // A save without an answer: the list says whether it was done. -> false when the list cannot be read.
    async function settled() { if (!(await s.refresh())) return false; const row = s.findSame(unsure.vals); if (row) { id = row.id; sent = unsure.text; } unsure = null; return true; }
    async function act(call) { // -> true: the chain stops here, and the window says why
      const key = call.startsWith('secret:') ? call.slice(7) : null, text = snap(), vals = { ...s.vals }, was = epoch; let value = '', out;
      try {
        if (key) { value = typed.get(key); typed.delete(key); out = await s.secret({ id, key, value, passcode: pass }); } else out = await (call === 'save' ? s.save({ id, vals, passcode: pass }) : s.connect({ passcode: pass }));
      } catch (e) { if (closed) return true; if (key && DOOR.includes(e?.code) && was === epoch) typed.set(key, value); value = ''; return refused(call, key, e, { text, vals }); }
      value = ''; if (closed) return true; if (key) { taken.add(key); return false; }
      if (out.failed) { if (call === 'save') sent = null; return fails(`${call === 'module' ? `Saved. ${s.module().label} is not connected: ` : ''}${out.why ?? 'it did not start'}`, out.fix); }
      if (call === 'module') { moduleOk = true; next = out.next === true; return false; }
      const gone1 = moved() ? [...taken].filter((k) => !typed.has(k)) : []; if (moved()) taken.clear(); sent = text; doubt = null; if (s.type === 'module') { next = out.next === true; return false; }
      id = out.id; if (id === null) { dropPass(); typed.clear(); return fails('Saved, not found in the list: close and look', '', { stop: true }); }
      if (gone1.length) go('secret', { lines: [`Saved. The new address took the ${gone1.map(labelOf).join(' and the ')} out: type it again, or go on without it`] }); return gone1.length > 0;
    }
    async function refused(call, key, e, { text, vals }) {
      if (DOOR.includes(e?.code)) { dropPass(); const what = key ? `The ${labelOf(key)} is not set` : call === 'module' ? `${s.module().label} is not connected` : ''; go('pass', { lines: [...why(e), ...(id !== null && what ? [`Saved. ${what} yet`] : [])] }); return true; }
      if (unknown(e)) {
        dropPass(); if (call === 'save' && s.type === 'connector' && id === null) { unsure = { text, vals }; await settled(); } else { if (call === 'save' && sent !== null) doubt = { moved: doubt?.moved === true || address(text) !== address(sent) }; await s.refresh(); } if (closed) return true;
        if (key) { go('secret', { lines: [`${NO_ANSWER}. Is the ${labelOf(key)} not set, type it again`] }); return true; } return fails(NO_ANSWER, 'Look whether the desk runs, then try again');
      }
      if (e.status >= 500) dropPass();
      if (key) { go('secret', { lines: [`${id !== null ? 'Saved. ' : ''}The ${labelOf(key)} is not set: ${e.message}`, upper(e.reason)] }); return true; }
      if (call === 'module') return fails(`Saved. ${s.module().label} is not connected: ${e.message}`, e.reason);
      const faults = Array.isArray(e.faults) ? e.faults : [], not = s.type === 'module' ? 'Not connected' : 'Not saved', there = steps().includes('fields');
      if (there && faults.length) { const of = (f) => s.fields.find((x) => x.key === String(f.at).split('.').at(-1)); go('fields', { lines: faults.map((f) => `${of(f)?.label ?? 'Connector'}: ${s.codes?.[f.code] ?? f.code}`), at: faults.map(of).filter(Boolean).map((f) => `con-f-${f.key}`)[0] ?? null }); return true; }
      if (there && ['bad_request', 'bad_connector', 'secret_here'].includes(e.code)) { const f = s.fields.find((x) => String(e.reason ?? '').startsWith(`${x.label}:`)); go('fields', { lines: [`${not}: ${e.message}`, upper(e.reason)], at: f ? `con-f-${f.key}` : null }); return true; }
      return fails(`${not}: ${e.message}`, e.reason);
    }
    async function test() {
      const r = box('walk-result')?.querySelector('span'); if (r) r.textContent = 'Testing';
      let t; try { t = await s.test({ id }); } catch (e) {
        if (closed) return true; if (e?.code === 'busy') return fails('Wait, then Test again', '', { wait: true }); if (!unknown(e)) return fails(upper(e.message), e.reason);
        dropPass(); await s.refresh(); return closed || fails(NO_ANSWER, 'Look whether the desk runs, then try again');
      }
      if (closed) return true; if (t?.ok !== true) return fails(t?.why ?? 'the test failed', t?.fix); dropPass(); go('test', { result: { kind: next || s.waits?.(id) ? 'next' : 'works' } }); return true;
    }

    dlg.classList.add('walkdlg'); head.append(el('h2', '', s.title), count); dlg.append(head, trail, body, foot);
    for (const t of ['keydown', 'click']) dlg.addEventListener(t, arm); document.addEventListener('visibilitychange', seen); win.addEventListener?.('pagehide', gone); arm(); place(); go(steps()[0]);
  }
  return { open };
}
