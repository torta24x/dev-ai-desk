// TOP-T13 [sev:high] Dev Desk T-0449 slice 1: the keys of the tab rows. The header ring skips the Ship strip; the strip is a ring of its own.
// Owner words (2027-01-02, verbatim): "deployment, uh, report, and doc can be merged into one with subtabs."
// Contract C3 Keys: "shell.js `tabButtons` takes only `.tabs` bars inside `body > header`. The strip is its own ring: ArrowLeft, ArrowRight, Home, End move among the sub-tabs that show; the open sub-tab has `tabindex="0"`, the others "-1"."
// Contract C1: "#mtTab, #setBtn, #accBtn ... are no longer children of a `.tabs` nav, so they leave the arrow ring; Tab reaches them." check-r1 R3: "the Ship strip is its own ring ... Not one ring."
// Old tests that follow: DSK-T09 / SHIP-T09 (the ring skips a hidden or modoff tab) keep their asserts.
// TOP-T13 s1 the header ring never lands on a sub-tab, nor on Settings, Accounts, My time. s2 the strip ring: Left, Right, Home, End over the sub-tabs that show. s3 roving tabindex.
// Mutant: one ring over both (s1 red: ArrowRight from Handover reaches Deploy or the strip keys reach the header).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bar } from './helpers/top-shell.mjs';
import { mountShip } from '../public/tabs.js';
// The strip ring lives in mountShip (public/tabs.js); C3 names the behaviour, not the file. So s2 and s3 mount it next to the shell.
const withShip = (b) => mountShip({ document: b.doc, storage: null, Observer: null });

const OUT = ['depTab', 'repTab', 'docsTab', 'mtTab', 'setBtn', 'accBtn', 'newBtn', 'outBtn'];
const id = (n) => n.getAttribute('id');
async function key(b, target, k) { target.focus(); await b.doc.fire(target, 'keydown', { key: k }); return b.doc.activeElement; }

test('TOP-T13 s1 the header ring walks Board..Handover, Trial usage and back; it never lands on a sub-tab or a right-hand button', async () => {
  const b = bar(); b.mount(); let at = b.tabs.deskTab; const seen = [id(at)];
  for (let i = 0; i < 12; i++) { at = await key(b, at, 'ArrowRight'); seen.push(id(at)); }
  for (const o of OUT) assert.ok(!seen.includes(o), `ArrowRight landed on ${o}: ${seen}`);
  assert.deepEqual(seen.slice(0, 9), ['deskTab', 'flowTab', 'sysTab', 'brTab', 'ciTab', 'shipTab', 'hoTab', 'usageTab', 'deskTab'], 'the ring');
  at = await key(b, b.tabs.deskTab, 'ArrowLeft'); assert.equal(id(at), 'usageTab', 'wraps left'); assert.equal(id(await key(b, b.tabs.flowTab, 'Home')), 'deskTab'); assert.equal(id(await key(b, b.tabs.flowTab, 'End')), 'usageTab');
  b.tabs.brTab.hidden = true; b.tabs.ciTab.classList.add('modoff'); assert.equal(id(await key(b, b.tabs.sysTab, 'ArrowRight')), 'shipTab', 'hidden and modoff tabs are skipped');
  for (const o of ['mtTab', 'setBtn', 'accBtn']) assert.equal(id(await key(b, b[o === 'mtTab' ? 'mt' : o === 'setBtn' ? 'set' : 'acc'], 'ArrowRight')), o, `${o} is no part of any ring: the key does not move the focus off it`);
});

test('TOP-T13 s2 the strip ring: Right, Left, Home, End over the sub-tabs that show, with a wrap, and never into the header', async () => {
  const b = bar(); b.mount(); withShip(b); const s = b.sub;
  assert.equal(id(await key(b, s.depTab, 'ArrowRight')), 'repTab'); assert.equal(id(await key(b, s.repTab, 'ArrowRight')), 'docsTab'); assert.equal(id(await key(b, s.docsTab, 'ArrowRight')), 'depTab', 'wraps');
  assert.equal(id(await key(b, s.depTab, 'ArrowLeft')), 'docsTab', 'wraps left'); assert.equal(id(await key(b, s.docsTab, 'ArrowLeft')), 'repTab'); assert.equal(id(await key(b, s.repTab, 'Home')), 'depTab'); assert.equal(id(await key(b, s.repTab, 'End')), 'docsTab');
  s.repTab.classList.add('modoff'); assert.equal(id(await key(b, s.depTab, 'ArrowRight')), 'docsTab', 'a module that is off is skipped'); s.docsTab.hidden = true; assert.equal(id(await key(b, s.depTab, 'ArrowRight')), 'depTab', 'one left: itself'); assert.equal(id(await key(b, s.depTab, 'End')), 'depTab');
  s.docsTab.hidden = false; s.repTab.classList.remove('modoff'); assert.equal(id(await key(b, s.depTab, 'End')), 'docsTab');
  for (const k of ['ArrowRight', 'ArrowLeft', 'Home', 'End']) assert.ok(['depTab', 'repTab', 'docsTab'].includes(id(await key(b, s.repTab, k))), `${k} stays in the strip`);
});

test('TOP-T13 s3 roving tabindex: in the strip the open sub-tab has 0 and the others -1; in the header the open tab has 0 and the strip is not touched by it', async () => {
  const b = bar(); const shell = b.mount(); const ship = withShip(b); const sh = { refresh() { shell.refresh(); ship.sync(); } }; b.sub.repTab.setAttribute('aria-selected', 'true'); b.tabs.shipTab.setAttribute('aria-selected', 'true'); b.tabs.deskTab.setAttribute('aria-selected', 'false'); sh.refresh();
  assert.deepEqual(['depTab', 'repTab', 'docsTab'].map((k) => b.sub[k].getAttribute('tabindex')), ['-1', '0', '-1']);
  assert.equal(b.tabs.shipTab.getAttribute('tabindex'), '0', 'Ship is the open tab of the header ring'); for (const k of ['deskTab', 'flowTab', 'hoTab', 'usageTab']) assert.equal(b.tabs[k].getAttribute('tabindex'), '-1', k);
  b.sub.repTab.setAttribute('aria-selected', 'false'); b.sub.docsTab.setAttribute('aria-selected', 'true'); sh.refresh(); assert.deepEqual(['depTab', 'repTab', 'docsTab'].map((k) => b.sub[k].getAttribute('tabindex')), ['-1', '-1', '0']);
  for (const k of ['mtTab', 'setBtn', 'accBtn']) assert.equal(b[k === 'mtTab' ? 'mt' : k === 'setBtn' ? 'set' : 'acc'].getAttribute('tabindex'), null, `${k} is left to the Tab key`);
});
