// Delta 2026-12-22 (T-0208 round 2): the project tags on top of the Branches page. Owner 12-22: "add tag on top to select the repo".
// All stands first, then the starred projects in the owner's order, then the rest as given. Drawing and gestures only:
// the page keeps the choice and the order, and draws the row again. Names are untrusted: textContent and lists, never object keys.
import { tint } from './branch-dial.js';

const SVG = 'http://www.w3.org/2000/svg';
const STAR = 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z';

// view: { repos: [{ name, hue, count }], total, chosen: a name or null for All, fav: names }. opts: { onPick(nameOrNull), onFav(names), document }.
// While a tag is dragged the row has data-dragging: the page must not replace it then.
export function drawTags({ repos = [], total = 0, chosen = null, fav = [] }, opts = {}) {
  const document = opts.document ?? globalThis.document;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const button = (cls, key) => { const b = el('button', cls); b.setAttribute('type', 'button'); b.setAttribute('tabindex', '-1'); b.dataset.key = key; return b; };
  const favs = [...new Set(fav)]; // may name projects that are not here now: they keep their place
  const starred = favs.map((n) => repos.find((r) => r.name === n)).filter(Boolean);
  const shown = [null, ...starred, ...repos.filter((r) => !favs.includes(r.name))];
  const known = repos.some((r) => r.name === chosen);

  const row = el('div', 'brtags'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Project');
  const tags = shown.map((repo) => {
    const on = repo ? repo.name === chosen : !known; const place = starred.indexOf(repo); const count = repo ? repo.count : total;
    const box = el('span', 'brtag'); if (on) box.dataset.on = '1';
    const pick = button('brtagpick', repo ? `t:${repo.name}` : 't'); pick.dataset.tag = repo ? repo.name : ''; pick.setAttribute('aria-pressed', String(on));
    pick.setAttribute('aria-label', `${repo?.name ?? 'All projects'}, ${count} ${count === 1 ? 'branch' : 'branches'}${place < 0 ? '' : `, favourite ${place + 1} of ${starred.length}`}`);
    if (repo) { const hue = el('span', 'brtaghue'); hue.setAttribute('style', `--t:var(${tint(repo.hue, 'feature')})`); pick.append(hue); pick.title = repo.name; }
    pick.append(el('span', 'brtagname', repo ? repo.name : 'All'), ' ', el('span', 'brtagcount', String(count)));
    pick.addEventListener('click', () => opts.onPick?.(repo ? repo.name : null));
    box.append(pick);
    const tag = { repo, box, pick, star: null, place };
    if (repo) {
      const star = tag.star = button('brtagstar', `f:${repo.name}`); star.setAttribute('aria-pressed', String(place >= 0)); star.setAttribute('aria-label', `Favourite ${repo.name}`);
      star.title = place < 0 ? 'Make favourite' : 'Favourite. Drag the tag, or Alt+Left and Alt+Right, to order';
      const pic = document.createElementNS(SVG, 'svg'); pic.setAttribute('viewBox', '0 0 24 24'); pic.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS(SVG, 'path'); path.setAttribute('d', STAR); pic.append(path); star.append(pic);
      star.addEventListener('click', () => opts.onFav?.(place < 0 ? [...favs, repo.name] : favs.filter((n) => n !== repo.name)));
      box.append(star);
    }
    if (place >= 0) { box.setAttribute('draggable', 'true'); pick.setAttribute('aria-keyshortcuts', 'Alt+ArrowLeft Alt+ArrowRight'); }
    row.append(box);
    return tag;
  });
  const tagOf = (ev) => tags.find((t) => t.box.contains(ev.target));

  // One tab stop for the row, and the star of that tag right after it.
  const stopAt = (tag) => { for (const t of tags) for (const b of [t.pick, t.star]) b?.setAttribute('tabindex', t === tag ? '0' : '-1'); };
  stopAt(tags.find((t) => t.box.dataset.on));
  row.addEventListener('focusin', (ev) => { const t = tagOf(ev); if (t) stopAt(t); });

  // The moved project takes the place of the other one, on the side it comes from.
  const place = (from, to) => { const rest = favs.filter((n) => n !== from.repo.name); rest.splice(rest.indexOf(to.repo.name) + (from.place < to.place ? 1 : 0), 0, from.repo.name); opts.onFav?.(rest); };
  row.addEventListener('keydown', (ev) => {
    const step = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0; const tag = tagOf(ev);
    if (!step || !tag || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
    ev.preventDefault(); // Alt+Left would also go back a page
    if (ev.altKey) { const to = tag.place < 0 ? null : tags.find((t) => t.place === tag.place + step && t.place >= 0); if (to) place(tag, to); return; }
    const to = tags[(tags.indexOf(tag) + step + tags.length) % tags.length]; stopAt(to); to.pick.focus();
  });

  let held = null;
  const clear = () => { for (const t of tags) delete t.box.dataset.drop; };
  const end = () => { held = null; clear(); delete row.dataset.dragging; };
  const target = (ev) => { const t = tagOf(ev); return held && t && t !== held && t.place >= 0 ? t : null; };
  row.addEventListener('dragstart', (ev) => { const t = tagOf(ev); if (!t || t.place < 0) return; held = t; row.dataset.dragging = '1'; if (ev.dataTransfer) { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', t.repo.name); } });
  row.addEventListener('dragover', (ev) => { clear(); const t = target(ev); if (!t) return; ev.preventDefault(); t.box.dataset.drop = held.place < t.place ? 'after' : 'before'; });
  row.addEventListener('drop', (ev) => { const from = held; const to = target(ev); end(); if (!to) return; ev.preventDefault(); place(from, to); });
  row.addEventListener('dragend', end);
  return row;
}
