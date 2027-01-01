// MYT-T25 [sev:high] Dev Desk T-0429 round 2: the My time page says where each part came from and when a machine has no focus data (public/my-time.js), on the fake DOM.
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents."
// MYT-T25 s1 the marks mt-src (hand, mac, page, msg) on each part, the kind words, "stretch(es)" and "slot(s)", an ourpage name opens its ticket. s2 mt-focus: each why with its text and tooltip.
// MYT-T25 s3 mt-focus-name once per name, by textContent. s4 the tooltip of "not counted". s5 no focus key = the page of round 1. s6 a past day is read only and still shows the marks and the notes.
// Mutants: a mark for the wrong kind; "1 stretches"; no mark on a past day; the note for why null; a name as HTML; "(no rule)" named as a missing group; the key absent still writes a note.
process.env.TZ = 'UTC';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VIEW, all, attr, byId, clone, mount, one, txt } from './fixtures/my-time/page.mjs';

const hhmm = (ms) => new Date(ms).toISOString().slice(11, 16), NOW = VIEW.now, title = (n) => n.title || n.getAttribute?.('title') || '';
const part = (kind, name, o = {}) => ({ kind, name, ms: 600000, n: 3, first: NOW - 3 * 3600000, last: NOW - 2 * 3600000, ...o });
const seen = (n) => { for (let x = n; x; x = x.parentNode) if (x.hidden) return false; return true; };
const withFocus = (focus, o = {}) => { const v = clone(VIEW); v.groups[0].parts.push(part('focus', 'Group A', { ms: 5520000, n: 6, first: NOW - 6 * 3600000 + 72 * 60000, last: NOW - 1 * 3600000 }), part('ourpage', 'T-0002', { n: 1 }), part('ourpage', 'T-0003', { n: 3 })); v.groups[2].parts.push(part('page', 'board', { n: 2 }));
  v.other.parts.push(part('focus', 'Side work', { n: 1 }), part('focus', '(no rule)', { n: 4 })); if (focus) v.notSeen.focus = focus; Object.assign(v, o); return v; };
const open = async (p, ...names) => { for (const n of names) await p.press(one(p.row(n), 'mt-open')); };

test('MYT-T25 s1 every part line starts with its mark; focus says Focus and stretches; ourpage says Our page and slots; the name of an ourpage opens its ticket', async () => {
  const p = await mount({ view: withFocus(null) }); await p.page.prime(); await p.page.show(); await open(p, 'Group A', 'Group C', 'Other');
  const want = { repo: 'msg', ticket: 'msg', session: 'msg', timer: 'hand', added: 'hand', focus: 'focus', page: 'page', ourpage: 'page' }, parts = byId(p.root, 'mt-part'); assert.ok(parts.length >= 9, String(parts.length));
  for (const x of parts) { const kind = attr(x, 'data-kind'), src = attr(x, 'data-src'), m = one(x, 'mt-src'); assert.equal(src, want[kind], kind); assert.ok(m, `a mark on ${kind}`); assert.equal(txt(m).trim(), want[kind], kind); assert.equal(attr(m, 'data-src'), want[kind]); assert.ok(txt(x).trimStart().startsWith(want[kind]), `starts with the mark: ${txt(x)}`); assert.ok(/mt-src/.test(m.className ?? m.getAttribute?.('class') ?? ''), 'class mt-src'); }
  const f = parts.find((x) => attr(x, 'data-kind') === 'focus' && txt(x).includes('Group A')), t = txt(f); for (const w of ['Focus', 'Group A', '1:32', '6 stretches', `${hhmm(NOW - 6 * 3600000 + 72 * 60000)} to ${hhmm(NOW - 3600000)}`]) assert.ok(t.includes(w), `${w} in ${t}`);
  const o = parts.filter((x) => attr(x, 'data-kind') === 'ourpage'); assert.equal(o.length, 2); assert.ok(txt(o[0]).includes('Our page') && txt(o[0]).includes('T-0002') && txt(o[0]).includes('1 slot') && !txt(o[0]).includes('1 slots'), txt(o[0])); assert.ok(txt(o[1]).includes('3 slots'), txt(o[1]));
  assert.ok(!/1 stretches/.test(parts.map(txt).join('\n')), 'singular'); const one1 = all(p.root, (n) => n.tagName === 'BUTTON' && txt(n).trim() === 'T-0002')[0]; assert.ok(one1, 'the name of an ourpage is a button'); await p.press(one1); assert.deepEqual(p.opened.at(-1), 'T-0002');
  const repo = parts.find((x) => attr(x, 'data-kind') === 'repo'); assert.ok(txt(repo).includes('12 messages'), 'the words of round 1 stay'); assert.equal(txt(parts.find((x) => attr(x, 'data-kind') === 'timer')).includes('timer'), true);
});
const WHY = [['file', 'no file from that machine'], ['windows', 'no window data: give the permission'], ['titles', 'windows have no title: give the permission'], ['away', 'the away watcher is silent'], ['window', 'the window watcher is silent']];
test('MYT-T25 s2 mt-focus: "<name> focus: no data since hh:mm" or "no data yet", "file not taken" for a fault, each with its tooltip; why null says nothing', async () => {
  for (const [why, tip] of WHY) { const p = await mount({ view: withFocus([{ name: 'mac', at: NOW - 60000, why, since: NOW - 3 * 3600000 }]) }); await p.page.prime(); await p.page.show(); const n = byId(p.root, 'mt-focus'); assert.equal(n.length, 1, why);
    assert.equal(txt(n[0]).trim(), `mac focus: no data since ${hhmm(NOW - 3 * 3600000)}`, why); assert.ok(title(n[0]).includes(tip), `${why}: ${title(n[0])}`); assert.equal(attr(n[0], 'data-machine'), 'mac'); }
  const yet = await mount({ view: withFocus([{ name: 'mac', at: null, why: 'file', since: null }]) }); await yet.page.prime(); await yet.page.show(); assert.equal(txt(one(yet.root, 'mt-focus')).trim(), 'mac focus: no data yet');
  for (const word of ['shape', 'machine', 'source', 'time', 'clock', 'old', 'note', 'count', 'value', 'size', 'json']) { const p = await mount({ view: withFocus([{ name: 'mac', at: NOW - 600000, why: word, since: NOW - 600000 }]) }); await p.page.prime(); await p.page.show(); const n = byId(p.root, 'mt-focus'); assert.equal(n.length, 1, word); assert.equal(txt(n[0]).trim(), 'mac focus: file not taken', word); assert.ok(title(n[0]).includes(`file not taken (${word})`), `${word}: ${title(n[0])}`); if (word === 'clock') assert.ok(title(n[0]).includes('the clock of that machine is off')); }
  const two = await mount({ view: withFocus([{ name: 'mac', at: NOW, why: null, since: null }, { name: 'mac2', at: NOW, why: 'away', since: NOW - 1200000 }, { name: 'mac3', at: NOW, why: 'json', since: NOW }]) }); await two.page.prime(); await two.page.show(); assert.deepEqual(byId(two.root, 'mt-focus').map((n) => attr(n, 'data-machine')), ['mac2', 'mac3'], 'why null has no note');
  const ok = await mount({ view: withFocus([{ name: 'mac', at: NOW, why: null, since: null }]) }); await ok.page.prime(); await ok.page.show(); assert.equal(byId(ok.root, 'mt-focus').length, 0);
});
test('MYT-T25 s3 mt-focus-name: once per name that fits no group, by textContent; "(no rule)" and the names of groups are not named', async () => {
  const v = withFocus(null); v.other.parts.push(part('focus', '<b>x</b> & <i>', { n: 1 }), part('repo', 'gamma')); const p = await mount({ view: v }); await p.page.prime(); await p.page.show(); const n = byId(p.root, 'mt-focus-name');
  assert.equal(n.length, 2, n.map(txt).join('|')); assert.ok(txt(n[0]).includes('focus: no group named Side work'), txt(n[0])); assert.ok(txt(n[1]).includes('no group named <b>x</b> & <i>'), txt(n[1])); assert.equal(all(p.root, (x) => x.tagName === 'B' || x.tagName === 'I').length, 0, 'no element was made from a name');
  assert.ok(!n.map(txt).join('|').includes('(no rule)') && !n.map(txt).join('|').includes('Group A')); const none = await mount({ view: (() => { const w = clone(VIEW); w.other.parts.push(part('focus', '(no rule)')); return w; })() }); await none.page.prime(); await none.page.show(); assert.equal(byId(none.root, 'mt-focus-name').length, 0);
});
test('MYT-T25 s4 the tooltip of "not counted": "calls: by hand" when a focus file is there, the words of round 1 when not', async () => {
  const a = await mount({ view: withFocus([{ name: 'mac', at: NOW, why: null, since: null }]) }); await a.page.prime(); await a.page.show(); const t = title(one(a.root, 'mt-notseen')); assert.ok(t.includes('calls: by hand'), t); assert.ok(!t.includes('other machines'), t);
  const b = await mount(); await b.page.prime(); await b.page.show(); assert.ok(title(one(b.root, 'mt-notseen')).includes('question pages, calls, other machines: by hand'));
});
test('MYT-T25 s5 no focus key: no note at all, the count as before, and the marks of the old kinds', async () => {
  const p = await mount(); await p.page.prime(); await p.page.show(); assert.equal(Object.hasOwn(VIEW.notSeen, 'focus'), false); assert.equal(byId(p.root, 'mt-focus').length, 0); assert.equal(byId(p.root, 'mt-focus-name').length, 0); assert.equal(txt(one(p.root, 'mt-notseen')).trim(), '3 not counted');
  await open(p, 'Group A'); assert.deepEqual(byId(p.row('Group A'), 'mt-part').map((x) => attr(x, 'data-src')), ['msg', 'msg']); assert.ok(txt(byId(p.row('Group A'), 'mt-part')[0]).includes('12 messages'));
  const q = await mount({ view: (() => { const v = clone(VIEW); v.notSeen.focus = []; return v; })() }); await q.page.prime(); await q.page.show(); assert.equal(byId(q.root, 'mt-focus').length, 0, 'an empty list says nothing');
});
const EDITS = ['mt-limit', 'mt-start', 'mt-add', 'mt-put', 'mt-rename', 'mt-delete-group', 'mt-member-kind', 'mt-member-name', 'mt-member-x', 'mt-new-group', 'mt-settings-btn', 'mt-delete', 'mt-settings'];
test('MYT-T25 s6 a past day is only read: the marks and the notes show, no editing control does', async () => {
  const past = withFocus([{ name: 'mac', at: NOW, why: 'away', since: NOW - 1200000 }], { day: '2026-12-26' }); past.setup = { groups: past.groups.map(({ id, name, limitMin, members }) => ({ id, name, limitMin, members })), settings: past.settings };
  const p = await mount({ view: withFocus([{ name: 'mac', at: NOW, why: 'away', since: NOW - 1200000 }]), get: (path) => (path.includes('day=2026-12-26') ? clone(past) : null) }); await p.page.prime(); await p.page.show(); await p.press(one(p.root, 'mt-week-btn')); await p.press(byId(p.root, 'mt-week-day')[2]);
  assert.deepEqual(EDITS.filter((id) => byId(p.root, id).some(seen)), [], 'hidden on a past day'); await open(p, 'Group A'); const srcs = byId(p.row('Group A'), 'mt-src').filter(seen); assert.ok(srcs.length >= 3, 'the marks show on a past day'); assert.ok(byId(p.root, 'mt-focus').some(seen), 'the note shows'); assert.equal(p.posts().length, 0, 'nothing was sent');
});
