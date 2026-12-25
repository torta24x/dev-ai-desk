// Runs one check of the verify module in its own process and prints how much memory it took and how often other work got its turn.
import { checker } from './resume-names.mjs';

const { what, row, sums, run, box } = JSON.parse(process.argv[2]); const v = checker({ ...box, now: Date.now }, {});
const before = process.resourceUsage().maxRSS; let turns = 0; let on = true; const spin = () => { if (on) { turns++; setImmediate(spin); } }; setImmediate(spin);
const got = await { sums: () => v.sums(row), prefix: () => v.prefix(row, sums), marker: () => v.marker(row, run) }[what](); on = false;
process.stdout.write(JSON.stringify({ got, turns, moreMB: Math.round((process.resourceUsage().maxRSS - before) / 1024) }));
