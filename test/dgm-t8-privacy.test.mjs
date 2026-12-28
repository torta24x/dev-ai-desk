// DGM-T8 [sev:critical] Dev Desk T-0252: nothing private leaves the diagrams, in no answer and in no log line.
// Owner words (2026-12-24, verbatim): "and more such loop , harness , groag need to bvisble there , deploy more agent saperately for this aslw ell"
// Lead ruling 8: of a log only yes or no leaves the reader, never the line. Every private value here is made up, and built when the test runs.
// DGM-T8 s1 a desk full of private values: every answer to an owner, a guest and the public side, and every log line.
// DGM-T8 s2 the text is masked as a whole before it is cut or split. s3 each of the texts of a definition is masked.
// DGM-T8 s4 a command that fails, prints or hangs: its text is in no answer, no log, and not on the output of the desk. s5 a refusal repeats nothing.
// DGM-T8 s6 which commands run, and with what: no shell, no text of a definition as an option.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync } from 'node:fs';
import { join } from 'node:path';
import { docsDesk } from './fixtures/docs/docs-desk.mjs';
import { homeOf, load, write } from './fixtures/docs/homes.mjs';
import { boxOf, codeOf, cronScript, graphsHome, plain, rowOf } from './fixtures/docsgraphs/graphs-home.mjs';

const HOME_PATH = ['', 'home', 'marlowe'].join('/'); // built here, so that the scan of the repo stays quiet
const TOKEN = `${'gh' + 'p_'}${'Q7wE9r'.repeat(6)}`, EMAIL = `kim.reed${'@'}mail.example.test`, ADDRESS = [10, 20, 30, 40].join('.'), PASSWORD = `Hunter${'2pw9'}zz`;
// value -> where it stands. None of them, in any case of letters, may be in a text that leaves.
const PRIVATE = { marlowe: 'the home name', [TOKEN]: 'a token', [EMAIL]: 'an e-mail', 'kim.reed': 'a part of the e-mail', [ADDRESS]: 'a private address', [PASSWORD]: 'a password', 'feed-the-walrus': 'an argument of a cron command', 'please water the cactus': 'a prompt in the crontab', 'pay-the-lighthouse': 'a private job of the crontab',
  'vault-of-otters': 'an env value', 'other-env-heron': 'the value of another env key', 'swift-badger': 'a hook command', 'permit-the-magpie': 'a permission of the settings', 'quiet-lobster': 'the matched log line', 'loud-pelican': 'another log line', 'crash-of-rhinos': 'the text of a failed command', 'script-of-geese': 'the text of a script', 'proof-of-herons': 'the rest of a proof line', 'json-of-storks': 'a broken definition' };
const leaks = (text, where = '') => Object.entries(PRIVATE).filter(([v]) => text.toLowerCase().includes(v.toLowerCase())).map(([, what]) => `${what} ${where}`.trim());

const hooks = (...commands) => JSON.stringify({ env: { SOME_KEY: TOKEN }, permissions: { allow: ['Bash(permit-the-magpie:*)'] }, hooks: { PreToolUse: [{ matcher: 'Bash', hooks: commands.map((command) => ({ type: 'command', command })) }, { matcher: 'marlowe', hooks: commands.map((command) => ({ type: 'command', command })) }] } });
const FILES = (root) => ({ 'h/a.md': `# A\n- The rule of ${EMAIL}: proof-of-herons, ${TOKEN}\n## A. Steps\nA0. Ask ${EMAIL} at ${ADDRESS}. Then go.\nA1. Sign with ${TOKEN} now\nA2. In ${HOME_PATH}/x by marlowe\n`, 'tools/marlowe-tools/marlowe-keep.sh': `#!/bin/sh\n# script-of-geese\npassword=${PASSWORD}\n`,
  'set/one.json': hooks(`python3 ${root}/swift-badger/guard.py --token ${TOKEN}`), 'set/two.json': hooks('swift-badger'), 'set/bad.json': `{ "hooks": swift-badger ${TOKEN}`, 'r/one.env': `OTHER=other-env-heron\nJOB_HOOK=/opt/vault-of-otters/job.sh\nTOKEN=${TOKEN}\n`, 'r/two.env': `JOB_HOOK=/opt/vault-of-otters/no.sh\n`,
  'logs/n-1.log': `loud-pelican ${EMAIL}\n/x/quiet-lobster.sh: line 3: gh: command not found ${TOKEN}\ndone loud-pelican\n`, 'graphs/broken.json': `{ "version": 1, "title": "json-of-storks ${TOKEN}", oops marlowe` });
const TABLE = (root) => [`MAILTO=${EMAIL}`, `# keep.sh of marlowe, ${TOKEN}`, `*/5 * * * * cd ${root} && /x/keep.sh --feed-the-walrus ${TOKEN} "please water the cactus" # ${EMAIL}`, '10 8 * * 0 /srv/pay-the-lighthouse/pay.sh', '17 3 1-7 * * /x/keep.sh dry --feed-the-walrus'].join('\n');
const full = (more = {}) => plain('full', { order: 1, files: { a: '~/h/a.md', s: '~/tools/marlowe-tools/marlowe-keep.sh', gone: `~/tools/${TOKEN}/marlowe.sh`, one: { path: '~/set/one.json', label: 'set of marlowe' }, two: { path: '~/set/two.json', label: 'second set' }, bad: { path: '~/set/bad.json', label: 'third set' }, r1: '~/r/one.env', r2: '~/r/two.env', logs: '~/logs', git: { repo: '~/marlowe-repo', ref: 'main', path: 'ops/watch.sh', label: 'marlowe dev' } },
  boxes: [{ id: 'page', title: 'Page', file: 'a', read: { line: '- The rule of' }, rows: [{ id: 'steps', read: { list: 'A', under: '## A.' } }] }, { id: 'keep', title: 'Keeper', file: 's', again: true, rows: [{ id: 'when', read: { cron: 'x/keep.sh', flag: 'dry', say: 'dry run' } }, { id: 'last', read: { last: 'logs', starts: 'n-', ends: '.log', trouble: ['command not found'] } }] }, { id: 'lost', title: 'Lost', file: 'gone' },
    { id: 'guard', title: 'Guard', file: 'a', rows: [{ id: 'part', text: 'guard', read: { hook: 'guard.py', in: ['one', 'two'] } }, { id: 'odd', text: 'odd', read: { hook: 'guard.py', in: ['bad'] } }, { id: 'env', text: 'hook', read: { env: 'JOB_HOOK', in: ['r1', 'r2'], holds: 'job.sh', say: 'runners' } }] }, { id: 'aws', title: 'Watch', file: 'git', read: { line: 'only a green dev' } }],
  edges: [{ from: 'keep', to: 'page', label: 'tells', file: 'a', read: { line: '- The rule of' } }], place: [[['page', 'keep', 'lost', 'guard', 'aws']]], ...more });

// A real desk with a real crontab command and a real made-up repo.
async function desk(t, { cron = null, ...more } = {}) {
  const root = homeOf(t); for (const [p, text] of Object.entries(FILES(root))) write(root, p, text); write(root, 'graphs/full.json', JSON.stringify(full())); write(root, 'marlowe-repo/ops/watch.sh', `# script-of-geese ${TOKEN}\n# only a green dev, says ${EMAIL} proof-of-herons\n`);
  const env = { PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: '1' }; for (const a of [['init', '-q'], ['symbolic-ref', 'HEAD', 'refs/heads/main'], ['add', '.'], ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', 'commit', '-q', '-m', 'start']]) execFileSync('git', a, { cwd: join(root, 'marlowe-repo'), env });
  const crontab = cronScript(root, TABLE(root)); if (cron) { write(root, 'bin/crontab-made-up', cron); chmodSync(crontab, 0o700); }
  const docs = { enabled: true, refreshMs: 10000, homes: [{ id: 'h', label: 'H', kind: 'rule', root: join(root, 'h'), include: ['*.md'] }], graphs: { dir: join(root, 'graphs'), crontab } };
  return { ...(await docsDesk(t, { ...more, home: { root, expect: {}, docs } })), docsBlock: docs, env };
}
const ROUTES = ['/api/docs?peek=1', '/api/docs/graphs', '/api/docs/graph?id=full', '/api/docs/graph?id=broken', '/api/docs/graph?id=none', '/api/docs/graph?id=marlowe', '/api/docs/map', '/api/docs/flows', '/api/board'];

test('DGM-T8 s1 every answer and every log line of a desk full of private values', async (t) => {
  const x = await desk(t); await x.ready(); const g = (await x.call('local', 'owner1', 'GET', '/api/docs/graph?id=full')).json;
  // it did read all of it: the marks and the times are there, so the test does not pass on an empty answer
  assert.equal(boxOf(g, 'page').file.line, 2); assert.equal(boxOf(g, 'page').rows.length, 3); assert.equal(rowOf(g, 'keep', 'when').text, 'each 5 minutes, 17 3 1-7 * *, dry run'); assert.equal(codeOf(rowOf(g, 'keep', 'last')), 'trouble'); assert.ok(rowOf(g, 'keep', 'last').t > 0); assert.equal(codeOf(boxOf(g, 'lost')), 'gone'); assert.equal(codeOf(rowOf(g, 'guard', 'part')), 'partly'); assert.equal(codeOf(rowOf(g, 'guard', 'odd')), 'unread'); assert.match(rowOf(g, 'guard', 'env').text, /1 of 2 runners/); assert.equal(boxOf(g, 'aws').file.line, 2); assert.equal(codeOf(boxOf(g, 'aws')), null);
  const out = []; let n = 0; for (const side of ['local', 'public']) for (const who of ['owner1', 'guest1', null]) for (const p of ROUTES) { const r = await x.call(side, who, 'GET', p); n++; out.push(...leaks(r.text, `${side} ${who} ${p}`)); for (const s of [x.root, x.top, x.docsBlock.graphs.crontab, 'crontab-made-up', TABLE(x.root).slice(0, 20)]) if (r.text.includes(s)) out.push(`a path or a command ${side} ${who} ${p}`); }
  assert.deepEqual(out, []); assert.equal(n, 54); assert.deepEqual(leaks(x.said.join('\n'), 'log'), []); assert.ok(!x.said.join('\n').includes(x.root), 'no path in the log');
  assert.ok(!JSON.stringify(g).includes('command not found') && !/"(cron|read|holds|path|repo|ref|trouble|hook)":/.test(JSON.stringify(g)), 'how it was read does not leave either');
});

test('DGM-T8 s2 the whole text is masked first, then cut and split', async (t) => {
  const { maskDoc } = await load('docs-scan.mjs', 'maskDoc'); const home = '/srv/people/marlowe';
  const word = `walrus${77}x`, heading = `## A. Rules\nA0. Fine\n\n## A passwords\nA1. ${word}\n`; assert.ok(maskDoc(`A1. ${word}`, { home }).includes(word) && !maskDoc(heading, { home }).includes(word), 'only the heading above it says that this is a secret');
  const cutAt = 40 - 12; const long = `## A. Rules\nA0. ${'word '.repeat(8).slice(0, cutAt - 4)} ${TOKEN} end\n`; const list = (under) => plain('l', { boxes: [{ id: 'a', title: 'A', file: 'a', rows: [{ id: 'x', read: { list: 'A', under } }] }] });
  const w = graphsHome(t, { files: { 'src/a.md': heading }, defs: { l: list('## A passwords') } }); let r = await w.read(); assert.equal(boxOf(r.graph('l'), 'a').rows.length, 1); assert.match(boxOf(r.graph('l'), 'a').rows[0].text, /^A1\b/); assert.ok(!r.all.includes(word), 'a secret that only its heading names');
  w.put('src/a.md', long); w.def('l', list('## A.')); r = await w.read(); assert.match(boxOf(r.graph('l'), 'a').rows[0].text, /^A0\b/); assert.ok(!r.all.includes(TOKEN.slice(0, 8)), 'a piece of a token at the cut'); assert.ok(!r.all.includes('Q7wE'));
});

test('DGM-T8 s2 a note that is too long is masked before it is cut', async (t) => {
  const keys = ['k1', 'k2', 'k3', 'k4', 'k5'], set = JSON.stringify({ hooks: { PreToolUse: [{ matcher: TOKEN, hooks: [{ type: 'command', command: '/x/guard.py' }] }] } });
  for (const label of ['l', 'label', 'label four', 'label number five']) { const w = graphsHome(t, { files: Object.fromEntries(keys.map((k) => [`set/${k}.json`, set])), defs: { n: plain('n', { files: { a: '~/src/a.md', ...Object.fromEntries(keys.map((k) => [k, { path: `~/set/${k}.json`, label }])) }, boxes: [{ id: 'a', title: 'A', file: 'a', rows: [{ id: 'h', text: 'guard', read: { hook: 'guard.py', in: keys } }] }] }) } }); const r = await w.read(); assert.equal(codeOf(rowOf(r.graph('n'), 'a', 'h')), 'wired'); assert.match(rowOf(r.graph('n'), 'a', 'h').note, /PreToolUse/); assert.ok(!r.all.includes(TOKEN.slice(0, 6)), `a piece of a token at the cut, ${label}`); }
});

test('DGM-T8 s3 each text of a definition is masked too', async (t) => {
  const M = 'by marlowe', d = plain('d', { title: `T ${M}`, kind: 'loops', heads: [`H ${M}`], notes: [{ file: 'a', text: `N ${M} ${ADDRESS}` }], files: { a: '~/src/a.md', b: { path: '~/set/one.json', label: `L ${M}` }, c: { path: '~/set/two.json', label: 'two' } }, boxes: [{ id: 'a', title: `B ${M}`, file: 'a', rows: [{ id: 'r', text: `R ${M} ${EMAIL}` }, { id: 'h', text: `S ${M}`, read: { hook: 'guard.py', in: ['b', 'c'] } }, { id: 'c', read: { cron: 'x/keep.sh', flag: 'dry', say: `say ${M}` } }] }, { id: 'b', title: 'b', kind: M }], edges: [{ from: 'a', to: 'b', label: M }], place: [[['a', 'b']]] });
  const w = graphsHome(t, { files: { 'set/one.json': hooks('/x/guard.py'), 'set/two.json': hooks('/x/no.py') }, cron: '1 2 * * * /x/keep.sh dry', defs: { d, bad: { ...plain('bad'), version: 9, title: `Bad ${M}` }, broken: `{ "title": "json-of-storks" ${TOKEN}`, words: `marlowe json-of-storks ${TOKEN}` } }); const r = await w.read(); const g = r.graph('d'); assert.equal(g.failed, undefined, g.failed); assert.ok(r.item('bad').failed && r.item('broken').failed);
  assert.match(g.title, /^T by /); assert.match(g.heads[0], /^H by /); assert.match(g.notes[0], /^N by /); assert.match(boxOf(g, 'a').title, /^B by /); assert.match(rowOf(g, 'a', 'r').text, /^R by /); assert.match(g.edges[0].label, /^by /); assert.equal(codeOf(rowOf(g, 'a', 'h')), 'partly'); assert.deepEqual(leaks(r.all), []); assert.deepEqual(leaks(w.said.join('\n'), 'log'), []);
  assert.match(rowOf(g, 'a', 'h').mark.text, /only L by /);
});

test('DGM-T8 s4 a command that fails: its text reaches no answer, no log and not the output of the desk', { timeout: 60_000 }, async (t) => {
  const FAIL = `#!/bin/sh\necho "crash-of-rhinos ${TOKEN}"\necho "crash-of-rhinos ${EMAIL} $0" >&2\nexit 1\n`; const x = await desk(t, { cron: FAIL }); await x.ready(); const r = await x.call('local', 'owner1', 'GET', '/api/docs/graph?id=full'); assert.equal(codeOf(rowOf(r.json, 'keep', 'when')), 'unread'); assert.deepEqual(leaks(r.text), []); assert.deepEqual(leaks(x.said.join('\n'), 'log'), []);
  // the errors of a runner hold the command, its arguments and its output
  const boom = Object.assign(new Error(`Command failed: crontab -l crash-of-rhinos ${TOKEN}`), { status: 1, stderr: `crash-of-rhinos ${EMAIL}`, stdout: 'crash-of-rhinos', path: `${HOME_PATH}/x`, code: `crash-of-rhinos ${ADDRESS}` }); const w = graphsHome(t, { files: FILES('/srv'), cron: boom, git: boom, defs: { full: full() } }); const g = await w.read(); assert.equal(codeOf(rowOf(g.graph('full'), 'keep', 'when')), 'unread'); assert.equal(codeOf(boxOf(g.graph('full'), 'aws')), 'unread'); assert.deepEqual(leaks(g.all), []); assert.deepEqual(leaks(w.said.join('\n'), 'log'), []);
  // a process of its own, so that what a command prints past the reader is caught as well; the repo it asks is not there
  const body = `const { openDocs } = await import(${JSON.stringify(new URL('../src/docs-api.mjs', import.meta.url).href)}); const d = openDocs({ config: { docs: JSON.parse(process.env.BLOCK) } }); await d.reader.ready(); const r = await d.route({ method: 'GET', path: '/api/docs/graph', query: new URLSearchParams('id=full'), isOwner: true }); const g = JSON.parse(r.text); console.log('MARKS', g.boxes.find((b) => b.id === 'keep').rows[0].mark.code, g.boxes.find((b) => b.id === 'aws').mark?.code); await d.close();`;
  write(x.root, 'graphs/full.json', JSON.stringify(full({ files: { ...full().files, git: { repo: '~/no-marlowe-repo', ref: 'main', path: 'ops/watch.sh' } } }))); const p = spawnSync(process.execPath, ['--no-warnings', write(x.root, 'one-scan.mjs', body)], { encoding: 'utf8', timeout: 30_000, env: { ...x.env, BLOCK: JSON.stringify(x.docsBlock) } });
  assert.match(p.stdout, /MARKS unread (gone|unread)/, p.stderr); assert.deepEqual(leaks(p.stdout + p.stderr, 'output of the desk'), []); assert.equal(p.stderr.trim(), '', 'nothing of a command is printed');
});

test('DGM-T8 s5 a refusal repeats nothing of what was asked', async (t) => {
  const x = await desk(t); await x.ready(); for (const id of ['marlowe', encodeURIComponent(`../${TOKEN}`), encodeURIComponent(x.root), encodeURIComponent(EMAIL), '%3Cb%3Ebold%3C%2Fb%3E']) { const r = await x.call('local', 'owner1', 'GET', `/api/docs/graph?id=${id}`); assert.ok(r.status === 400 || r.status === 404); assert.deepEqual(leaks(r.text, id), []); assert.ok(!r.text.includes('bold') && !r.text.includes(x.root)); } assert.deepEqual(leaks(x.said.join('\n'), 'log'), []);
});

test('DGM-T8 s6 only two commands run, with a fixed list of arguments and no shell', async (t) => {
  const w = graphsHome(t, { files: FILES('/srv'), cron: TABLE('/srv'), git: { blobs: { 'ops/watch.sh': 'only a green dev\n' } }, defs: { full: full() } }); await w.read(); assert.ok(w.calls.length >= 3);
  for (const c of w.calls) { assert.ok(['crontab', 'git'].includes(c.cmd), c.cmd); assert.ok(!c.opts?.shell); if (c.cmd === 'crontab') assert.deepEqual(c.args, ['-l']); else { assert.ok(!c.args.some((a) => /^--(output|upload-pack|ext-diff|textconv|exec)/.test(a))); assert.ok(!c.args.includes('show') && !c.args.includes('-c')); if (c.args.includes('rev-parse')) assert.ok(c.args.indexOf('--end-of-options') < c.args.length - 1 && c.args.includes('--end-of-options')); } }
  assert.doesNotMatch((await import('node:fs')).readFileSync(new URL('../src/docs-graphs.mjs', import.meta.url), 'utf8'), /shell:\s*true|execSync\(|\bexec\(/);
  for (const bad of ['--upload-pack=x', '-c', 'main..dev', 'a b', 'main;x', '']) { const v = graphsHome(t, { git: { blobs: {} }, defs: { full: full({ files: { ...full().files, git: { repo: '~/x', ref: bad, path: 'a.sh' } } }) } }); await v.read(); assert.equal(v.calls.filter((c) => c.cmd === 'git').length, 0, `ref ${bad}`); }
});
