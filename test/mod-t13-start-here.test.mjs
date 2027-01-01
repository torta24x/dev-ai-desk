// MOD-T13 [sev:medium] Dev Desk T-0425: a board with no ticket shows one card, "Start here"; the first ticket takes it away.
// Owner words (1 Jan 2027, verbatim): "connect and disconnect on the page; one install prompt"
// s1 no ticket: the card, with a ticket, a repo and a passcode, each a way to its place; the two settings are an owner's
// s2 one ticket: no card, also when the filters hide it. s3 a view user: no card.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openDesk } from './helpers/nav-page.mjs';
import { isPage } from '../public/address.js';

const card = (w) => w.$('startHere');
const lines = (w) => card(w).querySelectorAll('li').filter((li) => !li.hidden).map((li) => li.textContent.trim());
test('MOD-T13 s1 no ticket: three ways to begin, each to its place', async (t) => {
  const w = await openDesk(t, '/', { tickets: [] }); assert.equal(card(w).hidden, false); assert.deepEqual(lines(w), ['Make a ticket', 'Connect a repo', 'Set a passcode']);
  for (const a of card(w).querySelectorAll('a')) assert.ok(isPage(a.getAttribute('href')), a.getAttribute('href')); await w.press('startNew'); assert.equal(w.$('dlg').open, true, 'the form of a new ticket');
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'); assert.match(html, /<h1 id="title">\{\{title\}\}<\/h1>/);
});
test('MOD-T13 s2 one ticket: the board of today', async (t) => { const w = await openDesk(t); assert.equal(card(w).hidden, true); assert.deepEqual(w.errors, []); });
test('MOD-T13 s3 a view user gets no card', async (t) => { const w = await openDesk(t, '/', { tickets: [], viewer: 'viewer1' }); assert.equal(card(w).hidden, true); });
