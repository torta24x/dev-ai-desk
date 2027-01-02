// FLW-T60 [sev:medium] Dev Desk T-0122 final r2 R3 + R2: header and System tab agree on the Mac; the e2e step counter cannot lie.
// Owner words: technical gate (final r2 R3 and R2), no owner words. FLW-T20's three header words are unchanged.
// FLW-T60 a chain-flow mac() carries stale on one clock (config.system.staleMs, default 90000); the 90-180 s window is stale.
// FLW-T60 b header words: synced; not reporting for missing word or stale; waiting only for a fresh Mac with another word.
// FLW-T60 c e2e/desk-revamp-page.mjs counts steps as they run and exits on passed < total.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PINNED_SITE, withPins } from './fixtures/pins.mjs'; // T-0425: this test holds what OUR desk shows
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDeskChainFlow } from '../src/chainflow-api.mjs';
import { mountFlowSwitch } from '../public/flowswitch.js';
import { makeDocument } from './fake-dom.mjs';
globalThis.DeskSite = PINNED_SITE; // as index.html does with the board answer of our desk

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function rig(config = {}) {
  const tmp = mkdtempSync(join(tmpdir(), 'mc-'));
  const home = join(tmp, 'home'), inboxDir = join(tmp, 'inbox'); mkdirSync(join(home, '.claude', 'hooks'), { recursive: true }); mkdirSync(inboxDir, { recursive: true });
  writeFileSync(join(home, '.claude', 'hooks', 'chain-flow'), 'medium\n');
  const macFile = join(inboxDir, 'mac.json');
  const age = (s, body = { machine: 'mac', chainFlow: 'medium' }) => { writeFileSync(macFile, JSON.stringify(body)); const d = new Date(Date.now() - s * 1000); utimesSync(macFile, d, d); };
  return { cf: openDeskChainFlow({ config: withPins(config), home, dataDir: tmp, inboxDir }), age };
}

test('FLW-T60 a mac() carries stale; 100 s old is stale on the shared 90 s clock, 60 s is not; config.system.staleMs moves both', () => {
  const r = rig();
  r.age(60); assert.equal(r.cf.mac().stale, false); assert.equal(r.cf.mac().synced, true);
  r.age(100); assert.equal(r.cf.mac().stale, true); assert.equal(r.cf.mac().synced, false);
  r.age(200); assert.equal(r.cf.mac().stale, true);
  const wide = rig({ system: { staleMs: 300000 } });
  wide.age(200); assert.equal(wide.cf.mac().stale, false); assert.equal(wide.cf.mac().synced, true);
  const tight = rig({ system: { staleMs: 30000 } });
  tight.age(40); assert.equal(tight.cf.mac().stale, true);
  assert.deepEqual(rig().cf.mac(), { flow: null, at: null, synced: false }); // no file: unchanged shape (FLW-T16)
});

async function word(mac, flow = 'medium') {
  const document = makeDocument(); const el = document.createElement('span'); document.body.append(el);
  mountFlowSwitch({ document, el, call: async () => ({ flow, canSwitch: true, pinned: false, mac }), schedule: () => () => {} });
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  // T-0449 C5: the Mac word is the status row of the menu; one press on the button opens it
  await el.querySelector('[data-flow-chip]').click(); for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  const menu = document.getElementById('flowMenu'); return (menu.querySelector('[data-flow-mac]') ?? menu.querySelector('[role="status"]')).textContent;
}
test('FLW-T60 header words: stale or no word is not reporting, fresh with another word is waiting, equal is synced', async () => {
  assert.equal(await word({ flow: 'medium', stale: true, synced: false }, 'medium'), 'Mac not reporting');
  assert.equal(await word({ flow: 'medium', stale: true, synced: false }, 'advanced'), 'Mac not reporting');
  assert.equal(await word({ flow: null, stale: false, synced: false }), 'Mac not reporting');
  assert.equal(await word({ flow: 'medium', stale: false, synced: false }, 'advanced'), 'Mac waiting');
  assert.equal(await word({ flow: 'medium', stale: false, synced: true }), 'Mac synced');
});

test('FLW-T60 desk-revamp e2e counts steps inside step() and exits on passed < total', () => {
  const src = readFileSync(join(ROOT, 'e2e/desk-revamp-page.mjs'), 'utf8');
  assert.match(src, /async function step\([^)]*\) \{ total\+\+;/);
  assert.doesNotMatch(src, /passed < \d+|of \d+`/);
  assert.match(src, /process\.exit\(passed < total \? 1 : 0\)/);
  assert.match(src, /passed} of \$\{total}/);
});
