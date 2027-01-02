// APP-T1 [sev:high] the manifest of the installed app, over the wire (T-0446)
// Owner words (voice, 2 January 2027): "like an internal app that can open? Prefer to have an internal app rather than having a dedicated page, but anything works fine in public and private URL both."
// §1 signed out, on 4 desks (local and public, sign-in off and on), 3 titles: status, the 3 headers, the whole object of C3.
// §2 the body is compact JSON made by JSON.stringify (a title with a quote, a less-than sign, an ampersand and an accented letter stays one piece).
// §3 the title is read at each request.
// Mutants: a key more (version); JSON put together by hand; short_name left as PRODUCT.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRODUCT } from '../src/connectors-contract.mjs';
import { fourDesks, KINDS, manifestOf, TITLES } from './helpers/app-kit.mjs';

const want = (t) => (t === undefined ? PRODUCT : t);

for (const [label, title] of TITLES) {
  test(`APP-T1 s1 manifest signed out, title ${label}, on all 4 desks`, async (t) => {
    const desks = await fourDesks(t, { title });
    for (const kind of KINDS) {
      const r = await desks[kind].get('/app.webmanifest');
      assert.equal(r.status, 200, `${kind}: status`);
      assert.equal(r.headers['content-type'], 'application/manifest+json; charset=utf-8', `${kind}: content-type`);
      assert.equal(r.headers['cache-control'], 'no-store', `${kind}: cache-control`);
      assert.equal(r.headers['x-content-type-options'], 'nosniff', `${kind}: nosniff`);
      assert.deepEqual(JSON.parse(r.text), manifestOf(want(title)), `${kind}: the whole object`);
    }
  });
}

test('APP-T1 s2 the body is compact JSON, made by JSON.stringify', async (t) => {
  const desks = await fourDesks(t, { title: TITLES[2][1] });
  for (const kind of KINDS) {
    const r = await desks[kind].get('/app.webmanifest');
    const obj = JSON.parse(r.text);
    assert.equal(r.text, JSON.stringify(obj), `${kind}: no space, no line break outside the values`);
    assert.equal(obj.name, TITLES[2][1]); assert.equal(obj.short_name, TITLES[2][1]);
    assert.equal(Object.keys(obj).length, 9, `${kind}: 9 keys`);
  }
});

test('APP-T1 s3 the title is read at each request', async (t) => {
  const desks = await fourDesks(t, { title: 'First Name Desk' });
  const store = desks['local-off'].store;
  const first = JSON.parse((await desks['local-off'].get('/app.webmanifest')).text);
  assert.equal(first.name, 'First Name Desk');
  let changed = true;
  try { store.config.title = 'Second Name Desk'; } catch { changed = false; }
  if (!changed || store.config.title !== 'Second Name Desk') return t.skip('the config of this store cannot be changed in place; the title read cannot be shown');
  const second = JSON.parse((await desks['local-off'].get('/app.webmanifest')).text);
  assert.equal(second.name, 'Second Name Desk'); assert.equal(second.short_name, 'Second Name Desk');
});
