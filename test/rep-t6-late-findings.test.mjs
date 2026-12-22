// REP-T6 (T-0205 review) [sev:low] Server and page agree on a long address, and no text can turn itself round.
// §1 an address that grows over 500 characters when it is encoded gives no link, on both sides · §2 direction marks in what and schedule give no text
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readReports, safeUrl } from '../src/reports.mjs';
import { safeUrl as pageUrl } from '../public/reports.js';

test('§1 the limit holds for the encoded address too, on both sides', () => {
  const grows = 'https://example.com/' + 'é'.repeat(100), fits = 'https://example.com/' + 'é'.repeat(70);
  for (const f of [safeUrl, pageUrl]) { assert.equal(f(grows), null); assert.ok(f(fits).length <= 500); assert.equal(f(f(fits)), f(fits)); }
});
test('§2 a direction mark in what or schedule gives no text; the row stays', (t) => {
  const d = mkdtempSync(join(tmpdir(), 'desk-rep6-')); t.after(() => rmSync(d, { recursive: true, force: true })); const p = join(d, 'reports.json');
  writeFileSync(p, JSON.stringify({ reports: [{ id: 'a', name: 'A', what: 'abc\u202egpj', schedule: 'daily\u2066' }, { id: 'b', name: 'B', what: 'plain', schedule: 'daily' }] }));
  assert.deepEqual(readReports(p).reports.map((r) => [r.id, r.what, r.schedule]), [['a', null, null], ['b', 'plain', 'daily']]);
});
