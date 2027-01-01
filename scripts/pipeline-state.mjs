#!/usr/bin/env node
// The one writer of the pipeline state file the Dev Desk deployment graph reads (T-0072). The release loop calls it
// at every step, so the graph shows where each item and chunk is now. File: $PIPELINE_STATE, else $DESK_PIPELINE, else the one the desk reads:
// pipelineFile of the config.json (DESK_CONFIG, DESK_HOME, or beside the program), else pipeline-state.json in its data folder (T-0425).
// The nodes are those of its pipelineGraphFile, or of the example. Two files that were given on the page (Settings, Modules, Deploy line) count where the config.json names none.
//   pipeline-state.mjs set <item> <chunk> <node> <state> [--branch b] [--sha s] [--ticket T-n] [--link name=url ...]
//   pipeline-state.mjs drop <item> [chunk]      the item left the pipeline (live, or given up)
//   pipeline-state.mjs show                     the file as the board reads it
//   pipeline-state.mjs nodes                    the node ids and states it takes
// A refused write prints why, exits 2 and leaves the file as it was.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { DATA_FILE } from '../src/modules/contract.mjs';
import { GRAPHS, deployValues, openDeploy, STATES, readState, writeState, setItem, dropItem } from '../src/pipeline.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), H = process.env.DESK_HOME;
let config = {}; try { config = JSON.parse(readFileSync(process.env.DESK_CONFIG ?? join(H ?? ROOT, 'config.json'), 'utf8')) ?? {}; } catch { /* no desk here: the data folder */ }
const dataDir = H ?? join(ROOT, 'data'), given = Object.entries(deployValues(config)).filter(([, v]) => v !== undefined);
let page = {}; try { page = JSON.parse(readFileSync(join(dataDir, DATA_FILE), 'utf8'))?.modules?.deploy?.values ?? {}; } catch { /* nothing was given on the page */ }
const desk = openDeploy({ config, values: { ...page, ...Object.fromEntries(given) }, file: process.env.PIPELINE_STATE || null, dataDir, home: homedir() });
const FILE = desk.file, graphs = desk.graphs ?? GRAPHS;
const [cmd, ...args] = process.argv.slice(2);
const usage = () => { console.error('usage: pipeline-state.mjs set <item> <chunk> <node> <state> [--branch b] [--sha s] [--ticket T-n] [--link name=url] | drop <item> [chunk] | show | nodes'); process.exit(2); };
const current = () => { const s = readState(FILE, graphs); if (s.error) { console.error(s.error + '; fix or move it first'); process.exit(2); } return s; };

try {
  if (cmd === 'set') {
    const pos = []; const opt = { links: {} };
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '--link') { const v = args[++i] ?? ''; const eq = v.indexOf('='); if (eq < 1) usage(); opt.links[v.slice(0, eq)] = v.slice(eq + 1); }
      else if (['--branch', '--sha', '--ticket'].includes(a)) opt[a.slice(2)] = args[++i];
      else pos.push(a);
    }
    if (pos.length !== 4) usage();
    const [item, chunk, node, state] = pos;
    const next = setItem(current(), { item, chunk, node, state, ...opt }, undefined, graphs);
    writeState(FILE, next);
    const row = next.items.find((r) => r.item === item && r.chunk === (chunk || 'all'));
    console.log(JSON.stringify(row));
  } else if (cmd === 'drop') {
    if (!args[0]) usage();
    writeState(FILE, dropItem(current(), args[0], args[1] ?? null)); console.log(`dropped ${args[0]}${args[1] ? ' ' + args[1] : ''}`);
  } else if (cmd === 'show') console.log(JSON.stringify(readState(FILE, graphs), null, 1));
  else if (cmd === 'nodes') console.log(graphs.map((g) => `${g.title}: ${g.nodes.map((n) => n.id).join(' ')}`).join('\n') + `\nstates: ${STATES.join(' ')}`);
  else usage();
} catch (e) { console.error(e.message); process.exit(2); }
