// TBR-T4 + TBR-T5 [sev:high] Dev Desk T-0127 rework r1 (final-r1 F1, F2)
// Owner words (T-0135, 2026-12-14, verbatim): "--f stays Inter" scope = link only, no whole-page look change (fork F7 A).
// TBR-T4 §1 the page mono stack --m does not name IBM Plex Mono (main page keeps its old mono)
// TBR-T5 §1 Google Fonts stylesheet is non-blocking: media="print" onload="this.media='all'", with a noscript fallback
// Seams: text of public/index.html
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HTML = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'index.html'), 'utf8');
const top = HTML.slice(0, HTML.indexOf('</head>'));

test('TBR-T4 §1 --m stack leaves IBM Plex Mono out', () => {
  const m = /--m:([^;}]*)/.exec(top)?.[1] ?? '';
  assert.ok(m.includes('monospace'), '--m declared');
  assert.ok(!/plex/i.test(m), `--m must not name Plex: ${m}`);
});

test('TBR-T5 §1 Google Fonts stylesheet does not block first paint', () => {
  const tag = /<link\b[^>]*href="https:\/\/fonts\.googleapis\.com\/css2\?[^>]*>/.exec(top)?.[0] ?? '';
  assert.ok(tag, 'font stylesheet link present');
  assert.match(tag, /media="print"/);
  assert.match(tag, /onload="this\.media='all'"/);
  const ns = /<noscript>([\s\S]*?)<\/noscript>/.exec(top)?.[1] ?? '';
  assert.ok(/fonts\.googleapis\.com\/css2\?/.test(ns) && /rel="stylesheet"/.test(ns), 'noscript carries the stylesheet');
});
