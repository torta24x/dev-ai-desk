// The handover module (T-0425): the tab that brings the sessions of this machine to another Claude account. The engine is the one of the
// shell (src/handover-run.mjs), from the same files. A run is a service of its own, so a disconnect never ends one; while a run holds the
// accounts the registry refuses every disconnect, and the look at the hold is the desk's own, whatever the state of this module is.
import { closable } from '../../accounts-gate.mjs';
import { realBox } from '../../handover.mjs';
import { defineModule } from '../contract.mjs';

const LABEL = 'Handover', ID = 'H-[0-9a-f-]+';
const route = (method, path) => ({ method, path, off: 'pass' });

export default defineModule({
  kind: 'handover', label: LABEL, about: 'Moves the open sessions to another Claude account, step by step.', needs: ['sessions', 'claude'],
  legacy: (config) => ({ on: config?.handover?.enabled === true, values: {} }),
  async test(values, ctx) {
    const { exec } = realBox({ home: ctx.home, config: { runsDir: ctx.dataDir }, exec: ctx.exec });
    if ((await exec('tmux', ['-V'])).code !== 0) return { ok: false, why: 'tmux does not answer', fix: 'Install tmux, and start the sessions inside it.' };
    const { stdout } = await exec('systemctl', ['--user', 'is-system-running']);
    return /running|degraded/.test(stdout) ? { ok: true } : { ok: false, why: 'the user services of this machine do not answer', fix: 'A run needs them: type loginctl enable-linger, then sign in again.' };
  },
  async start(ctx) {
    // Opened now and not at the top: only a desk with this module on reads the engine.
    const engine = await (await import('../../handover-run.mjs')).openFromEnv({ exec: ctx.exec }), gate = closable(engine, LABEL);
    return { part: { handover: gate.door, triesFile: engine.triesFile }, status: () => ({ ok: true, note: engine.real ? 'real runs are switched on' : 'dry runs only' }), stop: async () => { await gate.close(); engine.end(); } };
  },
  routes: [route('GET', /^\/api\/handover$/), route('GET', new RegExp(`^/api/handover/${ID}$`)), route('POST', /^\/api\/handover\/(?:start|dry-run)$/),
    route('POST', new RegExp(`^/api/handover/${ID}/(?:continue|abort|accept-all|close|back-out|back|session)$`))],
  tabs: [{ id: 'hoTab', view: 'handover', label: 'Handover' }],
});
