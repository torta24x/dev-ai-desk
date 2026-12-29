// DCI-T84 [sev:critical] Dev Desk T-0329: who sees which run, and who may read a log, on the two real listeners of the desk.
// Owner words (29 Dec, D4, verbatim): "This CI view need to be exactly like GitHub view" ... Lead (T-0256): "a guest gets nothing of private projects and no folder path, command or machine address, in any answer."
// s1 a guest: rows of open projects only, no `github` key, counts and choices built after that; no log (403 local_only); he starts no call. s2 no project open: nothing at all.
// s3 the owner on the public address: all rows, no log (403 local_only), and `logs` is false. s4 a named user who is no owner, on the local address: all rows, a GitHub log is 403 owner_only, a local log is as today, no call for the log.
// s5 the owner on the local address reads both logs. s6 no home folder, machine name, command or e-mail address in any CI answer on the public address.
// s7 the first call after a start of the desk, with the rows of the kept file: a run whose ticket is closed to a guest is a 404 at once, as twin too, and not in the list; an open run answers 200.
// s8 the name of the project is only for the eye: what a guest may see is decided by the repo the run itself carries, and a closed project gives an open run no name, title or pull request.
// Mutants of s8: the run is renamed before the guest rule looks at it; the closed project is not looked at -> s8 red.
// Mutants: the isOwner check is removed -> s4 red; the run is looked up before the tickets were read -> s7 red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openPasscodes } from '../src/auth.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';
import { CONFIG, H, NOW, ciDesk, ghJob, ghLog, ghRun, ghStep, shaOf } from './ci-gh-rig.mjs';

const LOG = { github: 'zz-line-of-the-github-log', local: 'zz-line-of-the-local-log' }; const MAIL = 'person@example.test';
async function doors(t, { open = true } = {}) {
  const d = ciDesk(t, { projects: [{ name: 'lantern', private: !open }, { name: 'harbour' }] }); const T = NOW - H;
  d.gh.runs['acme/lantern'] = [ghRun({ id: 1, slug: 'acme/lantern', name: 'open flow', branch: 'feature/open', title: `Light by ${MAIL} in /home/zz-maker/lantern`, actor: 'open-hand', sha: shaOf(1) })]; d.gh.runs['acme/harbour'] = [ghRun({ id: 2, name: 'zz-secret-flow', branch: 'feature/zz-secret', title: 'zz-secret-title', actor: 'zz-secret-hand', event: 'zz_secret_event' })];
  for (const [n, slug] of [[1, 'acme/lantern'], [2, 'acme/harbour']]) { d.gh.jobs[`${n}/1`] = [ghJob({ id: 10 + n, runId: n, slug, from: T, steps: [ghStep(1, 'Set up job', 'success', T, T + 1000)] })]; d.gh.logs[10 + n] = ghLog([[T, [LOG.github]]]); }
  d.localOpen = d.record({ id: 'gate-20261228-101500-1', repo: 'lantern', log: `${LOG.local}\n`, starter: { via: 'shell', user: 'keeper', session: null, agent: null, ticket: null } }); d.localShut = d.record({ id: 'gate-20261228-101500-2', repo: 'harbour', name: 'zz-secret-gate' });
  const store = openStore(':memory:', CONFIG(d.repos)); const passcodes = openPasscodes(join(mkdtempSync(join(tmpdir(), 'dci-t84-')), 'passcodes.json')); for (const w of ['owner1', 'viewer1']) passcodes.set(w, 'correct horse battery');
  const listen = async (more) => { const s = createDeskServer(store, { ci: d.ci, ...more }); await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); t.after(() => { s.closeAllConnections(); s.close(); }); return `http://127.0.0.1:${s.address().port}`; };
  const local = await listen({}); const out = await listen({ publicMode: true, passcodes }); const get = async (base, path, headers) => { const r = await fetch(base + path, { headers }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* a log */ } return { status: r.status, text, json }; };
  const cookie = async (user) => (await fetch(`${out}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user, passcode: 'correct horse battery' }) })).headers.get('set-cookie').split(';')[0];
  const [owner, guest] = [await cookie('owner1'), await cookie('viewer1')]; d.at = { owner: (p) => get(local, p, { 'x-desk-user': 'owner1' }), agent: (p) => get(local, p, { 'x-desk-user': 'agent1' }), 'public owner': (p) => get(out, p, { cookie: owner }), guest: (p) => get(out, p, { cookie: guest }) }; return d;
}
const RUN = '/api/ci/runs'; const HUB = `${RUN}/gh-lantern-1-1`; const SHUT = `${RUN}/gh-harbour-2-1`; const logOf = (run, job) => [`${run}/log?job=${job}&tail=1`, `${run}/log?job=${job}&step=1&tail=1`, `${run}/log/download?job=${job}`];
const refused = async (call, path, code) => { const r = await call(path); assert.deepEqual([r.status, r.json?.error], [403, code], path); assert.ok(!r.text.includes(LOG.github)); };

test('DCI-T84 s1 a guest: open projects, no log, no line of GitHub, no call', async (t) => {
  const d = await doors(t); const g = d.at.guest; await g(RUN); await g(HUB); for (const p of logOf(HUB, 'j11')) await g(p); await d.gh.quiet(); assert.equal(d.gh.calls.length, 0, 'a guest starts nothing'); await d.at.owner(RUN); await d.gh.quiet(); await d.at.owner(HUB); await d.gh.quiet(); const n = d.gh.calls.length;
  const l = (await g(RUN)).json; assert.deepEqual(l.runs.map((r) => r.id).sort(), [d.localOpen, 'gh-lantern-1-1']); assert.ok(!('github' in l) || l.github === null, 'no line of GitHub'); assert.deepEqual(l.counts, { all: 2, local: 1, github: 1 }); assert.equal(l.logs, false); assert.deepEqual(l.facets.workflows.map((x) => x.value).sort(), ['gate', 'open flow']); assert.deepEqual(l.facets.repos, [{ value: 'lantern', n: 2 }]);
  for (const text of [(await g(RUN)).text, (await g(HUB)).text]) assert.doesNotMatch(text, /secret|harbour/); assert.equal((await g(SHUT)).status, 404); assert.equal((await g(`${RUN}/${d.localShut}`)).status, 404); const one = await g(HUB); assert.equal(one.status, 200); assert.equal(one.json.jobs.length, 1, 'jobs and steps of an open project'); assert.equal(one.json.logs, false);
  for (const p of [...logOf(HUB, 'j11'), ...logOf(SHUT, 'j12'), ...logOf(`${RUN}/${d.localOpen}`, 'run'), ...logOf(`${RUN}/gh-lantern-99-1`, 'j1')]) await refused(g, p, 'local_only'); await d.gh.quiet(); assert.equal(d.gh.calls.length, n);
});
test('DCI-T84 s2 no open project: no row, no choice, no number', async (t) => { const d = await doors(t, { open: false }); await d.at.owner(RUN); await d.gh.quiet(); const l = (await d.at.guest(RUN)).json; assert.deepEqual([l.runs, l.counts, l.more], [[], { all: 0, local: 0, github: 0 }, { local: 0, github: 0 }]); assert.deepEqual(Object.values(l.facets), [[], [], [], [], []]); assert.equal((await d.at.guest(HUB)).status, 404); assert.equal((await d.at.owner(RUN)).json.runs.length, 4, 'the owner has them'); });
test('DCI-T84 s3 the owner on the public address: rows, no log', async (t) => {
  const d = await doors(t); const o = d.at['public owner']; await o(RUN); await d.gh.quiet(); assert.ok(d.gh.of('runs').length === 2, 'he starts a read'); const l = (await o(RUN)).json; assert.equal(l.runs.length, 4); assert.ok(l.github && l.github.state === 'ok'); await o(SHUT); await d.gh.quiet(); const r = (await o(SHUT)).json; assert.deepEqual([r.logs, r.jobs.length], [false, 1]); for (const p of [...logOf(SHUT, 'j12'), ...logOf(`${RUN}/${d.localOpen}`, 'run')]) await refused(o, p, 'local_only'); assert.equal(d.gh.of('log').length, 0);
});
test('DCI-T84 s4 a named user who is no owner: no GitHub log, the local one as today', async (t) => {
  const d = await doors(t); const a = d.at.agent; await a(RUN); await d.gh.quiet(); await a(HUB); await d.gh.quiet(); assert.equal((await a(HUB)).json.logs, false); for (const p of [...logOf(HUB, 'j11'), ...logOf(SHUT, 'j12')]) await refused(a, p, 'owner_only'); await d.gh.quiet(); assert.equal(d.gh.of('log').length, 0, 'no call'); const own = `${RUN}/${d.localOpen}`; assert.equal((await a(own)).json.logs, true); const log = await a(`${own}/log?job=run&tail=1`); assert.equal(log.status, 200); assert.match(log.json.text, new RegExp(LOG.local));
});
test('DCI-T84 s5 the owner on the local address reads both', async (t) => { const d = await doors(t); const o = d.at.owner; await o(RUN); await d.gh.quiet(); await o(HUB); await d.gh.quiet(); assert.equal((await o(HUB)).json.logs, true); for (const [p, w] of [[`${HUB}/log?job=j11&tail=1`, LOG.github], [`${HUB}/log/download?job=j11`, LOG.github], [`${RUN}/${d.localOpen}/log?job=run&tail=1`, LOG.local]]) { const r = await o(p); assert.equal(r.status, 200, p); assert.ok(r.text.includes(w), p); } });
test('DCI-T84 s6 nothing of the machine on the public address', async (t) => {
  const d = await doors(t); await d.at.owner(RUN); await d.gh.quiet(); await d.at.owner(HUB); await d.gh.quiet(); assert.match((await d.at.owner(RUN)).text, /Light by \[email\] in \[path\]/, 'the title is masked for everybody'); for (const who of ['guest', 'public owner']) for (const p of [RUN, HUB, `${RUN}/${d.localOpen}`]) { const r = await d.at[who](p); assert.equal(r.status, 200, `${who} ${p}`); for (const w of ['/home', d.top, 'zz-made-up-host', 'zz-maker', MAIL, 'zz-runner', '"command"', '"pid"']) assert.ok(!r.text.includes(w) || (w.startsWith('"') && r.json[w.slice(1, -1)] === null), `${who} ${p} holds ${w}`); }
});
test('DCI-T84 s7 a closed ticket hides its run from the very first call', async (t) => {
  const d = ciDesk(t, { projects: [{ name: 'lantern', private: false }, { name: 'harbour' }], tickets: [{ key: 'T-0009', repo: 'harbour', branch: 'feature/shut-ticket' }, { key: 'T-0010', repo: 'lantern', branch: 'feature/open' }] }); const run = (id, branch, title) => ghRun({ id, slug: 'acme/lantern', branch, title, actor: `hand-${id}`, sha: shaOf(id) });
  d.gh.runs['acme/lantern'] = [run(1, 'feature/open', 'Light'), run(3, 'feature/shut-ticket', 'zz-shut-title')]; const own = d.record({ id: 'gate-20261228-101500-1', repo: 'lantern', branch: 'main', sha: shaOf(3) }); await d.watch(); const SHUT_RUN = `${RUN}/gh-lantern-3-1`;
  const first = async (path) => { d.open(); return d.ask(path, { as: 'guest' }); }; for (let i = 0; i < 2; i++) { const r = await first(SHUT_RUN); assert.equal(r.status, 404, `the first call after a start: ${r.text.slice(0, 160)}`); assert.doesNotMatch(r.text, /zz-shut|shut-ticket|hand-3/); assert.equal((await d.ask(SHUT_RUN, { as: 'guest' })).status, 404, 'the second call'); }
  const twin = await first(`${RUN}/${own}`); assert.equal(twin.status, 200); assert.equal(twin.json.twin, null); assert.doesNotMatch(twin.text, /gh-lantern-3/); const l = await first(RUN); assert.deepEqual(l.json.runs.map((r) => r.id).sort(), [own, 'gh-lantern-1-1']); assert.equal((await first(HUB)).status, 200); assert.equal((await d.ask(SHUT_RUN)).status, 200, 'the owner has it'); d.open(); assert.equal((await d.ask(SHUT_RUN)).json.ticketKey, 'T-0009', 'for the owner too the ticket is there at once');
});
test('DCI-T84 s8 another way to write a name opens nothing to a guest', async (t) => {
  const pr = { number: 9, url: 'https://github.com/acme/zz-closed/pull/9' }; const sha = shaOf(500);
  const d = ciDesk(t, { projects: [{ name: 'quay wall', private: false }] }); const closed = d.record({ id: 'gate-20261228-101500-1', repo: 'Quay_Wall', sha }); const open = d.record({ id: 'gate-20261228-101500-2', repo: 'quay wall', sha }); await d.watch(); const l = await d.list('', { as: 'guest' });
  assert.deepEqual([l.runs.map((r) => r.id), l.facets.repos, l.counts.all], [[open], [{ value: 'quay wall', n: 1 }], 1]); assert.equal((await d.ask(`/api/ci/runs/${closed}`, { as: 'guest' })).status, 404); assert.equal((await d.json(`/api/ci/runs/${closed}`)).repo, 'quay wall', 'the owner reads the name of the project');
  // The open project alpha stands in a folder mill-pond; a closed project is called "Mill Pond".
  const e = ciDesk(t, { projects: [{ name: 'alpha', private: false }, { name: 'Mill Pond' }], prs: [{ repo: 'Mill Pond', branch: 'dev', sha, pr }] }); e.repos[0].dir = join(e.top, 'mill-pond'); e.gh.titles[sha] = 'zz-closed-title'; const id = e.record({ id: 'gate-20261228-101500-1', repo: 'mill-pond', sha }); await e.watch(); e.clock.now += 10_000;
  assert.equal((await e.json(`/api/ci/runs/${id}`)).title, 'zz-closed-title', 'the case is real'); const g = await e.list('', { as: 'guest' }), r = await e.json(`/api/ci/runs/${id}`, { as: 'guest' }); for (const x of [g.runs[0], r]) assert.deepEqual([x.id, x.repo, x.title, x.pr], [id, 'mill-pond', 'pnpm preflight', null]); assert.doesNotMatch(JSON.stringify([g, r]), /zz-closed|Mill Pond/);
});
