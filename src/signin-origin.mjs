// Delta 2026-12-25 (T-0269): is a request sent by the desk's own page? Asked for every change by a cookie caller, and for sign-in
// and sign-out. A browser sends the cookie to every port of a host, so the port has to be the same too. Pure: headers in, yes or no out.
const JSON_TYPE = /^application\/json\s*(?:;|$)/i;
const ORIGIN = /^(https?):\/\/([^/?#@\\\s,]+)$/i; // what a browser sends: scheme, host, port, nothing more ("null" is no page of ours)
const HOST = /^[^/?#@\\\s,]+$/;

// host[:port] in one spelling: small letters, and without the port that the scheme has anyway.
const hostOf = (scheme, host) => { try { return new URL(`${scheme}://${host}`).host; } catch { return null; } };

// The port of the socket is not asked: through an SSH forward the owner's browser has another one, in Host and in Origin alike.
export function ownPage(config, { publicMode = false } = {}) {
  const origins = config?.public?.origins; // names, host or host:port, as the other origin checks read them
  const others = publicMode && Array.isArray(origins) ? origins.map((o) => String(o).toLowerCase()) : [];
  return (req) => {
    const h = req?.headers ?? {};
    if (!JSON_TYPE.test(String(h['content-type'] ?? ''))) return false;
    if (h['sec-fetch-site'] !== undefined && h['sec-fetch-site'] !== 'same-origin') return false;
    const [, scheme, name] = ORIGIN.exec(String(h.origin ?? '')) ?? []; if (!scheme) return false;
    const from = hostOf(scheme, name); if (!from) return false;
    const host = String(h.host ?? '');
    return (HOST.test(host) && from === hostOf(scheme, host)) || others.includes(from);
  };
}
