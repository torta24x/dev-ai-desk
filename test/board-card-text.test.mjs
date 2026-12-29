// FLW-T53 [sev:high] Dev Desk T-0122: the board card says less: id, title, one summary line, chips.
// Owner words (2026-12-13, verbatim): "reduce the text overall in the tickets".
// FLW-T53 §1 a card holds exactly ctop, ctitle, csum, chips; no path, cblock, cnext, cpause lines.
// FLW-T53 §2 Next and Blocked and the where parts are chips; the blocked chip titles the reason.
// FLW-T53 §3 summary: first line of the owner words, 90 characters at most, left out when it repeats the title, kept when the ticket has no title.
// Red until W2 slice 5 (card) and W3 s1 (cardView.summary) are in.
// Re-pinned 2026-12-29 (T-0324): the owner asked for less text again ("This is too much of text"), so the card is three lines. s1 its children are c1, c2, c3;
//   s2 Blocked is an icon whose title says why, and the state stays in words; s3 the summary left the card for the drawer and the quick look: its rule is held on cardView.
//   The page is read with the card hunks of test/helpers/crd-hunks.mjs, which change nothing once index.html holds them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { withCardHunks } from './helpers/crd-hunks.mjs';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const HTML = withCardHunks(readFileSync(join(PUBLIC, 'index.html'), 'utf8'));
const SCRIPT = /<script>([\s\S]*?)<\/script>/.exec(HTML)[1];
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };

function node(tag) {
  const own = { tag, value: '', options: [], open: false, textContent: '', kids: [], dataset: {}, style: {}, className: '',
    replaceChildren(...k) { own.kids.splice(0, own.kids.length, ...k); if (tag === 'select') { own.options = k; own.value = k[0]?.value ?? ''; } },
    append(...k) { own.kids.push(...k); } };
  own.children = own.kids;
  return new Proxy(own, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => ((t[k] = v), true) });
}
async function runPage(t, store) {
  const server = createDeskServer(store);
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`; const byId = new Map(); const location = { href: '/' };
  const page = { location, console, setInterval: () => 0, setTimeout, clearTimeout, localStorage: { getItem: () => null, setItem: () => {} },
    fetch: (path, opts = {}) => fetch(base + path, opts),
    document: { createElement: (tag) => node(tag), body: node('body'), addEventListener: () => {},
      getElementById: (id) => byId.get(id) ?? byId.set(id, node(id === 'me' ? 'select' : 'div')).get(id) } };
  vm.createContext(page);
  // Δ 2026-12-16 (T-0043 on r14): condget.js (T-0099 W2) joins the page's plain scripts, as page.test.mjs loads it
  for (const f of ['filters.js', 'overlay.js', 'panel.js', 'condget.js']) vm.runInContext(readFileSync(join(PUBLIC, f), 'utf8'), page);
  vm.runInContext(SCRIPT, page);
  for (let i = 0; !byId.get('count')?.textContent; i++) { if (i === 100) throw new Error('no board'); await new Promise((r) => setTimeout(r, 20)); }
  return { byId, panel: page.DeskPanel };
}
const walk = (n, pred, out = []) => { if (n && typeof n === 'object') { if (pred(n)) out.push(n); for (const k of n.kids ?? []) walk(k, pred, out); } return out; };
const textOf = (n) => (typeof n !== 'object' ? String(n) : (n.textContent || '') + (n.kids ?? []).map(textOf).join(''));
const cls = (n, c) => new RegExp(`(^|\\s)${c}(\\s|$)`).test(n.className ?? '');
const cards = (p) => walk(p.byId.get('board'), (n) => cls(n, 'card'));
const cardOf = (p, key) => cards(p).find((c) => textOf(c).includes(key));
const mk = (store, extra) => store.createTicket({ version: 'V', category: 'C', feature: 'F', repo: 'AC_ERP', ...extra }, 'owner');

test('FLW-T53 a card holds exactly three lines c1, c2, c3 and none of the old path, cblock, cnext, cpause lines, no summary and no chips', async (t) => {
  const store = openStore(':memory:', CONFIG); mk(store, { name: 'Look at me', ownerWords: 'first line here\nsecond line' });
  const p = await runPage(t, store); const card = cards(p)[0];
  assert.deepEqual(card.kids.map((k) => String(k.className)), ['cline c1', 'cline c2', 'cline c3']);
  for (const c of ['path', 'cblock', 'cnext', 'cpause', 'csum', 'chips', 'chip']) assert.equal(walk(card, (n) => cls(n, c)).length, 0, `card still has ${c}`);
  assert.match(textOf(card), /T-0001.*Look at me.*Inbox.*Manager/); assert.ok(!textOf(card).includes('first line here'), 'the summary is in the drawer');
  const who = walk(card, (n) => cls(n, 'cwho')); assert.deepEqual(who.map((n) => [n.textContent, n.title]), [['Manager', 'manager']], 'whose move is next is one word');
});

test('FLW-T53 a blocked card has a Blocked mark whose title says why, and keeps its state', async (t) => {
  const store = openStore(':memory:', CONFIG); const tk = mk(store, { name: 'Stuck one', ownerWords: 'needs a file' });
  store.update(tk.key, { fields: { blocker: { what: 'needs DWG sample' } } }, 'owner');
  const p = await runPage(t, store); const card = cardOf(p, tk.key);
  const chip = walk(card, (n) => cls(n, 'cmark') && n.dataset.mark === 'blocked')[0]; assert.ok(chip, 'Blocked mark');
  assert.match(chip.title, /^Blocked: needs DWG sample/); assert.equal(walk(card, (n) => cls(n, 'cstate'))[0].textContent, 'Inbox'); assert.equal(walk(card, (n) => cls(n, 'cblock')).length, 0);
});

test('FLW-T53 the summary is cut to 90 characters with "...", left out when it equals the title, kept when it only starts with it', async (t) => {
  const store = openStore(':memory:', CONFIG);
  const long = mk(store, { name: 'Long one', ownerWords: 'word '.repeat(40).trim() });
  const same = mk(store, { name: 'Same words', ownerWords: 'Same words' });
  const prefix = mk(store, { name: 'Fix', ownerWords: 'Fix the login 500 on the first try' });
  const p = await runPage(t, store);
  const sum = (key) => p.panel.cardView(store.get(key)).summary; assert.equal(walk(p.byId.get('board'), (n) => cls(n, 'csum')).length, 0, 'none on a card');
  assert.equal(sum(long.key).length, 90); assert.ok(sum(long.key).endsWith('...'));
  assert.equal(sum(same.key), '', 'summary equal to the title is left out');
  assert.equal(sum(prefix.key), 'Fix the login 500 on the first try', 'summary that only starts with the title is kept');
});

test('FLW-T53 cardView keeps the summary when the ticket has no title at all (the store names a prompt-only ticket after its words, so this is checked on cardView itself)', () => {
  const ctx = { console }; vm.createContext(ctx); vm.runInContext(readFileSync(join(PUBLIC, 'panel.js'), 'utf8'), ctx);
  const t = { key: 'T-0009', name: null, status: 'inbox', ownerWords: 'Simpler form', fields: {}, createdAt: new Date().toISOString() };
  assert.equal(ctx.DeskPanel.cardView(t).summary, 'Simpler form');
  assert.equal(ctx.DeskPanel.cardView({ ...t, name: '' }).summary, 'Simpler form');
});
