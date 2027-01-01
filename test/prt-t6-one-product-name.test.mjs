// PRT-T6 [sev:mid] Dev Desk T-0425: the product is called Dev-orch, and the name stands once.
// Owner words (2027-01-01, verbatim): "Dev-orch"
// s1 one constant, PRODUCT of src/connectors-contract.mjs; no other line of the program writes the name, and none writes the old one but those of KEPT
// s2 a desk with no title shows it: the page, the sign-in page, the defaults of the config, the start line (the config of the installer: INS-T2 s4)
// s3 a desk with a title of its own keeps it everywhere, as text
// s4 what a person reads before the first start (README, the install prompt, the docs, package.json) says Dev-orch and not the old name; the repo keeps its name
// s5 no name of one house in any file that is served or read: PRT-T1 holds that list (Maple is on it)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { applyDefaults } from '../src/config.mjs';
import { PRODUCT, siteOf } from '../src/connectors-contract.mjs';
import { startConnectorDesk } from './fixtures/connectors-desk.mjs';
import { noComments } from './sgn-t2-routes.mjs';

const ROOT = join(import.meta.dirname, '..'), OLD = ['Dev', 'Desk'].join(' '), read = (f) => readFileSync(join(ROOT, f), 'utf8');
const files = (dir) => readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
// The text on the cards of a GitHub board is part of what the sync compares: another word there writes every card of every board anew. Licence and first commit: as they were made.
const KEPT = new Set(['src/gh-sync-rules.mjs', 'scripts/export-oss.mjs']);

test('PRT-T6 s1 one constant', () => {
  assert.equal(PRODUCT, 'Dev-orch'); const bare = (f) => (/\.m?js$/.test(f) ? noComments(read(f)).replace(/;\s+\/\/ .*$/gm, ';') : /\.css$/.test(f) ? read(f).replace(/\/\*[\s\S]*?\*\//g, '') : read(f));
  const code = ['src', 'public', 'bin', 'scripts'].flatMap(files).filter((f) => /\.(?:m?js|css|html)$/.test(f)); assert.ok(code.length > 200);
  assert.deepEqual(code.filter((f) => bare(f).includes(PRODUCT)), ['src/connectors-contract.mjs']); assert.deepEqual(code.filter((f) => bare(f).includes(OLD) && !KEPT.has(f)), []); for (const f of KEPT) assert.ok(bare(f).includes(OLD), `${f} needs no row any more`);
});
test('PRT-T6 s2 s3 what a desk shows: the product, or the title of its own', { timeout: 120_000 }, async (t) => {
  assert.equal(siteOf({}).title, PRODUCT); assert.equal(applyDefaults({}).title, PRODUCT); assert.equal(applyDefaults({ title: 'My Desk' }).title, 'My Desk');
  for (const [title, shown] of [[undefined, PRODUCT], ['My <b> Desk', 'My &lt;b&gt; Desk']]) {
    const d = await startConnectorDesk({ signIn: true, withPublic: false, fakes: false, config: title ? { title } : {} }); t.after(() => d.stop()); const login = await d.get('/login', { who: null }), page = await d.get('/', { headers: { cookie: await d.cookie('owner1') } });
    assert.equal(page.status, 200); assert.ok(login.text.includes(`<title>${shown} - sign in</title>`) && login.text.includes(`<h1>${shown}</h1>`)); assert.ok(page.text.includes(`<title>${shown}</title>`) && page.text.includes(`<h1 id="title">${shown}</h1>`)); assert.ok(!/\{\{/.test(page.text.slice(0, 20_000)));
    assert.match(d.log, new RegExp(`^${PRODUCT} on http://127\\.0\\.0\\.1:${d.L}$`, 'm'));
  }
});
test('PRT-T6 s4 what is read before the first start', () => {
  const texts = ['README.md', 'INSTALL-PROMPT.md', ...files('docs').filter((f) => /\.md$/.test(f))]; assert.deepEqual(texts.filter((f) => read(f).includes(OLD)), []); assert.ok(read('README.md').includes(`${PRODUCT} (the repo is called dev-ai-desk)`));
  for (const f of ['README.md', 'INSTALL-PROMPT.md', 'docs/install.md']) assert.ok(read(f).includes(PRODUCT), f); for (const f of ['INSTALL-PROMPT.md', 'docs/install.md']) assert.ok(read(f).includes(`\`${PRODUCT} on http://127.0.0.1:`), `${f}: the start line`);
  const pack = JSON.parse(read('package.json')); assert.ok(pack.description.startsWith(`${PRODUCT}: `)); assert.equal(pack.name, 'dev-ai-desk'); assert.equal(JSON.parse(read('config.example.json')).title, PRODUCT);
});
