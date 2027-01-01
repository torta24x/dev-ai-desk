// MYT-T13 [sev:high] Dev Desk T-0429: the My time page (public/my-time.js) on the fake DOM: rows, numbers, the editors, the bar, the beat, and nothing at all when it is off.
// Owner words (2027-01-01, verbatim): "in the dev desk I should be able to configure where I need to put how much amount of effort, on a daily basis, so 24 hours"
// The ids, texts and calls that the page and this test agree on. The made-up answer: test/fixtures/my-time/view.json.
// MYT-T13 s1 prime: the tab, the count and the bar come from route 2 only. s2 three rows and Other with used, limit, left, state and the top line. s3 not seen: mt-notseen, mt-machine.
// MYT-T13 s4 an open row: parts add up. s5 Other: "Put in a group". s6 limit edit: whole list with rev; forms of the limit; a refusal shows its message and the old value; Esc; 409.
// MYT-T13 s7 empty state. s8 the bar: on every tab, close, back only with another stage. s9 the beat: only when watching and input under 60 s. s10 off = zero calls, no listener, no timer.
// MYT-T13 s11 timer and add. s12 settings, delete once, the week. s13 names by textContent; source holds no innerHTML, no colour literal, no max-width rule.
// Mutants: the beat sent with no input; a hidden tab beating; the limit list without rev; the alert outside the row; parts shown from the sum of hm; innerHTML with a name.
process.env.TZ = 'UTC';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VIEW, all, attr, byId, clone, hmOf, mount, one, settle, txt } from './fixtures/my-time/page.mjs';

const A = 'g0000000a', B = 'g0000000b', C = 'g0000000c';
const groupsOf = (p) => p.posts('/api/my-time/groups'); const last = (a) => a.at(-1);
const setLimit = async (p, name, value, k = 'Enter') => { const input = one(p.row(name), 'mt-limit'); input.value = value; await p.key(input, k); return input; };
const BAR = (stage = 'p80', o = {}) => ({ group: A, name: 'Group A', stage, usedMs: 11520000, limitMin: 240, ...o });

test('MYT-T13 s1 prime: the tab shows and holds the total of today, the bar comes from route 2 only, nothing asks route 1', async () => {
  const p = await mount(); await p.page.prime(); await settle(); assert.equal(p.tab.hidden, false); assert.equal(txt(p.count), '6:10'); assert.deepEqual(p.calls.map((c) => `${c.method} ${c.path}`), ['GET /api/my-time/bar']);
  assert.ok(p.live(60000).length >= 1, 'route 2 again every 60 s'); assert.equal(p.bar.hidden, true, 'no stage, no bar');
});
test('MYT-T13 s2 show: three rows and Other with used, limit, left, state word; the top line says 8:00 of 24:00 planned', async () => {
  const p = await mount(); await p.page.prime(); await p.page.show(); await settle(); assert.ok(p.gets('/api/my-time').length >= 1); assert.equal(p.rows().length, 4, 'three groups and Other');
  const cells = (name) => { const r = p.row(name); return ['mt-name', 'mt-used', 'mt-left', 'mt-state'].map((id) => txt(one(r, id)).trim()); };
  assert.deepEqual(cells('Group A'), ['Group A', '1:40', '2:19', 'On track']); assert.deepEqual(cells('Group B'), ['Group B', '1:40', '0:20', 'Near limit']); assert.deepEqual(cells('Group C'), ['Group C', '2:10', '0:00', 'Over']);
  assert.deepEqual(p.rows().map((r) => attr(r, 'data-group')), [A, B, C, 'other']); assert.deepEqual(['Group A', 'Group B', 'Group C'].map((n) => one(p.row(n), 'mt-limit').value), ['4:00', '2:00', '2:00']);
  assert.equal(txt(one(p.root, 'mt-total')).trim(), '6:10'); assert.equal(txt(one(p.root, 'mt-planned')).trim(), '8:00 of 24:00 planned'); assert.ok(/30 Dec/.test(txt(one(p.root, 'mt-day'))), txt(one(p.root, 'mt-day')));
  assert.equal(attr(one(p.row('Group C'), 'mt-state'), 'data-state'), 'over'); assert.equal(attr(one(p.row('Group A'), 'mt-state'), 'data-state'), 'ok'); const fill = one(p.row('Group C'), 'mt-fill'); assert.ok(/^100(\.0+)?%$/.test(fill.style.width ?? fill.style.getPropertyValue('width')), 'at most 100 %');
  for (const id of ['mt-week-btn', 'mt-new-group', 'mt-settings-btn', 'mt-since']) assert.ok(one(p.root, id), id);
  assert.equal(txt(one(p.row('Group C'), 'mt-start')).trim(), 'Stop 0:30', 'the timer of C runs since 11:30'); assert.equal(txt(one(p.row('Group A'), 'mt-start')).trim(), 'Start');
});
test('MYT-T13 s3 what is not seen is said: a count, its title, and a line for each machine that is silent, late or refused', async () => {
  const p = await mount(); await p.page.prime(); await p.page.show(); const n = one(p.root, 'mt-notseen'); assert.equal(txt(n).trim(), '3 not counted'); const title = n.title || n.getAttribute('title') || ''; for (const w of ['relay 2', 'unclear 1', 'question pages, calls, other machines: by hand']) assert.ok(title.includes(w), `${w} in: ${title}`);
  assert.deepEqual(byId(p.root, 'mt-machine').map(txt), ['m2: no data yet']);
  const v = clone(VIEW); v.notSeen.relayLog = false; v.notSeen.skipped = 1; v.notSeen.behindBytes = 3 * 1048576; v.notSeen.machines = [{ name: 'm2', at: VIEW.now - 3600000, stale: true }, { name: 'm3', at: VIEW.now, stale: false, fault: 'keys' }, { name: 'm4', at: VIEW.now, stale: false }];
  const q = await mount({ view: v }); await q.page.prime(); await q.page.show(); assert.equal(txt(one(q.root, 'mt-notseen')).trim(), '4 not counted'); assert.ok((one(q.root, 'mt-notseen').title ?? '').includes('tmux sessions: not counted'));
  assert.deepEqual(byId(q.root, 'mt-machine').map(txt), ['m2: no data since 11:00', 'm3: file not taken'], 'a fresh machine has no line');
  const z = clone(VIEW); z.notSeen = { ...z.notSeen, relay: 0, unclear: 0, skipped: 0, machines: [] }; const w = await mount({ view: z }); await w.page.prime(); await w.page.show(); assert.equal(txt(one(w.root, 'mt-notseen')).trim(), '0 not counted', 'always there'); assert.equal(byId(w.root, 'mt-machine').length, 0);
});
test('MYT-T13 s4 an open row lists its parts; they add up to the row as the desk sent them; a second press closes it', async () => {
  const p = await mount(); await p.page.prime(); await p.page.show(); const r = p.row('Group A'); const open = one(r, 'mt-open'); assert.equal(attr(open, 'aria-expanded'), 'false'); assert.equal(byId(r, 'mt-part').length, 0); await p.press(open);
  assert.equal(attr(one(p.row('Group A'), 'mt-open'), 'aria-expanded'), 'true'); const parts = byId(p.row('Group A'), 'mt-part'); assert.equal(parts.length, 2); assert.deepEqual(parts.map((x) => attr(x, 'data-kind')), ['repo', 'ticket']);
  const mins = parts.map((x) => hmOf(txt(x))); assert.equal(mins.reduce((a, b) => a + b, 0), hmOf(txt(one(p.row('Group A'), 'mt-used'))), 'parts add up to the row'); assert.ok(txt(parts[0]).includes('alpha') && txt(parts[0]).includes('12 messages') && /09:00 to 09:50/.test(txt(parts[0])), txt(parts[0])); assert.ok(txt(parts[1]).includes('T-0001') && txt(parts[1]).includes('3 messages'));
  assert.ok(one(p.row('Group A'), 'mt-members')); assert.deepEqual(byId(p.row('Group A'), 'mt-member').map((m) => [txt(m).includes('alpha'), attr(m, 'data-kind')]), [[true, 'repo']]); for (const id of ['mt-member-kind', 'mt-member-name', 'mt-rename', 'mt-delete-group']) assert.ok(one(p.row('Group A'), id), id);
  await p.press(one(p.row('Group A'), 'mt-open')); assert.equal(byId(p.row('Group A'), 'mt-part').length, 0); await p.press(one(p.row('Group C'), 'mt-open')); assert.ok(byId(p.row('Group C'), 'mt-part').some((x) => attr(x, 'data-kind') === 'timer'));
});
test('MYT-T13 s5 Other lists its repos, each with "Put in a group"; the pick posts the whole list with the repo as a member', async () => {
  const p = await mount(); await p.page.prime(); await p.page.show(); await p.press(one(p.row('Other'), 'mt-open')); const put = one(p.row('Other'), 'mt-put'); assert.ok(put, 'the select'); const opts = all(put, (n) => n.tagName === 'OPTION').map(txt);
  for (const g of ['Group A', 'Group B', 'Group C']) assert.ok(opts.some((o) => o.includes(g)), g); put.value = B; await p.key(put, 'Enter'); await p.document.fire(put, 'change'); await settle();
  const g = groupsOf(p); assert.equal(g.length, 1); const b = g[0].body; assert.equal(b.rev, 3); assert.equal(b.groups.length, 3); assert.deepEqual(b.groups.find((x) => x.id === B).members, [{ kind: 'repo', name: 'beta' }, { kind: 'repo', name: 'gamma' }]); assert.deepEqual(b.groups.find((x) => x.id === A).members, [{ kind: 'repo', name: 'alpha' }]);
});
test('MYT-T13 s6 a limit edit posts the whole list with rev; the forms 4, 4:00, 4h, 90m and empty; a wrong word sends nothing', async () => {
  const p = await mount(); await p.page.prime(); await p.page.show(); await setLimit(p, 'Group A', '5'); let g = groupsOf(p); assert.equal(g.length, 1); assert.equal(g[0].body.rev, 3); assert.deepEqual(g[0].body.groups.map((x) => [x.id, x.name, x.limitMin]), [[A, 'Group A', 300], [B, 'Group B', 120], [C, 'Group C', 120]]); assert.deepEqual(g[0].body.groups[0].members, [{ kind: 'repo', name: 'alpha' }]); for (const x of g[0].body.groups) assert.deepEqual(Object.keys(x).sort(), ['id', 'limitMin', 'members', 'name'], 'the desk refuses any other key of a group');
  for (const [text, want] of [['4', 240], ['4:00', 240], ['4h', 240], ['90m', 90], ['1:30', 90], ['', 0]]) { const q = await mount(); await q.page.prime(); await q.page.show(); await setLimit(q, 'Group B', text); assert.equal(last(groupsOf(q))?.body.groups.find((x) => x.id === B).limitMin, want, JSON.stringify(text)); }
  for (const bad of ['abc', '-1', '25h x', '1:75', '4,5']) { const q = await mount(); await q.page.prime(); await q.page.show(); await setLimit(q, 'Group B', bad); assert.equal(groupsOf(q).length, 0, `${bad}: no call`); assert.equal(txt(one(q.row('Group B'), 'mt-alert')).trim(), 'write hours, e.g. 4 or 1:30'); }
  const e = await mount(); await e.page.prime(); await e.page.show(); const input = one(e.row('Group A'), 'mt-limit'); input.value = '9'; await e.key(input, 'Escape'); assert.equal(input.value, '4:00', 'Esc puts the old value back'); assert.equal(groupsOf(e).length, 0);
});
test('MYT-T13 s6b a refusal shows the desk\'s sentence in the row that changed, and the old value comes back; a stale rev reads again once', async () => {
  const p = await mount({ post: (m, path) => { if (path === '/api/my-time/groups') throw Object.assign(new Error('the limits add up to 25:00; a day has 24 h'), { status: 400, code: 'over_24h' }); } }); await p.page.prime(); await p.page.show();
  await setLimit(p, 'Group A', '20'); assert.equal(txt(one(p.row('Group A'), 'mt-alert')).trim(), 'the limits add up to 25:00; a day has 24 h'); assert.equal(attr(one(p.row('Group A'), 'mt-alert'), 'role'), 'alert'); assert.equal(one(p.row('Group A'), 'mt-limit').value, '4:00', 'old value back'); assert.equal(byId(p.row('Group B'), 'mt-alert').length, 0, 'not in another row');
  const q = await mount({ post: (m, path) => { if (path === '/api/my-time/groups') throw Object.assign(new Error('stale'), { status: 409, code: 'stale_rev' }); } }); await q.page.prime(); await q.page.show(); const before = q.gets('/api/my-time').length; await setLimit(q, 'Group A', '3');
  assert.equal(q.gets('/api/my-time').length, before + 1, 'read again, once'); assert.equal(txt(one(q.row('Group A'), 'mt-alert')).trim(), 'changed elsewhere, read again'); assert.equal(groupsOf(q).length, 1, 'not sent again on its own');
});
test('MYT-T13 s7 no group: "No groups yet" and the button; Other still shows the time', async () => {
  const v = clone(VIEW); v.groups = []; v.planned = { min: 0, ofMin: 1440 }; v.other.usedMs = v.totalMs = 2400000; const p = await mount({ view: v }); await p.page.prime(); await p.page.show(); assert.equal(txt(one(p.root, 'mt-empty')).trim(), 'No groups yet'); assert.ok(one(p.root, 'mt-new-group'));
  assert.deepEqual(p.rows().map((r) => attr(r, 'data-group')), ['other']); assert.equal(txt(one(p.root, 'mt-planned')).trim(), '0:00 of 24:00 planned'); const w = await mount(); await w.page.prime(); await w.page.show(); assert.equal(byId(w.root, 'mt-empty').length, 0);
  await p.press(one(p.root, 'mt-new-group')); const g = all(p.root, (n) => n.tagName === 'INPUT' && /name/i.test(`${idOf(n)} ${attr(n, 'placeholder')} ${attr(n, 'aria-label')}`)); assert.ok(g.length >= 1 || byId(p.root, 'mt-row').length >= 1, 'the button opens a way to name a group');
});
const idOf = (n) => n.getAttribute?.('data-testid') ?? n.dataset?.testid ?? null;
test('MYT-T13 s8 the bar shows on every tab (prime only), closes with one click and comes back only with another stage', async () => {
  const p = await mount({ bar: { bars: [BAR('p80')], usedMs: VIEW.totalMs } }); await p.page.prime(); await settle(); assert.equal(p.bar.hidden, false, 'no show() was called: the bar is on every tab'); const items = byId(p.bar, 'mt-bar-item'); assert.equal(items.length, 1);
  assert.ok(/Group A.*3:12 of 4:00.*Near limit/.test(txt(items[0]).replace(/\s+/g, ' ')), txt(items[0]));
  await p.press(one(items[0], 'mt-bar-close')); const posts = p.posts('/api/my-time/dismiss'); assert.equal(posts.length, 1); assert.deepEqual(posts[0].body, { group: A, stage: 'p80' }); assert.equal(byId(p.bar, 'mt-bar-item').length, 0, 'gone at once'); assert.equal(p.bar.hidden, true);
  await p.run(60000); assert.equal(byId(p.bar, 'mt-bar-item').length, 0, 'the same stage does not come back, whatever the next answer says');
  p.state.bar = { bars: [BAR('p100', { usedMs: 14400000 })], usedMs: VIEW.totalMs }; await p.run(60000); const n = byId(p.bar, 'mt-bar-item'); assert.equal(n.length, 1, 'another stage'); assert.ok(/Over/.test(txt(n[0])) && /4:00 of 4:00/.test(txt(n[0])), txt(n[0])); assert.equal(p.bar.hidden, false);
  p.state.bar = { bars: [BAR('o30', { usedMs: 16200000 })], usedMs: VIEW.totalMs }; await p.run(60000); assert.ok(/Over/.test(txt(byId(p.bar, 'mt-bar-item')[0])));
});
test('MYT-T13 s8b the tab count follows route 2 every 60 s', async () => {
  const p = await mount(); await p.page.prime(); p.state.bar = { bars: [], usedMs: 9 * 3600000 + 5 * 60000 }; await p.run(60000); assert.equal(txt(p.count), '9:05');
});
test('MYT-T13 s9 the beat: only when the tab is in front and focused and the last input is under 60 s old; one beat per 30 s', async () => {
  const where = () => ({ view: 'branches', ticket: 'T-0001' }); const p = await mount({ where }); await p.page.prime();
  for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel']) { const l = p.listeners.find((x) => x.type === type); assert.ok(l, type); assert.equal(l.opt?.passive, true, `${type} is passive`); }
  assert.ok(p.live(30000).length >= 1, 'a 30 s clock'); await p.run(30000); assert.equal(p.posts('/api/my-time/beat').length, 0, 'no input yet: no beat');
  p.win.fire('pointermove'); p.clock.t += 10000; await p.run(30000); assert.deepEqual(p.posts('/api/my-time/beat').map((c) => c.body), [{ view: 'branches', ticket: 'T-0001' }]);
  p.clock.t += 61000; await p.run(30000); assert.equal(p.posts('/api/my-time/beat').length, 1, 'input 61 s old: nothing');
  p.win.fire('keydown'); p.clock.t += 5000; await p.run(30000); assert.equal(p.posts('/api/my-time/beat').length, 2);
  const h = await mount({ watching: () => false }); await h.page.prime(); h.win.fire('pointermove'); await h.run(30000); assert.equal(h.posts('/api/my-time/beat').length, 0, 'a hidden or unfocused window sends nothing');
  const f = await mount({ post: (m, path) => { if (path.endsWith('/beat')) throw Object.assign(new Error('x'), { status: 429 }); } }); await f.page.prime(); f.win.fire('wheel'); await f.run(30000); assert.equal(f.root.querySelectorAll('[role="alert"]').length, 0, 'a failed beat is silent');
});
test('MYT-T13 s10 there() false: no call, no listener, no timer, the tab and the bar stay hidden', async () => {
  for (const there of [async () => false, async () => { throw new Error('board'); }]) { const p = await mount({ there }); await p.page.prime(); await p.page.show(); p.page.hide(); await settle(); assert.deepEqual(p.calls, []); assert.equal(p.listeners.length, 0); assert.equal(p.live().length, 0); assert.equal(p.tab.hidden, true); assert.equal(p.bar.hidden, true); assert.equal(txt(p.count), ''); }
  const on = await mount(); await on.page.prime(); assert.ok(on.listeners.length >= 4, 'the same page with there() true does listen');
});
test('MYT-T13 s11 Start and Stop post the timer; add minutes post add; both with the group', async () => {
  const p = await mount(); await p.page.prime(); await p.page.show(); await press_(p, 'Group A', 'mt-start'); assert.deepEqual(last(p.posts('/api/my-time/timer')).body, { do: 'start', group: A }); await press_(p, 'Group C', 'mt-start'); assert.deepEqual(last(p.posts('/api/my-time/timer')).body, { do: 'stop' });
  await press_(p, 'Group B', 'mt-add'); const box = one(p.row('Group B'), 'mt-add-min'); assert.ok(box, 'a small number box'); box.value = '15'; await p.key(box, 'Enter'); assert.deepEqual(last(p.posts('/api/my-time/timer')).body, { do: 'add', group: B, min: 15 });
  await press_(p, 'Group B', 'mt-add'); const again = one(p.row('Group B'), 'mt-add-min'); again.value = '-10'; await p.key(again, 'Enter'); assert.deepEqual(last(p.posts('/api/my-time/timer')).body, { do: 'add', group: B, min: -10 });
});
const press_ = async (p, name, id) => p.press(one(p.row(name), id));
test('MYT-T13 s12 settings by key, Delete my time data asks once, and the week shows 7 days that open a day', async () => {
  const p = await mount(); await p.page.prime(); await p.page.show(); await p.press(one(p.root, 'mt-settings-btn')); const keys = all(one(p.root, 'mt-settings'), (n) => attr(n, 'data-key')).map((n) => attr(n, 'data-key')); for (const k of ['gapMin', 'leadMin', 'eachMin', 'dayStart', 'zone', 'stagePcts', 'overEveryMin', 'pageRule', 'timerMaxMin', 'relayStarts']) assert.ok(keys.includes(k), k);
  const gap = all(one(p.root, 'mt-settings'), (n) => attr(n, 'data-key') === 'gapMin')[0]; gap.value = '15'; await p.key(gap, 'Enter'); const g = last(groupsOf(p)); assert.equal(g.body.settings.gapMin, 15); assert.equal(g.body.rev, 3); assert.equal(g.body.groups.length, 3);
  await p.press(one(p.root, 'mt-delete')); assert.equal(p.win.asked, 1); assert.deepEqual(p.posts('/api/my-time/delete').map((c) => c.body), [{ sure: 'delete' }]);
  const n = await mount({ confirm: () => false }); await n.page.prime(); await n.page.show(); await n.press(one(n.root, 'mt-settings-btn')); await n.press(one(n.root, 'mt-delete')); assert.equal(n.win.asked, 1); assert.equal(n.posts('/api/my-time/delete').length, 0, 'a no is no call');
  await p.press(one(p.root, 'mt-week-btn')); const days = byId(p.root, 'mt-week-day'); assert.equal(days.length, 7); assert.equal(txt(days[2]).trim(), 'Sat 2:10/8:00'); await p.press(days[2]); assert.ok(p.calls.some((c) => c.method === 'GET' && c.path.includes('/api/my-time') && c.path.includes('day=2026-12-26')), 'a click shows that day');
});
test('MYT-T13 s13 names go in as text: no element is made from a name; the source has no innerHTML, no colour literal, no max-width rule, every class starts with mt-', async () => {
  const v = clone(VIEW); v.groups[0].name = '<b>x</b> & <img src=x>'; v.other.parts[0].name = '<i>repo</i>'; const p = await mount({ view: v }); await p.page.prime(); await p.page.show(); assert.equal(txt(one(p.row('<b>'), 'mt-name')).trim(), '<b>x</b> & <img src=x>'); assert.equal(all(p.root, (n) => ['B', 'IMG', 'I'].includes(n.tagName)).length, 0);
  const js = readFileSync(new URL('../public/my-time.js', import.meta.url), 'utf8'); assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(js)); const css = readFileSync(new URL('../public/my-time.css', import.meta.url), 'utf8');
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(css) && !/\brgba?\(|\bhsla?\(/.test(css), 'tokens only'); assert.ok(!/@media[^{]*max-width/.test(css)); const classes = [...css.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1]).filter((c) => !/^\d/.test(c)); assert.ok(classes.length > 0 && classes.every((c) => c.startsWith('mt-')), classes.filter((c) => !c.startsWith('mt-')).join());
});
