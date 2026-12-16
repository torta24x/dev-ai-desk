#!/usr/bin/env node
// The one writer of the pipeline state file the Dev Desk deployment graph reads (T-0072). The release loop calls it
// at every step, so the graph shows where each item and chunk is now. File: $PIPELINE_STATE, or
// ~/code/my-ops/scratch/release/pipeline-state.json.
//   pipeline-state.mjs set <item> <chunk> <node> <state> [--branch b] [--sha s] [--ticket T-n] [--link name=url ...]
//   pipeline-state.mjs drop <item> [chunk]      the item left the pipeline (live, or given up)
//   pipeline-state.mjs show                     the file as the board reads it
//   pipeline-state.mjs nodes                    the node ids and states it takes
// A refused write prints why, exits 2 and leaves the file as it was.
import { DEFAULT_FILE, GRAPHS, STATES, readState, writeState, setItem, dropItem } from '../src/pipeline.mjs';

const FILE = process.env.PIPELINE_STATE || DEFAULT_FILE;
const [cmd, ...args] = process.argv.slice(2);
const usage = () => { console.error('usage: pipeline-state.mjs set <item> <chunk> <node> <state> [--branch b] [--sha s] [--ticket T-n] [--link name=url] | drop <item> [chunk] | show | nodes'); process.exit(2); };
const current = () => { const s = readState(FILE); if (s.error) { console.error(s.error + '; fix or move it first'); process.exit(2); } return s; };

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
    const next = setItem(current(), { item, chunk, node, state, ...opt });
    writeState(FILE, next);
    const row = next.items.find((r) => r.item === item && r.chunk === (chunk || 'all'));
    console.log(JSON.stringify(row));
  } else if (cmd === 'drop') {
    if (!args[0]) usage();
    writeState(FILE, dropItem(current(), args[0], args[1] ?? null)); console.log(`dropped ${args[0]}${args[1] ? ' ' + args[1] : ''}`);
  } else if (cmd === 'show') console.log(JSON.stringify(readState(FILE), null, 1));
  else if (cmd === 'nodes') console.log(GRAPHS.map((g) => `${g.title}: ${g.nodes.map((n) => n.id).join(' ')}`).join('\n') + `\nstates: ${STATES.join(' ')}`);
  else usage();
} catch (e) { console.error(e.message); process.exit(2); }
