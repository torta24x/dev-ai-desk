// USG-T3 [sev:med] Dev Desk T-0117: opening the Trial usage tab hides the board view tabs (USG-T1 step 01).
// Owner words (T-0117): "a very simple way to know if someone is actually using our product".
// Found by e2e/usage-page.mjs step 01: ci.css sets #tabs{display:flex}, which beats the [hidden] attribute.
// §1 usage.css carries a #tabs[hidden] rule that hides the nav, so the attribute wins whatever else styles #tabs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');

test('USG-T3 s1 #tabs[hidden] is display:none in usage.css', () => {
  const css = readFileSync(join(PUBLIC, 'usage.css'), 'utf8');
  const rule = css.split('}').find((r) => /#tabs\[hidden\]/.test(r.split('{')[0] ?? ''));
  assert.ok(rule, 'no #tabs[hidden] rule');
  assert.match(rule, /display:\s*none/);
});
