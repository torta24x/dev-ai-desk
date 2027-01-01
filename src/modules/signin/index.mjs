// The module "signin" (T-0425): a setting, shown with its status and never disconnected. The sign-in itself is core: signInParts() of signin.mjs
// opens it once, at the start of the desk, and its session sweep stays there. This one only looks; it opens no file of its own.
import { signInState } from '../../signin.mjs';
import { defineModule } from '../contract.mjs';

const look = (ctx) => signInState(ctx.config, { passcodes: ctx.passcodes });
export default defineModule({
  kind: 'signin', label: 'Sign-in', about: 'Who may open the desk; switched in config.json, read at the start', fixed: true,
  fields: [{ key: 'enabled', label: 'On (signIn.enabled in config.json)', type: 'bool', fallback: false, configKey: 'signIn.enabled' }],
  legacy: (config) => ({ on: true, values: typeof config?.signIn?.enabled === 'boolean' ? { enabled: config.signIn.enabled } : {} }),
  async test(values, ctx) { const s = look(ctx); return s.on && !s.why ? { ok: true } : { ok: false, why: s.why ?? 'the sign-in is off', fix: s.fix ?? 'Set signIn.enabled to true in config.json, then start the desk again' }; },
  start: async (ctx) => ({ stop: async () => {}, status: () => { const s = look(ctx); return s.why ? { ok: false, why: s.why, fix: s.fix } : { ok: true, note: s.on ? 'on' : 'off' }; } }),
});
