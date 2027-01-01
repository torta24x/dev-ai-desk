// NAV-T1 [sev:high] Dev Desk T-0326: the closed list of addresses and its pure rules (public/address.js), the same file for the page and the server.
// Owner words (2026-12-29, verbatim): "almost every tab every card need to have its own URL for the ease of use overall, and going back and forth should be very much permissible."
// NAV-T1 s1 each address of the list is read and written back as it was. s2 every other path is no page. s3 one rule, tied at both ends.
// NAV-T1 s4 the way back after a sign-in: a listed address, built again; anything else is the board. s5 the old # links.
// NAV-T1 s6 parts that would break a path: `.` and `..`, a control sign, broken percent text, a name with every odd sign. s7 the address of the sign-in page.
// Mutants: PAGE_RE without its `$` (s2, s3); safeNext gives its input back (s4); `/board/` passes (s2); `\` allowed (s4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AG, BR, HEX12, loadAddress, NOT_PAGES, PAGES } from './helpers/nav-kit.mjs';

const flat = (p) => p && { view: p.view, parts: [...(p.parts ?? [])], ticket: p.ticket ?? null };

test('NAV-T1 s1 each address of the list: read, then written, is the same text; the ticket goes with it', async () => {
  const A = await loadAddress();
  for (const [path, view, parts] of PAGES) {
    assert.equal(A.isPage(path), true, path); assert.deepEqual(flat(A.read(path)), { view, parts, ticket: null }, path); assert.equal(A.write({ view, parts }), path);
    if (view === 'board' || view === 'accounts') continue;
    assert.deepEqual(flat(A.read(path, '?ticket=T-0304')), { view, parts, ticket: 'T-0304' }, `${path} with a ticket`); assert.equal(A.write({ view, parts, ticket: 'T-0304' }), `${path}?ticket=T-0304`);
  }
  assert.deepEqual(flat(A.read('/board/T-7')), { view: 'board', parts: [], ticket: 'T-7' }); assert.equal(A.write({ view: 'board', ticket: 'T-0304' }), '/board/T-0304'); assert.equal(A.isPage('/board/T-123456789'), true);
  assert.equal(flat(A.read('/board/T-7', '?ticket=T-8')).ticket, 'T-7', 'the path names the ticket'); assert.equal(A.write({ view: 'accounts', ticket: 'T-7' }), '/accounts');
  for (const q of ['?ticket=x', '?ticket=T-', '?ticket=T-1234567890', '?ticket=T-1%2F..', '?tickets=T-1', '?x=T-1']) assert.equal(flat(A.read('/activity', q)).ticket, null, q);
  assert.equal(flat(A.read('/activity', '?x=1&ticket=T-7')).ticket, 'T-7', 'another key does not hide the ticket');
  assert.deepEqual([...A.VIEWS].sort(), ['accounts', 'activity', 'board', 'branches', 'ci', 'deploy', 'docs', 'handover', 'm', 'machines', 'my-time', 'reports', 'settings', 'usage']); assert.ok(Object.isFrozen(A.VIEWS));
});
test('NAV-T1 s2 every other path is no page', async () => {
  const A = await loadAddress(); for (const p of [...NOT_PAGES, '//x', '//x/board', '/\\x/board', '/x/../board', '/./board', '/%62oard', '/board;x', '/board%00', '/board\n', '/board ', ' /board', 'board', '', '/']) { assert.equal(A.isPage(p), false, JSON.stringify(p)); assert.equal(A.read(p), null, JSON.stringify(p)); }
  for (const p of [null, undefined, 7, {}]) assert.equal(A.isPage(p), false, String(p));
});
test('NAV-T1 s3 PAGE_RE is one rule from the first sign to the last, with no memory between two reads', async () => {
  const A = await loadAddress(); assert.equal(Object.prototype.toString.call(A.PAGE_RE), '[object RegExp]'); assert.ok(A.PAGE_RE.source.startsWith('^') && A.PAGE_RE.source.endsWith('$'), A.PAGE_RE.source); assert.equal(A.PAGE_RE.flags, '', 'no i, m, g or y');
  assert.ok(!/(^|[^\\])\$\|/.test(A.PAGE_RE.source) && !A.PAGE_RE.test('/board/../src/server.mjs') && !A.PAGE_RE.test('/x/board') && !A.PAGE_RE.test('/usagex'), 'an alternative is not tied');
});
test('NAV-T1 s4 the way back after a sign-in is an address of the list, built again; anything else is the board', async () => {
  const A = await loadAddress();
  const bad = ['//host', '//host/board', '/\\host', '\\/host', '/board\\x', '\\board', '/ci\\run1', 'https://x', 'http://desk.test/board', 'javascript:x', 'data:text/html,x', '\t/board', '/bo\tard', '/board\n', '/board\r\nset-cookie: a=b', '/board#x', '#', '/api/x', '/api/board', '/', '', '/login', '/login?next=/board', '/logout', '%2F%2Fhost', '%252F%252Fhost', '/%5Chost', '/%2F/host', '/board/T-1#x', '/board/T-1?ticket=T-2', '/board?x=1', '/activity?ticket=T-1&x=1', '/activity?ticket=x', '/activity?', '/nope', '/board/', '/@host/board', `/deploy/${'a'.repeat(400)}`, `/deploy/${'%41'.repeat(131)}xx`];
  for (const b of bad) assert.equal(A.safeNext(b), '/', JSON.stringify(b)); assert.equal(`/deploy/${'%41'.repeat(131)}`.length, 401, 'a text of 401 signs'); assert.equal(A.safeNext(`/deploy/${'%41'.repeat(131)}`), '/');
  for (const b of [null, undefined, 7, true, {}, ['/board'], { toString: () => '/board' }]) assert.equal(A.safeNext(b), '/', String(b));
  for (const [path] of PAGES) assert.equal(A.safeNext(path), path); assert.equal(A.safeNext('/board/T-0304'), '/board/T-0304'); assert.equal(A.safeNext(`/branches/${BR}?ticket=T-7`), `/branches/${BR}?ticket=T-7`);
  assert.equal(A.safeNext('/deploy/%41b'), '/deploy/Ab', 'built again, not the input'); assert.equal(A.safeNext('/deploy/caf%c3%a9'), '/deploy/caf%C3%A9');
});
test('NAV-T1 s5 the old # links', async () => {
  const A = await loadAddress(); const at = (h) => flat(A.fromHash(h)); const place = (view, ...parts) => ({ view, parts, ticket: null });
  for (const [h, want] of [['#board', place('board')], ['#activity', place('activity')], ['#machines', place('machines')], ['#system', place('machines')], ['#branches', place('branches')], ['#reports', place('reports')], ['#handover', place('handover')], ['#ci', place('ci')], ['#ci/run1', place('ci', 'run1')], ['#ci/run1/Job_2', place('ci', 'run1', 'Job_2')],
    ['#deploy', place('deploy')], ['#deploy=T-0072', place('deploy', 'T-0072')], ['#deploy=made%20up%20%2F%20item', place('deploy', 'made up / item')], ['#docs', place('docs')], [`#docs=map/p_${HEX12}`, place('docs', 'map', `p_${HEX12}`)], ['#docs=flows', place('docs', 'flows')], ['#docs=graphs/cron-jobs', place('docs', 'graphs', 'cron-jobs')]]) assert.deepEqual(at(h), want, h);
  for (const h of ['', '#', '#nope', '#prompt', '#prompts', '#usage2', '#boards', '#//host', '#deploy=%ZZ', '#deploy=%00', null, undefined]) assert.equal(A.fromHash(h), null, String(h));
});
test('NAV-T1 s6 a part that would break a path is never written, and never read', async () => {
  const A = await loadAddress(); const w = (view, ...parts) => A.write({ view, parts });
  assert.equal(w('ci', 'run1', '.'), '/ci/run1'); assert.equal(w('ci', 'run1', '..'), '/ci/run1'); assert.equal(w('ci', 'run1', '.summary'), '/ci/run1/.summary'); assert.equal(w('ci', 'run1', 'a/b'), '/ci');
  for (const p of ['/ci/run1/.', '/ci/run1/..']) assert.ok(!['.', '..'].includes(A.read(p)?.parts?.[1]), p);
  for (const bad of ['.', '..', '', '\u0000', 'a\nb', '\u007f', 'a'.repeat(121)]) assert.equal(w('deploy', bad), '/deploy', JSON.stringify(bad));
  for (const p of ['/deploy/%ZZ', '/deploy/%', '/deploy/%00', '/deploy/a%0Ab', '/deploy/%C3', '/deploy/%2E%2E', '/deploy/%2E', '/deploy/..', '/deploy/.']) assert.equal(A.read(p), null, p);
  const odd = "it's 100% (a/b) * ! & ? # \\ €"; const path = w('deploy', odd); assert.match(path, /^\/deploy\/(?:%[0-9A-F]{2}|[A-Za-z0-9._~-])+$/); assert.ok(A.isPage(path)); assert.deepEqual(A.read(path).parts, [odd]);
  assert.equal(A.read(w('deploy', '€'.repeat(120))).parts[0].length, 120); assert.equal(w('branches', 'feature/one'), '/branches'); assert.equal(w('activity', '../x'), '/activity'); assert.equal(w('machines', 'x'), '/machines');
  assert.equal(A.write({ view: 'activity', parts: [AG], ticket: 'x"y' }), `/activity/${AG}`, 'a bad ticket is left out');
});
test('NAV-T1 s7 the sign-in page gets the way back only for a page of the list', async () => {
  const A = await loadAddress(); assert.equal(A.loginFor('/board/T-0304'), '/login?next=%2Fboard%2FT-0304'); assert.equal(A.loginFor('/activity', '?ticket=T-7'), '/login?next=%2Factivity%3Fticket%3DT-7');
  for (const p of ['/', '/index.html', '/filters.js', '/nope', '/login', '/board/', '//x/board', '/prompts']) assert.equal(A.loginFor(p, '?ticket=T-7'), '/login', p);
  const odd = A.loginFor('/board', '?x=1&next=//host'); assert.ok(['/login', '/login?next=%2Fboard'].includes(odd), `nothing of the query is handed on: ${odd}`);
});
