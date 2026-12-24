// BRN-T50 [sev:med] Dev Desk T-0208 3D view: the drawing kit is copied as it is and named with its licence.
// Owner words (2026-12-22, verbatim): "install /anotomy skill from gitub adn redo teh dev desk branxh as more 3d and more understndable after playwrie change have been done"; "use more meuted color for backround"
// BRN-T50 s1 each copy: our header, then the file of the skill, not one byte changed. s2 the MIT text is there, and README.md names it. s3 the server sends it as plain text. s4 the skill's publish script is used nowhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const at = (p) => new URL(`../${p}`, import.meta.url); const read = (p) => readFileSync(at(p), 'utf8'); const KIT = join(homedir(), '.claude/skills/anatomy');
for (const [file, own] of [['public/anatomy-iso-kit.mjs', 'iso-kit.mjs'], ['public/anatomy-iso.css', 'iso.css']]) {
  test(`BRN-T50 s1 ${file} says where it comes from`, () => { const head = read(file).split('\n')[0]; for (const w of ['github.com/wheresryan22/anatomy', `kit/${own}`, 'MIT', 'Copyright (c) 2026 Ryan', '/ANATOMY-LICENSE.txt', 'Copied unchanged below this line']) assert.ok(head.includes(w), w); });
  test(`BRN-T50 s1 ${file} is the file of the skill`, { skip: existsSync(join(KIT, 'kit', own)) ? false : 'the skill is not on this machine' }, () => { const text = read(file); assert.equal(text.slice(text.indexOf('\n') + 1) === readFileSync(join(KIT, 'kit', own), 'utf8'), true); });
}
test('BRN-T50 s2 the licence text and the README', () => {
  const text = read('public/ANATOMY-LICENSE.txt'); assert.match(text, /^MIT License/); assert.match(text, /Copyright \(c\) 2026 Ryan/); assert.match(text, /The above copyright notice and this permission notice shall be included/); assert.match(text, /WITHOUT WARRANTY OF ANY KIND/);
  const part = read('README.md').split('## Third-party code')[1] ?? ''; for (const w of ['Lucide', 'LUCIDE-LICENSE.txt', 'Anatomy', 'ANATOMY-LICENSE.txt', 'anatomy-iso-kit.mjs', 'anatomy-iso.css']) assert.ok(part.includes(w), w);
});
test('BRN-T50 s3 the server sends the licence as plain text', () => assert.ok(read('src/server.mjs').includes("'/ANATOMY-LICENSE.txt': 'text/plain'"), 'no line for it in ASSETS'));
test('BRN-T50 s4 no file of the page or the scripts names the publish script of the skill', () => { for (const dir of ['public', 'scripts']) for (const f of readdirSync(at(dir))) assert.equal(read(`${dir}/${f}`).includes('publish.mjs'), false, f); });
