// Board filters as toggle chips. A plain script (no build step): the page and the tests both read DeskFilters.
// The state is the set of values turned off per section, so a repo or feature that appears later shows by default.
(function (root) {
  const SECTIONS = [['repo', 'Repo'], ['category', 'Category'], ['feature', 'Feature'], ['version', 'Version'], ['status', 'Status'], ['priority', 'Priority']];
  const NONE_LABEL = { repo: 'Repo not set', category: 'Category not set', feature: 'Feature not set', version: 'Version not set', status: 'No status', priority: 'No priority' };
  // T-0043: the hint of each group, for its title and aria-label only (no help sentences on the page).
  const HINT = { repo: 'Repo: which repos the board shows, every repo with tickets or agents; a chip turned off hides its tickets',
    category: 'Category: a chip turned off hides its tickets', feature: 'Feature: a chip turned off hides its tickets',
    version: 'Version: a chip turned off hides its tickets', status: 'Status: a chip turned off hides its tickets',
    priority: 'Priority: a chip turned off hides its tickets' };
  const valueOf = (t, dim) => (t[dim] == null ? '' : String(t[dim]));
  const isOff = (off, dim, v) => (off[dim] ?? []).includes(v);
  const passes = (t, off, skip) => SECTIONS.every(([dim]) => dim === skip || !isOff(off, dim, valueOf(t, dim)));

  // Each chip counts the tickets it would show, given the picks in the other sections.
  // repos: names of repos that have agents (T-0043); each gets a Repo chip even with no ticket yet (count 0).
  // null or '' is the agents with no repo: the Repo not set chip.
  function facets(tickets, off, { repos = [] } = {}) {
    return SECTIONS.map(([dim, label]) => {
      const counts = new Map();
      for (const t of tickets) { const v = valueOf(t, dim); if (!counts.has(v)) counts.set(v, 0); if (passes(t, off, dim)) counts.set(v, counts.get(v) + 1); }
      if (dim === 'repo') for (const r of repos) { const v = r ?? ''; if (typeof v === 'string' && !counts.has(v)) counts.set(v, 0); }
      const chips = [...counts].map(([value, count]) => ({ value, label: value || NONE_LABEL[dim], count, on: !isOff(off, dim, value) }));
      chips.sort((a, b) => (a.value === '') - (b.value === '') || a.value.localeCompare(b.value));
      return { dim, label, hint: HINT[dim], chips };
    });
  }
  const visible = (tickets, off) => tickets.filter((t) => passes(t, off));
  const toggle = (off, dim, value) => {
    const now = off[dim] ?? []; const next = now.includes(value) ? now.filter((v) => v !== value) : [...now, value];
    const out = { ...off }; if (next.length) out[dim] = next; else delete out[dim]; return out;
  };
  const all = (off, dim) => { const out = { ...off }; delete out[dim]; return out; };
  // extra: values with a chip but no ticket (agent-only repos, T-0043), so None turns those off too.
  const none = (off, dim, tickets, extra = []) => ({ ...off, [dim]: [...new Set([...tickets.map((t) => valueOf(t, dim)), ...extra.map((v) => v ?? '')])] });

  // Remembered per viewer in this browser only; a private window or blocked storage simply starts with no picks.
  const keyFor = (viewer) => `desk-filters:${viewer || 'anyone'}`;
  function load(storage, viewer) {
    try { const v = JSON.parse(storage.getItem(keyFor(viewer)) ?? '{}');
      return v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => Array.isArray(x))) : {};
    } catch { return {}; }
  }
  function save(storage, viewer, off) { try { storage.setItem(keyFor(viewer), JSON.stringify(off)); } catch {} }

  // Activity threads: one block per feature, the conversation about it. Rows are each ticket (its key) and its
  // sub-asks (key.n). A block is open while any row is not done; finished blocks go to the Done list, never deleted.
  const STATUS_LABEL = { inbox: 'Inbox', ready: 'Ready', building: 'Building', paused: 'Paused', review: 'Testing', waiting_owner: 'Waiting on you', done: 'Done', duplicate: 'Repeat' };
  // T-0391: an open ticket whose test loop is stuck (round 4 or more without a full match) counts as blocked: here, in the small board (dual.js) and on the tile
  // (DeskPanel.testingOf, which also reads the lines). TSL-T7 s10 holds them together.
  const stuckTest = (t) => { const f = t.fields ?? {}; return !['done', 'duplicate'].includes(t.status) && Array.isArray(f.expectedSheet) && (f.testRuns === undefined || Array.isArray(f.testRuns)) && f.testVerdict?.stuck === true && f.testVerdict.state !== 'matched'; };
  const ticketRow = (t) => {
    const closed = t.status === 'done' || t.status === 'duplicate'; const f = t.fields ?? {};
    const stuck = stuckTest(t); const b = f.blocker || (stuck ? { word: '' } : undefined);
    return { id: t.key, key: t.key, item: t.name,
      who: !closed && (b || t.status === 'waiting_owner') ? 'owner' : ['inbox', 'ready', 'paused'].includes(t.status) ? 'manager' : 'agent',
      state: closed ? 'done' : b ? 'stuck' : ['building', 'review'].includes(t.status) ? 'doing' : 'next',
      note: b?.word ? `Say: ${b.word}` : STATUS_LABEL[t.status] ?? t.status };
  };
  // tickets: the ones shown (after the chips); everything: all tickets. A thread counts as done only when every
  // ticket of it, shown or filtered out, is done: a hidden open ticket keeps its thread open.
  // A ticket whose feature is not set yet (filed with only a prompt, T-0033) is a thread of its own until it is sorted.
  const keyOf = (t) => JSON.stringify(t.feature === '' ? ['', t.key] : [t.version ?? '', t.category ?? '', t.feature || 'No feature']);
  function threads(tickets, everything = tickets) {
    const byFeature = new Map();
    // A feature is its name under its version and category: the same name elsewhere is another thread.
    // Keyed by JSON of the three names, which may hold ' / ' themselves; the header shows them separately.
    for (const t of tickets) { const id = keyOf(t); if (!byFeature.has(id)) byFeature.set(id, []); byFeature.get(id).push(t); }
    const blocks = [...byFeature].map(([id, list]) => {
      list = [...list].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) || String(b.key).localeCompare(String(a.key)));
      // A closed ticket's asks count as done (a repeat's live on its original), so a closed ticket never keeps a thread open.
      const rows = list.flatMap((t) => [ticketRow(t), ...[].concat(t.fields?.asks ?? []).filter((a) => a && typeof a === 'object' && !Array.isArray(a) && Number.isInteger(a.n) && typeof a.state === 'string').map((a) => ({ id: `${t.key}.${a.n}`, key: t.key, item: a.item, who: a.who,
        state: t.status === 'duplicate' || t.status === 'done' ? 'done' : a.state, note: a.note ?? '' }))]);
      return { id, feature: list[0].feature || (list[0].feature === '' ? `Not sorted yet: ${list[0].key}` : 'No feature'), where: [list[0].version, list[0].category].filter(Boolean).join(' / '), ids: list.map((t) => t.key), words: list.map((t) => String(t.ownerWords ?? '').split('\n').find((l) => l.trim()) ?? '').filter(Boolean),
        rows, newest: list[0]?.createdAt ?? '', open: rows.some((r) => r.state !== 'done') };
    }).sort((a, b) => String(b.newest).localeCompare(String(a.newest)) || String(b.ids[0]).localeCompare(String(a.ids[0])));
    const hidden = new Map(); for (const t of everything) if (!tickets.includes(t) && t.status !== 'done' && t.status !== 'duplicate') hidden.set(keyOf(t), (hidden.get(keyOf(t)) ?? 0) + 1);
    for (const b of blocks) if (hidden.has(b.id)) { const n = hidden.get(b.id); b.open = true; // say why the thread is still open
      b.rows.push({ id: '', key: '', item: `${n} open ticket${n === 1 ? '' : 's'} hidden by filters`, who: '', state: 'hidden', note: '' }); }
    return { open: blocks.filter((b) => b.open), done: blocks.filter((b) => !b.open) };
  }

  root.DeskFilters = { SECTIONS, facets, visible, toggle, all, none, load, save, threads, stuckTest };
})(globalThis);
