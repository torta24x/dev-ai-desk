// 2027-01-01 (T-0425): the places of a handover, asked in one way by its engine, by the script that puts the hold guard in and, in the same
// words, by the desk (server.mjs). Two answers would be dangerous: a HOLD in one folder and a guard that looks in another one.
// The config file, the connectors of the desk and what the Modules page saved are read; nothing is written.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { keyDirOf, openConnectors } from './connectors.mjs';
import { overlay, siteOf } from './connectors-contract.mjs';
import { DATA_FILE } from './modules/contract.mjs';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v), text = (v) => (typeof v === 'string' && v ? v : undefined);
// The first of: the config, the example, the folder in the data of the desk.
export function runsDirOf({ desk = {}, example = {}, data, home }) {
  const dir = text(desk.handover?.runsDir) ?? text(example.handover?.runsDir) ?? join(data, 'handover');
  return dir === '~' ? home : dir.startsWith('~/') ? join(home, dir.slice(2)) : dir;
}
// What the page saved for one module: { on, values }. No file or a broken one = nothing.
export function pageOf(data, kind) {
  try { const m = JSON.parse(readFileSync(join(data, DATA_FILE), 'utf8')).modules?.[kind]; return isObj(m) ? { on: typeof m.on === 'boolean' ? m.on : undefined, values: isObj(m.values) ? m.values : {} } : { values: {} }; } catch { return { values: {} }; }
}
// The Claude folders that the desk has: the config file wins, then a Claude connector, then the page, then the defaults.
export function claudeSite({ desk = {}, data, home, root, env = process.env }) {
  const { paths } = overlay(desk, openConnectors({ dataDir: data, keyDir: keyDirOf(env, home), root, home, log: () => {} }).list()), page = pageOf(data, 'claude').values;
  return siteOf({ paths: { claudeDir: text(paths?.claudeDir) ?? page.claudeDir, accountsDir: text(paths?.accountsDir) ?? page.accountsDir } }, { home });
}
