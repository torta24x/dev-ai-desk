// The text of the start of the desk, for the tests that read how it is wired. No test in here. 2027-01-01 (T-0425): the start lies in server.mjs, in the seed
// while it is there, and in the modules; a line that a test looks for may stand in any of them.
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const SRC = new URL('../../src/', import.meta.url), read = (f) => readFileSync(new URL(f, SRC), 'utf8');
export const moduleTexts = () => Object.fromEntries(readdirSync(new URL('modules/', SRC), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? readdirSync(new URL(`modules/${e.name}/`, SRC)).filter((f) => f.endsWith('.mjs')).map((f) => `modules/${e.name}/${f}`) : e.name === 'seed.mjs' ? ['modules/seed.mjs'] : [])).filter((f) => existsSync(new URL(f, SRC))).map((f) => [f, read(f)]));
export const startText = () => [read('server.mjs'), ...Object.values(moduleTexts())].join('\n');
