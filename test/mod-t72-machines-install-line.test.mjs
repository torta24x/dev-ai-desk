// MOD-T72 [sev:high] Dev Desk T-0425: the row of the module shows the line that connects another machine.
// Owner words (2027-01-01, verbatim): "anyone can start using it"
// s1 the line has the address of this desk, no token, no hash, no machine of this desk · s2 no address, or one that the reporter refuses or that could run something: the placeholder
// s3 the reporter knows every option of the line · s4 docs/remote-machines.md shows the same line
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { hostname } from 'node:os';
import { readFileSync } from 'node:fs';
import def, { installLine } from '../src/modules/machines/index.mjs';
import { readArgs } from '../src/ag-reporter.mjs';
import { LATER } from '../src/connectors-contract.mjs';
import { fakeCtx, openModules } from './mod-kit.mjs';

const HASH = createHash('sha256').update('zz-made-up-token-of-a-test').digest('hex');
const rowOf = async (config, more = {}) => { const m = openModules({ defs: [def], want: { machines: true }, base: fakeCtx({ config, site: { machine: { id: 'local' } }, ...more }) }); await m.startAll(); const [r] = m.list(); await m.stopAll(); return r; };
test('MOD-T72 s1 the address of this desk and no secret', async () => {
  const r = await rowOf({ inbox: { tokenHashes: { 'box-a': HASH } }, public: { url: 'https://desk.example.com/' } }), { note } = r.status;
  assert.ok(note.includes(installLine('https://desk.example.com'))); assert.match(note, / --url https:\/\/desk\.example\.com --machine /); assert.ok(note.includes(`--token-file "${LATER}"`));
  const all = JSON.stringify(r); assert.ok(!all.includes(HASH) && !all.includes(hostname()) && !all.includes('box-a'));
  const none = await rowOf({}, { connectors: { list: () => [{ id: 'c_000000000001', kind: 'public', name: 'web', url: 'https://other.example.com' }] } }); assert.equal(none.status.ok, false); assert.match(none.status.fix, /--url https:\/\/other\.example\.com /, 'a Public row with no port; and the line is there when no machine has a token yet');
});
test('MOD-T72 s2 no address that can be used', () => {
  const plain = installLine(null); assert.match(plain, /--url https:\/\/YOUR-DESK /);
  for (const a of ['', 'desk', 'http://desk.example.com', 'ftp://desk.example.com', 'https://a:b@desk.example.com', 'https://desk.example.com/$(id)', 'https://desk.example.com/?k=zz', 'https://desk.example.com/;id', 7]) assert.equal(installLine(a), plain, String(a));
});
test('MOD-T72 s3 the reporter reads the line', () => {
  const argv = installLine('https://desk.example.com').split(' ag-reporter.mjs ')[1].match(/"[^"]*"|\S+/g).map((x) => x.replace(/"/g, ''));
  const o = readArgs(argv); assert.deepEqual(Object.keys(o).sort(), ['machine', 'project', 'token-file', 'url']); assert.equal(o['token-file'], LATER);
});
test('MOD-T72 s4 the document', () => { assert.ok(readFileSync(new URL('../docs/remote-machines.md', import.meta.url), 'utf8').includes(installLine(null))); });
