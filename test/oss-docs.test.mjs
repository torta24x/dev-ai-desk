// OSS-T04 [sev:high] Dev Desk T-0123: open-source docs, examples and env template are present, plain, linked and complete.
// Owner words (2026-12-13): "keep things structured, organized, documented, well crafted ... an independent repo so that which can be pushed to GitHub and people can start consuming it"
// (a) every owned doc exists, is non-empty and plain ASCII
// (b) LICENSE is MIT with the contributors line
// (c) relative links in docs, CONTRIBUTING and SECURITY resolve
// (d) docs/config.md names every config key (example file, contract C1, keys read in src)
// (e) every DESK_* env name appears in docs/config.md and .env.example
// (f) manager/CLAUDE.example.md exists
// (g) README has no broken links and no ticket keys (todo until phase B)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => readFileSync(join(ROOT, p), 'utf8');
const OWNED = ['LICENSE', 'CONTRIBUTING.md', 'SECURITY.md', 'CHANGELOG.md', '.env.example', 'docs/architecture.md', 'docs/config.md',
  'docs/remote-machines.md', 'docs/public-access.md', 'docs/graph-shapes.md', 'docs/chain-flows.md',
  'examples/launchd/dev-ai-desk-reporter.plist.example', 'examples/tunnel/tunnel-keep.sh.example', 'examples/systemd/dev-ai-desk.service.example'];
const walk = (d, out = []) => {
  for (const n of readdirSync(join(ROOT, d))) {
    const rel = d ? `${d}/${n}` : n;
    if (n === 'node_modules' || n === '.git') continue;
    if (statSync(join(ROOT, rel)).isDirectory()) walk(rel, out); else out.push(rel);
  }
  return out;
};
const C1_KEYS = ['title', 'tagline', 'flow.localMachine', 'flow.modelExceptions', 'paths.claudeDir', 'paths.accountsDir', 'paths.chainFlowFile'];
const C1_ENV = ['DESK_HOME', 'DESK_CONFIG', 'DESK_DB', 'DESK_PORT', 'DESK_URL', 'DESK_USER', 'DESK_REPORT_HOST', 'DESK_REPORT_INBOX',
  'DESK_REPORT_MACHINE', 'DESK_E2E_HOST', 'DESK_E2E_DIR', 'DESK_OSS_DENY', 'DESK_OSS_DIR'];

test('OSS-T04a owned files exist, are non-empty and plain ASCII', () => {
  for (const f of OWNED) {
    assert.ok(existsSync(join(ROOT, f)), `${f} missing`);
    const t = rd(f);
    assert.ok(t.trim().length > 0, `${f} empty`);
    assert.ok(!/[^\x00-\x7f]/.test(t), `${f} has non-ASCII`);
  }
});

test('OSS-T04b LICENSE is MIT with the contributors line', () => {
  const t = rd('LICENSE');
  assert.match(t, /^MIT License/);
  assert.ok(t.includes('Copyright (c) 2026 Dev Desk contributors'));
  assert.ok(t.includes('Permission is hereby granted, free of charge'));
});

const linksOf = (file) => {
  const dir = dirname(file);
  return [...rd(file).matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1])
    .filter((l) => !/^([a-z]+:|#|mailto:)/i.test(l))
    .map((l) => ({ l, path: join(dir, l.split('#')[0]) }));
};

test('OSS-T04c relative links in docs, CONTRIBUTING and SECURITY resolve', () => {
  const files = [...OWNED.filter((f) => f.endsWith('.md'))];
  for (const f of files) for (const { l, path } of linksOf(f)) assert.ok(existsSync(join(ROOT, path)), `${f}: broken link ${l}`);
});

test('OSS-T04d docs/config.md names every config key', () => {
  const doc = rd('docs/config.md');
  const example = Object.keys(JSON.parse(rd('config.example.json')));
  const fromSrc = new Set();
  for (const f of readdirSync(join(ROOT, 'src')).filter((n) => n.endsWith('.mjs')))
    for (const m of rd(`src/${f}`).matchAll(/\bconfig\.([A-Za-z]\w*)/g)) if (!['example', 'json', 'mjs', 'md'].includes(m[1])) fromSrc.add(m[1]);
  const esc = (k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const k of new Set([...example, ...C1_KEYS, ...fromSrc])) assert.ok(new RegExp(`(\\| ${esc(k)} \\||^## ${esc(k)}$)`, 'm').test(doc), `docs/config.md misses key ${k} as a table cell or heading`);
});

test('OSS-T04e every DESK_* name is in docs/config.md and .env.example', () => {
  const names = new Set(C1_ENV);
  for (const dir of ['src', 'scripts']) {
    if (!existsSync(join(ROOT, dir))) continue;
    for (const f of walk(dir).filter((n) => n.endsWith('.mjs'))) for (const m of rd(f).matchAll(/DESK_[A-Z0-9_]+/g)) names.add(m[0]);
  }
  const doc = rd('docs/config.md'), env = rd('.env.example');
  for (const n of names) {
    assert.ok(doc.includes(n), `docs/config.md misses ${n}`);
    assert.ok(env.includes(n), `.env.example misses ${n}`);
  }
});

test('OSS-T04f manager/CLAUDE.example.md exists (written by W1)', () => {
  assert.ok(existsSync(join(ROOT, 'manager/CLAUDE.example.md')));
});

test('OSS-T04g README links resolve and carries no ticket key', { todo: 'phase B: README rewrite' }, () => {
  const t = rd('README.md');
  assert.ok(!/T-\d{4}/.test(t), 'README names a ticket key');
  for (const { l, path } of linksOf('README.md')) assert.ok(existsSync(join(ROOT, path)), `README: broken link ${l}`);
});

test('OSS-T04h .env.example has no live assignment', () => {
  for (const line of rd('.env.example').split('\n')) assert.ok(!/^\s*[A-Z_]+=/.test(line), `live line in .env.example: ${line}`);
  assert.ok(/uncomment/i.test(rd('.env.example')));
});

// Owner 2026-12-14: "name career-desk for repor based on carrer ops and dev-ai-desk for our dev desk"
test('OSS-T04i the repo is named dev-ai-desk: package, README title, clone paths, example file names', () => {
  assert.equal(JSON.parse(rd('package.json')).name, 'dev-ai-desk');
  assert.equal(rd('README.md').split('\n')[0], '# dev-ai-desk');
  for (const f of ['.env.example', 'CONTRIBUTING.md', 'docs/remote-machines.md', 'docs/public-access.md',
    'examples/launchd/dev-ai-desk-reporter.plist.example', 'examples/systemd/dev-ai-desk.service.example']) {
    assert.ok(existsSync(join(ROOT, f)), `${f} missing`);
    assert.ok(!/\/path\/to\/dev-desk\b/.test(rd(f)), `${f} still names /path/to/dev-desk`);
  }
  assert.ok(rd('.env.example').includes('/path/to/dev-ai-desk/'));
  for (const old of ['examples/launchd/dev-desk-reporter.plist.example', 'examples/systemd/dev-desk.service.example'])
    assert.ok(!existsSync(join(ROOT, old)), `${old} should be renamed`);
});
