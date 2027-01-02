// TBR-T2 [sev:high] Dev Desk T-0135: header on one side, System mount contract, IBM Plex link
// Owner words (T-0135, 2026-12-14, verbatim): "I think we need to move the thread also to a different position. We have buttons on the left and right. It need to be on one side only, so it doesn't bother. We can have the I am the user Heyman to the right side. Everything else can be on the left side, and ticket can be on the right side again."
// TBR-T2 §1 one side: controls left of the one spacer; only I am, New ticket, Sign out right of it (red at 4fd43a7)
// TBR-T2 §2 mount contract for the System page (green by design; guards team 9's mount)
// TBR-T2 §3 IBM Plex font link for the System page, page font --f stays Inter (red at 4fd43a7)
// Δ 2027-01-02 (T-0449, C1): right of the one spacer stands .hright: #count, #upd, #flowSw, I am + #me, My time, Settings, Accounts, New ticket, Sign out; left: title, Views (Board, Activity, Machines, Ship ...), Tools. "It need to be on one side only" holds: one spacer, one right group.
// Seams: text of public/index.html and public/tabs.js
// Delta 2026-12-29 (T-0335, T-0333; owner 12-29 "board need to have its own filter ... rather than filter as a top tab", "We don't need threads for now"): §1 Filters is not in the header, Threads is hidden there. "It need to be on one side only" (T-0135) holds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const HTML = readFileSync(join(PUBLIC, 'index.html'), 'utf8');
const TABS = readFileSync(join(PUBLIC, 'tabs.js'), 'utf8');
const head = /<header>([\s\S]*?)<\/header>/.exec(HTML)?.[1] ?? '';
const at = (s, from = 0) => head.indexOf(s, from);

test('TBR-T2 §1 header: controls left, only I am + New ticket + Sign out right', () => {
  assert.equal(head.split('class="spacer"').length - 1, 1, 'exactly one spacer');
  const sp = at('class="spacer"');
  const order = ['id="title"', 'id="deskTab"', 'id="flowTab"', 'id="sysTab"', 'id="shipTab"', 'id="actBtn"', 'id="usageTab"']; // T-0449 C1: Accounts, #flowSw and #count moved right of the spacer; Ship stands where Deploy stood
  let prev = -1;
  for (const k of order) { const i = at(k); assert.ok(i > prev && i < sp, `${k} left of the spacer, in order`); prev = i; }
  assert.equal(at('id="filtBtn"'), -1, 'Filters stands in the Board'); assert.match(/<button[^>]*id="actBtn"[^>]*>/.exec(head)?.[0] ?? '', /\shidden\b/, 'Threads keeps its place, off');
  const right = head.slice(sp);
  assert.deepEqual([...right.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]), ['count', 'upd', 'flowSw', 'me', 'mtTab', 'mtN', 'setBtn', 'accBtn', 'newBtn', 'outBtn'], 'T-0449 C1: the order of .hright');
  assert.ok(right.indexOf('I am') > -1 && right.indexOf('I am') < right.indexOf('id="me"'), 'I am label before the select');
  assert.match(/<button[^>]*id="outBtn"[^>]*>/.exec(right)?.[0] ?? '', /hidden/);
  const hr = right.indexOf('class="hright"');
  assert.ok(hr > -1 && hr < right.indexOf('id="count"'), 'right group wrapper before its first child #count');
  // T-0449 C2: .hright is no box from 641 px up (display:contents); the spacer takes the free room and so pushes the right group to the right edge (was: .hright{margin-left:auto})
  const UI = readFileSync(join(PUBLIC, 'ui.css'), 'utf8'); assert.match(UI, /body > header \.spacer\{[^}]*flex:\s*1 1 0/); assert.match(UI, /body > header \.hright\{[^}]*display:\s*contents/);
});

test('TBR-T2 §2 System mount contract', () => {
  const views = /<nav class="tabs" aria-label="Views">([\s\S]*?)<\/nav>/.exec(head)?.[1] ?? '';
  const sys = /<button id="sysTab"[^>]*>[^<]*/.exec(views)?.[0] ?? '';
  assert.match(sys, /data-testid="system-tab"/);
  assert.match(sys, />Machines $/); // Δ 2026-12-21 (T-0158): re-pinned by owner 12-21 "refresh rate should be 10s only when someone is watching the page" and "dev desk upgrade for mac , qserver status like htop , btop , pending" (System tab becomes "Machines <n>")
  assert.ok(HTML.includes('<main class="g-page" id="systemMain" hidden data-testid="system-main">'));
  assert.ok(HTML.includes('<link rel="stylesheet" href="/system.css">'));
  assert.ok(HTML.includes("import { mountSystem } from '/system.js'"));
  // Δ 2026-12-21 (T-0158): re-pinned by owner 12-21 "refresh rate should be 10s only when someone is watching the page" and "dev desk upgrade for mac , qserver status like htop , btop , pending": the mount gets the watching gate and the window.
  assert.match(HTML, /mountSystem\(\{ document, root: document\.getElementById\('systemMain'\), api: deskApi,[^)]*\bwatching, win: window \}\)/);
  assert.match(HTML, /pages = mountTabs\(\{(?=[^\n]*\bdual\b)(?=[^\n]*\busage\b)(?=[^\n]*\bsystem\b)[^\n]*\}\);/); // Delta 2026-12-29 (T-0326): was the exact text; the page hands it more now (restore, move). What each tab opens: NAV-T5 s1
  assert.ok(TABS.includes("system: 'sysTab'"));
  assert.ok(TABS.includes('system.show()') && TABS.includes('system.hide()'));
  assert.ok(TABS.includes("$('systemMain').hidden = view !== 'system'"));
});

test('TBR-T2 §3 IBM Plex link for the System page, page font stays Inter', () => {
  const top = HTML.slice(0, HTML.indexOf('</head>'));
  const links = [...top.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]).filter((h) => h.startsWith('https://fonts.googleapis.com/css2?'));
  assert.equal(links.length, 1, 'one Google Fonts stylesheet');
  assert.ok(links[0].includes('IBM+Plex+Sans') && links[0].includes('IBM+Plex+Mono'));
  assert.ok(links[0].endsWith('display=swap'));
  assert.ok(top.includes('<link rel="preconnect" href="https://fonts.googleapis.com"'));
  assert.ok(top.includes('<link rel="preconnect" href="https://fonts.gstatic.com"'));
  assert.match(HTML, /:root\{[^}]*--f:"Inter"/);
});
