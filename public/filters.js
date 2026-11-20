// Board filters as toggle chips. A plain script (no build step): the page and the tests both read DeskFilters.
// The state is the set of values turned off per section, so a repo or feature that appears later shows by default.
(function (root) {
  const SECTIONS = [['repo', 'Repo'], ['category', 'Category'], ['feature', 'Feature'], ['version', 'Version'], ['status', 'Status'], ['priority', 'Priority']];
  const NONE_LABEL = { repo: 'No repo', category: 'No category', feature: 'No feature', version: 'No version', status: 'No status', priority: 'No priority' };
  const valueOf = (t, dim) => (t[dim] == null ? '' : String(t[dim]));
  const isOff = (off, dim, v) => (off[dim] ?? []).includes(v);
  const passes = (t, off, skip) => SECTIONS.every(([dim]) => dim === skip || !isOff(off, dim, valueOf(t, dim)));

  // Each chip counts the tickets it would show, given the picks in the other sections.
  function facets(tickets, off) {
    return SECTIONS.map(([dim, label]) => {
      const counts = new Map();
      for (const t of tickets) { const v = valueOf(t, dim); if (!counts.has(v)) counts.set(v, 0); if (passes(t, off, dim)) counts.set(v, counts.get(v) + 1); }
      const chips = [...counts].map(([value, count]) => ({ value, label: value || NONE_LABEL[dim], count, on: !isOff(off, dim, value) }));
      chips.sort((a, b) => (a.value === '') - (b.value === '') || a.value.localeCompare(b.value));
      return { dim, label, chips };
    });
  }
  const visible = (tickets, off) => tickets.filter((t) => passes(t, off));
  const toggle = (off, dim, value) => {
    const now = off[dim] ?? []; const next = now.includes(value) ? now.filter((v) => v !== value) : [...now, value];
    const out = { ...off }; if (next.length) out[dim] = next; else delete out[dim]; return out;
  };
  const all = (off, dim) => { const out = { ...off }; delete out[dim]; return out; };
  const none = (off, dim, tickets) => ({ ...off, [dim]: [...new Set(tickets.map((t) => valueOf(t, dim)))] });

  // Remembered per viewer in this browser only; a private window or blocked storage simply starts with no picks.
  const keyFor = (viewer) => `desk-filters:${viewer || 'anyone'}`;
  function load(storage, viewer) {
    try { const v = JSON.parse(storage.getItem(keyFor(viewer)) ?? '{}');
      return v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => Array.isArray(x))) : {};
    } catch { return {}; }
  }
  function save(storage, viewer, off) { try { storage.setItem(keyFor(viewer), JSON.stringify(off)); } catch {} }

  root.DeskFilters = { SECTIONS, facets, visible, toggle, all, none, load, save };
})(globalThis);
