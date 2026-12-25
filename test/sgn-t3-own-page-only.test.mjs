// SGN-T3 [sev:critical] Dev Desk T-0269: a change by a cookie caller comes from the desk's own page only (src/signin-origin.mjs ownPage).
// Why: a browser sends the cookie of 127.0.0.1 to every port, so another server on this machine could press for the person.
// Owner words: "both need to have a login detail when logged in then only then the person is allowed to press the prompt."
// SGN-T3 s1 the desk's own page passes, also through an SSH forward on another port (C2). s2 another port or host. s3 no Origin.
// SGN-T3 s4 the content type. s5 the fetch mark. s6 public.origins, on the public door only.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const load = async () => (await import('../src/signin-origin.mjs')).ownPage;
const HERE = '127.0.0.1:4780';
// The socket says another port than the Host in every case: the forward of C2, and a rule that reads the socket is seen at once.
const req = (headers = {}) => ({ method: 'POST', url: '/api/tickets', socket: { localPort: 4999, remoteAddress: '127.0.0.1' },
  headers: Object.fromEntries(Object.entries({ host: HERE, origin: `http://${HERE}`, 'content-type': 'application/json', ...headers }).filter(([, v]) => v !== undefined)) });
const CONFIG = { public: { port: 4800, origins: ['desk.example.test'] } };
const DOORS = [{ publicMode: false }, { publicMode: true }];

test('SGN-T3 s1 the own page passes on both doors, also through a forward on another port', async () => {
  const ownPage = await load();
  for (const door of DOORS) {
    const ok = ownPage(CONFIG, door);
    assert.equal(ok(req()), true); assert.equal(ok(req({ 'sec-fetch-site': 'same-origin' })), true);
    assert.equal(ok(req({ host: '127.0.0.1:14780', origin: 'http://127.0.0.1:14780' })), true, 'forward 14780 -> 4780');
    assert.equal(ok(req({ host: 'desk1.test', origin: 'https://desk1.test' })), true, 'no port in both');
    assert.equal(ok(req({ host: '[::1]:4780', origin: 'http://[::1]:4780' })), true, 'IPv6');
    assert.equal(ok(req({ host: 'LocalHost:4780', origin: 'http://localhost:4780' })), true, 'a host name has no case');
  }
  assert.equal(ownPage({}, { publicMode: true })(req()), true, 'no public block in the config');
});

test('SGN-T3 s2 a page on another port or host is refused', async () => {
  const ownPage = await load();
  for (const door of DOORS) for (const origin of ['http://127.0.0.1:4781', 'http://127.0.0.1:47800', 'http://127.0.0.1:478', 'http://127.0.0.1', 'http://localhost:4780', 'http://other.test:4780', 'http://127.0.0.1.other.test:4780'])
    assert.equal(ownPage(CONFIG, door)(req({ origin })), false, `${origin} publicMode=${door.publicMode}`);
  for (const door of DOORS) assert.equal(ownPage(CONFIG, door)(req({ origin: 'http://other.test', 'x-forwarded-host': 'other.test' })), false, 'a relayed host name is not believed');
});

test('SGN-T3 s3 no Origin, no Host or an Origin that names nobody is refused', async () => {
  const ownPage = await load();
  for (const door of DOORS) {
    const ok = ownPage(CONFIG, door);
    for (const origin of [undefined, '', 'null', 'http://', 'not an address']) assert.equal(ok(req({ origin })), false, `Origin ${origin}`);
    assert.equal(ok(req({ host: undefined })), false, 'no Host'); assert.equal(ok(req({ host: undefined, origin: undefined })), false, 'neither: two missing names are not the same name');
    assert.equal(ok(req({ host: '', origin: 'null' })), false);
  }
});

test('SGN-T3 s4 only JSON: a form or a text of another page needs no permission of the browser', async () => {
  const ownPage = await load(); const ok = ownPage(CONFIG, { publicMode: false });
  for (const type of [undefined, '', 'text/plain', 'text/plain;charset=UTF-8', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', 'text/plain; application/json', 'application/jsonp', 'application/json-seq'])
    assert.equal(ok(req({ 'content-type': type })), false, `type ${type}`);
  for (const type of ['application/json; charset=utf-8', 'application/json;charset=utf-8', 'Application/JSON']) assert.equal(ok(req({ 'content-type': type })), true, `type ${type}`);
});

test('SGN-T3 s5 a fetch mark that is not same-origin is refused', async () => {
  const ownPage = await load();
  for (const door of DOORS) for (const site of ['same-site', 'cross-site', 'none', '']) assert.equal(ownPage(CONFIG, door)(req({ 'sec-fetch-site': site })), false, `mark ${JSON.stringify(site)}`);
});

test('SGN-T3 s6 a name in public.origins passes on the public door and not on the local one', async () => {
  const ownPage = await load(); const far = req({ origin: 'https://desk.example.test' });
  assert.equal(ownPage(CONFIG, { publicMode: true })(far), true); assert.equal(ownPage(CONFIG, { publicMode: false })(far), false);
  assert.equal(ownPage({ public: { origins: ['Desk.Example.TEST'] } }, { publicMode: true })(far), true, 'case, as the layout route reads it today');
  assert.equal(ownPage(CONFIG, { publicMode: true })(req({ origin: 'https://desk.example.test:8443' })), false, 'the port counts');
  assert.equal(ownPage(CONFIG, { publicMode: true })(req({ origin: 'https://desk.example.test', 'sec-fetch-site': 'cross-site' })), false, 'the mark still counts');
  for (const origins of [undefined, null, 'desk.example.test', {}]) assert.equal(ownPage({ public: { origins } }, { publicMode: true })(far), false, `origins ${JSON.stringify(origins)}`);
});
