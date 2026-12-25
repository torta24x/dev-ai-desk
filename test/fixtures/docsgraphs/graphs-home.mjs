// The made-up world of DGM-T6 to T10 (T-0252): a HOME named "marlowe" with sources, definitions and commands that never run.
//   graphsHome(t, { files, defs, cron, git }) -> { root, dir, def(id, more), put, read(more), calls, said, kept }
//   files = { path below HOME: text }; defs = { id: object or text } written to HOME/graphs/<id>.json.
//   cron = the text of the crontab, an Error, or null (a crontab that is not there); git = { sha, blobs: { path: text } } or an Error.
//   read() -> { list, item(id), graph(id), all }: all = every text that leaves the reader, as one string.
import { basename, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { chmodSync } from 'node:fs';
import { GRAPHS } from '../../../src/pipeline.mjs';
import { homeOf, load, write } from '../docs/homes.mjs';
import { SHAPES } from './contract.mjs';

export const SHA = '1234567890abcdef1234567890abcdef12345678';
// One box "a" over one file: the smallest diagram that is right. more = keys that win.
export const plain = (id, more = {}) => ({ version: 1, id, order: 5, title: `Title ${id}`, kind: 'loops', files: { a: '~/src/a.md' }, boxes: [{ id: 'a', title: 'Box a', file: 'a', rows: [] }], edges: [], place: [[['a']]], ...more });

export function fakeRun({ cron = '', git = null } = {}) {
  const calls = []; const state = { cron, git };
  const run = (cmd, args, opts) => {
    calls.push({ cmd, args: [...args], opts }); const fail = (e) => { throw e; };
    if (/crontab/.test(basename(cmd))) return state.cron instanceof Error ? fail(state.cron) : state.cron ?? fail(Object.assign(new Error('no crontab'), { status: 1 }));
    if (basename(cmd) !== 'git' || !state.git) return fail(Object.assign(new Error(`not there: ${cmd}`), { code: 'ENOENT' })); if (state.git instanceof Error) return fail(state.git);
    if (args.includes('ls-tree')) return state.git.blobs?.[args.at(-1)] === undefined ? '' : `100644 blob ${SHA}\t${args.at(-1)}\n`;
    if (args.includes('rev-parse')) return `${state.git.sha ?? SHA}\n`; const at = args.find((x) => /^[0-9a-f]{40}:/.test(x)); if (!args.includes('cat-file') || !at) return fail(new Error('a git command that is not agreed'));
    const text = state.git.blobs?.[at.slice(41)]; return text ?? fail(Object.assign(new Error(`fatal: ${at}`), { status: 128 }));
  };
  return { run, calls, state, ran: (word) => calls.filter((c) => /crontab/.test(basename(c.cmd)) ? word === 'crontab' : c.args.includes(word)).length };
}

export function graphsHome(t, { files = {}, defs = {}, cron = '', git = null } = {}) {
  const root = homeOf(t, { 'src/a.md': '# A\nproof one\n', ...files }); const dir = join(root, 'graphs'); const cmd = fakeRun({ cron, git }); const said = [], kept = new Map();
  const def = (id, d) => write(root, `graphs/${id}.json`, typeof d === 'string' ? d : JSON.stringify(d)); write(root, 'graphs/readme.txt', 'not a definition\n'); for (const [id, d] of Object.entries(defs)) def(id, d);
  const read = async (more = {}) => {
    const { readGraphs } = await load('docs-graphs.mjs', 'readGraphs');
    const r = readGraphs({ dir, home: root, flows: null, inForce: null, graphs: GRAPHS, ids: () => null, run: cmd.run, crontab: 'crontab', kept, log: (...a) => said.push(a.join(' ')), ...more });
    const list = JSON.parse(r.listText); const texts = [...r.byId.values()];
    return { raw: r, on: list.on, at: list.at, list: list.list, item: (id) => list.list.find((x) => x.id === id), graph: (id) => (r.byId.has(id) ? JSON.parse(r.byId.get(id)) : null), all: [r.listText, ...r.byId.keys(), ...texts].join('\n') };
  };
  return { root, dir, def, put: (p, text) => write(root, p, text), read, run: cmd, calls: cmd.calls, said, kept };
}
// A crontab command for a desk that really runs one: it prints the table and nothing else.
export function cronScript(root, table) { const f = write(root, 'bin/crontab-made-up', `#!/bin/sh\ncat <<'TABLE'\n${table}\nTABLE\n`); chmodSync(f, 0o700); return f; }
export const boxOf = (g, id) => g.boxes.find((b) => b.id === id); export const rowOf = (g, box, id) => boxOf(g, box).rows.find((r) => r.id === id);
export const codeOf = (x) => x?.mark?.code ?? null;

// The three diagrams of DGM-T10 as definitions, with made-up words, over files that are really there. root = the made-up HOME.
//   showcase(root, { skill }) -> { dir, crontab, paths, counts }: writes the files and the definitions; skill = the path of the chain skill below HOME.
const NAMES = { w1: 'Memory notes', w2: 'Lamp keepers', w3: 'Door watch', d1: 'Night sweep', d2: 'Slow learner', d3: 'Shelf cleaner', d4: 'Trend sheet', e1: 'Disk check', e2: 'Weight limit', e3: 'Far letters', e4: 'Old lock', s1: 'Ship round', s2: 'Look back', s3: 'Question round', g1: 'Main branch', g2: 'Harbour server', f1: 'Far lamp', f2: 'Album nightly', f3: 'Board nightly', f4: 'New handover', f5: 'New limit',
  person: 'Owner', near: 'Desk at home', seats: 'Seats', hands: 'Helpers', desk: 'Board', work: 'Feature branch', belt: 'Check runners', hall: 'Code hall', far: 'Far server' };
export function showcase(root, { skill }) {
  const put = (p, text) => write(root, p, text), files = { skill: `~/${skill}`, steps: '~/rules/looks.md' }, paths = { gone: put('jobs/w3/run.sh', '#!/bin/sh\n# made up\n'), proof: 'jobs/s2/run.sh', page: 'rules/looks.md', word: 'hooks/steps-switch' };
  put(paths.page, `# Looks\n\nQuiet colours.\n\n## A. Before a push\n${['A0', 'A1', 'A2', 'A3', 'A4', 'A4b', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10'].map((k, i) => `${k}. **Step ${i} of the proof**. Then the next.`).join('\n')}\n\n## B. Push\n- Look at the screens\n- Hand over\n`);
  const settings = (...names) => JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: names.map((n) => ({ type: 'command', command: `python3 ~/hooks/${n}.py` })) }] } });
  const process = { version: 1, id: 'process', order: 1, title: 'Prompt to handoff', kind: 'process', use: ['chain', 'deployment'], drop: ['end'], files: { ...files, sw: `~/${paths.word}` }, notes: [{ file: 'sw', text: 'Big steps run on {word} now' }],
    over: { start: { title: 'Owner prompt' }, gate: { title: 'Local proof', file: 'steps', rows: [{ id: 'a', read: { list: 'A', under: '## A.' } }] }, ci: { title: 'GitHub CI' } }, boxes: [{ id: 'screen', title: 'Screen check', kind: 'step', file: 'steps', read: { line: '- Look at the screens' } }, { id: 'handoff', title: 'Handoff', kind: 'end', file: 'steps', read: { line: '- Hand over' } }],
    edges: [{ from: 'final', to: 'gate', label: 'clear' }, { from: 'live', to: 'screen' }, { from: 'screen', to: 'handoff' }], place: SHAPES.process.place };
  const base = (kind, order, title, words) => { const s = SHAPES[kind], loops = new Set(s.edges.filter((e) => e.from === e.to).map((e) => e.from)), own = {}; for (const b of s.boxes) { own[b.id] = `~/jobs/${b.id}/run.sh`; put(`jobs/${b.id}/run.sh`, '#!/bin/sh\n# made up\n'); }
    return { version: 1, id: kind, order, title, kind, files: own, heads: s.heads, place: s.place, boxes: s.boxes.map((b) => ({ id: b.id, title: NAMES[b.id], file: b.id, ...(b.mark ? { state: b.mark.code } : {}), ...(loops.has(b.id) ? { again: true } : {}), rows: b.rows.map((r, i) => ({ id: r.id, text: words[i % words.length] })) })),
      edges: s.edges.filter((e) => e.from !== e.to).map((e) => ({ from: e.from, to: e.to, ...(e.fromRow ? { fromRow: e.fromRow } : {}), ...(e.label ? { label: e.label } : {}), ...(e.back ? { back: true } : {}) })) }; };
  const row = (d, box, id, more) => Object.assign(d.boxes.find((b) => b.id === box).rows.find((r) => r.id === id), more);
  const loops = base('loops', 2, 'Loops', ['each day', 'keeps a small note', 'broken: starts again', 'tells the board', 'lamp out: lights it']); Object.assign(loops.files, { sweepLog: '~/jobs/d1/logs', noteLog: '~/jobs/w1/out' });
  row(loops, 'w1', 'r1', { text: undefined, read: { cron: 'w1/run.sh' } }); row(loops, 'w1', 'r2', { text: undefined, read: { last: 'noteLog', ends: '.tsv' } }); row(loops, 'd1', 'r1', { text: undefined, read: { cron: 'd1/run.sh' } }); row(loops, 'd1', 'r2', { text: undefined, read: { last: 'sweepLog', starts: 'night-', ends: '.log', trouble: ['command not found', 'No such file or directory'] } }); row(loops, 'd4', 'r1', { text: undefined, read: { cron: 'd4/run.sh' } }); row(loops, 'd2', 'r2', { text: undefined, read: { last: 'none' } }); loops.files.none = '~/jobs/d2/none.log'; loops.boxes.find((b) => b.id === 's2').read = { line: '# made up' };
  put('jobs/w1/out/a.tsv', 'x\n'); put('jobs/d1/logs/night-2.log', 'start\nrun.sh: line 4: gh: command not found\ndone\n');
  const harness = base('harness', 3, 'Harness', ['carries only', 'by hand', 'on each start']); Object.assign(harness.files, { one: { path: '~/set/one.json', label: 'first set' }, two: { path: '~/set/two.json', label: 'second set' }, off: { path: '~/set/off.json', label: 'switched off' }, r1: '~/runner-1/.env', r2: '~/runner-2/.env' });
  put('set/one.json', settings('seat-guard', 'home-guard')); put('set/two.json', settings('home-guard', 'work-guard')); put('set/off.json', settings('old-guard')); put('runner-1/.env', 'JOB_HOOK=/x/disk.sh\n'); put('runner-2/.env', 'A=1\n'); put('rules/agents/tester.md', '---\ndescription: Tries each door\n---\n# Tester\n');
  row(harness, 'seats', 'r1', { text: 'seat-guard', read: { hook: 'seat-guard.py', in: ['one'] } }); for (const [id, name] of [['r1', 'old-guard'], ['r2', 'home-guard'], ['r3', 'work-guard'], ['r4', 'no-guard']]) row(harness, 'hands', id, { text: name, read: { hook: `${name}.py`, in: ['one', 'two'], off: ['off'] } }); row(harness, 'belt', 'r1', { text: 'disk hook', read: { env: 'JOB_HOOK', in: ['r1', 'r2'], holds: 'disk.sh', say: 'runners' } });
  // one box is read from a branch of a repo, not from the folder: the working copy says something else
  put('repo/ci/merge.sh', '#!/bin/sh\n# only a green run\n'); const env = { PATH: globalThis.process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: '1' }; for (const a of [['init', '-q'], ['symbolic-ref', 'HEAD', 'refs/heads/main'], ['add', '.'], ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', 'commit', '-q', '-m', 'start']]) execFileSync('git', a, { cwd: join(root, 'repo'), env }); put('repo/ci/merge.sh', '#!/bin/sh\n');
  harness.files.merge = { repo: '~/repo', ref: 'main', path: 'ci/merge.sh', label: 'main' }; row(harness, 'hall', 'r1', { text: 'merge guard', file: 'merge', read: { line: 'only a green run' } });
  for (const d of [process, loops, harness]) put(`graphs/${d.id}.json`, JSON.stringify(d));
  const crontab = cronScript(root, `* * * * * ${root}/jobs/w1/run.sh\n0 1 * * * ${root}/jobs/d1/run.sh --secret-word otter\n10 8 * * 0 ${root}/jobs/d4/run.sh`);
  return { dir: join(root, 'graphs'), crontab, paths: { gone: 'jobs/w3/run.sh', proof: paths.proof, page: paths.page, word: paths.word }, counts: { process: 24, loops: 21, harness: 9 } };
}
