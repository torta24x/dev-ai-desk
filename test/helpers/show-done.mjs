const KEY = 'desk-branches';
export const withDone = (storage) => ({
  getItem: (k) => { const raw = storage?.getItem(k) ?? null; if (k !== KEY) return raw; let s = null; try { s = JSON.parse(raw); } catch { return raw; } if (s === null) return JSON.stringify({ v: 1, showDone: true }); return s?.v === 1 && s.showDone === undefined ? JSON.stringify({ ...s, showDone: true }) : raw; },
  setItem: (k, v) => { if (k !== KEY) { storage?.setItem(k, v); return; } const { showDone, ...s } = JSON.parse(v); storage?.setItem(k, JSON.stringify(s)); },
});
