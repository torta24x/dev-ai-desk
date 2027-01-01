// FGT-T5 [sev:critical] Dev Desk T-0437: the address in the link comes from the owner's config, never from the request.
// Owner words (verbatim): "Forgot the password , please add forgot password option on the page and enable that I will reset and login"
// §1 a false Host, X-Forwarded-Host, Forwarded, and an Origin that public.origins allows never change the link
// §2 public.reset.urlFile wins over public.url, and is read at each send (changed between two asks)
// §3 an address that is http, has a path, has two lines or is empty: refused no_address, no command, and the link is out of the file
// Mutants: build the link from req.headers.host; read urlFile once at the start.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BOTH, SITE, resetDesk } from './fixtures/reset-desk.mjs';

const origin = (job) => JSON.parse(job.stdin).link.split('/login#reset=')[0];

for (const on of BOTH) {
  const way = on ? 'sign-in on' : 'sign-in off';
  test(`FGT-T5 s1 ${way}: headers of the request never change the link`, async (t) => {
    const d = await resetDesk(t, { signInOn: on, edit: (c) => ({ ...c, public: { ...c.public, origins: ['evil.example'] } }) });
    const port = d.port.public; let n = 0;
    const tries = [{ headers: { host: 'evil.example', origin: 'http://evil.example' } }, { headers: { 'x-forwarded-host': 'evil.example' } }, { headers: { forwarded: 'host=evil.example;proto=https' } },
      { headers: { origin: 'https://evil.example', host: '127.0.0.1:' + port } }, { headers: { 'x-forwarded-proto': 'http', 'x-forwarded-host': 'evil.example:8443' } }];
    for (const more of tries) { const { job } = await d.send('owner1', { ip: `198.51.100.${++n}`, ...more }); assert.equal(origin(job), SITE, JSON.stringify(more.headers));
      d.tick(21 * 60_000); } // S4: one sent link a name in 20 minutes
  });
  test(`FGT-T5 s2 ${way}: urlFile wins over public.url and is read at each send`, async (t) => {
    const d = await resetDesk(t, { signInOn: on, block: (dir) => ({ urlFile: join(dir, 'addr.txt') }) }); const file = join(d.dir, 'addr.txt');
    writeFileSync(file, 'https://first.example\n'); assert.equal(origin((await d.send('owner1', { ip: '198.51.100.1' })).job), 'https://first.example');
    writeFileSync(file, 'https://second.example:8443'); assert.equal(origin((await d.send('viewer1', { ip: '198.51.100.2' })).job), 'https://second.example:8443');
  });
  test(`FGT-T5 s3 ${way}: a bad address is refused with no command`, async (t) => {
    const bad = { 'http address': 'http://first.example', 'a path': 'https://first.example/login', 'two lines': 'https://first.example\nhttps://second.example\n', empty: '', 'spaces only': '  \n', 'no scheme': 'first.example', 'a query': 'https://first.example?x=1', 'a port that is no number': 'https://first.example:xx' };
    for (const [name, text] of Object.entries(bad)) {
      const d = await resetDesk(t, { signInOn: on, block: (dir) => ({ urlFile: join(dir, 'addr.txt') }) }); writeFileSync(join(d.dir, 'addr.txt'), text);
      const r = await d.asked('owner1'); assert.equal(r.status, 200, name); assert.equal(d.spawn.jobs.length, 0, `${name}: no command`);
      assert.deepEqual(d.rows().filter((x) => x.action === 'refused').map((x) => [x.name, x.reason]), [['owner1', 'no_address']], name); assert.equal(d.liveLinks(), 0, `${name}: the link is out of the file`);
    }
  });
}
