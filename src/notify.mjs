// Notify (T-0425): one message to the webhook of the Notify connector when a ticket starts to wait for the owner. One try, 10 s; nothing waits for it
// and nothing of it can fail a move. The address is a secret: a failure is one line a minute with a word of our own.
import { postHook } from './connector-tests.mjs';

export function openNotify({ connectors, fetch = globalThis.fetch, log = console.error, now = Date.now }) {
  let saidAt = -Infinity; const say = (why) => { if (now() - saidAt >= 60_000) { saidAt = now(); log(`notify: not sent (${why})`); } };
  return {
    async waiting(ticket) {
      try {
        const c = connectors.list().find((x) => x.kind === 'notify'); if (!c || connectors.secrets.state(c.id, 'url') !== 'set') return;
        const name = String(ticket?.name ?? '').replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').trim().slice(0, 80);
        const r = await connectors.secrets.withSecret(c.id, 'url', (url) => postHook(url, `${ticket?.key} waits for the owner${name ? `: ${name}` : ''}`, { fetch })); if (!r.ok) say(r.why);
      } catch { say('failed'); }
    },
  };
}
