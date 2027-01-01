// The Reports tab as a module (T-0425): the file that the tab reads, in the inbox folder. No timer here.
// scripts/report-runner.mjs is a process of its own: this module does not start it, does not stop it and never touches its files.
// On for every old config: the tab is there on each desk of today, with or without the file.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPORTS_FILE } from '../../reports.mjs';
import { defineModule } from '../contract.mjs';

const fix = `write ${REPORTS_FILE} in the inbox folder of the desk: { "reports": [ { "id", "name", "url" } ] }`;

export default defineModule({
  kind: 'reports', label: 'Reports', about: 'Shows the reports of the list in the inbox folder and their pause and play buttons.',
  legacy: () => ({ on: true, values: {} }),
  test(values, { inboxDir }) {
    let raw; try { raw = JSON.parse(readFileSync(join(inboxDir, REPORTS_FILE), 'utf8')); } catch (e) { return { ok: false, why: e.code === 'ENOENT' ? 'the list of reports is not there yet' : 'the list of reports cannot be read', fix }; }
    return Array.isArray(raw?.reports) ? { ok: true } : { ok: false, why: 'the file holds no list of reports', fix };
  },
  start: (ctx) => ({
    stop() {},
    status: () => ({ ok: true, note: 'the report runner is a process of its own: a disconnect does not stop it' }),
    part: { reportsFile: join(ctx.inboxDir, REPORTS_FILE) },
  }),
  routes: [
    { method: 'GET', path: /^\/api\/reports$/, off: 'pass' },
    { method: 'POST', path: /^\/api\/reports\/switch$/, off: 'pass' },
  ],
  tabs: [{ id: 'repTab', view: 'reports', label: 'Reports' }],
});
