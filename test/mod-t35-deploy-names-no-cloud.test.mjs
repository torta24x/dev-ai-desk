// MOD-T35 [sev:med] Dev Desk T-0425: the deploy line names any server; no word of one cloud in a label, a field, a fault or the page.
// Owner 2027-01-01: every outside link of the desk is a module behind one interface; anybody can connect a server of their own.
// s1 the module and its words; s2 the page, the reader and the writer script; s3 the words of a fault
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { base } from './mod-w2-kit.mjs';
import deploy from '../src/modules/deploy/index.mjs';

const CLOUD = /\b(aws|amazon|ec2|ecs|rds|s3|azure|gcp|google cloud|cloud ?run|vercel|netlify|heroku|render\.com|fly\.io|digital ?ocean|hetzner|linode|cloudflare)\b/i;
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('MOD-T35 s1 the module: no word of one cloud, in code or in words', () => { assert.doesNotMatch(JSON.stringify(deploy), CLOUD); assert.doesNotMatch(read('src/modules/deploy/index.mjs'), CLOUD); assert.match('our AWS server', CLOUD); });
test('MOD-T35 s2 the page, the reader and the writer script', () => { for (const p of ['src/pipeline.mjs', 'public/deploy.js', 'public/deploy.css', 'scripts/pipeline-state.mjs']) assert.doesNotMatch(read(p), CLOUD, p); });
test('MOD-T35 s3 a fault says it for any server', async (t) => { const r = await deploy.test({}, base(t)); assert.equal(r.ok, false); assert.doesNotMatch(JSON.stringify(r), CLOUD); });
