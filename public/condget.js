// Δ 2026-12-06 (T-0099): conditional GET for the page's polls. A plain script (no build step): the page and the tests read DeskCondGet.
// The server answers no-store, so the browser keeps nothing and never revalidates by itself. This keeps, in memory only, the last
// ETag and answer text per URL and user, sends if-none-match, and on a 304 hands back the kept answer as a fresh 200.
// The kept copy is text, parsed anew for every caller, so no caller can change what the next one gets.
(function (root) {
  function create({ fetch }) {
    const kept = new Map(); // `${user}\n${url}` -> { etag, text }
    const answer = (res, text) => ({ status: 200, ok: true, headers: res.headers, text: async () => text, json: async () => JSON.parse(text) });

    async function get(url, opts = {}) {
      if ((opts.method ?? 'GET').toUpperCase() !== 'GET') return fetch(url, opts);
      const key = `${opts.headers?.['x-desk-user'] ?? ''}\n${url}`; const had = kept.get(key);
      const headers = had ? { ...opts.headers, 'if-none-match': had.etag } : opts.headers;
      let res; try { res = await fetch(url, { ...opts, headers }); } catch (e) { if (!opts.signal?.aborted) kept.delete(key); throw e; } // Delta 2026-12-29 (T-0328): a read the page gave up itself says nothing about the kept answer
      if (res.status === 304 && had) { await res.text().catch(() => {}); return answer(res, had.text); }
      const etag = res.status === 200 ? res.headers.get('etag') : null;
      if (!etag) { kept.delete(key); return res; } // a refusal, a sign-out or an untagged answer keeps nothing
      const text = await res.text(); kept.set(key, { etag, text });
      return answer(res, text);
    }
    return { fetch: get };
  }
  root.DeskCondGet = { create };
})(globalThis);
