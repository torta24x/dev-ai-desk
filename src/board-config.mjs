// The config that GET /api/board sends to a page.
// Delta 2026-12-25 (T-0194): an allow list, not a strip list. The strip list sent every key that nobody had named yet
// (access.emails, loginCommand, usage.envFile, folders). Now a key is private until it stands in BOARD_KEYS.

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// Each pick returns the value to send, or undefined = left out. A pick never returns an object or a list of the input.
const leaf = (v) => (typeof v === 'string' || typeof v === 'boolean' || Number.isFinite(v) ? v : undefined);
const onOff = (v) => (typeof v === 'boolean' ? v : undefined); // a plain true or false, never a text or a number
const names = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : undefined);
const only = (picks) => (v) => {
  if (!isObject(v)) return undefined;
  const out = {};
  for (const [key, pick] of Object.entries(picks)) {
    const value = Object.hasOwn(v, key) ? pick(v[key]) : undefined;
    if (value !== undefined) out[key] = value;
  }
  return out;
};
const rows = (pick) => (v) => (Array.isArray(v) ? v.map(pick).filter((x) => x !== undefined) : undefined);

// a key a page reads goes here, with its nested pick; BCF-T3 fails when a page reads a key that is not here
const BOARD_KEYS = {
  title: leaf,
  maxBuilding: leaf,
  owners: names,
  users: names, // no page reads it; kept by the ruling on T-0194
  transitions: rows(only({ from: leaf, to: leaf, shows: leaf })), // label and prompt stay on the server
  clock: only({ rateMs: leaf }), // Delta 2026-12-29 (T-0328): how often the page asks
  dual: only({ focused: leaf, refreshMs: leaf, animateMs: leaf }),
  tabs: only({ prompts: onOff, threads: onOff }), // Delta 2026-12-29 (T-0331, T-0333): true shows the tab or button; no key = off, and no key goes out
};

const pickBoard = only(BOARD_KEYS);

// A new plain object. Never throws, never changes its input, shares no object or list with it.
export function boardConfig(config) {
  return pickBoard(config) ?? {};
}
