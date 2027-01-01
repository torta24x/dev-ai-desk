// FGT-T10 [sev:critical] Dev Desk T-0437: the limits that keep a flood of asks from filling the owner's phone or the audit.
// Owner words (verbatim): "Forgot the password , please add forgot password option on the page and enable that I will reset and login"
// §1 3 asks an hour for a name (the 4th refused limit_name); 3 for an address (the 4th one row limit_address, the 5th no row)
// §2 an IPv6 address counts by its /64; ::ffff: IPv4 is IPv4; text that is no address is `other`; only the net is written
// §3 6 sent links an hour for the desk (the 7th limit_desk); after 61 minutes everything is open again
// §4 5 wrong tokens then 429; a good link from a locked address works and clears only that address
// §5 the brake: 300 rows an hour and an ask or a wrong token writes nothing and starts nothing
// Mutants: 4 for 3; key on the whole IPv6; forgive clears all addresses; brake off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BAD_LINK, BOTH, MIN, flush, resetDesk } from './fixtures/reset-desk.mjs';

const LOCKED = { error: 'locked', message: 'too many wrong tries; wait 15 minutes' };
const wrongFrom = async (d, ip, n) => { let last; for (let i = 0; i < n; i++) last = await d.call('public', 'POST', '/login/reset', { ip, body: { token: `${'q'.repeat(42)}${i % 10}`, passcode: 'a made up passcode', again: 'a made up passcode' } }); return last; };

for (const on of BOTH) {
  const way = on ? 'sign-in on' : 'sign-in off';
  test(`FGT-T10 s1 ${way}: a name, and an address`, async (t) => {
    // S4 (lead's ruling after the review): one sent link a name in 20 minutes; an ask inside that time is refused limit_name in the queue, the older link stays good.
    const d = await resetDesk(t, { signInOn: on }); const first = await d.send('owner1', { ip: '198.51.100.1' }); d.tick(14 * MIN);
    await d.asked('owner1', { ip: '198.51.100.2' }); assert.equal(d.spawn.jobs.length, 1, 'no 2nd command inside 20 minutes');
    assert.deepEqual(d.rows().filter((r) => r.reason === 'limit_name').map((r) => r.name), ['owner1']); assert.equal(d.liveLinks('owner1'), 1, 'the older link stays');
    assert.equal((await d.call('public', 'POST', '/login/reset', { ip: '198.51.100.9', body: { token: first.token, passcode: 'a made up passcode', again: 'a made up passcode' } })).status, 200, 'the older link is still good');
    d.tick(21 * MIN); await d.send('owner1', { ip: '198.51.100.3' }); assert.equal(d.spawn.jobs.length, 3, 'open again after 20 minutes (the use queued a note)');
    const e = await resetDesk(t, { signInOn: on }); for (const n of [1, 2, 3]) await e.asked(`zz ${n}`, { ip: '192.0.2.5' });
    // C3: an unknown name writes an asked row and, in the queue, a refused unknown row; only asked rows and the limit row are counted here.
    const asks = () => e.rows().filter((r) => r.action === 'asked').length, lim = () => e.rows().filter((r) => r.reason === 'limit_address'), total = () => e.rows().length;
    assert.equal(asks(), 3); assert.equal(lim().length, 0); const t3 = total(); await e.asked('zz 4', { ip: '192.0.2.5' });
    assert.equal(asks(), 3, 'the 4th ask writes no asked row'); assert.equal(total(), t3 + 1, 'one row more'); assert.deepEqual([lim()[0].action, lim()[0].name, lim()[0].net], ['refused', 'unknown', '192.0.2.5']);
    await e.asked('zz 5', { ip: '192.0.2.5' }); await e.asked('owner1', { ip: '192.0.2.5' }); assert.equal(total(), t3 + 1, 'the 5th ask leaves no row'); assert.equal(e.spawn.jobs.length, 0);
    await e.asked('zz 6', { ip: '192.0.2.6' }); assert.equal(asks(), 4, 'another address is open');
  });
  test(`FGT-T10 s2 ${way}: the net of an address`, async (t) => {
    const d = await resetDesk(t, { signInOn: on });
    await d.asked('zz a', { ip: '2001:db8:1:2:aaaa::1' }); await d.asked('zz b', { ip: '2001:db8:1:2:bbbb::9' }); await d.asked('zz c', { ip: '2001:0DB8:0001:0002::5' });
    const last = (f) => d.rows().filter(f).at(-1), asked = (r) => r.action === 'asked';
    assert.deepEqual(d.rows().filter(asked).map((r) => r.net), Array(3).fill('2001:0db8:0001:0002::/64'), 'one net, written out in full, lower case');
    await d.asked('zz d', { ip: '2001:db8:1:2:cccc::3' }); assert.equal(last((r) => r.reason === 'limit_address').net, '2001:0db8:0001:0002::/64', 'the 4th of the /64 is over');
    await d.asked('zz e', { ip: '2001:db8:1:3::1' }); assert.equal(last(asked).net, '2001:0db8:0001:0003::/64', 'another /64 is open');
    await d.asked('zz f', { ip: '::ffff:192.0.2.55' }); assert.equal(last(asked).net, '192.0.2.55');
    for (const bad of ['not an address', '999.1.1.1', 'owner1', '1.2.3']) { await d.asked('zz g', { ip: bad }); assert.equal(d.rows().at(-1).net, 'other', bad); }
    for (const r of d.rows()) assert.match(r.net, /^(\d{1,3}(\.\d{1,3}){3}|[0-9a-f:]+::\/64|other)$/);
  });
  test(`FGT-T10 s3 ${way}: 6 sent an hour for the desk, open again after 61 minutes`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); let n = 0;
    for (const [who, gap] of [['owner1', 0], ['viewer1', 21], ['owner1', 0], ['viewer1', 21], ['owner1', 0], ['viewer1', 0]]) { await d.send(who, { ip: `198.51.100.${++n}` }); d.tick(gap * MIN); } // S4: a name once in 20 minutes
    await d.asked('viewer2', { ip: '198.51.100.20' }); assert.equal(d.spawn.jobs.length, 6, 'no 7th command'); assert.equal(d.rows().at(-1).reason, 'limit_desk'); assert.equal(d.rows().at(-1).name, 'viewer2');
    d.tick(61 * MIN); const { job } = await d.send('viewer2', { ip: '198.51.100.21' }); assert.equal(JSON.parse(job.stdin).name, 'viewer2');
    await d.send('owner1', { ip: '198.51.100.22' }); assert.equal(d.spawn.jobs.length, 8, 'a name is open again too');
  });
  test(`FGT-T10 s3b ${way}: a send that waits counts for the desk limit`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); let n = 0;
    for (const [who, gap] of [['owner1', 0], ['viewer1', 21], ['owner1', 0], ['viewer1', 21], ['owner1', 0]]) { await d.send(who, { ip: `198.51.100.${++n}` }); d.tick(gap * MIN); }
    await d.ask('viewer1', { ip: '198.51.100.30' }); const held = await d.spawn.until(6); await d.ask('viewer2', { ip: '198.51.100.31' }); await flush(); await d.ask('viewer2', { ip: '198.51.100.32' }); await flush();
    held.exit(0); await d.reset.idle(); assert.equal(d.spawn.jobs.length, 6, 'sent rows plus waiting sends reach 6'); assert.ok(d.rows().some((r) => r.reason === 'limit_desk'));
  });
  test(`FGT-T10 s4 ${way}: five wrong tokens lock the address; a good link passes and clears only that address`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const { token } = await d.send('owner1', { ip: '198.51.100.1' });
    for (let i = 0; i < 5; i++) assert.equal((await wrongFrom(d, '198.51.100.40', 1)).status, 401);
    const locked = await wrongFrom(d, '198.51.100.40', 1); assert.equal(locked.status, 429); assert.deepEqual(locked.json, LOCKED);
    assert.equal(d.rows().filter((r) => r.reason === 'bad_link').length, 5, 'the 6th wrong token writes no row');
    await wrongFrom(d, '198.51.100.41', 5); assert.equal((await wrongFrom(d, '198.51.100.41', 1)).status, 429);
    const good = await d.use(token, undefined, undefined, { ip: '198.51.100.40' }); assert.equal(good.status, 200, 'a good link works from a locked address');
    const again = await wrongFrom(d, '198.51.100.40', 1); assert.equal(again.status, 401, 'that address is clear'); assert.deepEqual(again.json, BAD_LINK);
    const other = await d.call('public', 'POST', '/login', { ip: '198.51.100.41', body: { user: 'owner1', passcode: 'nothing like it' } }); assert.equal(other.status, 429, 'the other locked address stays locked');
    const mine = await d.call('public', 'POST', '/login', { ip: '198.51.100.40', body: { user: 'owner1', passcode: 'nothing like it' } }); assert.equal(mine.status, 401, 'and this one is not');
  });
  test(`FGT-T10 s5 ${way}: the brake at 300 rows`, async (t) => {
    const d = await resetDesk(t, { signInOn: on, people: ['owner1'] }); d.seed(299); const a = await d.send('owner1'); assert.equal(a.r.status, 200, '299 rows: an ask still goes'); assert.equal(d.rows().length, 301, '299 seeded, asked, sent');
    const e = await resetDesk(t, { signInOn: on, people: ['owner1'] }); e.seed(300); const before = e.rows().length;
    await e.asked('owner1'); await e.asked('zz'); await flush(); assert.equal(e.rows().length, before, 'no row for an ask'); assert.equal(e.spawn.jobs.length, 0, 'no command'); assert.equal(e.liveLinks(), 0);
    const w = await wrongFrom(e, '198.51.100.50', 1); assert.equal(w.status, 401); assert.deepEqual(w.json, BAD_LINK); assert.equal(e.rows().length, before, 'no row for a wrong token');
  });
  test(`FGT-T10 s5b ${way}: which rows count for the brake`, async (t) => {
    const f = await resetDesk(t, { signInOn: on, people: ['owner1'] }); f.seed(150); f.seed(150, { action: 'refused', reason: 'limit_address' }); await f.asked('owner1'); assert.equal(f.spawn.jobs.length, 0, 'limit_address rows count for the brake');
    const g = await resetDesk(t, { signInOn: on, people: ['owner1'] }); g.seed(300, { action: 'refused', reason: 'bad_link' }); await g.asked('owner1'); assert.equal(g.spawn.jobs.length, 0, 'bad_link rows count for the brake');
    const h = await resetDesk(t, { signInOn: on, people: ['owner1'] }); h.seed(400, { action: 'used' }); h.seed(400, { action: 'refused', reason: 'unknown' }); const s = await h.send('owner1'); assert.equal(JSON.parse(s.job.stdin).name, 'owner1', 'used rows and other refusals are no brake');
  });
  test(`FGT-T10 s6 ${way}: wrong tokens from one /64 stop writing rows after 5 and leave the owner's ask working`, async (t) => {
    const d = await resetDesk(t, { signInOn: on, people: ['owner1'] }); // S3
    // S7 ruling: the lock counts wrong reset tokens by net: 401 five times, then 429 for every address of the /64.
    for (let i = 0; i < 300; i++) assert.equal((await d.call('public', 'POST', '/login/reset', { ip: `2001:db8:5:6::${(i + 1).toString(16)}`, body: { token: `${'q'.repeat(42)}${i % 10}`, passcode: 'a made up passcode', again: 'a made up passcode' } })).status, i < 5 ? 401 : 429, `attempt ${i + 1}`);
    const bad = d.rows().filter((r) => r.reason === 'bad_link'); assert.equal(bad.length, 5, 'after 5 bad tokens from one net no more rows'); assert.ok(bad.every((r) => r.net === '2001:0db8:0005:0006::/64'));
    const v4 = async (ip) => { for (let i = 0; i < 8; i++) await d.call('public', 'POST', '/login/reset', { ip, body: { token: `${'r'.repeat(42)}${i}`, passcode: 'a made up passcode', again: 'a made up passcode' } }); };
    await v4('192.0.2.77'); assert.equal(d.rows().filter((r) => r.net === '192.0.2.77').length, 5, 'an IPv4 net has the same cap');
    const sent = await d.send('owner1', { ip: '198.51.100.7' }); assert.equal(JSON.parse(sent.job.stdin).name, 'owner1', 'the owner asks and gets a link');
  });
  test(`FGT-T10 s8 ${way}: two asks of a name at once start one command`, async (t) => { // S4
    const d = await resetDesk(t, { signInOn: on, people: ['owner1'] }); for (const ip of ['192.0.2.1', '192.0.2.2']) d.reset.ask({ typed: 'owner1', ip, jwtUser: null, accessOn: false });
    const job = await d.spawn.until(1); await job.written; job.exit(0); await d.reset.idle(); assert.equal(d.spawn.jobs.length, 1, 'one command'); assert.deepEqual(d.rows().filter((r) => r.action === 'refused').map((r) => [r.name, r.reason]), [['owner1', 'limit_name']]);
  });
  test(`FGT-T10 s7 ${way}: a future row does not count; rows over 90 days go at an ask`, async (t) => {
    const d = await resetDesk(t, { signInOn: on, people: ['owner1'] }); const DAY = 24 * 60 * MIN;
    d.seed(300, { ago: -60 * MIN }); d.seed(3, { action: 'sent', name: 'owner1', ago: -60 * MIN }); d.seed(20, { action: 'sent', name: 'owner1', ago: -2 * 60 * MIN });
    const a = await d.send('owner1', { ip: '198.51.100.1' }); assert.equal(JSON.parse(a.job.stdin).name, 'owner1', 'rows from the future count for no brake, no name limit and no desk limit');
    d.seed(5, { ago: 91 * DAY }); d.seed(4, { ago: 89 * DAY, name: 'owner2' }); d.tick(21 * MIN); await d.send('owner1', { ip: '198.51.100.2' });
    const old = d.rows().filter((r) => r.ms < d.clock.t - 90 * DAY); assert.equal(old.length, 0, 'the rows over 90 days went at the ask'); assert.equal(d.rows().filter((r) => r.name === 'owner2').length, 4, 'younger rows stay');
  });
}
