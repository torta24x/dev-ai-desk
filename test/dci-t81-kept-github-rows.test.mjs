// DCI-T81 [sev:critical] Dev Desk T-0329: the GitHub rows that the desk keeps over a restart, and what may never be in that file.
// Owner words (29 Dec, D4, verbatim): "If we can pull Git CI here, that will be much more easier for us to see things"
// s1 mode 0600, no e-mail address, no commit message, no runner, no path of the machine, no name of the repository, no log, no jobs. s2 a restart with a gh that is down: the rows are there, with their time.
// s3 a row that is not right, a row of another repository, a row from the future: left out, the others stay; a file that is no JSON: empty, and the desk goes on.
// s4 the file is at most 2 MB. s5 (R3) nothing is read and the hub is not asked while the desk opens.
// s6 a file written before the workflow file was kept still loads; its rows get their workflow when GitHub is read again. Mutant: an ended row without it is left as it is -> s6 red.
// Mutant: the check of the slug hash is skipped -> s3 red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { DAY, H, MIN, NEVER, NOW, ciDesk, ghJob, ghRun, iso, shaOf } from './ci-gh-rig.mjs';

const SECRET = 'API_KEY=zz-planted-value-0001'; const MAIL = 'person@example.test';
async function full(t, o) { const d = ciDesk(t, o); d.gh.runs['acme/harbour'] = [ghRun({ id: 3, title: `Release by ${MAIL} with ${SECRET} from /home/zz-maker/x`, from: NOW - H }), ghRun({ id: 2, from: NOW - 2 * H, actor: MAIL }), ghRun({ id: 1, status: 'in_progress', from: NOW - 3 * H })]; d.gh.jobs['3/1'] = [ghJob({ id: 30, runId: 3, name: 'zz-job-name' })]; d.gh.logs[30] = '2026-12-28T11:00:00.0000000Z zz-log-text\n'; await d.watch(); return d; }
const ids = async (d) => (await d.list('source=github')).runs.map((r) => r.id);
const down = (d) => { d.gh.fail = () => Object.assign(new Error('no network'), { code: 1 }); };
// Every object of the kept file, whatever its shape, with the keys it hangs on.
function* objects(v) { if (v && typeof v === 'object') { if (!Array.isArray(v)) yield v; for (const x of Object.values(v)) yield* objects(x); } }
const keyOf = (o, value) => Object.keys(o).find((k) => o[k] === value);

test('DCI-T81 s1 the file: 0600, and only the rows', async (t) => {
  const d = await full(t); await d.run('gh-harbour-3-1'); await d.ask('/api/ci/runs/gh-harbour-3-1/log?job=j30&tail=1'); d.clock.now += 3 * MIN; await d.watch(); assert.ok(existsSync(d.kept)); assert.equal(statSync(d.kept).mode & 0o777, 0o600); const text = readFileSync(d.kept, 'utf8');
  assert.ok(text.includes('Release by'), 'the case is real: the rows are in it'); for (const w of [...NEVER, MAIL, 'zz-planted-value-0001', 'zz-maker', 'zz-log-text', 'zz-job-name', 'acme/harbour', d.top, 'head_commit', '/home/']) assert.ok(!text.includes(w), `the file holds ${w}`); assert.doesNotMatch(text, /[\w.+-]+@[\w-]+\.\w+/); assert.doesNotMatch(text, /"\/(home|tmp|srv|var)/); assert.deepEqual(readdirSync(d.dataDir), ['ci-github.json'], 'no half written file is left');
});
test('DCI-T81 s2 after a restart with GitHub down the rows are there', async (t) => {
  const d = await full(t); const was = await d.list('source=github'); assert.equal(was.runs.length, 3); down(d); d.clock.now += 10 * MIN; d.open(); await d.watch(); const l = await d.list('source=github'); assert.deepEqual(l.runs.map(({ seconds, ...r }) => r), was.runs.map(({ seconds, ...r }) => r)); assert.equal(l.github.readAt, iso(NOW), 'and they say from when they are'); assert.ok(['failed', 'paused'].includes(l.github.state), l.github.state);
});
test('DCI-T81 s3 a wrong row is left out, the others stay', async (t) => {
  const d = await full(t); down(d); const good = readFileSync(d.kept, 'utf8'); const starts = iso(NOW - 2 * H); const isRow2 = (o) => Object.values(o).includes(shaOf(2)) && Object.values(o).includes(starts); const rowOf = (j) => { const r = [...objects(j)].find(isRow2); assert.ok(r, 'row 2 is in the file'); return r; };
  const change = { 'a sha that is none': (r) => { r[keyOf(r, shaOf(2))] = 'zz not a sha'; }, 'a start in the future': (r) => { r[keyOf(r, starts)] = iso(NOW + 5 * DAY); }, 'a start that is no time': (r) => { r[keyOf(r, starts)] = 'yesterday'; }, 'a number for a branch': (r) => { r[keyOf(r, 'dev')] = 7; } };
  for (const [what, fn] of Object.entries(change)) { const j = JSON.parse(good); fn(rowOf(j)); writeFileSync(d.kept, JSON.stringify(j)); d.open(); assert.deepEqual(await ids(d), ['gh-harbour-1-1', 'gh-harbour-3-1'], what); }
  for (const text of ['{ nope', '[]', 'null', '{}', '']) { writeFileSync(d.kept, text); d.open(); assert.deepEqual(await ids(d), [], JSON.stringify(text)); await d.gh.quiet(); }
});
test('DCI-T81 s3 the rows of another repository are not shown under this name', async (t) => {
  const d = await full(t); down(d); d.repos[0].github = 'acme/another-one'; d.open(); assert.deepEqual(await ids(d), []); const back = await full(t); down(back); back.open(); assert.equal((await ids(back)).length, 3, 'the same repository keeps them');
});
test('DCI-T81 s4 the file is at most 2 MB, and the newest rows stay', async (t) => {
  const d = ciDesk(t, { projects: ['harbour', 'lantern', 'quay', 'tide'].map((name) => ({ name })) }); const long = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ').slice(0, 990);
  for (const r of d.repos) d.gh.runs[r.github] = Array.from({ length: 480 }, (_, i) => ghRun({ id: 1000 - i, slug: r.github, title: long(200), branch: `feature/${'b'.repeat(200)}`, name: `flow ${'n'.repeat(180)}`, from: NOW - (i + 1) * 30 * MIN })); await d.fill(6);
  const size = statSync(d.kept).size; assert.ok(size <= 2 * 1024 * 1024, `${size} bytes`); assert.ok(size > 200_000, `the case is large: ${size}`); down(d); d.open(); const l = await d.list('source=github&limit=500'); for (const r of d.repos) assert.ok(l.runs.some((x) => x.id === `gh-${r.name}-1000-1`), `the newest of ${r.name}`);
});
test('DCI-T81 s5 the hub is not asked while the desk opens', async (t) => { const d = await full(t); d.hubs = 0; const real = d.hub; let open = true; d.hub = () => { if (open) throw new ReferenceError('branches is not there yet'); return real(); }; d.open(); open = false; assert.equal(d.hubs, 0); assert.equal((await ids(d)).length, 3); });
test('DCI-T81 s6 a kept file of the version before', async (t) => {
  const d = ciDesk(t); const said = (i) => `inspect pr ${i}`; d.gh.runs['acme/harbour'] = Array.from({ length: 130 }, (_, i) => ghRun({ id: 900 - i, name: said(i), title: said(i), from: NOW - (i + 1) * MIN, path: '.github/workflows/inspect.yml', workflow_id: 11 })); await d.fill(3);
  const j = JSON.parse(readFileSync(d.kept, 'utf8')); const rows = Object.values(j.projects)[0].rows; assert.equal(rows.length, 130); rows.forEach((r, i) => { r.workflow = said(900 - r.id); delete r.file; delete r.flow; assert.ok(i >= 0); }); writeFileSync(d.kept, JSON.stringify(j));
  down(d); d.open(); assert.equal((await d.list('source=github')).counts.github, 130, 'the rows are there'); await d.gh.quiet(); d.gh.fail = () => null; d.open(); await d.fill(3); assert.deepEqual((await d.list()).facets.workflows, [{ value: 'inspect', n: 130 }], 'every page is read once more');
});
