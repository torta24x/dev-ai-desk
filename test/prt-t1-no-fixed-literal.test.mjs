// PRT-T1 [sev:high] Dev Desk T-0425: no name, path, zone or machine of one house is fixed in the code.
// Owner words (2027-01-01, verbatim): "as of now the dev desk is ... in hard way connected to our Q server, our Mac, our login IDs ... anyone can start using it"
// §1 the program (src, public, bin, scripts, config.example.json), comments left out, has none of the words but those of ALLOW
// §2 ALLOW only shrinks: an entry that no longer hits is red
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { noComments } from './sgn-t2-routes.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WORDS = { QServer: /QServer/, qserver: /(?<![A-Za-z])qserver/, Qserver_IP: /Qserver_IP/, Maple: /Maple/, AC_ERP: /AC_ERP/, 'AC ERP': /AC ERP/, 'my-ops': /my-ops/, 'ag-ci-replay': /ag-ci-replay/, 'Asia/Kolkata': /Asia\/Kolkata/, 'en-IN': /\ben-IN\b/,
  AWS: /\bAWS\b/, agerp: /\bagerp/, 'ac-erp': /\bac-erp/, 'com.maple': /com\.maple/, 'dev.erp.example.com': /dev\.erp\.example\.com/, "'mac'": /['"`]mac(?:\.json)?['"`]/, Mac: /['"`>][^'"`]*\bMac\b/, '.claude': /['"`](?:~\/)?\.claude['"`/]/, '.claude-accounts': /['"`](?:~\/)?\.claude-accounts/ };
const DRY = 'T-0247 dry run in flight', TOOL = 'tool: run by hand for one job, no part of a desk', OWN = 'a program of its own, started with its own options; waits for the next release', ALIAS = 'the one place of the alias and of the defaults of Claude Code',
  CLAUDE = "the folder of Claude Code itself, the same on any machine: a default under a config key";
const row = (reason, file, ...words) => words.map((word) => ({ file, word, reason }));
const ALLOW = [...row(ALIAS, 'src/connectors-contract.mjs', 'qserver', "'mac'", '.claude', '.claude-accounts'),
  ...row(CLAUDE, 'src/config.mjs', '.claude', '.claude-accounts'), ...row(CLAUDE, 'config.example.json', '.claude'), ...row(CLAUDE, 'src/mac-moments.mjs', '.claude'), ...row(CLAUDE, 'src/server.mjs', '.claude'),
  ...row(DRY, 'src/handover-run.mjs', '.claude-accounts'), ...row(DRY, 'src/handover-snapshot.mjs', '.claude'), ...row(DRY, 'src/handover.mjs', '.claude'), ...row(DRY, 'scripts/handover-holds-install.mjs', 'qserver'),
  ...row(OWN, 'src/ag-reporter.mjs', 'qserver', "'mac'", '.claude'), ...row(OWN, 'src/mac-reporter.mjs', 'Qserver_IP', 'my-ops', "'mac'", '.claude'), ...row(OWN, 'scripts/mac-reporter-update.sh', 'Qserver_IP'), ...row(OWN, 'bin/ci-run.mjs', 'qserver'),
  ...row(TOOL, 'scripts/public-safe.mjs', 'AC_ERP', 'my-ops'), ...row(TOOL, 'scripts/t0215-collector-block.mjs', '.claude'), ...row(TOOL, 'scripts/t0215-parity.mjs', '.claude'), ...row(TOOL, 'scripts/t0215-proof.mjs', '.claude'), ...row(TOOL, 'scripts/t0237-round.mjs', "'mac'", '.claude')];
const files = ['config.example.json', ...['src', 'public', 'bin', 'scripts'].flatMap((d) => readdirSync(join(ROOT, d)).filter((f) => /\.(m?js|html|sh|txt)$/.test(f)).map((f) => `${d}/${f}`))];
const code = (file) => { const text = readFileSync(join(ROOT, file), 'utf8'); return /\.m?js$/.test(file) ? noComments(text).replace(/;\s+\/\/ .*$/gm, ';').replace(/\/\*(?!\*?\/)[^\n]*?\*\//g, '') : /\.html$/.test(file) ? noComments(text.replace(/<!--[\s\S]*?-->/g, '')).replace(/\/\*[^\n]*?\*\//g, '') : /\.sh$/.test(file) ? text.replace(/^\s*#.*$/gm, '') : text; };
const hits = files.filter((f) => statSync(join(ROOT, f)).isFile()).flatMap((file) => { const lines = code(file).split('\n'); return Object.entries(WORDS).flatMap(([word, re]) => { const at = lines.findIndex((l) => re.test(l)); return at < 0 ? [] : [{ file, word, line: lines[at].trim().slice(0, 140) }]; }); });
const key = (x) => `${x.file} | ${x.word}`;

test('PRT-T1 §1 the program names nothing of one house', () => {
  const ok = new Set(ALLOW.map(key)); assert.deepEqual(hits.filter((h) => !ok.has(key(h))).map((h) => `${key(h)} | ${h.line}`), []);
});
test('PRT-T1 §2 each entry of ALLOW still hits, says why, and stands there once', (t) => {
  const there = new Set(hits.map(key)); assert.deepEqual(ALLOW.filter((a) => !there.has(key(a))).map(key), []); assert.equal(new Set(ALLOW.map(key)).size, ALLOW.length);
  for (const a of ALLOW) assert.ok(a.reason?.length > 10, key(a)); t.diagnostic(`ALLOW: ${ALLOW.length} entries in ${new Set(ALLOW.map((a) => a.file)).size} files`);
});
