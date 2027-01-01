// Module "machines" (T-0425): other machines send their agents to this desk through the inbox door, each with a token of its own.
// The door is on the public listener only and answers before the sign-in (src/inbox-api.mjs). The desk keeps the sha256 of a token, never the token.
// Off = the door answers 404 and no new file comes through it. The files that are there stay and grow old by the rule of the collector.
// A reporter that writes into the inbox folder over ssh does not come through this door: this switch does not stop it.
import { INBOX_PATH, openInbox } from '../../inbox-api.mjs';
import { inboxUrl } from '../../ag-reporter.mjs';
import { LATER, overlay } from '../../connectors-contract.mjs';
import { defineModule } from '../contract.mjs';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const PER_MINUTE = 6;
const TOKEN_FIX = 'give the sha256 of its token as the inbox token of a Server row, then connect again';

// The address in the line: only one that the reporter itself takes, and only signs that mean nothing to a shell.
function goodAddress(address) {
  if (typeof address !== 'string' || !/^https?:\/\/[A-Za-z0-9.:[\]/_~-]+$/.test(address)) return null;
  try { return inboxUrl(address, 'x').replace(/\/api\/inbox\/x$/, ''); } catch { return null; }
}
// What to run on another machine. Never a token and never a name of this desk but its address; docs/remote-machines.md shows the same line.
export const installLine = (address) => `node ag-reporter.mjs --url ${goodAddress(address) ?? 'https://YOUR-DESK'} --machine YOUR-MACHINE --project "YOUR-FOLDER" --token-file "${LATER}"`;

// The config with the connectors of now: a Server row that came after the start of the desk counts at the next connect. The input is not changed.
const configOf = (ctx) => overlay(ctx.config ?? {}, ctx.connectors?.list?.() ?? []);
const addressOf = (ctx, values) => values.address ?? configOf(ctx).public?.url ?? (ctx.connectors?.list?.() ?? []).find((c) => c?.kind === 'public')?.url ?? null;
function openDoor(ctx, values, log) {
  const inbox = configOf(ctx).inbox, perMinute = Number(values.perMinute) > 0 ? Number(values.perMinute) : PER_MINUTE;
  try { return openInbox({ dir: ctx.inboxDir, hashes: inbox?.tokenHashes ?? {}, local: ctx.site?.machine?.id ?? null, old: ctx.site?.old ?? null, perMinute, log }); }
  catch { // the message of openInbox repeats the name, and somebody may have pasted a token there
    throw Object.assign(new Error('a row of inbox.tokenHashes cannot be used'), { fix: 'each row: a machine name that is not reserved (a-z, 0-9, -, max 20) and the sha256 of its token, 64 characters' });
  }
}

export default defineModule({
  kind: 'machines', label: 'Other machines', about: 'Agents of machines that this desk cannot reach, sent to its inbox door.',
  fields: [{ key: 'perMinute', label: 'Sends per machine and minute', type: 'number', fallback: PER_MINUTE, configKey: 'inbox.perMinute' },
    { key: 'address', label: 'Address of this desk, for the install line', type: 'url', configKey: 'public.url' }],
  legacy: (config) => ({ on: isObj(config?.inbox?.tokenHashes) && Object.keys(config.inbox.tokenHashes).length > 0,
    values: { perMinute: config?.inbox?.perMinute, address: config?.public?.url } }),
  test(values, ctx) {
    let door; try { door = openDoor(ctx, values, () => {}); } catch (e) { return { ok: false, why: e.message, fix: e.fix }; }
    if (!door.on) return { ok: false, why: 'no machine has a token', fix: TOKEN_FIX };
    const address = addressOf(ctx, values);
    if (address !== null && !goodAddress(address)) return { ok: false, why: 'a reporter does not send to this address', fix: 'give the https address of this desk (http only for an address of the local network)' };
    return { ok: true };
  },
  start(ctx) {
    const inbox = openDoor(ctx, ctx.values, ctx.log), line = `On another machine: ${installLine(addressOf(ctx, ctx.values))}`;
    return { part: { inbox }, stop: () => inbox.close(),
      status: () => (inbox.on ? { ok: true, note: line } : { ok: false, why: 'no machine has a token', fix: `${line}; ${TOKEN_FIX}`, note: line }) };
  },
  routes: [{ method: 'POST', path: INBOX_PATH, off: 'pass' }],
  // Nothing named: the inbox folder also holds files of the system, reports and sessions modules, and a name here means the whole of it.
  data: [],
});
