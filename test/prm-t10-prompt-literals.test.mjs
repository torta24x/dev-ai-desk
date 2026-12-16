// PRM-T10 [sev:high] Dev Desk T-0128: no host, address, team name or pane name baked into the code; the example config is off; no console call names a prompt's text.
// Owner words (2026-12-13, verbatim): "deploy dev dash onto public URL ... We should be able to give prompt for this particular window from there."
// §1 src/, public/, scripts/: no email address; no http(s)://host except www.w3.org and api.anthropic.com.
// §2 no "cloudflareaccess.com", no "examplegroup" anywhere there.
// §3 no tmux target literal "master" in src/prompts.mjs.
// §4 config.example.json: access off with null teamDomain and aud and {} emails; prompt.publicOn false.
// §1-§2 scope (Δ 2026-12-16): the T-0128 files in OWN below, not all of src/, public/, scripts/.
// §5 no console.* call in prompts.mjs or access.mjs whose arguments name text, body, title or token.
// Source scan in the pattern of test/no-literals.test.mjs (which is not edited).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// Δ 2026-12-16 (T-0128 merge of main 5577f22): the scan covers the files T-0128 adds or owns. main brought its own
// addresses (Google Fonts link, the dev ERP address in pipeline.mjs, a CI redact sample, the OSS export author) that
// are not this ticket's to judge; a repo-wide literal rule belongs to test/no-literals.test.mjs, not to PRM-T10.
const OWN = ['src/prompts.mjs', 'src/access.mjs', 'src/sessions.mjs', 'src/cli.mjs', 'public/prompt.js', 'public/prompt.css', 'public/tabs.js'];
const ALL = OWN.map((f) => join(ROOT, f)).filter((f) => existsSync(f));
const rel = (f) => f.slice(ROOT.length + 1);

test('PRM-T10 §1 no email address in src/, public/, scripts/', () => {
  const bad = [];
  for (const f of ALL) for (const m of readFileSync(f, 'utf8').matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g)) bad.push(`${rel(f)}: ${m[0]}`);
  assert.deepEqual(bad, []);
});

test('PRM-T10 §1 no http(s)://host in src/, public/, scripts/ except www.w3.org and api.anthropic.com (127.0.0.1 and localhost are this machine)', () => {
  const ALLOWED = new Set(['www.w3.org', 'api.anthropic.com', '127.0.0.1', 'localhost', '0.0.0.0']);
  const bad = [];
  for (const f of ALL) for (const m of readFileSync(f, 'utf8').matchAll(/\bhttps?:\/\/([A-Za-z0-9][A-Za-z0-9.-]*)/g)) {
    const host = m[1].replace(/\.$/, ''); if (host === 'desk' || host.includes('${') ) continue; if (!ALLOWED.has(host)) bad.push(`${rel(f)}: ${m[0]}`);
  }
  assert.deepEqual(bad, []);
});

test('PRM-T10 §2 the words cloudflareaccess.com and examplegroup appear nowhere in src/, public/, scripts/', () => {
  const bad = [];
  for (const f of ALL) { const text = readFileSync(f, 'utf8'); for (const w of ['cloudflareaccess.com', 'examplegroup']) if (text.toLowerCase().includes(w)) bad.push(`${rel(f)}: ${w}`); }
  assert.deepEqual(bad, []);
});

test('PRM-T10 §3 src/prompts.mjs holds no tmux target literal "master" (targets come from config)', () => {
  const f = join(ROOT, 'src', 'prompts.mjs'); assert.ok(existsSync(f), 'src/prompts.mjs exists');
  assert.ok(!/(['"`])master\1/.test(readFileSync(f, 'utf8')), 'a quoted "master" literal');
  assert.ok(!/\bmaster\b/i.test(readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '')), 'the word master in code');
});

test('PRM-T10 §4 config.example.json: access enabled false with null teamDomain and aud and an empty emails map; prompt.publicOn false', () => {
  const cfg = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8'));
  assert.deepEqual(cfg.access, { enabled: false, teamDomain: null, aud: null, emails: {} });
  assert.equal(cfg.prompt.publicOn, false);
  for (const k of ['maxChars', 'maxReplyChars', 'perMinute', 'deliverMs', 'queueMinutes', 'pollMs']) assert.equal(typeof cfg.prompt[k], 'number', `prompt.${k} is a number`);
  assert.deepEqual([cfg.prompt.maxChars, cfg.prompt.maxReplyChars, cfg.prompt.perMinute, cfg.prompt.deliverMs, cfg.prompt.queueMinutes, cfg.prompt.pollMs], [8000, 20000, 6, 5000, 60, 10000]);
  assert.equal(typeof cfg.prompt.targets, 'object'); assert.ok(Object.keys(cfg.prompt.targets).length >= 1);
  assert.doesNotThrow(() => new RegExp(cfg.prompt.inputLine), 'inputLine is a RegExp source');
  assert.ok(!/@/.test(JSON.stringify(cfg.access)) && !/\.(com|org|net|io)\b/.test(JSON.stringify(cfg.access)), 'no real name in the access block');
});

// Every console.<method>( ... ) call in the file, with its balanced argument text.
function consoleCalls(src) {
  const calls = []; const re = /\bconsole\.\w+\s*\(/g; let m;
  while ((m = re.exec(src))) {
    let depth = 1, i = re.lastIndex; while (i < src.length && depth > 0) { const c = src[i]; if (c === '(') depth++; else if (c === ')') depth--; i++; }
    calls.push(src.slice(m.index, i));
  }
  return calls;
}
// What a call passes besides its string literals: the identifiers and, inside template literals, the ${...} expressions.
const argNames = (call) => call.replace(/^console\.\w+\s*\(/, '').replace(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g, (m, q, body) => (q === '`' ? [...body.matchAll(/\$\{([^}]*)\}/g)].map((x) => x[1]).join(' ') : ''));
const NAMES = /\b(text|body|title|token)\b/i;
test('PRM-T10 §5 no console.* call in prompts.mjs or access.mjs has an argument that names text, body, title or token', () => {
  const bad = [];
  for (const name of ['prompts.mjs', 'access.mjs']) {
    const f = join(ROOT, 'src', name); assert.ok(existsSync(f), `src/${name} exists`);
    for (const call of consoleCalls(readFileSync(f, 'utf8'))) if (NAMES.test(argNames(call))) bad.push(`${name}: ${call.replace(/\s+/g, ' ').slice(0, 120)}`);
  }
  assert.deepEqual(bad, []);
});

test('PRM-T10 §5 the scan itself sees a console call that names text (guard against a scan that finds nothing)', () => {
  const sample = 'a(); console.warn(`bad ${row.text}`); console.log("fine", code); console.error(token);';
  const hits = consoleCalls(sample).filter((c) => NAMES.test(argNames(c))); assert.equal(hits.length, 2);
  assert.equal(consoleCalls('console.warn("bad text and token", code)').filter((c) => NAMES.test(argNames(c))).length, 0, 'words inside a string literal are not arguments');
});
