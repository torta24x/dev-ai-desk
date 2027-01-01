// The Claude module (T-0425): the saved accounts of this machine, the usage of the live one, and the stop at a usage limit.
// It opens what the start of the desk opened, in the same order: accounts, usage, limits. Connectors of the kind Claude are its rows.
import { statSync } from 'node:fs';
import { onlyOf, openAccounts } from '../../accounts.mjs';
import { closable } from '../../accounts-gate.mjs';
import { siteOf } from '../../connectors-contract.mjs';
import { limitsEnabled } from '../../limits-api.mjs';
import { defineModule } from '../contract.mjs';
import { FOLDER } from './folder.mjs';

const PROFILE = 'https://api.anthropic.com/api/oauth/profile', LABEL = 'Claude';
const usageOn = (config) => config?.system?.claudeUsage === true;
// The folders of now: a value of the module (the file wins over the page, as the registry gives them), else those of the desk.
function foldersNow({ values = {}, site, home }) {
  const { claudeDir, accountsDir } = values; if (!claudeDir && !accountsDir) return site;
  const own = siteOf({ paths: { claudeDir: claudeDir ?? site.claudeDir, accountsDir: accountsDir ?? site.accountsDir } }, { home });
  return { ...site, claudeDir: own.claudeDir, accountsDir: own.accountsDir, projectsDir: own.projectsDir, sessionsDir: own.sessionsDir, credentialsFile: own.credentialsFile };
}
const isFolder = (dir) => { try { return statSync(dir).isDirectory(); } catch { return false; } };
const route = (method, path) => ({ method, path, off: 'pass' });

export default defineModule({
  kind: 'claude', label: LABEL, about: 'Saved accounts, usage of the live one, and what to do at a usage limit.', uses: ['sessions'], instances: 'many',
  fields: [
    { key: 'claudeDir', label: 'Claude folder', type: 'path', fallback: `~/${FOLDER}`, configKey: 'paths.claudeDir' },
    { key: 'accountsDir', label: 'Saved accounts folder', type: 'path', configKey: 'paths.accountsDir' },
    { key: 'usage', label: 'Show the usage', type: 'bool', fallback: false, configKey: 'system.claudeUsage' },
    { key: 'limits', label: 'Help at a usage limit', type: 'bool', fallback: false, configKey: 'limits.on' },
  ],
  // On as today: each of the three parts runs by its own key, so a desk with only usage or only limits keeps it.
  // 2027-01-01 (T-0425): and with the handover on, for that one needs this module and ran without a sign-in command.
  legacy: (config) => ({ on: Boolean(config?.loginCommand) || usageOn(config) || limitsEnabled(config) || config?.handover?.enabled === true,
    values: { claudeDir: config?.paths?.claudeDir, accountsDir: config?.paths?.accountsDir, usage: config?.system?.claudeUsage, limits: config?.limits?.on } }),
  async test(values, ctx) {
    const { claudeDir } = foldersNow({ ...ctx, values });
    if (!isFolder(claudeDir)) return { ok: false, why: `the Claude folder is not there: ${claudeDir}`, fix: 'Start Claude Code once as this user, or give the right folder.' };
    const r = await ctx.exec('claude', ['--version']);
    return r.code === 0 ? { ok: true } : { ok: false, why: 'the program claude does not answer', fix: 'Install Claude Code for this user, then start the desk from a shell that finds it.' };
  },
  async start(ctx) {
    const { config, example, today, exec, held, flowDb, store, home, values } = ctx, site = foldersNow(ctx), sessions = ctx.part('sessions');
    const system = { accounts: () => ctx.part('system')?.system?.accounts?.() ?? [] }; // asked at each call, so a switch of System or of CI starts nothing here again
    const ending = new AbortController(), only = onlyOf(config);
    // Connected on the page: the command of the example. On by the file for its usage or limits only: no accounts, as before.
    const loginCommand = config.loginCommand || (usageOn(config) || limitsEnabled(config) ? null : example.loginCommand) || null;
    let opened = null; // the accounts themselves, never the stand-in that says "cannot be read"
    const accounts = loginCommand && today.accountsOrWords(() => opened = openAccounts({ slotsDir: site.accountsDir, only, liveFile: site.credentialsFile, loginCommand, profileUrl: PROFILE, signal: ending.signal }), { dir: site.accountsDir, log: ctx.log });
    try { const n = opened?.sweepLogins(); if (n?.removed + n?.failed > 0) ctx.log(`removed ${n.removed} sign-in folders of an ended desk (${n.failed} could not be removed)`); } catch { /* the module starts all the same */ }

    const asked = { ...config, ...(values.usage === undefined ? {} : { system: { ...config.system, claudeUsage: values.usage } }), ...(values.limits === undefined ? {} : { limits: { ...config.limits, on: values.limits } }) };
    const reader = sessions?.activityReader ?? null, flow = sessions?.flow ?? { credentialsFile: config.flow?.credentialsFile ?? site.credentialsFile };
    // No reader = no folder either: with a folder alone the usage would read all session files inside a request.
    const usage = await today.usageFromConfig(asked, { example, flow, home, activityDir: reader ? sessions.activityDir : null, flowDb, system, topSource: reader?.top ?? (() => null), topStatus: reader?.status ?? null,
      fetch: (url, o = {}) => globalThis.fetch(url, { ...o, signal: AbortSignal.any([ending.signal, o.signal].filter(Boolean)) }) });
    const limits = await today.limitsFromConfig(asked, { example, home, accounts, restarter: sessions?.restarter ?? null, claudeUsage: usage, store, held, exec });

    const gates = Object.fromEntries(Object.entries({ accounts, limits, claudeUsage: usage }).filter(([, v]) => v).map(([k, v]) => [k, closable(v, LABEL)]));
    return {
      part: { accounts: null, limits: null, claudeUsage: null, ...Object.fromEntries(Object.entries(gates).map(([k, g]) => [k, g.door])) },
      busy: () => (opened?.waiting() ? 'a sign-in waits for its code' : null),
      status: () => (accounts && !opened ? { ok: false, why: `the accounts folder cannot be read: ${site.accountsDir}`, fix: 'Make it a folder that this user can read and write (mode 700).' } : { ok: true }),
      // No new call, no wait for an answer from outside, no sign-in; then what is being written gets to its end. Twice: one that ended on its own leaves a look for later.
      async stop() {
        for (const g of Object.values(gates)) g.shut(); ending.abort(); opened?.stopLogins();
        await Promise.all(Object.values(gates).map((g) => g.close())); opened?.stopLogins();
      },
    };
  },
  routes: [route('GET', /^\/api\/accounts$/), route('GET', /^\/api\/accounts\/(?:live|sessions)$/), route('POST', /^\/api\/accounts\/[A-Za-z0-9_-]+\/use$/), route('POST', /^\/api\/accounts\/login$/),
    route('POST', /^\/api\/accounts\/login\/[0-9a-f-]{36}\/code$/), route('POST', /^\/api\/accounts\/restart-sessions$/), route('GET', /^\/api\/limits$/), route('POST', /^\/api\/limits\/(?:save|switch|resume)$/), route('GET', /^\/api\/system\/usage$/)],
  tabs: [{ id: 'accBtn', view: 'accounts', label: 'Accounts' }],
});
