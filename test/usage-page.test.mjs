// T-0117 Trial usage tab: the cards a read draws, and the slim tab bar (views left, Trial usage right).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import { usageView } from '../public/usage.js';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const text = (n) => (n.children?.length ? [...n.children].map(text).join(' ') : String(n.textContent ?? ''));
const all = (n, pred, out = []) => { if (pred(n)) out.push(n); for (const k of n.children ?? []) all(k, pred, out); return out; };
const NOW = Date.parse('2026-12-10T12:00:00Z');
const VIEW = { readAt: '2026-12-10T11:50:00Z', refreshMinutes: 30, orgs: [
  { orgId: 'org-trial-two-alex', company: 'Two Alex', emails: ['alex@example.com'], endsAt: '2026-12-15T18:29:59Z', signIns: 4, internal: 7, failed: 2, lastSignIn: '2026-12-10T10:00:00Z', created: 3, edited: 5, viewed: 12, clicks: 'not tracked', lastActivity: '2026-12-10T11:00:00Z',
    daily: ['04', '05', '06', '07', '08', '09', '10'].map((d, i) => ({ day: `2026-12-${d}`, signIns: i === 6 ? 2 : 0, actions: i === 6 ? 8 : 0, views: i === 5 ? 3 : 0 })) },
  { orgId: 'org-trial-two-raymond', company: null, endsAt: null, signIns: 0, lastSignIn: null, created: 0, edited: 0, viewed: 0, clicks: 'not tracked', lastActivity: null, daily: [] },
] };

test('§1 one card per org with its counters; clicks say not tracked; unused org says so', () => {
  const doc = makeDocument();
  const v = usageView(doc, VIEW, { now: NOW });
  const cards = all(v, (n) => n.dataset?.org);
  assert.deepEqual(cards.map((c) => c.dataset.org), ['org-trial-two-alex', 'org-trial-two-raymond']);
  const stat = (card, k) => text(all(card, (n) => n.dataset?.stat === k)[0]);
  assert.match(stat(cards[0], 'signIns'), /^4 /);
  assert.match(stat(cards[0], 'created'), /^3 /);
  assert.match(stat(cards[0], 'signIns'), /7 by our tests, not counted/);
  assert.match(stat(cards[0], 'failed'), /^2 /);
  assert.match(stat(cards[0], 'edited'), /^5 /);
  assert.match(stat(cards[0], 'viewed'), /^12 /);
  assert.match(stat(cards[0], 'clicks'), /not tracked/);
  assert.match(text(cards[0]), /In use/);
  assert.match(text(cards[0]), /alex@example\.com/, 'the card is titled by the person');
  assert.match(text(cards[1]), /Not used yet/);
  assert.match(text(cards[1]), /org-trial-two-raymond/, 'no company name falls back to the org id');
});

test('§2 seven day bars, the busiest day tallest', () => {
  const doc = makeDocument();
  const card = all(usageView(doc, VIEW, { now: NOW }), (n) => n.dataset?.org === 'org-trial-two-alex')[0];
  const cols = all(card, (n) => n.dataset?.day);
  assert.equal(cols.length, 7);
  const segs = all(cols[6], (n) => /\buseg\b/.test(n.className ?? ''));
  const h = segs.map((s) => parseFloat(s.style.height)).reduce((a, b) => a + b, 0);
  assert.equal(Math.round(h), 100, 'the busiest day fills the bar');
});

test('§3 Refresh button: shows the last read time, calls refresh, disabled while reading', () => {
  const doc = makeDocument();
  let n = 0;
  const v = usageView(doc, VIEW, { now: NOW, onRefresh: () => { n += 1; } });
  assert.match(text(v), /Last read .*\(10 min ago\)/);
  assert.match(text(v), /every 30 min/);
  assert.match(text(usageView(doc, { ...VIEW, refreshMinutes: 180 }, { now: NOW })), /Auto refresh every 3 hours/);
  const btn = all(v, (x) => x.dataset?.testid === 'usage-refresh')[0];
  btn.click();
  assert.equal(n, 1);
  const busy = all(usageView(doc, { ...VIEW, reading: true }, { now: NOW }), (x) => x.dataset?.testid === 'usage-refresh')[0];
  assert.equal(busy.disabled, true);
});

test('§4 a failed read keeps the numbers and says so', () => {
  const v = usageView(makeDocument(), { ...VIEW, error: 'timeout' }, { now: NOW });
  assert.match(text(v), /Last read failed: timeout/);
  assert.equal(all(v, (n) => n.dataset?.org).length, 2);
});

test('§5 slim tab bar: Desk, Threads, Accounts, Trial usage on the left; New ticket on the right (T-0135)', () => {
  const html = readFileSync(join(PUBLIC, 'index.html'), 'utf8');
  const header = /<header>([\s\S]*?)<\/header>/.exec(html)[1];
  const at = (s) => header.indexOf(s);
  assert.ok(at('id="deskTab"') > 0 && at('id="deskTab"') < at('id="actBtn"') && at('id="actBtn"') < at('id="usageTab"'));
  assert.ok(at('id="actBtn"') < at('class="spacer"'), 'view tabs before the spacer');
  assert.ok(at('class="spacer"') < at('id="accBtn"') && at('id="accBtn"') < at('id="newBtn"'), 'T-0449 C1: Accounts moved to the right corner, before New ticket'); // was: Accounts before the spacer
  assert.ok(at('id="usageTab"') < at('class="spacer"') && at('class="spacer"') < at('id="newBtn"'), 'Trial usage on the left, New ticket on the right'); // Δ 2026-12-14 (T-0135) re-pinned by owner ask, owner words 12-14: "Everything else can be on the left side, and ticket can be on the right side again"
  const css = readFileSync(join(PUBLIC, 'usage.css'), 'utf8');
  assert.match(css, /header\{padding:5px 16px/, 'compact header');
  assert.match(html, /href="\/usage\.css"/);
});
