#!/usr/bin/env node
// T-0425: defaults of one house left the code. This puts them into the config.json of a desk that was running on them, so it answers as before.
//   node scripts/pin-config.mjs --config <file> --pins <list>            says which keys it would add (names only, never a value)
//   node scripts/pin-config.mjs --config <file> --pins <list> --write    adds them; the file of before is kept beside it as <file>.before-t0425
// It adds only a key that the file does not have; a key that is there wins, also null or false. The list is a JSON file: { "config": { "<key>": { "old": <value> } } }.
import { copyFileSync, constants, chmodSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { saveWhole } from '../src/auth.mjs';

// These keys had no reader before T-0425, so a value that has stood in the file for long begins to count now.
export const READ_FROM_NOW = ['paths.claudeDir', 'paths.accountsDir', 'tagline', 'timeZone', 'locale', 'flow.machines', 'pipelineFile', 'pipelineGraphFile'];
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const at = (config, key) => key.split('.').reduce((o, k) => (isObj(o) && Object.hasOwn(o, k) ? o[k] : undefined), config);

// { 'flow.machines': { old: [...] } } -> { flow: { machines: [...] } }
export function nested(pins) { const out = {}; for (const [key, { old }] of Object.entries(pins)) put(out, key, old); return out; }
function put(out, key, v) {
  const parts = key.split('.'), last = parts.pop(); let o = out;
  for (const k of parts) { if (!Object.hasOwn(o, k) || o[k] === undefined) o[k] = {}; if (!isObj(o[k])) return false; o = o[k]; }
  o[last] = structuredClone(v); return true;
}
// -> { config, added: [key], blocked: [key], readNow: [key] }. The input is not changed.
export function pinConfig(config, pins) {
  const out = structuredClone(config), added = [], blocked = [];
  for (const [key, { old }] of Object.entries(pins)) if (at(config, key) === undefined) (put(out, key, old) ? added : blocked).push(key);
  return { config: out, added, blocked, readNow: READ_FROM_NOW.filter((key) => at(config, key) !== undefined) };
}

function main(args) {
  const after = (name) => { const i = args.indexOf(name), v = i >= 0 ? args[i + 1] : null; return v && !v.startsWith('--') ? v : null; }, file = after('--config'), list0 = after('--pins'), write = args.includes('--write');
  if (!file || !list0 || args.length !== (write ? 5 : 4)) { console.error('usage: pin-config.mjs --config <file> --pins <list> [--write]'); return 2; }
  let pins; try { pins = JSON.parse(readFileSync(resolve(list0), 'utf8')).config; } catch (e) { console.error(`${list0} cannot be read: ${e.code ?? 'it is not JSON'}`); return 2; }
  if (!isObj(pins)) { console.error(`${list0} holds no list of keys`); return 2; }
  const path = resolve(file); let config; try { config = JSON.parse(readFileSync(path, 'utf8')); } catch (e) { console.error(`${path} cannot be read: ${e.code ?? 'it is not JSON'}`); return 2; }
  if (!isObj(config)) { console.error(`${path} holds no config object`); return 2; }
  const got = pinConfig(config, pins), list = (title, keys) => { if (keys.length) console.log(`${title}\n${keys.map((k) => `  ${k}`).join('\n')}`); };
  list(write ? 'added' : 'would add', got.added); if (!got.added.length) console.log('nothing to add');
  list('cannot add, the key above it is no object', got.blocked); list('read from now on: check these', got.readNow);
  if (write && got.added.length) {
    const kept = `${path}.before-t0425`; try { copyFileSync(path, kept, constants.COPYFILE_EXCL); chmodSync(kept, 0o600); } catch (e) { console.error(`${kept} ${e.code === 'EEXIST' ? 'is there already: nothing was written' : `cannot be made: ${e.code}`}`); return 2; }
    saveWhole(path, `${JSON.stringify(got.config, null, 2)}\n`); console.log(`written; the file of before is ${kept}`);
  }
  return 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
