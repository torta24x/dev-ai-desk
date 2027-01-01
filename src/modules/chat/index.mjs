// Chat and prompts (T-0425): the Prompts tab and the chat panel of the Branches page, as one module with one switch.
// 2027-01-01 (T-0425): after a disconnect has answered not one more key goes into a tmux window. Three steps: nothing new begins,
// what is half typed gets its Enter within the time of a stop, and then the door to tmux shuts for good.
import { openPrompts, promptTargets } from '../../prompts.mjs';
import { paneTakesKeys } from '../../sessions.mjs';
import { LIMITS, defineModule } from '../contract.mjs';

const GRACE_MS = LIMITS.stopMs - 1000; // the registry gives a stop LIMITS.stopMs; this ends before it
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const say = (ok, why, fix) => (ok ? { ok: true } : { ok: false, why, fix });

// The window of the first target of the example is the one field; a list of targets in config.json stays a list.
const targetName = (example) => Object.keys(example?.prompt?.targets ?? {})[0] ?? 'manager';
// config.json with the values of the page in it, and the defaults of the example under the prompt block, as the desk has always made it.
function configOf({ config, example, values }) {
  const given = { ...(example.prompt ?? {}), ...(config.prompt ?? {}) }, own = isObj(config.prompt?.targets);
  return { ...config, access: config.access ?? { enabled: false }, chat: { ...(config.chat ?? {}), enabled: values.chat ?? false },
    prompt: { ...given, enabled: values.prompts ?? false, ...(!own && values.window ? { targets: { [targetName(example)]: values.window } } : {}) } };
}
// The one door to tmux. Shut: nothing starts any more but the removal of a paste buffer, which puts no byte into a window.
function tmuxDoor(exec) {
  let shut = false, under = 0;
  return { shut: () => { shut = true; }, under: () => under,
    exec: async (cmd, args, ...more) => { if (shut && args?.[0] !== 'delete-buffer') return { code: 1, stdout: '', stderr: 'chat is off' }; under++; try { return await exec(cmd, args, ...more); } finally { under--; } } };
}
// The reader of Branches of this moment: it may be opened again while the chat runs, so nobody keeps an old one.
function readerOf(hold) {
  const now = () => hold?.now?.()?.branches ?? null; if (!now()) return null;
  return new Proxy({}, { get: (_, key) => { const r = now(); if (!r) return key === 'enabled' ? false : undefined; return typeof key !== 'string' || key === 'then' ? undefined : typeof r[key] === 'function' ? (...a) => r[key](...a) : r[key]; } });
}

async function start(ctx) {
  const config = configOf(ctx), site = ctx.site ?? {}, tmux = tmuxDoor(ctx.exec), kindOf = ctx.kindOf ?? undefined;
  // While it ends, it is held: nothing new is typed, and what waits stays queued.
  let ending = null, prompts = null, chat = null; const held = () => (ending ? 'ending' : ctx.held?.() ?? null);
  const end = () => (ending ??= (async () => {
    await null; // from here on held() says so to everybody
    chat?.shut(); prompts?.shut(); let timer;
    await Promise.race([Promise.allSettled([prompts?.idle(), chat?.idle()]), new Promise((r) => { timer = setTimeout(r, GRACE_MS); })]); clearTimeout(timer);
    tmux.shut(); const under = tmux.under(); chat?.close(); prompts?.close();
    if (under) throw new Error('a call to tmux did not end in time; what it holds may still arrive');
  })());
  ctx.onStop(end); // also when start itself fails or takes too long
  prompts = openPrompts({ kindOf, file: ctx.dbFile, config, store: ctx.store, exec: tmux.exec, passcodes: ctx.passcodes, takesKeys: (target) => paneTakesKeys(tmux.exec, target), held });
  const branches = readerOf(ctx.part('repos')?.branchesHold);
  if (config.chat.enabled === true && branches) {
    const { openChat } = await import('../../chat-api.mjs'); if (ending) throw new Error('stopped while it started');
    // ctx.execIn: a test gives the one of its own tmux socket; on a desk the pane uses its own
    chat = openChat({ kindOf, config, example: ctx.example, file: ctx.dbFile, dataDir: ctx.dataDir, home: ctx.home, projectsDir: ctx.config.flow?.projectsDir ?? ctx.config.activityDir ?? site.projectsDir, sessionsDir: site.sessionsDir,
      flowDb: ctx.flowDb, branches, passcodes: ctx.passcodes, exec: tmux.exec, ...(ctx.execIn ? { execIn: ctx.execIn } : {}), held });
  }
  const every = Number(config.prompt.deliverMs); ctx.every('deliver', every > 0 ? every : 5000, () => prompts.deliver());
  const status = () => {
    if (config.chat.enabled === true && branches && !chat) return say(false, 'the chat did not open: its files cannot be closed to others', 'The log of the desk names the file; give it back to the user of the desk, then connect again');
    return { ok: true, note: `prompts ${config.prompt.enabled ? 'on' : 'off'}, chat ${chat ? 'on' : config.chat.enabled === true ? 'waits for Repos and branches' : 'off'}` };
  };
  return { stop: end, status, part: { prompts, chat } };
}

async function test(values, ctx) {
  const config = configOf({ config: ctx.config ?? {}, example: ctx.example ?? {}, values: { ...values } });
  try { promptTargets(config.prompt); if (config.chat.enabled === true) (await import('../../chat-api.mjs')).chatConfig(config, ctx.example ?? {}, ctx.home); }
  catch (e) { return say(false, e.message, 'Correct this value, then test again'); }
  const r = await Promise.resolve().then(() => ctx.exec('tmux', ['-V'])).catch(() => null);
  return say(r?.code === 0, 'tmux does not answer', 'Install tmux on the desk machine');
}

export default defineModule({
  kind: 'chat', label: 'Chat and prompts', about: 'Prompts to the manager and the chat with a running Claude session',
  needs: ['sessions'], uses: ['repos'],
  fields: [
    { key: 'prompts', label: 'Prompts tab', type: 'bool', fallback: false, configKey: 'prompt.enabled' },
    { key: 'window', label: 'tmux window of the manager', type: 'text', configKey: 'prompt.targets' },
    { key: 'chat', label: 'Chat on the Branches page', type: 'bool', fallback: false, configKey: 'chat.enabled' },
  ],
  // The prompts run on every desk of today, switched on or not: the switch is prompt.enabled.
  legacy: (config, example) => ({ on: true, values: { prompts: config.prompt?.enabled, window: config.prompt?.targets?.[targetName(example)], chat: config.chat?.enabled } }),
  test, start,
  routes: ['GET', 'POST'].flatMap((method) => [{ method, path: /^\/api\/prompts(?:\/.*)?$/, off: 'pass' }, { method, path: /^\/api\/chat(?:\/.*)?$/, off: 'pass' }]),
  tabs: [{ id: 'promptTab', view: 'prompt', label: 'Prompts' }], jobs: [{ name: 'deliver', everyMs: 5000 }], data: [],
});
