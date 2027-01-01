// FGT-T12 [sev:critical] Dev Desk T-0437: the sign-in page with the reset link, and its script.
// Owner words (verbatim): "Forgot the password , please add forgot password option on the page and enable that I will reset and login"
// §1 reset on: the link, both forms, the changed note and every data-testid of contract C7 are in GET /login, with three headers more; reset off: none of it, no header more
// §2 the page, with the link and the block before </main> taken out again, is the page of a desk with no reset, byte for byte; public/login.html outside style and script names no reset
// §3 the only http address in the page is the xmlns of the icon; the script has no innerHTML and no outside address; fetch goes to /login, /login/forgot and /login/reset only
// §4 the script on a made-up page (NAV-T3 `press`, plus .hidden and .onclick): ask sends the trimmed lower case name; #reset=<43 signs> shows the reset form and leaves the address;
//    a 200 shows the changed note and goes nowhere; an error shows the server's message
// PRT-T4 holds the recording of the file itself: run it with this one.
// Mutants: the token left in the address; innerHTML for the message; an outside address in fetch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ASKED_OK, BAD_LINK, BOTH, ROOT, resetDesk } from './fixtures/reset-desk.mjs';
import { settle } from './helpers/nav-kit.mjs';

const PARTS = { fl: 'forgot-link', fa: 'forgot-form', fu: 'forgot-name', fb: 'forgot-send', fm: 'forgot-note', fk: 'forgot-back', fr: 'reset-form', fp: 'reset-new', fq: 'reset-again', fs: 'reset-set', fx: 'reset-error', fc: 'changed-note' };
const LINK = '<p class="alt"><a href="#forgot" id="fl" data-testid="forgot-link">Forgot passcode?</a></p>';
const BUTTON = '<button class="go" id="b">Sign in</button>';
const tagOf = (html, id) => [...html.matchAll(new RegExp(`<[a-z]+\\b[^>]*\\bid="${id}"[^>]*>`, 'g'))].map((m) => m[0]);
const scriptOf = (html) => [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1];
const TOKEN = 'Ab1-_'.repeat(8) + 'XYZ';
const NEW = 'a brand new made up passcode';

// The script of the page in a browser of a few lines (pattern of NAV-T3 press): one node for every id, and the address bar with a history.
function browser(html, { hash = '', history = true, answers = {} } = {}) {
  const nodes = new Map(), sent = [], went = [], states = []; const hiddenAtStart = new Set(['fa', 'fr']);
  const node = (id) => { const classes = new Set(); return { id, value: '', hidden: hiddenAtStart.has(id), classes, type: 'password', disabled: false, textContent: '', focus() {}, select() {},
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) } }; };
  const location = { protocol: 'https:', hostname: 'desk.example', pathname: '/login', search: '', hash, get href() { return `https://desk.example/login${this.hash}`; }, set href(v) { went.push(v); }, assign: (v) => went.push(v), replace: (v) => went.push(v) };
  const page = { document: { getElementById: (id) => nodes.get(id) ?? nodes.set(id, node(id)).get(id) }, location, URLSearchParams, console,
    ...(history ? { history: { replaceState: (s, title, url) => { states.push(String(url)); location.hash = String(url).includes('#') ? String(url).slice(String(url).indexOf('#')) : ''; } } } : {}),
    fetch: async (path, o) => { sent.push({ path, method: o?.method, type: o?.headers?.['content-type'], body: o?.body ? JSON.parse(o.body) : null });
      const a = answers[path] ?? { status: 200, json: {} }; return { ok: a.status < 300, status: a.status, json: async () => a.json }; } };
  page.window = page; vm.createContext(page); vm.runInContext(scriptOf(html), page);
  const $ = (id) => page.document.getElementById(id);
  const fire = async (form, button) => { const f = $(form).onsubmit ?? $(button).onclick; assert.equal(typeof f, 'function', `${form} or ${button} has a handler`); await f({ preventDefault() {} }); await settle(5); };
  return { $, sent, went, states, location, fire };
}

for (const on of BOTH) {
  const way = on ? 'sign-in on' : 'sign-in off';
  test(`FGT-T12 s1 ${way}: the parts, the ids, the test ids and the headers`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const r = await d.call('public', 'GET', '/login'); assert.equal(r.status, 200); const html = r.text;
    assert.equal(r.headers['referrer-policy'], 'no-referrer'); assert.equal(r.headers['content-security-policy'], "frame-ancestors 'none'"); assert.equal(r.headers['x-frame-options'], 'DENY');
    for (const [id, testid] of Object.entries(PARTS)) { const tags = tagOf(html, id); assert.equal(tags.length, 1, `id ${id} once`); assert.ok(tags[0].includes(`data-testid="${testid}"`), `${id} has ${testid}: ${tags[0]}`);
      assert.equal(html.split(`data-testid="${testid}"`).length - 1, 1, `${testid} once`); }
    assert.ok(html.includes(BUTTON + LINK), 'the link stands right after the sign-in button');
    for (const id of ['fa', 'fr']) assert.match(tagOf(html, id)[0], /^<form class="card" hidden novalidate/); assert.match(tagOf(html, 'fc')[0], /class="note"[^>]*role="status"|role="status"[^>]*class="note"/);
    for (const id of ['fp', 'fq']) { assert.match(tagOf(html, id)[0], /type="password"/); assert.match(tagOf(html, id)[0], /autocomplete="new-password"/); }
    assert.ok(html.includes('Name or email') && html.includes('Send reset link') && html.includes('Back to sign in') && html.includes('At least 12 characters.') && html.includes('Set passcode'));
    assert.ok(html.indexOf('data-testid="forgot-form"') < html.indexOf('</main>') && html.indexOf('data-testid="changed-note"') < html.indexOf('</main>'), 'the forms stand inside main');
    const off = await resetDesk(t, { signInOn: on, block: null }); const plain = await off.call('public', 'GET', '/login');
    for (const testid of Object.values(PARTS)) assert.ok(!plain.text.includes(`data-testid="${testid}"`), `off: no ${testid}`); assert.equal(plain.headers['referrer-policy'], undefined);
  });
  test(`FGT-T12 s2 ${way}: without its parts the page is the page of a desk with no reset`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const off = await resetDesk(t, { signInOn: on, block: null }); const html = (await d.call('public', 'GET', '/login')).text;
    const start = html.indexOf('<form class="card" hidden novalidate'); assert.ok(start > 0, 'the forms are there'); const end = html.indexOf('</main>'); assert.ok(end > start);
    const stripped = (html.slice(0, start) + html.slice(end)).replace(LINK, ''); assert.equal(stripped, (await off.call('public', 'GET', '/login')).text);
    assert.equal(html.split(LINK).length, 2, 'the link once');
    const file = readFileSync(join(ROOT, 'public', 'login.html'), 'utf8'); const outside = file.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<script>[\s\S]*?<\/script>/g, '');
    assert.ok(!/forgot|data-testid="reset|data-testid="changed|reset-/i.test(outside), 'public/login.html outside style and script names no reset');
  });
  test(`FGT-T12 s3 ${way}: no outside address, no innerHTML, fetch to three addresses`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const html = (await d.call('public', 'GET', '/login')).text; const script = scriptOf(html);
    const found = [...decodeURIComponent(html.replace(/%(?![0-9a-f]{2})/gi, '%25')).matchAll(/https?:\/\/[^\s"'<>)\]]+/g)].map((m) => m[0]); assert.deepEqual(found, ['http://www.w3.org/2000/svg'], 'only the xmlns of the icon');
    assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|querySelector/.test(script), 'no way to put text in as markup');
    const urls = [...script.matchAll(/fetch\(\s*(['"`])([^'"`]*)\1/g)].map((m) => m[2]); assert.ok(urls.length >= 3, `fetch calls: ${urls}`);
    for (const u of urls) assert.ok(['/login', '/login/forgot', '/login/reset'].includes(u), `fetch to ${u}`);
    assert.ok(!/https?:\/\/|wss?:\/\//.test(script), 'no absolute address in the script');
  });
  test(`FGT-T12 s4 ${way}: the script asks, shows the reset form, sets the passcode`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const html = (await d.call('public', 'GET', '/login')).text;
    const a = browser(html, { answers: { '/login/forgot': { status: 200, json: ASKED_OK } } });
    a.$('fl').onclick({ preventDefault() {} }); assert.equal(a.$('fa').hidden, false, 'the link opens the ask form');
    a.$('fu').value = `  ${['Owner1', 'Example.COM'].join('@')} `; await a.fire('fa', 'fb');
    assert.deepEqual(a.sent, [{ path: '/login/forgot', method: 'POST', type: 'application/json', body: { user: ['owner1', 'example.com'].join('@') } }]); assert.equal(a.$('fm').textContent, ASKED_OK.message);
    a.$('fk').onclick({ preventDefault() {} }); assert.equal(a.$('fa').hidden, true, 'back closes the ask form'); assert.notEqual(a.$('f').hidden, true, 'and the sign-in card is there'); assert.deepEqual(a.went, []);

    const r = browser(html, { hash: `#reset=${TOKEN}`, answers: { '/login/reset': { status: 200, json: { ok: true, message: 'Passcode changed. Sign in.' } } } });
    assert.equal(r.$('fr').hidden, false, 'the reset form shows'); assert.equal(r.$('f').hidden, true, 'the sign-in card hides'); assert.equal(r.$('fa').hidden, true);
    assert.equal(r.location.hash, '', 'the token is out of the address bar'); assert.ok(r.states.length >= 1 && r.states.every((s) => !s.includes(TOKEN) && !s.includes('reset=')), `replaceState got ${r.states}`);
    r.$('fp').value = NEW; r.$('fq').value = NEW; await r.fire('fr', 'fs');
    assert.deepEqual(r.sent, [{ path: '/login/reset', method: 'POST', type: 'application/json', body: { token: TOKEN, passcode: NEW, again: NEW } }]);
    assert.equal(r.$('fr').hidden, true); assert.equal(r.$('f').hidden, false, 'the sign-in card comes back'); assert.ok(r.$('fc').textContent.includes('Passcode changed. Sign in'), r.$('fc').textContent);
    assert.ok(r.$('fc').classes.has('on'), 'the note shows'); assert.deepEqual(r.went, [], 'no navigation'); assert.ok(!r.$('fc').textContent.includes(TOKEN));

    const e = browser(html, { hash: `#reset=${TOKEN}`, answers: { '/login/reset': { status: 401, json: BAD_LINK } } }); e.$('fp').value = NEW; e.$('fq').value = NEW; await e.fire('fr', 'fs');
    assert.equal(e.$('fx').textContent, BAD_LINK.message); assert.equal(e.$('fr').hidden, false, 'the form stays'); assert.deepEqual(e.went, []);
    const bare = browser(html, { hash: `#reset=${TOKEN}`, history: false }); assert.equal(bare.$('fr').hidden, false, 'without a history the form still shows');
    // Lead's ruling: one full stop behind the token is allowed; any other text behind #reset= says the link is not good any more (which node shows it is not said: any of fm, fx, fc, e).
    const dot = browser(html, { hash: `#reset=${TOKEN}.`, answers: { '/login/reset': { status: 200, json: { ok: true, message: 'Passcode changed. Sign in.' } } } }); assert.equal(dot.$('fr').hidden, false, 'a full stop behind the token still opens the form');
    dot.$('fp').value = NEW; dot.$('fq').value = NEW; await dot.fire('fr', 'fs'); assert.equal(dot.sent[0].body.token, TOKEN, 'the token is sent without the full stop');
    const said = (x) => ['fm', 'fx', 'fc', 'e'].map((id) => x.$(id).textContent).join(' ');
    const two = browser(html, { hash: `#reset=${TOKEN}..` }); assert.equal(two.$('fr').hidden, false, 'S7: two full stops open the form too');
    for (const hash of ['#reset=short', `#reset=${TOKEN}x`, `#reset=${TOKEN.slice(1)}`, `#reset=${TOKEN}&a=1`]) { const x = browser(html, { hash });
      assert.equal(x.$('fr').hidden, true, `no reset form for ${hash}`); assert.deepEqual(x.sent, []); assert.equal(x.$('fa').hidden, false, `the ask card opens for ${hash}`); assert.equal(x.$('fm').textContent, 'This link is not good any more. Ask for a new one.', hash); }
    for (const hash of ['#reset=', '#forgot', '', `#xreset=${TOKEN}`]) { const x = browser(html, { hash });
      assert.equal(x.$('fr').hidden, true, `no reset form for ${hash}`); assert.deepEqual(x.sent, []); }
    for (const b of [a, r, e]) for (const s of b.sent) assert.ok(['/login', '/login/forgot', '/login/reset'].includes(s.path));
  });
}
