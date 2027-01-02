// The side panel: a ticket shown on the left, structured like an issue tracker, every field edited in place.
// Edits go through the desk's API, so every store rule still applies; a refusal is shown where the edit was made.
// A plain script (no build step): the page and the tests both read DeskPanel. Uses DeskOverlay to close.
(function (root) {
  const LABEL = { inbox: 'Inbox', ready: 'Ready', building: 'Building', paused: 'Paused', review: 'Testing, review', waiting_owner: 'Waiting on you', done: 'Done', duplicate: 'Repeat' };
  // Fields grid. owner: only an owner may set it (the store refuses anyone else). link: shown as a link.
  const FIELDS = [
    { key: 'version', label: 'Version', required: true }, { key: 'category', label: 'Category', required: true },
    { key: 'feature', label: 'Feature', required: true }, { key: 'repo', label: 'Repo' }, { key: 'agent', label: 'Agent' },
    { key: 'model', label: 'Model' }, { key: 'branch', label: 'Branch' }, { key: 'finalBranch', label: 'Final branch', owner: true },
    { key: 'pr', label: 'Pull request', owner: true, link: true, inFields: true },
    { key: 'taskType', label: 'Task type', inFields: true }, { key: 'relatedTo', label: 'Related to', inFields: true },
  ];
  // The small auto badge on a field the manager filled, not the owner (fields.auto). It says "auto" in words and has a
  // dashed outline, so it reads without colour. The owner changes the field as any other; the desk then drops the mark.
  const isAuto = (t, key) => [].concat(t.fields?.auto ?? []).includes(key);
  function autoBadge(document, t, key) {
    if (!isAuto(t, key)) return '';
    const b = document.createElement('span'); b.className = 'abadge'; b.textContent = 'auto'; b.title = 'Filled by the manager. Click the field to change it.';
    b.dataset.field = key; return b;
  }
  const HEAD = { name: { key: 'name', label: 'Title', required: true }, priority: { key: 'priority', label: 'Priority', required: true } };
  const valueOf = (t, f) => (f.inFields ? t.fields?.[f.key] : t[f.key]);
  const patchFor = (f, v) => (f.inFields ? { fields: { [f.key]: v } } : { [f.key]: v });
  const when = (iso) => (iso ? new Date(iso).toLocaleString() : '');
  const scalar = (x) => x === null || typeof x !== 'object';
  const say = (v) => (v == null ? '' : typeof v === 'string' ? v : Array.isArray(v) && v.every(scalar) ? v.join('\n')
    : !Array.isArray(v) && typeof v === 'object' && Object.values(v).every(scalar) ? Object.entries(v).map(([k, x]) => `${k}: ${x}`).join('\n') // a small table, one line each
    : JSON.stringify(v, null, 1));

  // Delta 2026-12-29 (T-0391): the desk's two test-loop entries, in words (no free text is in them).
  const plainObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  const loopLine = (h) => {
    const d = plainObj(h.detail) ? h.detail : {};
    if (h.action === 'sheet') return `Expected sheet, revision ${d.rev ?? 0}, ${d.lines ?? 0} line${d.lines === 1 ? '' : 's'}`;
    const rows = Array.isArray(d.rows) ? d.rows : []; const by = new Map(); for (const r of rows) by.set(r?.round, [...(by.get(r?.round) ?? []), r]);
    return [...by].map(([round, rs]) => `Round ${round}: ${rs.length} result${rs.length === 1 ? '' : 's'}, ${rs.filter((r) => r?.match === 'y').length} match`).join('; ');
  };
  const historyLine = (h) => (h.action === 'sheet' || h.action === 'runs' ? loopLine(h) : h.detail?.to ? `${h.detail.action ? h.detail.action + ': ' : ''}${LABEL[h.detail.from] ?? h.detail.from ?? ''} to ${LABEL[h.detail.to] ?? h.detail.to}`
    : `${h.action}${h.detail && Object.keys(h.detail).length ? ': ' + Object.keys(h.detail).join(', ') : ''}`);

  // Where a ticket lives, one part per level; a level nobody has picked yet reads "not set".
  const whereParts = (t) => [['category', t.category], ['feature', t.feature]].filter(([, x]) => x != null)
    .map(([key, x]) => ({ key, text: x === '' ? `${key} not set` : String(x) })).filter((p) => p.text);
  // Δ 2026-12-13 (T-0122): one short line that says what the ticket is; the summary field, else the first owner line.
  function summaryOf(t) {
    const one = (x) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim() : '');
    const first = String(t?.ownerWords ?? '').split('\n').map(one).find(Boolean) ?? '';
    const s = one(t?.fields?.summary) || first;
    return s.length > 90 ? s.slice(0, 87).trimEnd() + '...' : s;
  }
  // Δ 2026-12-13 (T-0122): no summary on the card when it only repeats the title.
  function cardSummary(t) {
    const sum = summaryOf(t); const norm = (x) => x.trim().toLowerCase().replace(/\.\.\.$/, '').trim();
    if (typeof t.name === 'string' && t.name.trim() && sum) { const a = norm(sum), b = norm(t.name); if (a === b || b.startsWith(a)) return ''; }
    return sum;
  }
  // Delta 2027-01-02 (T-0450): an open junior issue keeps its own words in fields.blocker. A text there is a reported problem, no stop. A view user sees what he saw before.
  const quiet = (t, guest) => !guest && !['done', 'duplicate'].includes(t?.status) && t?.category === 'Junior issue' && typeof t.fields?.blocker === 'string';
  const stopOf = (t, guest) => (quiet(t, guest) ? null : t.fields?.blocker);
  // What a card says, in plain words: whose move is next, how old it is, and the blocker when there is one.
  function cardView(t, now = Date.now(), guest = false) {
    const b = stopOf(t, guest); const hours = Math.max(0, Math.floor((now - Date.parse(t.createdAt)) / 3_600_000));
    const age = !Number.isFinite(hours) ? '' : hours < 1 ? 'new' : hours < 24 ? `${hours} hour${hours === 1 ? '' : 's'} old` : `${Math.floor(hours / 24)} day${hours < 48 ? '' : 's'} old`;
    const pause = t.status === 'building' && t.fields?.pauseRequested ? 'Pause requested' : '';
    const next = ['done', 'duplicate'].includes(t.status) ? ''
      : b ? (b.word ? `Next: you, say "${b.word}"` : 'Next: you') // the owner's word comes first, whatever the column
      : t.status === 'paused' ? 'Next: manager, resume or back to Ready'
      : pause ? 'Next: manager, save the work and pause'
      : t.status === 'waiting_owner' ? 'Next: you'
      : ['building', 'review'].includes(t.status) ? `Next: ${t.agent || 'the builder'}` : 'Next: manager';
    return { key: t.key, title: t.name, status: LABEL[t.status] ?? t.status, next, model: t.model ?? '', blocker: b ? `Blocked: ${b.what || 'yes'}` : '',
      eta: t.fields?.eta ? `ETA ${t.fields.eta}` : '', age, summary: cardSummary(t), pause, where: whereParts(t).map((x) => x.text).join(' / ') };
  }

  // Δ 2026-12-29 (T-0324, owner "categories of text ... most important to least important"): the one place that says which
  // text of a ticket belongs to which category, and in which order. The tile, the quick look and the drawer all read it.
  const CATS = Object.freeze([['needs', 'Needs you'], ['status', 'Status'], ['what', 'What'], ['result', 'Result'], ['work', 'Work'], ['history', 'History']]
    .map(([id, label]) => Object.freeze({ id, label })));
  const mapOf = (rows) => new Map(Object.entries(rows).flatMap(([cat, keys]) => keys.split(' ').map((k) => [k, cat])));
  const TOP = mapOf({ // the ticket's own columns; running and tokensSpent come from the board answer
    status: 'status priority duplicateOf startedAt endedAt updatedAt running',
    what: 'key name ownerWords version category feature prompt acceptance',
    work: 'repo agent model branch finalBranch claims tokensSpent',
    history: 'receivedFrom receivedVia createdAt createdBy history',
  });
  const INNER = mapOf({ // the keys of t.fields
    needs: 'blocker decide ownerNeeds ownerQuestion openQuestion question',
    status: 'pauseRequested pauseFile autoMove eta sensitive state hold waitsFor waitingOn dependsOn deployed live mergeSha mergedSha mergedPR',
    what: 'summary goal objective branchDescription scope taskType relatedTo asks promptFrom',
    result: 'expectedSheet testRuns testVerdict whatIDid result tryLink url artifact checks tests testOutput review handoff screenshots liveShots screenshotFiles shots designShots beforeAfter', // Delta 2026-12-29 (T-0391): the test loop keys
    work: 'pr prLink worktree base sha team parent related machine account tokens retries commits snippet',
    history: 'lastPauseFile promptLoop note',
  });
  const NOTE = /^(review.|sweep|round|progress|ownerRuling|ownerWords1|decision)/; // notes the agents wrote under their own key
  // A key with no home (also a fields key named like a column) lands in History, Other fields: nothing is out of reach.
  function catOf(key, where) {
    const k = String(key); const cat = where === 'top' ? TOP.get(k) : INNER.get(k) ?? (NOTE.test(k) && !TOP.has(k) ? 'history' : undefined);
    return cat ? { cat, other: false } : { cat: 'history', other: true };
  }
  const isClosed = (t) => ['done', 'duplicate'].includes(t?.status);
  const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  const some = (v) => v != null && v !== false && say(v).trim() !== '';

  // What waits on the owner. Only stored words: a word to say is never made up from another key.
  const KNOWN = ['kind', 'what', 'word', 'solution', 'fix', 'evidence']; // drawn on a line of their own; any other sub-key goes under More
  const QUESTIONS = ['ownerQuestion', 'openQuestion', 'question'];
  function needsItems(t, guest) {
    const f = t.fields ?? {}; const out = [];
    const item = (k, tone, label, v, known) => {
      const o = isObj(v) ? v : { what: say(v) }; const got = (x) => (some(o[x]) ? say(o[x]) : '');
      out.push({ k, tone, label, kind: got('kind'), what: got('what'), word: got('word'), solution: got('solution'), fix: got('fix'), evidence: got('evidence'), checked: known.includes('probedAt') ? got('probedAt') : '',
        more: guest ? [] : Object.keys(o).filter((x) => !known.includes(x) && some(o[x])).map((x) => [x, say(o[x])]) });
    };
    if (some(f.blocker) || isObj(f.blocker)) {
      if (!guest) item('blocker', 'critical', 'Blocked', f.blocker, KNOWN);
      else if (isObj(f.blocker)) { const { what, evidence, solution, word } = f.blocker; item('blocker', 'critical', 'Blocked', { what, evidence, solution, word }, ['what', 'word', 'solution', 'evidence']); }
    }
    if (guest) return out;
    const tt = isClosed(t) ? null : testingOf(t); // Delta 2026-12-29 (T-0391, R6): at most 3 failed lines, then "and n more"
    if (tt?.stuck) { item('testVerdict', 'critical', 'Testing', { what: tt.stuckLine }, KNOWN);
      out.at(-1).lines = [...(tt.note ? [tt.note] : []), ...tt.failed.slice(0, 3), ...(tt.failed.length > 3 ? [`and ${tt.failed.length - 3} more`] : [])]; }
    for (const v of Array.isArray(f.ownerNeeds) ? f.ownerNeeds : [f.ownerNeeds]) if (some(v)) item('ownerNeeds', 'warn', 'Needs you', v, [...KNOWN, 'probedAt']);
    for (const k of QUESTIONS) if (some(f[k])) item(k, 'warn', 'Question', f[k], KNOWN);
    return out;
  }
  function needsOf(t, guest = false) {
    if (isClosed(t)) return null;
    const items = needsItems(t, guest).filter((x) => x.k !== 'blocker' || !quiet(t, guest)); const waiting = t.status === 'waiting_owner' && !items.length;
    const asks = [].concat(t.fields?.asks ?? []).filter((a) => a?.who === 'owner' && a.state !== 'done').length;
    return items.length || waiting || asks ? { tone: items.some((x) => x.tone === 'critical') ? 'critical' : 'warn', items, asks, waiting } : null;
  }

  // Delta 2026-12-29 (T-0391, check R1): the badge is counted again where it is drawn: the stored verdict says matched AND every sheet
  // line has, in the verdict's round and sheet revision, a y row with its picture, its seen text and the line's text of now.
  // The desk's rule (src/test-loop.mjs blankText), word for word: a mark such as a check sign is text, a line of invisible characters is not.
  const blankLine = (x) => typeof x !== 'string' || !/[\p{L}\p{N}\p{P}\p{S}\p{Co}]/u.test(x.replace(/[\p{Default_Ignorable_Code_Point}⠀\u{1d159}]/gu, ''));
  const adds = (sheet, runs, v) => v.state === 'matched' && sheet.length > 0 && sheet.every((l) => runs.some((r) => r.round === v.round && r.sheetRev === v.sheetRev && r.item === l.n
    && r.match === 'y' && typeof r.shot === 'string' && r.shot !== '' && !blankLine(r.actual) && r.expected === l.expected));
  const markOf = (r) => (!r ? 'Not run' : r.match === 'y' ? 'Match' : r.match === 'n' ? 'No match' : 'Not run');
  // What the ticket shows of its test loop, or null when it has none (a sheet and a verdict of the right form are both needed).
  function testingOf(t) {
    const f = t?.fields ?? {}; const sheet = f.expectedSheet; const v = f.testVerdict; const runs = f.testRuns === undefined ? [] : f.testRuns;
    if (!Array.isArray(sheet) || !isObj(v) || !Array.isArray(runs) || !sheet.every((l) => isObj(l) && Number.isInteger(l.n) && typeof l.expected === 'string')) return null;
    const ok = runs.filter(isObj); const of = sheet.length; const round = Number.isInteger(v.round) ? v.round : 0; const rev = v.sheetRev;
    const cur = ok.filter((r) => r.round === round && r.sheetRev === rev);
    const rows = sheet.map((l) => { const r = cur.findLast((x) => x.item === l.n);
      return { n: l.n, expected: l.expected, mark: markOf(r), round: r ? r.round : null, actual: r ? String(r.actual ?? '') : '', shot: typeof r?.shot === 'string' ? r.shot : '' }; });
    const m = rows.filter((r) => r.mark === 'Match').length; const n = rows.filter((r) => r.mark === 'No match').length; const tested = m + n;
    const badge = adds(sheet, ok, v); const state = badge ? 'matched' : v.state === 'mismatch' ? 'mismatch' : 'open';
    const changedAfter = ok.filter((r) => r.sheetRev < rev).reduce((x, r) => Math.max(x, r.round), 0);
    const note = rev >= 2 && changedAfter ? `Sheet changed after round ${changedAfter}` : '';
    const lines = `${of} line${of === 1 ? '' : 's'}`;
    const head = badge ? 'Testing successful' : v.state === 'matched' ? 'Record does not add up, run one more round' : !tested ? `${lines}, not tested yet`
      : n ? `Round ${round}: ${m} of ${of} match` : `Round ${round}: ${tested} of ${of} tested so far`;
    const side = badge ? `${of} of ${of}, round ${round}${note ? `, ${note.charAt(0).toLowerCase()}${note.slice(1)}` : ''}` : '';
    const out = ok.filter((r) => !(r.round === round && r.sheetRev === rev)); const stuck = v.stuck === true && !badge && v.state !== 'matched';
    return { state, stuck, badge, tone: badge ? 'good' : state === 'mismatch' || stuck || v.state === 'matched' ? 'warn' : '', head, side, note, rows,
      earlier: { rounds: new Set(out.map((r) => r.round)).size, lines: out.map((r) => `Round ${r.round}, line ${r.item}: ${markOf(r)}. Expected: ${r.expected ?? ''}. Seen: ${r.actual ?? ''}.${r.shot ? ` ${baseName(String(r.shot))}` : ''}`) },
      stuckLine: `Round ${round}, ${m} of ${of} match`, failed: rows.filter((r) => r.mark === 'No match').map((r) => r.expected) };
  }

  // The tile: three lines, and nothing that is not in here.
  const clock = (iso, now) => { const d = new Date(iso); const hm = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date(now).toDateString() ? hm : `${d.toLocaleDateString()} ${hm}`; };
  function agoOf(iso, now) {
    const min = Math.floor((now - Date.parse(iso ?? '')) / 60_000); if (!Number.isFinite(min)) return '';
    return min < 1 ? 'now' : min < 60 ? `${min} min` : min < 1440 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} d`;
  }
  // Why the auto-move left the ticket here: only in the status it was refused in; a start mark only while an agent runs.
  function autoOf(t, now) {
    const am = t.fields?.autoMove; if (!am?.reason) return null;
    const here = am.to === 'review' ? t.status === 'building' : am.to === 'waiting_owner' ? t.status === 'review' : t.running > 0 && ['inbox', 'ready'].includes(t.status);
    return here ? { reason: String(am.reason), hold: am.code === 'person_hold', title: `${am.reason}, since ${clock(am.at, now)}` } : null;
  }
  const whoOf = (next) => (!next ? '' : next.startsWith('Next: you') ? 'You' : next.startsWith('Next: manager') ? 'Manager' : 'Agent');
  // Delta 2027-01-02 (T-0450): the way to the page where the owner decides, drawn from the entry the desk made (board answer, decisions), never from a field of the ticket.
  const openOf = (e) => (Number.isInteger(e?.count) && e.count > 0 ? e.count : 0);
  function pageLink(document, e, text) {
    if (typeof e?.url !== 'string' || !e.url.startsWith('https://')) return '';
    const a = mk(document)('a', { className: 'decide', href: e.url, target: '_blank', rel: 'noopener noreferrer', textContent: text }); a.dataset.testid = 'decide'; return a;
  }
  // It stands inside a card that opens, drags and takes keys: its own events end at it.
  function decideMark(document, entry, key) {
    if (entry?.state === 'missing' || entry?.state === 'answered') {
      const s = mk(document)('span', { className: 'decide', textContent: entry.state === 'missing' ? 'page missing' : 'answered' }); s.dataset.testid = `decide-${entry.state}`; return s;
    }
    const n = openOf(entry); const a = entry?.state === 'link' ? pageLink(document, entry, n ? `Decide ${n}` : 'Decide') : ''; if (!a) return '';
    if (n) a.title = `${n} open on this page`; a.setAttribute('aria-label', `Decide, ${key}, opens the page`);
    a.onclick = (e) => e.stopPropagation();
    a.onkeydown = (e) => { e.stopPropagation(); if (e.key === ' ') e.preventDefault(); };
    a.ondragstart = (e) => { e.stopPropagation(); e.preventDefault(); };
    return a;
  }
  // The first line of an open ticket.
  function decideLine(document, entry) {
    const n = openOf(entry); const link = entry?.state === 'link' ? pageLink(document, entry, 'Open the page') : '';
    const text = link ? `Decide${n ? ` (${n} open)` : ''}${entry.question ? `: ${entry.question}` : ''}` : entry?.state === 'missing' ? 'Waits on you. Page missing.' : entry?.state === 'answered' ? 'Answered on the page. Move the ticket.' : '';
    if (!text) return null;
    const el = mk(document); const box = el('div', { className: 'pdecide' }, el('span', { textContent: text }), link); box.dataset.testid = 'decide-line'; return box;
  }
  function tileView(t, now = Date.now(), guest = false, entry = null) {
    const v = cardView(t, now, guest); const b = stopOf(t, guest); const stuck = !guest && !isClosed(t) && Boolean(testingOf(t)?.stuck); const blocked = !isClosed(t) && (Boolean(b) || stuck);
    const blockTitle = stuck && !b ? `Testing: ${testingOf(t).stuckLine.replace(/^R/, 'r')}` : !blocked ? '' : isObj(b) ? `Blocked: ${some(b.what) ? say(b.what) : 'yes'}` : guest ? 'Blocked' : `Blocked: ${say(b)}`;
    const inner = !guest && typeof t.fields?.branch === 'string' ? t.fields.branch : ''; const full = String(t.branch || inner).trim();
    const age = guest ? { text: v.age, title: '' } : { text: agoOf(t.updatedAt, now), title: `Last change ${when(t.updatedAt)}` };
    const title = t.name == null ? '' : String(t.name); const lone = stuck && !b; const who = lone ? 'You' : whoOf(v.next); const whoTitle = lone ? 'testing needs you' : v.next.replace(/^Next: /, ''); const running = t.running > 0 ? t.running : 0;
    return { key: t.key, title, state: v.status, pause: Boolean(v.pause), who, whoTitle, blocked, blockTitle, running, auto: autoOf(t, now),
      ...(entry && !guest ? { decide: entry } : {}),
      branch: full ? { short: full.replace(/^(feature|work)\//, '').replace(/^\d{4}-\d{2}-\d{2}-/, '') || full, full } : null, age: age.text ? age : null,
      label: [t.key, title, v.status, v.pause ? 'pause requested' : '', whoTitle ? `next: ${whoTitle}` : '', blocked ? (lone ? blockTitle.replace(/^T/, 't') : blockTitle.replace(/^Blocked/, 'blocked')) : '', running ? `${running} running` : ''].filter(Boolean).join(', ') };
  }
  // branchNames(full) -> the names the page knows; only a branch that is exactly one of them gets the hover mark.
  function tile(document, t, { now = Date.now(), guest = false, branchNames = () => [], branchHover = false, decide = null } = {}) {
    const v = tileView(t, now, guest, decide); const el = mk(document);
    const state = el('span', { className: 'cstate', textContent: v.state, title: v.pause ? `${v.state}. Pause requested` : v.state }); if (v.pause) state.dataset.pause = '';
    const mark = v.blocked ? el('span', { className: 'cmark', title: v.blockTitle }) : ''; if (mark) mark.dataset.mark = 'blocked';
    const branch = v.branch ? el('span', { className: 'cbranch', textContent: v.branch.short, title: v.branch.full }) : '';
    if (branch && branchHover) { const names = branchNames(v.branch.full) ?? []; if (names.length === 1 && names[0] === v.branch.full) branch.dataset.branch = v.branch.full; }
    // Two parts, so the word can give way before the number. The whole text first: a reader of the element's own text sees "running 2" too.
    const run = v.running ? el('span', { className: 'crun', textContent: `running ${v.running}` }) : '';
    if (run) run.replaceChildren(el('span', { className: 'crw', textContent: 'running ' }), el('span', { className: 'crn', textContent: String(v.running) }));
    const line = (cls, ...kids) => el('span', { className: `cline ${cls}` }, ...kids);
    const why = v.auto ? el('span', { className: 'cauto' + (v.auto.hold ? ' hold' : ''), textContent: v.auto.reason, title: v.auto.title }) : '';
    const card = el('div', { className: 'card' + (v.blocked ? ' blocked' : t.status === 'waiting_owner' ? ' you' : '') + (v.running ? ' running' : ''), tabIndex: 0, role: 'button', title: 'Click to open. Hover or press Space for a quick look.' },
      line('c1', el('span', { className: 'id', textContent: v.key }), v.title ? el('span', { className: 'ctitle', textContent: v.title, title: v.title }) : ''),
      line('c2', state, v.who ? el('span', { className: 'cwho' + (v.who === 'You' ? ' you' : ''), textContent: v.who, title: v.whoTitle }) : '', mark, decideMark(document, v.decide, t.key), run, v.auto?.hold ? why : ''),
      v.auto && !v.auto.hold ? line('c2b', why) : '', // a red reason is read whole
      line('c3', branch, v.age ? el('span', { className: 'cage', textContent: v.age.text, title: v.age.title }) : ''));
    card.setAttribute('aria-label', v.label); return card;
  }

  // Pictures a ticket lists. served: files on the desk's machine, asked for by number (src/ticket-shots.mjs keeps the same
  // rule and order). inline: addresses the page draws itself. named: everything else, which is only text.
  const SHOT_KEYS = ['liveShots', 'screenshotFiles', 'shots', 'designShots', 'beforeAfter', 'screenshots']; const SHOT_MAX = 60;
  const baseName = (x) => x.split('/').pop();
  function shotRows(t) {
    const served = [], inline = [], named = []; const seen = new Set();
    for (const k of SHOT_KEYS) {
      const v = t.fields?.[k];
      for (const x of Array.isArray(v) ? v : [v]) {
        const text = say(x).trim(); if (!text) continue;
        const file = typeof x === 'string' && /^(\/|~\/)\S+\.png$/i.test(text);
        if (file && seen.has(text)) continue; if (file) seen.add(text);
        if (file && served.length < SHOT_MAX) served.push({ k, n: served.length, name: baseName(text), text });
        else if (typeof x === 'string' && /^(data:image\/|https?:\/\/)/.test(text)) inline.push({ k, src: text });
        else named.push({ k, name: (/^\S*\/\S+$/.test(text) && baseName(text)) || text.slice(0, SHOT_MAX), text: say(x) });
      }
    }
    return { served, inline, named };
  }
  const shotList = (t) => { const s = shotRows(t); return { served: s.served.map(({ n, name }) => ({ n, name })), inline: s.inline.map((x) => x.src), named: s.named.map(({ name, text }) => ({ name, text })) }; };

  const asksLine = (n) => (n === 1 ? '1 ask waits on you' : `${n} asks wait on you`);
  const OLD_COPY = 'Older copy. Open the ticket again.';
  const NO_WORD = 'Waiting on you. No word recorded.';
  // The quick look: enough to know a ticket without opening it. The same order as the drawer: what waits on you, the state, the words, the history.
  function quickLook(document, t, { guest = false, decide = null } = {}) {
    const el = mk(document); const v = tileView(t, Date.now(), guest); const needs = needsOf(t, guest);
    const first = String(t.ownerWords ?? '').split('\n').find((l) => l.trim()) ?? ''; const prompt = String(t.prompt ?? '');
    const top = needs?.items.find((x) => x.tone === 'critical') ?? needs?.items[0];
    const line = top?.k === 'testVerdict' ? `Testing: ${top.what.replace(/^R/, 'r')}` : top ? `${top.tone === 'critical' ? 'Blocked' : 'Needs you'}: ${top.what}${top.word ? `. Say: ${top.word}` : ''}` : needs?.waiting ? NO_WORD : needs?.asks ? asksLine(needs.asks) : '';
    const block = line ? el('div', { className: 'qblock', textContent: line }) : ''; if (block) block.dataset.tone = needs.tone;
    return el('div', { className: 'quick' },
      el('div', { className: 'qhead' }, el('span', { className: 'key', textContent: t.key }), ' ', el('b', { textContent: t.name ?? '' })), block, guest ? '' : decideMark(document, decide, t.key),
      el('div', { className: 'qstat', textContent: [v.state, v.who, guest ? '' : v.age?.text].filter(Boolean).join(' | ') }),
      first ? el('div', { className: 'quote', textContent: first }) : '',
      prompt ? el('div', { className: 'qtext', textContent: prompt.length > 160 ? prompt.slice(0, 157).trimEnd() + '...' : prompt }) : el('div', { className: 'muted', textContent: 'No prompt yet' }),
      el('ol', { className: 'timeline' }, ...(t.history ?? []).slice(-3).reverse().map((h) => el('li', {}, el('span', { className: 'who', textContent: h.who }), ' ', historyLine(h)))));
  }

  const ORDER = ['inbox', 'ready', 'building', 'paused', 'review', 'waiting_owner', 'done'];
  const mk = (document) => (tag, props = {}, ...kids) => { const n = document.createElement(tag); Object.assign(n, props); for (const k of kids) if (k !== '' && k != null) n.append(k); return n; };
  // A move to Paused from Building is a request: the manager saves the agent's work first, then the store allows it.
  const pauseAsk = (t, to, w) => to === 'paused' && t.status === 'building' && !w.ok && w.code === 'no_pause_file';

  // ---- Close and Reopen of an answered junior issue (T-0393) ----
  // Delta 2026-12-29 (T-0393): doorHint only guesses from the ticket; the store decides (GET .../moves). The patterns are those of src/store.mjs.
  const ANSWER_LINE = /^Owner answer \d{2}-\d{2}: [A-H](?: \([^)\n]*\))?\.?[ \t\r]*$/gm;
  const hasText = (v) => typeof v === 'string' && /[\p{L}\p{N}\p{P}\p{S}]/u.test(v);
  const hexId = (v) => typeof v === 'string' && /^[0-9a-f]{7,40}$/i.test(v.trim());
  function doorHint(t) {
    const f = t?.fields ?? {};
    if (t?.status === 'done') return hasText(f.closedBy) ? 'reopen' : null;
    if (t?.status === 'waiting_owner' && t.category !== 'Junior issue') return 'close'; // the owner's Close of a finished ticket (31 Dec)
    if (t?.category !== 'Junior issue' || isClosed(t) || !hasText(f.objective) || !hasText(f.blocker)) return null;
    const answered = hasText(f.answer) || hasText(f.designPick) || String(t.ownerWords ?? '').match(ANSWER_LINE) || hexId(f.live) || hexId(f.deployed);
    return answered ? 'close' : null;
  }
  // w: the entry of GET .../moves for the target column. One line, the words of the confirm.
  function doorLine(t, w) {
    if (w?.door === 'reopen') return `Reopen ${t.key}? It goes back to Inbox.`;
    const parts = [`Close ${t.key}?`];
    if (w?.by === 'fields.answer') parts.push(`Answer: ${w.shown}.`);
    else if (w?.by === 'fields.designPick') parts.push(w.auto ? `Design pick: ${w.shown}, picked automatically, not by the owner.` : `Design pick: ${w.shown}.`);
    else if (w?.by === 'ownerWords') parts.push(`${w.shown}.`);
    if (w?.live) parts.push(`Fix live: ${w.live}.`); else if (t.category === 'Junior issue' || w?.by) { if (w?.by !== 'owner') parts.push('Fix not live.'); }
    if (t.running > 0) parts.push(`${t.running} ${t.running === 1 ? 'agent' : 'agents'} running on it.`);
    return parts.join(' ');
  }

  // "Move to": every other column with the store's answer; a refused one is shown with its reason and cannot be picked.
  function moveMenu(document, t, where, onPick) {
    const el = mk(document);
    return el('div', { className: 'menu movemenu' }, el('b', { className: 'mhead', textContent: `Move ${t.key} to` }),
      ...ORDER.filter((to) => to !== t.status).map((to) => {
        const w = where[to] ?? { ok: false, reason: 'Not a next step' }; const ask = pauseAsk(t, to, w); const ok = w.ok || ask;
        return el('button', { className: ok ? 'mok' : 'mno', disabled: !ok, title: ok ? '' : w.reason,
          textContent: ask ? 'Paused: ask the manager to pause' : w.door ? (w.door === 'close' ? `Done: close the ${w.by === 'owner' ? 'ticket' : 'issue'}` : 'Inbox: reopen') : ok ? LABEL[to] : `${LABEL[to]}: ${w.reason}`, onclick: ok ? () => onPick(to) : null });
      }));
  }

  // The Pause sheet: what will happen, in the transition table's own words, before the request is sent.
  function pauseSheet(document, t, row, { confirm, cancel }) {
    const el = mk(document); const shows = String(row?.shows ?? 'The manager asks the agent to save its work to a pause file, then stops it. Nothing is deleted.').replaceAll('{key}', t.key);
    return el('div', { className: 'sheet' },
      el('h3', { textContent: `Pause ${t.key}: ${t.name}` }),
      el('p', { textContent: shows }),
      el('p', { className: 'muted', textContent: 'The card shows Pause requested until the pause file is linked; then it moves to Paused.' }),
      el('div', { className: 'row' }, el('button', { className: 'go', textContent: 'Ask the manager to pause', onclick: confirm }), el('button', { textContent: 'Cancel', onclick: cancel })));
  }

  // An answer that started before a later asks save must not bring back the older asks. A copy without a key keeps the held one.
  const mergeNewer = (had, got) => {
    const keep = (had.fields?.asksRev ?? 0) > (got.fields?.asksRev ?? 0);
    return { ...had, ...got, fields: !got.fields ? had.fields : keep ? { ...got.fields, asks: had.fields.asks, asksRev: had.fields.asksRev } : got.fields };
  };
  const older = (a, b) => Date.parse(a?.updatedAt ?? '') < Date.parse(b?.updatedAt ?? ''); // no date on one side: not older
  const isLong = (v) => v.length > 200 || v.split('\n').length > 3;
  const isLink = (v) => /^https?:\/\/\S+$/.test(v);
  const day = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? when(v) : say(v));

  // guest() -> true: only what the panel showed before T-0324. live(key) -> { running, tokensSpent } of the board the page holds.
  // shot(key, n) -> the answer (a fetch Response) of picture n of a ticket, asked with the person's name; without it the browser asks by itself.
  // onOpen(key): a ticket was put on screen; onClose(): the drawer went away. The panel never asks the desk by itself for newer data:
  // the page hands it over with update().
  function create({ document, api, moves, isOwner, readOnly = () => false, onChange = () => {}, confirm = (q) => root.confirm(q), requestPause = null, showInGraph = null, branchNames = () => [],
    guest = () => false, live = () => null, github = () => null, shot = null, decide = () => null, onOpen = () => {}, onClose = () => {} }) {
    const el = (tag, props = {}, ...kids) => {
      const n = document.createElement(tag); const { dataset, ...rest } = props; Object.assign(n, rest);
      if (dataset) Object.assign(n.dataset, dataset); for (const k of kids) if (k !== '' && k != null) n.append(k); return n;
    };
    const head = el('header', { className: 'phead' }); const body = el('div', { className: 'pbody' }); // kept for the panel's life: a redraw swaps their children only
    const panel = el('aside', { className: 'panel', dataset: { role: 'panel' } }, head, body);
    let ticket = null; const editing = new Map(); // field key -> { f, input, original, error }

    // ---- which control has the focus, by a name that outlives a redraw ----
    const controls = new Map(); let focusKey = null; let drawing = false;
    // pressing: a button is held down and its click has not come yet; a redraw then would take the button away and lose the press.
    let pressing = false; let owed = false; const soon = (fn) => (root.setTimeout ? root.setTimeout(() => fn(), 0) : Promise.resolve().then(fn));
    function ctl(name, n, onBlur = null) {
      controls.set(name, n);
      n.addEventListener('focus', () => { if (drawing) return; focusKey = name; if (held) flush(); });
      n.addEventListener('blur', (ev) => { if (drawing) return; if (focusKey === name) focusKey = null; onBlur?.(ev); }); // a node a redraw takes out also blurs: not the person's act
      return n;
    }

    // ---- newer data while a person is at work (T-0324) ----
    // held: the newest copy that may not land yet. notice: a refusal (or "reloaded") line nobody has acted after yet.
    let held = null; let notice = null; let moveMsg = ''; let moveErr = null; let menu = null; let pill = null; let drawnLive = '';
    let behind = false; // the last copy came without a history (a board ticket): history and claims are of an older one, and the drawer says so
    const liveOf = (key) => { const x = live(key); return { running: x?.running > 0 ? x.running : 0, tokensSpent: x?.tokensSpent > 0 ? x.tokensSpent : 0, decide: guest() ? null : decide(key) ?? null }; };
    const busy = () => editing.size > 0 || asksDraft !== null || asksRefused || Boolean(focusKey?.startsWith('ask:')) || Boolean(newAsk?.value) || menu !== null || notice !== null || pressing;
    const land = (t) => { if (t.history) behind = false; else if (older(ticket, t)) behind = true; ticket = mergeNewer(ticket, t); };
    // At the end of each act of the person: what was held lands now, unless something else is still open. draw: the act itself changed the picture.
    function flush(draw = false) {
      if (!ticket) return; if (pressing) { owed ||= draw; return; }
      draw ||= owed; owed = false;
      if (held && !busy()) { const t = held; held = null; if (!older(t, ticket)) { land(t); draw = true; } }
      if (draw) render();
    }
    // Newer data for the ticket on screen. force: a person asked for it (open, openKey), so it is drawn even when it looks the same.
    function take(t, force = false) {
      if (!ticket || !t || t.key !== ticket.key || older(t, ticket) || (held && older(t, held))) return false;
      if (held && older(held, ticket)) held = null;
      const same = !held && t.updatedAt === ticket.updatedAt && (t.fields?.asksRev ?? 0) === (ticket.fields?.asksRev ?? 0) && JSON.stringify(liveOf(t.key)) === drawnLive;
      if (same && !force) return false;
      if (busy()) { held = held ? mergeNewer(held, t) : t; return false; }
      land(held ? mergeNewer(held, t) : t); held = null; render(); return true;
    }
    const within = (x, tags) => { for (; x && x !== panel; x = x.parentNode ?? x.parent) if (tags.includes(x.tagName)) return x; return null; };
    const PRESS = ['BUTTON', 'A', 'SUMMARY']; // A refusal line goes with the first act that STARTS after it came: a key or button that goes down. The click that ends a press
    // is part of that press, so an answer that comes inside it is still read. A click with no press before it (a screen reader) is an act.
    let begun = false; const read = () => { if (notice) { notice = null; owed = true; } }; // the line goes with the redraw, after the click: nothing moves under a button that is held down
    const starts = () => { begun = true; read(); }; const ends = (ev) => { if (!begun && notice?.by !== ev) read(); begun = false; };
    const released = () => soon(() => { begun = false; if (pressing) { pressing = false; flush(); } }); // let go without a click
    panel.addEventListener('mousedown', (ev) => { starts(); pressing = Boolean(within(ev.target, PRESS)); if (!within(ev.target, ['INPUT', 'SELECT'])) flush(); }); // an input tells by its focus
    panel.addEventListener('click', (ev) => { ends(ev); pressing = false; if (within(ev.target, ['SUMMARY'])) soon(flush); else flush(); }); // a fold opens after its click
    panel.addEventListener('keydown', (ev) => { starts(); pressing = ['Enter', ' '].includes(ev.key) && Boolean(within(ev.target, PRESS)); flush(); });
    document.addEventListener('mouseup', released); document.addEventListener('keyup', released);

    // ---- one field, edited in place ----
    // An edit stays pending until the desk answers, so Close or another ticket waits for it (and asks if refused).
    function save(key) {
      const e = editing.get(key); if (!e) return Promise.resolve(true); if (e.pending) return e.pending;
      const raw = e.input.value; const v = !e.f.required && raw.trim() === '' ? null : raw;
      if (raw === e.original) { editing.delete(key); flush(true); return Promise.resolve(true); }
      const forKey = ticket.key;
      e.pending = (async () => {
        try {
          const saved = await api('PATCH', `/api/tickets/${forKey}`, patchFor(e.f, v)); const mine = editing.get(key) === e;
          const more = mine && e.input.value !== raw; // typed on while the desk answered: the edit stays open with the new text
          if (more) { e.pending = null; e.original = raw; e.error = ''; } else if (mine) editing.delete(key);
          if (ticket?.key !== forKey) return true; // the panel moved on: never mix tickets
          ticket = mergeNewer(ticket, saved); onChange(ticket); flush(true); return more && focusKey !== `field:${key}` ? save(key) : true;
        } catch (err) { e.pending = null; e.error = err.message; if (editing.get(key) === e && boxes.get(key)) boxes.get(key).err.textContent = err.message; return false; }
      })();
      return e.pending;
    }
    const boxes = new Map();

    // Delta 2026-12-24 (T-0240): each branch name in the two branch fields is its own span, so the page can show what the
    // branch is for. Whole tokens only: "dev" is not marked inside "develop-x". Null = no name, the value stays plain text.
    function branchPieces(f, v) {
      if ((f.key !== 'branch' && f.key !== 'finalBranch') || v == null || v === '') return null;
      const names = new Set(branchNames(String(v))); if (!names.size) return null;
      return String(v).split(/([\s,+]+)/).map((x) => (names.has(x) ? el('span', { dataset: { branch: x }, textContent: x }) : x));
    }

    const canEdit = (f) => !readOnly() && (!f.owner || isOwner()); // Delta 2026-12-25 (T-0269): a view user reads the fields
    const stored = (f) => (f.key in HEAD ? ticket[f.key] : valueOf(ticket, f));
    const isEmpty = (f) => { const v = stored(f); return v == null || v === ''; };
    function editable(f, render_as = 'span') {
      const allowed = canEdit(f); const v = stored(f); const empty = isEmpty(f); const e = editing.get(f.key);
      const shown = empty ? el('span', { className: 'muted', textContent: allowed && !f.required ? `+ ${f.label}` : 'Not set' })
        : f.link && isLink(String(v)) ? el('a', { href: String(v), target: '_blank', rel: 'noopener', textContent: String(v) }) : say(v);
      const pieces = branchPieces(f, v); const name = `field:${f.key}`;
      const value = el(allowed ? 'button' : render_as, { className: 'value' + (allowed ? ' edit' : ''), dataset: { role: 'value', k: f.inFields ? `f.${f.key}` : f.key }, title: allowed ? 'Click to edit' : readOnly() ? '' : 'Only an owner records this' }, ...(pieces ?? [shown]));
      if (pieces) { value.dataset.branchRow = ''; if (!allowed && render_as === 'span') value.setAttribute('tabindex', '0'); }
      const err = el('div', { className: 'err', dataset: { role: 'error' }, textContent: e?.error ?? '' });
      // An open edit outlives every redraw: the same input, its text and its refusal.
      const box = el('div', { className: 'fv', dataset: { field: f.key, editable: allowed ? 'yes' : 'no' } }, e ? e.input : value, autoBadge(document, ticket, f.key), e || empty ? '' : cut(name, value, say(v)), err);
      boxes.set(f.key, { box, err }); if (e) controls.set(name, e.input); else if (allowed) ctl(name, value);
      if (allowed) value.onclick = (ev) => {
        if (ev?.target?.tagName === 'A') return; // a link opens, it does not edit
        const original = v == null ? '' : String(v);
        const input = ctl(name, el('input', { value: original, className: 'inline', ariaLabel: f.label }), () => save(f.key));
        input.addEventListener('keydown', async (k) => {
          if (k.key === 'Enter') { k.preventDefault?.(); await save(f.key); }
          if (k.key === 'Escape') { k.stopPropagation(); editing.delete(f.key); flush(true); } // cancels the edit, keeps the panel
        });
        editing.set(f.key, { f, input, original, error: '' }); value.replaceWith ? value.replaceWith(input) : box.replaceChildren(input, err);
        input.focus(); input.select?.();
      };
      return box;
    }

    // ---- the state and its move menu ----
    function dropMenu() { if (!menu) return; const m = menu; menu = null; root.DeskOverlay.forget(m); m.remove(); }
    function refuseMove(text, by) { moveMsg = text; notice = { by }; if (moveErr) moveErr.textContent = text; }
    function statusPill() {
      if (!notice) moveMsg = '';
      moveErr = el('div', { className: 'err', dataset: { role: 'error-status' }, textContent: moveMsg });
      if (menu && pill) { controls.set('pill', pill.children[0]); return [pill, moveErr]; } // an open menu is not taken away under the pointer
      const button = ctl('pill', el('button', { className: `pill s-${ticket.status}`, dataset: { role: 'status' }, textContent: LABEL[ticket.status] ?? ticket.status, title: readOnly() ? '' : 'Move this ticket' }));
      const wrap = pill = el('div', { className: 'statuswrap' }, button);
      if (!readOnly()) button.onclick = () => {
        if (menu) { root.DeskOverlay.close(menu); return; }
        // The board's latest copy of the store's moves, less Repeat: that needs the original ticket (desk move T-n duplicate T-original).
        const next = ((typeof moves === 'function' ? moves() : moves)[ticket.status] ?? []).filter((to) => to !== 'duplicate');
        const m = menu = el('div', { className: 'menu', dataset: { role: 'moves' } },
          ...(next.length ? next.map((to) => el('button', { textContent: LABEL[to] ?? to, onclick: async (ev) => {
            dropMenu(); const forKey = ticket.key;
            if (to === 'paused' && ticket.status === 'building' && requestPause) return requestPause(ticket); // through the Pause sheet
            if (to === 'done' && doorHint(ticket) === 'close' && (ticket.category === 'Junior issue' || !(hasText(ticket.finalBranch) || ticket.fields?.pr))) return pressDoor('close', ev); // Delta 2026-12-29 (T-0393): the same question as the button
            try {
              const moved = await api('POST', `/api/tickets/${forKey}/move`, { to }); if (ticket?.key !== forKey) return;
              ticket = mergeNewer(ticket, moved); moveMsg = ''; notice = null; onChange(ticket); flush(true);
            } catch (e) { if (ticket?.key === forKey) refuseMove(e.message, ev); }
          } })) : [el('span', { className: 'muted', textContent: 'No moves from here' })]));
        wrap.append(m); root.DeskOverlay.open(m, { close: () => { m.remove(); if (menu === m) menu = null; soon(flush); }, anchor: button });
      };
      return [wrap, moveErr]; // the refusal goes on its own line under the header row
    }

    // Delta 2026-12-29 (T-0393): the Close issue / Reopen button. One press asks the store, then the person, then moves.
    let doorRunning = false;
    function doorButton() {
      const kind = readOnly() ? null : doorHint(ticket); if (!kind) return null;
      return ctl('door', el('button', { textContent: kind !== 'close' ? 'Reopen' : ticket.category === 'Junior issue' ? 'Close issue' : 'Close ticket', dataset: { role: 'door' }, onclick: (ev) => pressDoor(kind, ev) }));
    }
    async function pressDoor(kind, ev) {
      if (doorRunning) return; doorRunning = true; const forKey = ticket.key; const to = kind === 'close' ? 'done' : 'inbox';
      try {
        let w; try { w = (await api('GET', `/api/tickets/${forKey}/moves`))[to]; } catch (e) { if (ticket?.key === forKey) refuseMove(e.message, ev); return; }
        if (ticket?.key !== forKey) return;
        if (!w?.ok || (w.door !== kind && !(kind === 'close' && ticket.category !== 'Junior issue'))) return refuseMove(w?.reason ?? 'Not a next step', ev);
        if (!confirm(doorLine({ ...ticket, running: liveOf(forKey).running }, w))) return;
        try {
          const moved = await api('POST', `/api/tickets/${forKey}/move`, { to, door: kind }); if (ticket?.key !== forKey) return;
          land(moved); moveMsg = ''; notice = null; onChange(ticket); flush(true);
        } catch (e) { if (ticket?.key === forKey) refuseMove(e.message, ev); return; }
        try { const fresh = await api('GET', `/api/tickets/${forKey}`); if (ticket?.key !== forKey) return; land(fresh); flush(true); } catch { /* the close is done; the next beat shows it */ }
      } finally { doorRunning = false; }
    }

    // ---- texts, rows and folds ----
    // Δ 2026-12-13 (T-0122): long parts fold under a one-line title; the open ones (and every More) are kept while the same ticket is shown.
    const openFolds = new Set(); let foldKey = null; const folds = new Map(); // folds: the ones on screen
    const readFolds = () => { for (const [key, d] of folds) if (d.open) openFolds.add(key); else openFolds.delete(key); folds.clear(); };
    const fold = (key, title, ...kids) => foldIn('pcard fold', key, title, ...kids);
    const foldIn = (cls, key, title, ...kids) => {
      const d = el('details', { className: cls, dataset: { fold: key } }, ctl(`fold:${key}`, el('summary', { textContent: title })), ...kids);
      folds.set(key, d); d.open = openFolds.has(key); d.addEventListener('toggle', () => { if (folds.get(key) !== d) return; if (d.open) openFolds.add(key); else openFolds.delete(key); flush(); });
      return d;
    };
    // A long text is cut by the style sheet only, so every character stays in the page; More shows it.
    function cut(id, node, text) {
      if (!isLong(text)) return ''; const key = `more:${id}`; const cls = node.className; const b = ctl(key, el('button', { className: 'more' }));
      const show = () => { const open = openFolds.has(key); node.className = open ? cls : `${cls} clamp`; b.textContent = open ? 'Less' : 'More'; b.setAttribute('aria-expanded', String(open)); };
      b.onclick = () => { if (openFolds.has(key)) openFolds.delete(key); else openFolds.add(key); show(); }; show(); return b;
    }
    // One stored value as nodes: a link when it is an address, else its text with More when long. id: its name for More when k is drawn twice.
    function val(k, v, { cls = 'text', id = k, before = '' } = {}) {
      const text = say(v); if (isLink(text) && !before) return [el('a', { href: text, target: '_blank', rel: 'noopener', textContent: text, dataset: { k } })];
      const n = el('div', { className: cls, dataset: { k } }, before ? el('b', { textContent: before }) : '', text); return [n, cut(id, n, text)];
    }
    const row = (label, ...kids) => { const has = kids.flat().filter((x) => x !== '' && x != null); return has.length ? { label, has } : null; };
    const line = (label, k, v, opts) => (say(v).trim() ? row(label, ...val(k, v, opts)) : null);
    const field = (f) => { return !isEmpty(f) || f.required ? { label: f.label, box: editable(f) } : null; };
    // The empty fields an editor may fill, on one line at the end of their section. Anybody else sees no empty field.
    const addRow = (fields, ...more) => { const open = [...fields.filter((f) => !f.required && isEmpty(f) && canEdit(f)).map((f) => editable(f)), ...more.filter(Boolean)]; return open.length ? el('div', { className: 'addrow' }, ...open) : null; };
    // Rows that follow each other share one grid.
    function layout(parts) {
      const out = []; let grid = null;
      for (const p of parts.flat()) {
        if (!p) continue; if (!p.label) { out.push(p); grid = null; continue; }
        if (!grid) out.push(grid = el('div', { className: 'grid' })); grid.append(el('span', { className: 'fl', textContent: p.label }), p.box ?? el('div', { className: 'fv' }, ...p.has));
      }
      return out;
    }
    function section(id, ...parts) {
      const kids = layout(parts); const { label } = CATS.find((c) => c.id === id); if (!kids.length) return '';
      const n = id === 'history' ? foldIn('pcard cat fold', 'history', label, ...kids) : el('section', { className: 'pcard cat' }, el('h3', { className: 'cath', textContent: label }), ...kids);
      n.dataset.cat = id; return n;
    }

    // Δ 2026-12-22 (T-0214): the agent a prompt was copied from; gone once somebody else has written the prompt.
    const promptFrom = (t) => { const f = t.fields?.promptFrom; const last = (t.history ?? []).findLast((h) => h.action === 'updated' && h.detail && 'prompt' in h.detail);
      return f?.agent && t.prompt && (!last || last.who === f.by) ? el('div', { className: 'muted pfrom', textContent: `Prompt from ${f.agent}`, dataset: { k: 'f.promptFrom' } }) : ''; };

    // ---- the asks of the owner's message ----
    // Shown as T-00xx.n and edited in place. Edits go into one draft list and are saved one after the other, each with
    // every edit so far; Close and another ticket wait for them, and ask if refused. A redraw shows the draft, not the stored list.
    let asksDraft = null; let asksBase = 0; let asksQueue = Promise.resolve(); let asksSaving = 0; let asksRefused = false; let asksMsg = ''; let asksErr = null;
    let asksOpen = false; // '+ Ask' was pressed on a ticket with no asks
    let cells = []; let newAsk = null; // the cells on screen: { n, part, input, drawn, sent }, and the box for a new ask
    const asksOf = (t) => [].concat(t?.fields?.asks ?? []);
    const draft = () => { if (!asksDraft) { asksDraft = asksOf(ticket).map((a) => ({ ...a })); asksBase = ticket.fields?.asksRev ?? 0; } return asksDraft; };
    const typedIn = (c) => c.input.value !== c.drawn && c.input.value !== c.sent; // text the desk was never asked to save
    const sayAsks = (text) => { asksMsg = text; if (asksErr) asksErr.textContent = text; };
    function saveAsks(forKey, by) {
      asksSaving++;
      const run = asksQueue.then(async () => {
        try {
          if (ticket?.key !== forKey || !asksDraft) return;
          // asksBase: the asks version this list was made from; the desk refuses it if someone changed the asks since.
          const saved = await api('PATCH', `/api/tickets/${forKey}`, { fields: { asks: asksDraft.map((a) => ({ ...a })) }, asksBase });
          if (ticket?.key !== forKey) return; // the panel moved on: never mix tickets
          asksRefused = false; sayAsks(''); ticket = mergeNewer(ticket, saved); asksBase = ticket.fields?.asksRev ?? 0; onChange(ticket);
          if (run === asksQueue) { asksDraft = null; flush(true); } // the last save in line redraws
        } catch (e) {
          if (ticket?.key !== forKey) return;
          if (e.code === 'stale_asks' || e.reason === 'Asks changed, reload') { // someone else changed them: show theirs, drop ours
            let fresh = null; try { fresh = await api('GET', `/api/tickets/${forKey}`); } catch {}
            if (ticket?.key !== forKey) return;
            if (fresh) { ticket = { ...ticket, ...fresh }; behind = false; asksDraft = null; asksRefused = false; notice = { by }; asksMsg = 'Someone else changed these asks; reloaded. Make your change again.'; onChange(ticket); flush(true); return; }
          }
          asksRefused = true; sayAsks(e.message);
        } finally { asksSaving--; }
      });
      asksQueue = run; return run;
    }
    function changeCell(forKey, c, by) {
      if (ticket?.key !== forKey) return Promise.resolve();
      const value = c.input.value ?? ''; const a = draft().find((x) => x.n === c.n); if (a) a[c.part] = value; c.sent = value; return saveAsks(forKey, by);
    }
    // With no asks there is no box, only a '+ Ask' beside the other + words; a press opens the box, ready to type.
    const asksShown = (t) => asksOpen || asksDraft !== null || asksRefused || asksOf(t).length > 0 || Boolean(newAsk?.value) || (notice !== null && asksMsg !== '');
    function plusAsk() {
      return el('div', { className: 'fv' }, ctl('plus ask', el('button', { className: 'value edit', title: 'Add an ask of the same message', onclick: () => {
        asksOpen = true; focusKey = 'ask:new'; pressing = false; render(); newAsk?.scrollIntoView?.({ block: 'nearest' });
      } }, el('span', { className: 'muted', textContent: '+ Ask' }))));
    }
    function asksCard(t) {
      if (!asksShown(t)) { cells = []; newAsk = null; asksErr = null; asksMsg = ''; return null; }
      const asks = asksDraft ?? asksOf(t); const lost = cells.filter(typedIn); const begun = newAsk?.value ?? ''; cells = [];
      if (!asksRefused && !notice) asksMsg = '';
      asksErr = el('div', { className: 'err', dataset: { role: 'asks-error' }, textContent: asksMsg });
      const cell = (n, part, input) => {
        const c = { n, part, input, drawn: input.value, sent: null }; cells.push(c); input.disabled = readOnly();
        const typed = lost.find((x) => x.n === n && x.part === part); if (typed) input.value = typed.input.value; // a redraw keeps what is being typed
        input.addEventListener('change', (ev) => (drawing || (!asksRefused && c.sent === input.value) ? undefined : changeCell(t.key, c, ev))); // taken out by a redraw, or sent by Close just before
        return ctl(`ask:${n}:${part}`, input, (ev) => {
          if (cells.includes(c) && typedIn(c)) { changeCell(t.key, c, ev); return; }
          if (!(ev?.relatedTarget && panel.contains(ev.relatedTarget))) flush(); // on its way to another control of the drawer: that one's focus lets the data land
        });
      };
      // Esc in a cell: back to the stored text, and a refused change of that cell is dropped with it.
      const undo = (c) => {
        const was = asksOf(ticket).find((x) => x.n === c.n)?.[c.part] ?? ''; c.input.value = was; c.sent = was; if (!asksDraft || asksSaving) return;
        const a = asksDraft.find((x) => x.n === c.n); if (a) a[c.part] = was; const real = asksOf(ticket);
        const equal = asksDraft.length === real.length && asksDraft.every((x, i) => Object.keys({ ...x, ...real[i] }).every((k) => (x[k] ?? '') === (real[i][k] ?? '')));
        if (equal) { asksDraft = null; asksRefused = false; sayAsks(''); }
      };
      const pick = (n, part, value, options) => { const s = el('select', { ariaLabel: part, dataset: { ask: String(n), part } }, ...options.map((o) => el('option', { value: o, textContent: o }))); s.value = value; return cell(n, part, s); };
      const text = (n, part, value) => {
        const i = cell(n, part, el('input', { value: value ?? '', className: 'inline', ariaLabel: part, dataset: { ask: String(n), part } })); const c = cells.at(-1);
        i.addEventListener('keydown', (k) => {
          if (k.key === 'Escape') { k.stopPropagation(); undo(c); flush(); } // cancels the edit, keeps the panel
          if (k.key === 'Enter') { k.preventDefault?.(); i.blur?.(); }
        });
        return i;
      };
      const add = newAsk = ctl('ask:new', el('input', { className: 'inline', placeholder: 'A new ask from the same message', dataset: { part: 'new-item' }, value: begun }), () => flush());
      const addAsk = (ev) => { const d = draft(); d.push({ n: d.reduce((m, a) => Math.max(m, a.n), 0) + 1, item: add.value, who: 'agent', state: 'next', note: '' }); add.value = ''; return saveAsks(t.key, ev); };
      return el('section', { className: 'pcard', dataset: { role: 'asks', k: 'f.asks' } }, el('h4', { textContent: 'Asks in this message' }),
        asks.length ? el('table', { className: 'asks' }, el('tr', {}, ...['ID', 'Item', 'Who', 'State', 'Note'].map((h) => el('th', { textContent: h }))),
          ...asks.map((a) => el('tr', {}, el('td', { className: 'key', textContent: `${t.key}.${a.n}` }), el('td', {}, text(a.n, 'item', a.item)),
            el('td', {}, pick(a.n, 'who', a.who, ['agent', 'owner'])), el('td', {}, pick(a.n, 'state', a.state, ['next', 'doing', 'stuck', 'done'])), el('td', {}, text(a.n, 'note', a.note)))))
          : el('div', { className: 'muted', textContent: 'One ask: this ticket. Add more when one message holds several.' }),
        el('div', { className: 'row', dataset: { change: '' } }, add, ctl('add ask', el('button', { textContent: 'Add ask', onclick: addAsk }))),
        asksErr);
    }

    // ---- pictures ----
    // The desk is asked once a page whether it serves the files a ticket lists; until it says yes there are names only.
    // An <img> cannot say who asks, so a picture is read with shot() when its place comes on the screen, and shown from memory.
    // slots: the places on screen, kept over a redraw so nothing is read twice; a place that goes away gives its memory back.
    let shotsOn = false; let probe = ''; let shotBox = null; const failed = new Set(); const slots = new Map(); const waiting = []; let reading = 0; let eye = null;
    // Delta 2026-12-29 (T-0391): used = the places drawn in this redraw, by Testing and Pictures together, so freeSlots never frees one of them.
    const used = new Set(); let loopFill = null; let loopShots = new Set();
    const shotName = (x) => el('div', { className: 'text', textContent: x.name, title: x.text, dataset: { k: `f.${x.k}` } });
    // One listed picture: its place (read when on screen) or, when it cannot be shown, its file name. bad: called when the route refuses it.
    // at: the place that shows it (a Testing row), so one file named by several lines has a place of its own under each.
    function one(x, bad = null, at = '') {
      if (!shotsOn || failed.has(x.text)) return shotName(x); const key = ticket.key; const id = `${key} ${x.n} ${x.text} ${at}`; used.add(id); if (slots.has(id)) { const old = slots.get(id); old.bad = bad; return old.node; }
      const alt = `${key} picture ${x.n + 1}`; const s = { key, n: x.n, text: x.text, alt, url: null, gone: false, bad };
      s.fail = () => { if (s.gone) return; failed.add(x.text); s.node.replaceChildren(shotName(x)); s.gone = true; slots.delete(id); release(s); shotBox?.fillRest(); s.bad?.(); };
      s.node = el('div', { className: 'shotslot' }, shot ? shotName(x) : imgOf(alt, `/api/tickets/${key}/shot?n=${x.n}`, s.fail)); slots.set(id, s); if (shot) look(s); return s.node;
    }
    const refill = () => { loopFill?.(); shotBox?.fill(); freeSlots(used); };
    const imgOf = (alt, src, onerror) => el('img', { className: 'shot', loading: 'lazy', alt, onerror, src });
    function freeSlots(keep = new Set()) {
      for (const [id, x] of slots) if (!keep.has(id)) { slots.delete(id); x.gone = true; eye?.unobserve(x.node); release(x); }
    }
    // One file read once for every place that shows it (a joined picture may be named by several lines): the first place on screen reads it,
    // the others use the same address; it is given back when the last place goes.
    const blobs = new Map();
    function release(x) { const b = blobs.get(x.text); x.url = null; if (!b) return; b.refs.delete(x); if (!b.refs.size) { if (b.url) root.URL.revokeObjectURL(b.url); blobs.delete(x.text); } }
    function blobFor(x) {
      let b = blobs.get(x.text);
      if (!b) { b = { url: null, refs: new Set(), wait: null }; blobs.set(x.text, b);
        b.wait = (async () => { const res = await shot(x.key, x.n); const blob = res?.ok ? await res.blob() : null; if (blob) { const url = root.URL.createObjectURL(blob); if (blobs.get(x.text) === b && b.refs.size) b.url = url; else root.URL.revokeObjectURL(url); } return b.url; })().catch(() => null); }
      b.refs.add(x); return b;
    }
    function look(x) { // read it when it is on the screen
      if (!root.IntersectionObserver) { waiting.push(x); readNext(); return; }
      eye ??= new root.IntersectionObserver((seen) => { for (const e of seen) { const y = e.isIntersecting && [...slots.values()].find((z) => z.node === e.target); if (y) { eye.unobserve(y.node); waiting.push(y); } } readNext(); });
      eye.observe(x.node);
    }
    function readNext() { // two at a time: the desk's other answers are not held up by a long list
      while (reading < 2 && waiting.length) { const x = waiting.shift(); if (!x.gone) { reading++; readShot(x).finally(() => { reading--; readNext(); }); } }
    }
    async function readShot(x) {
      try {
        const b = blobFor(x); const url = b.url ?? await b.wait; if (x.gone) return; if (!url) { x.fail(); return; }
        x.url = url; x.node.replaceChildren(imgOf(x.alt, url, x.fail));
      } catch { if (!x.gone) x.fail(); }
    }
    function askShots(key) {
      if (probe) return; probe = 'asked'; // 'asked' stays after an answer; 'failed': the next opening of a ticket asks again
      api('GET', `/api/tickets/${key}/shot`).then((r) => { shotsOn = r?.on === true; if (shotsOn && ticket) refill(); }, () => { probe = 'failed'; });
    }
    function pictures(t, onlyOld) {
      const all = shotRows(t); const { served, inline, named } = onlyOld ? { served: [], inline: all.inline.filter((x) => x.k === 'screenshots'), named: [] } : { ...all, served: all.served.filter((x) => !loopShots.has(x.text)) }; if (!served.length && !inline.length && !named.length) return null; // a picture drawn in Testing is not drawn here
      const name = (x) => el('div', { className: 'text', textContent: x.name, title: x.text, dataset: { k: `f.${x.k}` } });
      const box = el('div', { className: 'shots' });
      const rest = el('div', {}); // what cannot be shown; filled by itself, so a late failure touches nothing else
      const fillRest = () => { const lost = [...named, ...(shotsOn ? served.filter((x) => failed.has(x.text)) : [])];
        rest.replaceChildren(lost.length ? fold('notshown', `Not shown (${lost.length})`, ...lost.map((x) => el('div', { className: 'text', textContent: x.text, dataset: { k: `f.${x.k}` } }))) : ''); };
      const fill = () => {
        box.replaceChildren(...served.slice(0, 2).map((x) => one(x)), served.length > 2 ? fold('shots', `All pictures (${served.length})`, ...served.slice(2).map((x) => one(x))) : '',
          ...inline.map((x) => el('img', { className: 'shot', src: x.src, alt: `screenshot for ${t.key}`, dataset: { k: `f.${x.k}` } })), ...named.map(name), rest);
        fillRest(); freeSlots(used);
      };
      shotBox = { fill, fillRest }; if (served.length) askShots(t.key); fill(); return row('Pictures', box);
    }

    // ---- Testing: the first block of Result (T-0391) ----
    // Light by design: all match = the badge and a closed fold; a mismatch = only the lines that do not match. Text of a test is text, never HTML.
    function testingBlock(t) {
      loopShots = new Set(); loopFill = null; if (guest()) return null;
      const x = testingOf(t); if (!x) return null; const listed = shotRows(t).served; const holders = [];
      const icon = (cls) => el('span', { className: `tl-ic ${cls}` });
      const rowEl = (r) => {
        const kind = r.mark === 'Match' ? 'match' : r.mark === 'No match' ? 'nomatch' : 'notrun'; let pic = '';
        if (r.shot) { const hit = listed.find((y) => y.text === r.shot); const holder = el('div', { className: 'tl-pic' }); loopShots.add(r.shot); holders.push({ holder, hit, r }); pic = fold(`tl:${r.n}`, 'Before and after', holder); }
        return el('div', { className: 'tl-row', dataset: { n: String(r.n), mark: kind } }, el('span', { className: 'tl-mark' }, icon(kind), r.mark),
          el('div', { className: 'tl-exp', textContent: r.expected, dataset: { k: `f.expectedSheet.${r.n}` } }),
          r.mark === 'Not run' ? '' : el('div', { className: 'tl-act', textContent: r.actual, dataset: { k: `f.testRuns.${r.round}.${r.n}` } }), pic);
      };
      const kind = x.badge ? 'good' : x.tone;
      const headEl = el('div', { className: 'tl-head' }, icon(x.badge ? 'match' : x.tone === 'warn' ? 'warn' : 'notrun'),
        x.badge ? el('span', { className: 'tl-badge', textContent: x.head }) : el('span', { className: 'tl-title', textContent: x.head }), x.side ? el('span', { className: 'tl-side', textContent: x.side }) : '');
      // R5: 5 lines or fewer: every row shown, in the sheet's order, no fold. More: matched = all rows in one closed fold "Lines (n)"; else the
      // No match and Not run rows stand open and the Match rows are in a closed fold "Match (n)".
      const many = x.rows.length > 5; const shownRows = !many ? x.rows : x.badge ? [] : x.rows.filter((r) => r.mark !== 'Match');
      const kept = !many ? [] : x.badge ? x.rows : x.rows.filter((r) => r.mark === 'Match');
      const block = el('div', { className: 'tl', dataset: { role: 'testing', state: x.state, tone: kind } }, headEl, !x.badge && x.note ? el('div', { className: 'tl-note', textContent: x.note }) : '',
        ...shownRows.map(rowEl), kept.length ? fold(x.badge ? 'tl:lines' : 'tl:match', `${x.badge ? 'Lines' : 'Match'} (${kept.length})`, ...kept.map(rowEl)) : '',
        x.earlier.rounds ? fold('tl:earlier', `Earlier rounds (${x.earlier.rounds})`, ...x.earlier.lines.map((l) => el('div', { className: 'tl-old text', textContent: l }))) : '');
      const miss = ({ holder, r }) => { const row = holder.parentNode?.parentNode; if (row?.dataset) row.dataset.shot = 'missing'; holder.append(el('div', { className: 'tl-miss', textContent: 'Picture not shown' })); void r; };
      loopFill = () => { for (const h of holders) {
        const row = h.holder.parentNode?.parentNode; if (row?.dataset) delete row.dataset.shot;
        h.holder.replaceChildren(h.hit ? one(h.hit, () => miss(h), `tl${h.r.n}`) : el('div', { className: 'text', textContent: baseName(h.r.shot) }));
        if (h.hit && shotsOn && failed.has(h.hit.text)) miss(h); } };
      if (holders.some((h) => h.hit)) askShots(t.key); loopFill(); return block;
    }

    // ---- the six sections ----
    // What waits on the owner: the kind, what, the word to say, then how and the proof. Every stored sub-key is in here.
    function needBox(x, i) {
      const k = `f.${x.k}`; const part = (label, key, v) => (v ? val(`${k}.${key}`, v, { before: label ? `${label}: ` : '', id: `${k}.${key}.${i}` }) : []);
      const both = x.fix && x.solution && x.fix !== x.solution;
      return el('div', { className: 'need', dataset: { k } },
        el('div', { className: 'nkind' }, el('b', { textContent: x.label }), x.kind ? ' ' : '', x.kind ? el('span', { className: 'muted', textContent: x.kind, dataset: { k: `${k}.kind` } }) : ''),
        ...(x.what ? (() => { const text = el('b', { textContent: x.what }); const n = el('div', { className: 'text', dataset: { k: `${k}.what` } }, text); return [n, cut(`${k}.what.${i}`, n, x.what)]; })() : []),
        ...(x.lines ?? []).map((l, j) => el('div', { className: 'text', textContent: l, dataset: { k: `${k}.line${j}` } })),
        x.word ? el('div', { className: 'word', textContent: `Say: ${x.word}`, dataset: { k: `${k}.word` } }) : '',
        ...part('Fix', x.fix ? 'fix' : 'solution', x.fix || x.solution), ...(both ? part('Solution', 'solution', x.solution) : []), ...part('Evidence', 'evidence', x.evidence), ...part('Checked', 'probedAt', x.checked && day(x.checked)),
        x.more.length ? fold(`sub:${x.k}:${i}`, 'More', ...x.more.flatMap(([key, v]) => part(key, key, v))) : '');
    }
    const hop = (h) => { if (!isObj(h)) return say(h);
      const rest = Object.entries(h).filter(([k, v]) => !['round', 'from', 'to', 'verdict', 'note', 'at'].includes(k) && some(v)).map(([k, v]) => `${k}: ${say(v)}`);
      return `${h.round != null ? `Round ${h.round}: ` : ''}${[h.from, h.to].filter(some).map(say).join(' to ')}${some(h.verdict) ? `, ${say(h.verdict)}` : ''}${some(h.note) ? `. ${say(h.note).replace(/\s+/g, ' ')}` : ''}${rest.length ? ` (${rest.join(', ')})` : ''}${some(h.at) ? `, ${day(h.at)}` : ''}`; };
    const F = Object.fromEntries(FIELDS.map((x) => [x.key, x]));

    // T-0406: the issue of the ticket on GitHub; Done there waits for the owner here
    const githubRow = (key) => { const g = guest() ? null : github(key); return g && /^https:\/\/github\.com\//.test(g.url) ? row('GitHub', el('a', { href: g.url, target: '_blank', rel: 'noopener', textContent: g.number ? `Issue ${g.number}` : 'Card on the board', dataset: { k: 'github' } }), g.ask ? ' GitHub says Done: close or move the ticket here' : '') : null; };

    function sections(t) {
      const f = t.fields ?? {}; const old = guest(); const now = liveOf(t.key); // old: a guest reads what the panel showed before, and no more
      const mine = (...rows) => (old ? [] : rows); const mark = (k, text) => el('span', { textContent: text, dataset: { k } });
      const joined = (label, list) => (list.length ? row(label, el('div', { className: 'text' }, ...list.flatMap(([k, v], i) => [i ? ', ' : '', mark(k, say(v))]))) : null);
      const needs = needsOf(t, old); const loop = f.promptLoop; const newest = Array.isArray(loop) ? loop.at(-1) : some(loop) ? say(loop).trim().split('\n')[0] : null;
      const goalKey = ['summary', ...mine('goal', 'objective', 'branchDescription')].find((k) => some(f[k])); const goal = goalKey ? val(`f.${goalKey}`, f[goalKey], { cls: 'psum' }) : []; if (goal[0]) goal[0].dataset.role = 'summary';
      const asks = asksCard(t); const pr = f.pauseRequested; const am = f.autoMove;
      const words = val('ownerWords', t.ownerWords, { cls: 'quote' }); const next = cardView(t, Date.now(), old).next.replace(/^Next: /, '');
      const text = (k, title, ...kids) => (some(t[k]) ? fold(k, title, ...kids, el('div', { className: 'text', textContent: say(t[k]), dataset: { k } })) : null);
      const top = section('needs', needs?.items.map(needBox) ?? [], needs?.waiting ? el('div', { className: 'text', textContent: NO_WORD }) : null,
        needs?.asks ? ctl('to asks', el('button', { className: 'link', textContent: asksLine(needs.asks), onclick: () => asks?.scrollIntoView?.() })) : null);
      if (top) top.dataset.tone = needs.tone;
      const merged = [['mergeSha', f.mergeSha], ['mergedSha', f.mergedSha], ['mergedPR', f.mergedPR]].filter(([, v]) => some(v));
      const received = [['receivedFrom', t.receivedFrom], ['receivedVia', t.receivedVia], ['createdAt', when(t.createdAt)], ...mine(['createdBy', some(t.createdBy) ? `by ${say(t.createdBy)}` : ''])].filter(([, v]) => some(v));
      const closed = isClosed(t) ? needsItems(t, old) : [];
      const timeline = (t.history ?? []).slice().reverse().map((h) => el('li', {},
        el('span', { className: 'who', textContent: h.who }), ' ', el('span', { className: 'muted', textContent: when(h.at) }), el('br'),
        historyLine(h), h.detail?.prompt ? el('div', { className: 'code prompt', textContent: h.detail.prompt }) : ''));
      return [decideLine(document, now.decide), top,
        section('status', githubRow(t.key), row('State', mark('status', LABEL[t.status] ?? t.status), pr ? mark('f.pauseRequested', `Pause requested by ${pr.by ?? 'someone'}${pr.at ? ', ' + when(pr.at) : ''}`) : ''),
          next ? row('Next', el('span', { textContent: next })) : null,
          mine(line('Stage', 'f.promptLoop', newest == null ? null : hop(newest), { id: 'stage' }), now.running ? row('Agents', mark('running', `${now.running} running`)) : null,
            am ? line('Auto-move', 'f.autoMove', am.reason ? `${say(am.reason)}${am.at ? `, since ${when(am.at)}` : ''}` : am) : null,
            line('Work state', 'f.state', f.state), line('On hold', 'f.hold', f.hold), line('Waits for', 'f.waitsFor', f.waitsFor), line('Waiting on', 'f.waitingOn', f.waitingOn), line('Depends on', 'f.dependsOn', f.dependsOn),
            line('Deployed', 'f.deployed', f.deployed), line('Live', 'f.live', f.live), row('Merged', ...merged.flatMap(([k, v]) => val(`f.${k}`, v)))),
          { label: 'Priority', box: editable(HEAD.priority) }, mine(line('ETA', 'f.eta', f.eta)), line('Pause file', 'f.pauseFile', f.pauseFile, { cls: 'code' }),
          t.duplicateOf ? row('Repeats', mark('duplicateOf', `Repeats ${t.duplicateOf}`)) : null, line('Started', 'startedAt', when(t.startedAt)), line('Ended', 'endedAt', when(t.endedAt)), mine(line('Last change', 'updatedAt', when(t.updatedAt))),
          f.sensitive ? row('Sensitive', mark('f.sensitive', `Touches money, stock or rights: a second checker is required${old || f.sensitive === true ? '' : `. ${say(f.sensitive)}`}`)) : null,
          // T-0072: the deploy graph opens with this ticket's marker picked out
          showInGraph ? ctl('pipeline', el('button', { className: 'link pgraph', textContent: 'Where in the pipeline', dataset: { role: 'pipeline' }, title: 'Open the deployment graph on this ticket',
            onclick: async () => { const key = t.key; if (await root.DeskOverlay.close(panel)) showInGraph(key); } })) : null),
        section('what', goal, quiet(t, old) ? line('Reported problem', 'f.blocker', f.blocker) : null, some(t.ownerWords) ? el('div', { className: 'kv' }, el('b', { textContent: 'Owner words' }), ...words) : null,
          [F.version, F.category, F.feature, F.taskType, F.relatedTo].map(field),
          mine(...[['Scope', 'scope'], ['Goal', 'goal'], ['Objective', 'objective'], ['About the branch', 'branchDescription']].filter(([, k]) => k !== goalKey).map(([label, k]) => line(label, `f.${k}`, f[k]))),
          asks, text('prompt', 'Prompt', promptFrom(t)), text('acceptance', 'Acceptance'), addRow([F.taskType, F.relatedTo], asks || readOnly() ? null : plusAsk())),
        section('result', testingBlock(t), mine(line('Built', 'f.whatIDid', f.whatIDid), line('Result', 'f.result', f.result), line('Try', 'f.tryLink', f.tryLink), line('Address', 'f.url', f.url)), line('Artifact', 'f.artifact', f.artifact), pictures(t, old),
          line('Checks', 'f.checks', f.checks), mine(line('Tests', 'f.tests', f.tests)), line('Test output', 'f.testOutput', f.testOutput, { cls: 'code' }), line('Review', 'f.review', f.review), mine(line('Handoff', 'f.handoff', f.handoff))),
        section('work', [F.repo, F.agent, F.model, F.branch, F.finalBranch, F.pr].map(field),
          mine(...[['Worktree', 'worktree'], ['Base', 'base'], ['Commit', 'sha'], ['Pull request link', 'prLink'], ['Team', 'team'], ['Parent', 'parent'], ['Related', 'related']].map(([label, k]) => line(label, `f.${k}`, f[k]))),
          joined('Machine, account', ['machine', 'account'].filter((k) => some(f[k])).map((k) => [`f.${k}`, f[k]])),
          line('Tokens', 'f.tokens', f.tokens), mine(now.tokensSpent ? row('Tokens spent', mark('tokensSpent', String(now.tokensSpent))) : null), line('Retries', 'f.retries', f.retries), line('Commits', 'f.commits', f.commits), line('Code', 'f.snippet', f.snippet, { cls: 'code' }),
          (t.claims ?? []).length ? row('File claims', behind ? el('div', { className: 'muted', textContent: OLD_COPY }) : '', el('ul', { className: 'claims', dataset: { k: 'claims' } }, ...t.claims.map((c) => el('li', { textContent: c })))) : null, addRow([F.repo, F.agent, F.model, F.branch, F.finalBranch, F.pr])),
        section('history', behind ? el('div', { className: 'muted', textContent: OLD_COPY }) : null, joined('Received', received),
          timeline.length ? el('ol', { className: 'timeline', dataset: { k: 'history' } }, ...timeline) : null,
          mine(some(loop) ? row('Prompt loop', el('div', { className: 'text', dataset: { k: 'f.promptLoop' } }, ...(Array.isArray(loop) ? loop : [loop]).map((h) => el('div', { textContent: hop(h) })))) : null,
            ...['note', ...Object.keys(f).filter((k) => !INNER.has(k) && !catOf(k, 'fields').other)].map((k) => line(k === 'note' ? 'Older note' : k, `f.${k}`, f[k]))),
          closed.length ? el('div', { className: 'kv' }, el('b', { textContent: 'Closed blocker' }), ...closed.map(needBox)) : null,
          line('Last pause file', 'f.lastPauseFile', f.lastPauseFile, { cls: 'code' }), mine(others(t))),
      ];
    }
    // Every key that has no place above. A field named like a column is here when it says something else than the column.
    function others(t) {
      const f = t.fields ?? {}; const rows = [
        ...Object.keys(t).filter((k) => k !== 'fields' && catOf(k, 'top').other).map((k) => line(k, k, t[k])),
        ...Object.keys(f).filter((k) => catOf(k, 'fields').other && !(TOP.has(k) && say(f[k]) === say(t[k]))).map((k) => line(k, `f.${k}`, f[k])),
      ].filter(Boolean);
      return rows.length ? fold('other', 'Other fields', ...layout(rows)) : null;
    }

    // A redraw keeps the open folds, the scroll place, the control with the focus, every open edit and every typed text.
    function render() {
      const t = ticket; const fresh = foldKey !== t.key; readFolds(); if (fresh) { openFolds.clear(); freeSlots(); failed.clear(); foldKey = t.key; }
      const at = focusKey; const was = at && controls.get(at); const sel = was && typeof was.selectionStart === 'number' ? [was.selectionStart, was.selectionEnd] : null; const top = fresh ? 0 : body.scrollTop ?? 0;
      drawing = true;
      try {
        boxes.clear(); controls.clear(); shotBox = null; used.clear(); drawnLive = JSON.stringify(liveOf(t.key)); const status = statusPill();
        const parts = sections(t).filter(Boolean); freeSlots(used);
        head.replaceChildren(
          el('div', { className: 'prow' }, el('span', { className: 'key', textContent: t.key, dataset: { k: 'key' } }), status[0], doorButton(),
            ctl('close', el('button', { className: 'x', textContent: 'Close', ariaLabel: 'Close panel', onclick: () => root.DeskOverlay.close(panel) }))),
          status[1], el('h2', { className: 'ptitle' }, editable(HEAD.name)));
        body.replaceChildren(...parts); body.scrollTop = top;
        const n = at && controls.get(at); focusKey = n ? at : null;
        if (n) { n.focus({ preventScroll: true }); if (sel) n.setSelectionRange?.(...sel); }
      } finally { drawing = false; }
    }

    // ---- open, close ----
    const drop = () => { freeSlots(); editing.clear(); asksDraft = null; asksRefused = false; asksMsg = ''; moveMsg = ''; notice = null; held = null; behind = false; asksOpen = false; dropMenu(); cells = []; newAsk = null; focusKey = null; pressing = false; owed = false; };
    async function beforeClose() {
      let refused = false; const forKey = ticket?.key;
      for (const c of cells.filter(typedIn)) changeCell(forKey, c, null); // typed, and the cell has not lost the focus yet
      for (const key of [...editing.keys()]) while (editing.has(key)) if (!(await save(key))) { refused = true; break; }
      await asksQueue; if (asksRefused) refused = true;
      if (!refused) return true;
      if (!confirm('The desk refused a change. Close the panel and drop it?')) return false;
      editing.clear(); asksDraft = null; asksRefused = false; return true;
    }
    let why = ''; // the reason of the last 'failed', in the desk's words
    let turn = 0; // the latest ask to show a ticket; an older one that answers later shows nothing
    async function show(t, mine) {
      if (probe === 'failed') probe = '';
      if (ticket && ticket.key === t.key) { take(t, true); return 'open'; } // the ticket on screen: its open edits stay
      if (ticket && !(await beforeClose())) return 'kept'; // keep edits the person chose to keep
      if (mine !== turn) { flush(true); return 'failed'; }
      drop(); ticket = t; render(); panel.className = 'panel open';
      root.DeskOverlay.open(panel, { close: () => { panel.className = 'panel'; ticket = null; foldKey = null; drop(); onClose(); }, beforeClose });
      onOpen(t.key); return 'open';
    }
    return {
      el: panel,
      open: async (t) => { why = ''; return (await show(t, ++turn)) === 'open'; },
      // 'open' = on screen, 'unknown' = no such ticket for this person, 'kept' = a refused edit of the ticket on screen was kept,
      // 'failed' = the desk did not answer, or a later call took over; why() then has the desk's reason, and '' for a take-over. Never throws.
      async openKey(key) {
        const mine = ++turn; let t = null; why = '';
        try { t = await api('GET', `/api/tickets/${key}`); } catch (e) {
          if (mine !== turn) return 'failed'; if (e?.code === 'not_found') return 'unknown';
          why = String(e?.message || 'The desk did not answer'); return 'failed';
        }
        if (mine !== turn) return 'failed'; if (t?.key) return show(t, mine);
        why = 'The desk did not answer'; return 'failed';
      },
      why: () => why,
      update: (t) => take(t),
      close: () => { turn++; return root.DeskOverlay.close(panel); },
      get ticket() { return ticket; },
    };
  }
  root.DeskPanel = { CATS, catOf, isClosed, needsOf, testingOf, tileView, tile, decideMark, shotList, create, cardView, summaryOf, quickLook, moveMenu, doorHint, doorLine, pauseSheet, autoBadge, whereParts, LABEL, FIELDS, ORDER };
})(globalThis);
