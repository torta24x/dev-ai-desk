// BRN-T74 [sev:high] Dev Desk T-0235: a click on one tick of the circle opens that run in the left window: commit, time, what was red; a fold opens the whole list.
// Owner words (2026-12-24, verbatim): "whatever iteration happened, we should show it in detail there. As of now, it is not clear."
// BRN-T74 s1 a click on a tick: the runs of that band, newest first, the clicked one open with its commit, times and reds; another tick changes the same window; a new attempt comes in by itself.
// BRN-T74 s2 a fold and a dense mark open the full list, "n runs, k failed"; their hover card says it in the same words. s3 reds that could not be read: "reds not read" and the link of the run, never an error text.
// BRN-T74 s4 Enter opens, Esc closes, the focus is back on the tick or the fold. s5 a local proof: parts, what was carried, what is missing, "run k of this commit", a start that is not known, silence, the source line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HUB, LEDGER_SHA, OLDER_SHA, tick } from './brn-runs.mjs';
import { H, MIN, NOW, pageWith, when, withRuns } from './brn-turned.mjs';

const SOURCE = 'From a3 and a4 logs, replay reports and green stamps on this server. A re-run of a commit can replace an older log.';
const RED = ['test shard 3/4', 'e2e shard 2/4']; const URL1 = `${HUB}/actions/runs/70000000001`;
// Three attempts: the first red 9 h ago after 40 minutes, the second stopped, the third green.
const ATTEMPTS = () => [{ n: 1, of: 3, result: 'failed', at: NOW - 9 * H }, { n: 2, of: 3, result: 'stopped', at: NOW - 6 * H, startedAt: NOW - 6 * H - 25 * MIN }, { n: 3, of: 3, result: 'passed', at: NOW - 3 * H, startedAt: NOW - 3 * H - 55 * MIN }];
const PROOFS = () => [{ kind: 'proof', k: 1, result: 'failed', at: NOW - 30 * H, startedAt: NOW - 31 * H }, { kind: 'proof', k: 2, result: 'partial', at: NOW - 20 * H, startedAt: null }];
// One branch and the answers of the desk about it. ci, proof: what tick() takes; in the row they are short, in the events answer full.
function desk({ ci = ATTEMPTS(), proof = PROOFS(), shape = 'red', cut = 12, others = [], reds = RED, run = null } = {}) {
  const short = (list) => list.slice(-cut).map((x) => { const { parts, missing, reds: r, url, ...rest } = x; return tick(rest); }); const left = (list) => list.slice(0, -cut);
  const row = withRuns(shape, { ci: short(ci), proof: short(proof), more: { ci: left(ci).length, proof: left(proof).length }, moreBad: { ci: left(ci).filter((x) => x.result === 'failed').length, proof: left(proof).filter((x) => x.result === 'failed').length } });
  const answer = { events: [], runs: { proof: proof.map((x) => tick({ ...x, full: true })), ci: ci.map((x) => tick({ ...x, full: true })) } };
  const find = (key) => [...answer.runs.ci, ...answer.runs.proof].find((x) => x.key === key);
  return { row, answer, open: () => pageWith([row, ...others], { events: (id) => (id === row.id ? answer : { events: [] }), run: run ?? ((id, key) => { const r = id === row.id && find(key); if (!r) throw Object.assign(new Error('unknown'), { code: 'not_found' }); return { run: { ...r, reds: r.result === 'failed' ? reds : r.reds } }; }) }) };
}
const onDial = (g, id, what, value) => { const n = g.root.querySelectorAll('[data-spoke]').find((x) => x.dataset.spoke === id)?.querySelectorAll(`[data-${what}]`).find((x) => x.dataset[what] === value); assert.ok(n, `${what} ${value} on the circle`); return n; };
const key = (n) => `ci:70000000001:${n}`; const listed = (g) => [...new Set((g.panel()?.querySelectorAll('[data-run]') ?? []).map((x) => x.dataset.run))];
const click = async (g, n, more = {}) => { const e = { button: 0, detail: 1, ...more }; await g.document.fire(n, 'pointerdown', e); await g.document.fire(n, 'pointerup', e); await g.document.fire(n, 'click', e); await g.wait(40); assert.ok(g.panel(), 'the window'); };
const leaves = (n) => (n.children?.length ? [...n.children].flatMap(leaves) : [n.textContent]); const words = (g) => leaves(g.panel()).join(' ').replace(/\s+/g, ' ');
const titles = (g) => { const out = []; const walk = (n) => { out.push(n.title, n.getAttribute?.('title')); for (const c of n.children ?? []) walk(c); }; walk(g.panel()); return out.filter(Boolean); };
const hrefs = (g) => g.panel().querySelectorAll('a').map((a) => a.getAttribute('href')); const asked = (g) => g.calls.filter((c) => c.startsWith('/api/branches/run')).map((c) => new URL(c, 'http://desk.test').searchParams.get('key'));

test('BRN-T74 s1 a click on the red first attempt: its commit, times, length, number and its two red jobs', async () => {
  const d = desk(); const g = await d.open(); await click(g, onDial(g, d.row.id, 'run', key(1))); const t = words(g);
  assert.deepEqual(listed(g), [key(3), key(2), key(1)], 'every run of the band, the newest first, and no local proof'); assert.match(t, /attempt 1 of 3/i); assert.ok(t.includes('9c41d07e'), 'the commit'); assert.ok(titles(g).some((x) => x.includes(LEDGER_SHA)), 'the whole commit in a title');
  assert.ok(t.includes(when(NOW - 9 * H - 40 * MIN)), `started ${when(NOW - 9 * H - 40 * MIN)}`); assert.match(t, /\b40 ?m(in)?\b/, 'how long it took'); for (const r of RED) assert.ok(t.includes(r), r); assert.doesNotMatch(t, /reds not read/i); assert.deepEqual([...new Set(asked(g))], [key(1)], 'only this run is asked'); assert.ok(g.calls.some((c) => c.startsWith('/api/branches/run') && new URL(c, 'http://desk.test').searchParams.get('id') === d.row.id), 'of this branch');
});
test('BRN-T74 s1 the block of runs stands before the picture and the progress; a branch opened by its name has none', async () => {
  const d = desk(); const g = await d.open(); await click(g, onDial(g, d.row.id, 'run', key(1))); const order = []; const walk = (n) => { if ('run' in (n.dataset ?? {})) order.push('run'); if (n.classList?.contains('bdshot')) order.push('shot'); if (g.text(n) === 'Latest progress') order.push('progress'); for (const c of n.children ?? []) walk(c); }; walk(g.panel()); assert.deepEqual([...new Set(order)], ['run', 'shot', 'progress']);
  const plain = await d.open(); await plain.press(`b:${d.row.id}`); await plain.wait(40); assert.ok(plain.panel()); assert.deepEqual(listed(plain), []);
});
test('BRN-T74 s1 a press on a part inside the tick is a press on the tick', async () => {
  const d = desk(); const g = await d.open(); const n = onDial(g, d.row.id, 'run', key(1)); await click(g, n.children[0] ?? n); assert.match(words(g), /attempt 1 of 3/i); assert.ok(words(g).includes(RED[0]));
});
test('BRN-T74 s1 another tick opens in the same window: a stopped one, then a local proof of the other band', async () => {
  const d = desk(); const g = await d.open(); await click(g, onDial(g, d.row.id, 'run', key(1))); const box = g.panel(); await click(g, onDial(g, d.row.id, 'run', key(2))); assert.ok(g.panel() === box, 'the window stays'); const t = words(g); assert.match(t, /attempt 2 of 3/i); assert.ok(t.includes(when(NOW - 6 * H - 25 * MIN)), 'its own start'); assert.ok(!t.includes(RED[0]), 'the reds of the first one are gone');
  await click(g, onDial(g, d.row.id, 'run', 'proof:9c41d07e:1')); assert.ok(g.panel() === box); assert.deepEqual(listed(g), ['proof:9c41d07e:2', 'proof:9c41d07e:1']); assert.match(words(g), /run 1 of this commit/i);
});
test('BRN-T74 s1 a green run says passed and speaks of no reds', async () => { const d = desk(); const g = await d.open(); await click(g, onDial(g, d.row.id, 'run', key(3))); assert.match(words(g), /attempt 3 of 3/i); assert.match(words(g), /\bpassed\b/i); assert.match(words(g), /\b55 ?m(in)?\b/); assert.doesNotMatch(words(g), /reds not read/i); });
test('BRN-T74 s1 a new attempt while the window is open: it joins the list, the open run stays open', async () => {
  const d = desk(); const g = await d.open(); await click(g, onDial(g, d.row.id, 'run', key(1))); const box = g.panel(); const four = { n: 4, of: 4, result: 'running', at: NOW - 5 * MIN, startedAt: NOW - 5 * MIN };
  d.answer.runs.ci.push(tick({ ...four, full: true })); g.view = structuredClone(g.view); g.view.now += MIN; for (const r of g.view.repos.flatMap((p) => p.rows)) if (r.id === d.row.id) r.runs.ci.push(tick(four)); await g.tick(); await g.wait(40);
  assert.ok(g.panel() === box); assert.deepEqual(listed(g), [key(4), key(3), key(2), key(1)]); assert.ok(words(g).includes(RED[0]), 'the run in hand is still open');
  assert.equal(g.calls.filter((c) => c.startsWith('/api/branches/events')).length, 2, 'the desk is asked once more');
});
test('BRN-T74 s1 a run of an older commit shows its own commit', async () => { const d = desk({ ci: [{ id: 69_000_000_001, sha8: OLDER_SHA.slice(0, 8), head: false, result: 'passed', at: NOW - 20 * H }, ...ATTEMPTS()] }); const g = await d.open(); await click(g, onDial(g, d.row.id, 'run', 'ci:69000000001:1')); assert.ok(words(g).includes(OLDER_SHA.slice(0, 8))); assert.equal(listed(g).at(-1), 'ci:69000000001:1'); });

// ---- s2: 14 runs of one commit, five of them red; the row carries twelve ----
const MANY = () => Array.from({ length: 14 }, (_, i) => ({ id: 70_000_000_100 + i, n: 1, of: 1, result: [0, 1, 4, 6, 12].includes(i) ? 'failed' : 'passed', at: NOW - (30 - 2 * i) * H })); const COUNT = /(\d+) runs, (\d+) failed/;
const hover = async (g, n) => { await g.document.fire(n, 'pointerover', { clientX: 11, clientY: 12 }); await g.wait(); const c = g.card(); assert.ok(c, 'the card'); return g.text(c); };
const says = (n) => n.querySelector('title')?.textContent ?? n.getAttribute('aria-label') ?? '';
async function theList(g, d, n) {
  const own = COUNT.exec(says(n)); assert.ok(own, `the mark says it: "${says(n)}"`); assert.match(says(n), /\d+ runs, \d+ failed\. Open the list\./); const card = await hover(g, n); assert.ok(card.includes(own[0]), `the card says "${own[0]}": ${card}`);
  await click(g, n); assert.ok(words(g).includes('14 runs, 5 failed'), words(g).slice(0, 400)); assert.deepEqual(listed(g), MANY().map((x) => `ci:${x.id}:1`).reverse(), 'all fourteen, also the two that the row left out'); assert.deepEqual(asked(g), [], 'no run is asked before one is chosen'); return own;
}
test('BRN-T74 s2 the fold at the outer end of the band', async () => { const d = desk({ ci: MANY() }); const g = await d.open(); const n = onDial(g, d.row.id, 'fold', 'ci'); assert.ok(g.root.querySelectorAll('[data-spoke]').find((x) => x.dataset.spoke === d.row.id).querySelectorAll('[data-run]').some((x) => x.dataset.run.startsWith('ci:')), 'beside the newest ones'); await theList(g, d, n); });
test('BRN-T74 s2 the one mark of a crowded circle: all of the fourteen, five failed', async () => {
  const others = Array.from({ length: 149 }, () => withRuns('local', null)); const d = desk({ ci: MANY(), others }); const g = await d.open(); const own = await theList(g, d, onDial(g, d.row.id, 'fold', 'ci')); assert.deepEqual([own[1], own[2]], ['14', '5']);
});
test('BRN-T74 s2 a run chosen in the list opens there with its reds', async () => {
  const d = desk({ ci: MANY() }); const g = await d.open(); await click(g, onDial(g, d.row.id, 'fold', 'ci')); const k = 'ci:70000000101:1'; const item = g.panel().querySelectorAll('[data-run]').find((x) => x.dataset.run === k); assert.ok(!words(g).includes(RED[0]));
  await g.document.fire(item.querySelector('button') ?? (item.closest('button') ?? item), 'click', { detail: 1 }); await g.wait(40); assert.deepEqual(asked(g), [k]); assert.ok(words(g).includes(RED[0])); assert.equal(listed(g).length, 14, 'the list stays');
});

// ---- s3 ----
test('BRN-T74 s3 the desk could not read the reds: the words and the link of the run', async () => { const d = desk({ reds: null }); const g = await d.open(); await click(g, onDial(g, d.row.id, 'run', key(1))); assert.match(words(g), /reds not read/i); assert.ok(hrefs(g).includes(URL1), 'the link'); });
test('BRN-T74 s3 the question itself fails: the same words, no error text, the rest of the run stands', async () => {
  const d = desk({ run: () => { throw new Error('made-up failure 502'); } }); const g = await d.open(); await click(g, onDial(g, d.row.id, 'run', key(1))); assert.match(words(g), /reds not read/i); assert.ok(hrefs(g).includes(URL1)); assert.doesNotMatch(words(g), /502|made-up failure/); assert.match(words(g), /attempt 1 of 3/i);
});
test('BRN-T74 s3 an address that is no https page of GitHub is no link', async () => {
  for (const url of ['javascript:alert(1)', 'http://github.com/example-org/harbour', 'https://github.com.example.com/x']) { const d = desk({ reds: null, ci: ATTEMPTS().map((x) => ({ ...x, url })) }); const g = await d.open(); await click(g, onDial(g, d.row.id, 'run', key(1))); assert.match(words(g), /reds not read/i, 'the window has the run'); assert.ok(!hrefs(g).includes(url), url); }
});

// ---- s4 ----
const press = async (g, n, k) => { await g.document.fire(n, 'keydown', { key: k }); await g.wait(40); };
for (const [name, what, value, many] of [['a tick', 'run', key(1), false], ['a fold', 'fold', 'ci', true]]) {
  test(`BRN-T74 s4 ${name}: it can have the focus, Enter opens, Esc closes, the focus is back on it`, async () => {
    const d = desk(many ? { ci: MANY() } : {}); const g = await d.open(); const n = onDial(g, d.row.id, what, value); assert.notEqual(n.getAttribute('tabindex'), null, 'it can have the focus'); n.focus(); await press(g, n, 'Enter'); assert.ok(g.panel(), 'Enter opens'); assert.equal(listed(g).length, many ? 14 : 3); assert.ok(g.panel().contains(g.document.activeElement), 'the focus goes into the window');
    await press(g, g.document.activeElement, 'Escape'); await g.gone(); assert.equal(g.panel(), null); assert.ok(g.document.activeElement === onDial(g, d.row.id, what, value), 'back on the mark that is on the page');
  });
  test(`BRN-T74 s4 ${name}: opened by the mouse, Esc gives the focus to it too`, async () => { const d = desk(many ? { ci: MANY() } : {}); const g = await d.open(); await click(g, onDial(g, d.row.id, what, value)); await press(g, g.document.activeElement, 'Escape'); await g.gone(); assert.equal(g.panel(), null); assert.ok(g.document.activeElement === onDial(g, d.row.id, what, value)); });
}

// ---- s5 ----
const P = 'proof:9c41d07e:2'; const part = (id, result, more = {}) => ({ id, result, note: '', from: null, ...more }); const proofDesk = (last) => { const [one, two] = PROOFS(); return desk({ proof: [one, { ...two, ...last }] }); };
test('BRN-T74 s5 a second proof of a commit: own parts, carried parts with their run, what is missing, a start that is not known, the source line', async () => {
  const d = proofDesk({ parts: [part('Unit tests', 'passed'), part('Gates', 'passed', { from: 1 }), part('e2e shard 1/4', 'passed', { from: 1 })], missing: ['e2e shard 2/4', 'e2e shard 3/4'] }); const g = await d.open(); await click(g, onDial(g, d.row.id, 'run', P)); const t = words(g);
  assert.match(t, /run 2 of this commit/i); assert.doesNotMatch(t, /attempt \d+ of/i); assert.match(t, /\bpartial\b/i); assert.match(t, /start not known/i); assert.ok(t.includes(SOURCE), 'where it comes from'); for (const x of ['Unit tests', 'Gates', 'e2e shard 1/4', 'e2e shard 2/4', 'e2e shard 3/4']) assert.ok(t.includes(x), x); assert.equal(t.match(/from run 1/gi)?.length >= 1, true, 'carried'); assert.doesNotMatch(t, /from run (2|null|undefined)/i); assert.match(t, /missing/i); assert.doesNotMatch(t, /\bNaN\b|undefined|\bnull\b/);
});
test('BRN-T74 s5 a proof with only own parts carries nothing; a known start is a time', async () => {
  const [one] = PROOFS(); const d = desk({ proof: [{ ...one, parts: [part('Gates', 'failed'), part('Unit tests', 'passed')], missing: [], reds: ['gate:test-pair'] }], reds: ['gate:test-pair'] }); const g = await d.open(); await click(g, onDial(g, d.row.id, 'run', 'proof:9c41d07e:1')); const t = words(g); assert.match(t, /run 1 of this commit/i); assert.ok(t.includes(when(NOW - 31 * H))); assert.ok(t.includes('gate:test-pair')); assert.doesNotMatch(t, /from run|start not known/i);
});
test('BRN-T74 s5 an old proof whose reds are kept in the files is not "not read"', async () => { const [one] = PROOFS(); const d = desk({ proof: [{ ...one, reds: ['vitest'] }], run: () => { throw new Error('off'); } }); const g = await d.open(); await click(g, onDial(g, d.row.id, 'run', 'proof:9c41d07e:1')); assert.match(words(g), /\bvitest\b/); assert.doesNotMatch(words(g), /reds not read/i); });
test('BRN-T74 s5 a silent proof runs, with how long there was no news; under 15 minutes, and for GitHub, nothing of it', async () => {
  const at = (m) => ({ result: 'running', at: NOW - m * MIN, startedAt: null, parts: [part('Gates', 'running')] }); const loud = async (d, k) => { const g = await d.open(); await click(g, onDial(g, d.row.id, 'run', k)); return words(g); };
  assert.match(await loud(proofDesk(at(45)), P), /running, no news for 45 min/i); const quiet = await loud(proofDesk(at(9)), P); assert.match(quiet, /running/i); assert.doesNotMatch(quiet, /no news/i); assert.doesNotMatch(await loud(desk({ ci: [{ n: 1, of: 1, result: 'running', at: NOW - 45 * MIN, startedAt: NOW - 45 * MIN }] }), key(1)), /no news/i);
});
test('BRN-T74 s5 a stop by guess says so, a stop with proof does not', async () => {
  for (const [guessed, yes] of [[true, true], [false, false]]) { const d = proofDesk({ result: 'stopped', parts: [part('Gates', 'stopped', guessed ? { guessed } : {})] }); const g = await d.open(); await click(g, onDial(g, d.row.id, 'run', P)); assert.match(words(g), /stopped/i); assert.equal(/stopped \(no news for 3 h\)/i.test(words(g)), yes, String(guessed)); }
});
