// Delta 2027-01-02 (T-0450): reads the register of decision pages (config.decisions.pagesFile). Another program writes it; the desk only reads.
// A row comes out as a fresh object, key by key: what the register keeps besides (sessions, notes) never leaves this file.
import { readFileSync, statSync } from 'node:fs';

const MAX_ROWS = 200, MAX_KEYS = 100, MAX_TEXT = 160;
const KEY = /^T-\d{1,9}$/;
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);
const short = (v) => (typeof v === 'string' ? v.slice(0, MAX_TEXT) : '');
const whole = (v) => (Number.isInteger(v) && v >= 0 ? v : null);

const keysOf = (v, more) => list(v).map((x) => (typeof x === 'string' ? { key: x } : x))
  .filter((x) => plain(x) && typeof x.key === 'string' && KEY.test(x.key)).slice(0, MAX_KEYS).map((x) => ({ key: x.key, ...more(x) }));
const asked = (x) => ({ ...(whole(x.open) === null ? {} : { open: x.open }), ...(short(x.question) ? { question: short(x.question) } : {}) });
const answered = (x) => (typeof x.at === 'string' ? { at: x.at.slice(0, 40) } : {});
const rowOf = (r) => ({
  url: r.url, title: short(r.title), archived: r.archived === true, archivedAt: typeof r.archivedAt === 'string' ? r.archivedAt.slice(0, 40) : null,
  notice: r.kind === 'notice', open: whole(r.open), tickets: keysOf(r.tickets, asked), answered: keysOf(r.answered, answered),
});

export function pagesReader({ file, max = 262144, fs = { statSync, readFileSync }, log = console.error }) {
  let good = [], seen = null, said = null;
  // Any failure keeps the last good rows and says so once for each state of the file, with no path and no content.
  const failed = (stamp, why) => { if (said !== stamp) { said = stamp; log(`decision pages: ${why}; the last good list stays`); } return good; };
  return {
    rows() {
      if (!file) return [];
      let stat; try { stat = fs.statSync(file); } catch { seen = null; return failed('no stat', 'the register cannot be read'); }
      const stamp = `${stat.mtimeMs} ${stat.size}`; if (stamp === seen) return good;
      if (stat.size > max) { seen = stamp; return failed(stamp, 'the register is too large'); }
      let text; try { text = fs.readFileSync(file, 'utf8'); } catch { return failed(stamp, 'the register cannot be read'); }
      seen = stamp;
      let raw; try { raw = JSON.parse(text); } catch { return failed(stamp, 'the register is not JSON'); }
      if (!Array.isArray(raw)) return failed(stamp, 'the register is not a list');
      // new pages are written at the end: over the limit, the oldest go
      good = raw.filter((r) => plain(r) && typeof r.url === 'string').slice(-MAX_ROWS).map(rowOf); said = null;
      return good;
    },
  };
}
