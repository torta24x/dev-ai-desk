// Notify (T-0425): one message to the webhook of the Notify connector when a ticket starts to wait for the owner. One try, 10 s; nothing waits for it
// and nothing of it can fail a move. The address is a secret: a failure is one line a minute with a word of our own.
import { postHook } from './connector-tests.mjs';

export function openNotify({ connectors, fetch = globalThis.fetch, log = console.error, now = Date.now }) {
  let saidAt = -Infinity; const say = (why) => { if (now() - saidAt >= 60_000) { saidAt = now(); log(`notify: not sent (${why})`); } };
  // 2027-01-01 (T-0425): stop: no message begins any more; one under way has graceMs to arrive and is then ended.
  let stopped = false; const flying = new Set(), cut = new AbortController(), call = (url, o) => fetch(url, { ...o, signal: o.signal ? AbortSignal.any([o.signal, cut.signal]) : cut.signal });
  async function tell(ticket) {
    try {
      const c = connectors.list().find((x) => x.kind === 'notify'); if (!c || connectors.secrets.state(c.id, 'url') !== 'set') return;
      const name = String(ticket?.name ?? '').replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').trim().slice(0, 80);
      const r = await connectors.secrets.withSecret(c.id, 'url', (url) => postHook(url, `${ticket?.key} waits for the owner${name ? `: ${name}` : ''}`, { fetch: call })); if (!r.ok && !cut.signal.aborted) say(r.why);
    } catch { say('failed'); }
  }
  return {
    async waiting(ticket) { if (stopped) return; const work = tell(ticket); flying.add(work); await work; flying.delete(work); },
    async stop(graceMs) {
      stopped = true; if (!flying.size) return; let timer; const all = Promise.all(flying);
      await Promise.race([all, new Promise((r) => { timer = setTimeout(r, graceMs); })]); clearTimeout(timer); cut.abort(); await all;
    },
  };
}
