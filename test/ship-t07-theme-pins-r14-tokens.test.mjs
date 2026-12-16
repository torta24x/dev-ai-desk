// SHIP-T07 [sev:med] Dev Desk ship 12-16: every token an OS dark media query sets is pinned to the desk theme (T-0120).
// Owner words (12-16): "Compplete all pending task for dev desk from the baord , quick , mass agents , ci and deploy".
// §1 T-0120 theme.css re-pins the scoped tokens of .dual, .act, .usage to data-theme. r14 added .sysmain (T-0122/T-0134)
//    and the --q-* group tokens on .act (T-0132) under prefers-color-scheme only: a dark desk on a light OS drew light-mode
//    colours (about 3:1) on the dark surface, and the Day theme on a dark OS the reverse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUB = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const theme = readFileSync(join(PUB, 'theme.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const pinned = (prefix, scope, tok) => [...theme.matchAll(/([^{}]+)\{([^}]*)\}/g)]
  .some((m) => m[1].trim().split(',').map((s) => s.trim()).includes(`${prefix}${scope}`) && new RegExp(`${tok}\\s*:`).test(m[2]));

test('SHIP-T07 §1 each --token set in a prefers-color-scheme:dark scope rule is set by theme.css for both desk themes', () => {
  const miss = [];
  for (const f of readdirSync(PUB).filter((n) => n.endsWith('.css') && n !== 'theme.css')) {
    const css = readFileSync(join(PUB, f), 'utf8');
    for (const m of css.matchAll(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*(\.[\w-]+)\s*\{([^}]*)\}/g)) {
      const scope = m[1];
      for (const t of m[2].matchAll(/(--[\w-]+)\s*:/g)) {
        for (const prefix of ['html ', 'html[data-theme="light"] ', 'html[data-theme="warm"] ']) if (!pinned(prefix, scope, t[1])) miss.push(`${f} ${prefix}${scope} ${t[1]}`);
      }
    }
  }
  assert.deepEqual(miss, []);
});
