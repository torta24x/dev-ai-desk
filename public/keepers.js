// T-0432 NH: the Keepers block of the Machines tab. One row for each keeper of the config: its name, its state and one button.
// Owner only: the block stays hidden when the desk says off, when there are no rows, or when the read is refused.
// The path of a flag never comes here; the page sends an id, pause or play and the desk passcode (asked at each press), and draws the answer.
const HOUR = 3_600_000, DAY = 24 * HOUR;

// ms -> "5 min", "2 h", "3 d".
export function ageWords(ms) {
  const v = Math.max(0, Number(ms) || 0);
  if (v < HOUR) return `${Math.max(1, Math.round(v / 60_000))} min`;
  if (v < DAY) return `${Math.floor(v / HOUR)} h`;
  return `${Math.floor(v / DAY)} d`;
}
// A row of GET /api/keepers ({ id, label, state, since }) -> the state words: "Running", "Paused 2 h", "Paused 3 d".
export function stateWords(row, nowMs = Date.now()) {
  if (row?.state !== 'paused') return 'Running';
  const since = Date.parse(row.since ?? '');
  return `Paused${Number.isFinite(since) ? ` ${ageWords(nowMs - since)}` : ''}`;
}

export function mountKeepers({ document, root, api, now = () => Date.now() }) {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = String(text); return n; };
  const box = el('section', 'keepers'); box.setAttribute('data-testid', 'keepers'); box.hidden = true;
  const head = el('h2', 'keepers-title', 'Keepers'), list = el('div', 'keepers-rows'), err = el('div', 'keepers-err'); err.hidden = true;
  // Each change asks for the desk passcode; it is sent once and the box is emptied after each press.
  const pass = el('input', 'keepers-pass'); pass.type = 'password'; pass.autocomplete = 'current-password'; pass.placeholder = 'Passcode'; pass.setAttribute('aria-label', 'Desk passcode'); pass.setAttribute('data-testid', 'keepers-passcode');
  box.append(head, pass, list, err); root.append(box);
  let rows = [], busy = null, loading = null;

  function draw() {
    box.hidden = rows.length === 0;
    list.replaceChildren(...rows.map((r) => {
      const paused = r.state === 'paused', line = el('div', `keepers-row${paused ? ' paused' : ''}`); line.setAttribute('data-testid', `keeper-${r.id}`);
      const state = el('span', 'keepers-state'); state.setAttribute('data-testid', `keeper-${r.id}-state`);
      const dot = el('span', 'keepers-dot'); dot.setAttribute('aria-hidden', 'true'); state.append(dot, el('span', '', stateWords(r, now())));
      // canSwitch false (door ruling): this door does not take the next press, so the row says where it goes, with no button.
      let act; if (r.canSwitch === false) { act = el('span', 'keepers-local', 'Only on the machine itself'); act.setAttribute('data-testid', `keeper-${r.id}-local`); }
      else { act = el('button', 'keepers-btn', paused ? 'Play' : 'Pause'); act.type = 'button'; act.setAttribute('data-testid', `keeper-${r.id}-btn`); act.disabled = busy !== null; act.addEventListener('click', () => press(r)); }
      const name = el('span', 'keepers-name', r.label); name.title = r.label;
      line.append(name, state, act); return line;
    }));
    // the rows of a saved card layout that the block takes (keepers.css): title and Passcode, then one row for each keeper
    box.style.setProperty('--keepers-span', String(Math.ceil((120 + rows.length * 36) / 64)));
  }
  const fail = (e) => { err.textContent = `Not done: ${e?.message ?? e}`; err.hidden = false; };
  async function load() {
    if (loading) return loading;
    loading = (async () => {
      try { const v = await api('GET', '/api/keepers'); rows = Array.isArray(v?.rows) ? v.rows : []; err.hidden = true; } catch { rows = []; }
      finally { loading = null; }
      draw();
    })();
    return loading;
  }
  async function press(r) {
    if (busy) return;
    const state = r.state === 'paused' ? 'play' : 'pause';
    if (!pass.value) { fail(new Error('type the desk passcode first')); pass.focus(); return; }
    const passcode = pass.value; pass.value = ''; busy = r.id; draw();
    try { const v = await api('POST', '/api/keepers/switch', { id: r.id, state, passcode }); if (Array.isArray(v?.rows)) rows = v.rows; err.hidden = true; } catch (e) { fail(e); }
    finally { busy = null; draw(); }
  }
  return { load, refresh: load, root: box };
}
