// The old behaviour of our own desk, as config keys (T-0425): docs/pins-t0425.json is the one source. A test that holds what OUR desk shows puts
// withPins(...) round its config and keeps its expectation; the lead pins the live config with the same file (scripts/pin-config.mjs).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nested } from '../../scripts/pin-config.mjs';

export const PINS_FILE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'pins-t0425.json');
const freeze = (v) => { if (v && typeof v === 'object') Object.values(v).forEach(freeze); return Object.freeze(v); };
export const PINS = freeze(nested(JSON.parse(readFileSync(PINS_FILE, 'utf8')).config));
// What the pages read from the board answer of a pinned desk (globalThis.DeskSite).
export const PINNED_SITE = freeze({ machine: PINS.flow.localMachine, machines: PINS.flow.machines, timeZone: PINS.timeZone, locale: PINS.locale });
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const under = (pins, own) => { const out = { ...own }; for (const [k, v] of Object.entries(pins)) { if (!Object.hasOwn(out, k) || out[k] === undefined) out[k] = structuredClone(v); else if (isObj(v) && isObj(out[k]) && k !== 'localMachine') out[k] = under(v, out[k]); } return out; };
// The pins under the config: what the config says wins, as scripts/pin-config.mjs does it.
export const withPins = (config = {}) => under(PINS, config);
