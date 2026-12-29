// The hand-over of T-0324 as code: the changes that the card view asks of files other teams own. No test in here.
// withCardHunks(html)  index.html with H1 to H5 (plan r2, 9.3). Text that already holds DeskPanel.tile( comes back as it is.
// withServerHunks / withGuestHunks / withRolesHunks / withRoutesHunks  the picture route in src/server.mjs, src/guest-view.mjs, src/signin-roles.mjs, test/sgn-t2-routes.mjs:
//   the lead's patch (test/fixtures/crd-lead-hunks.patch) put on the text; a file that has it comes back as it is.
// landed(html) true when H1 to H5 are all in. A place that is gone throws "hunk Hn: anchor not found": the hunk text is moved, never the page.
// node test/helpers/crd-hunks.mjs --write <file>   changes a SCRATCH copy of index.html in place; the page of this checkout is refused.
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(import.meta.url), ROOT = join(dirname(HERE), '..', '..');
// One place, exactly once. `to` is a function so that no $ in it is read as a pattern.
function swap(id, text, from, to) {
  const n = typeof from === 'string' ? text.split(from).length - 1 : [...text.matchAll(new RegExp(from.source, from.flags.replace('g', '') + 'g'))].length;
  if (n !== 1) throw new Error(`hunk ${id}: anchor not found${n ? ` (${n} places)` : ''}`);
  return text.replace(from, () => to);
}
const H1 = `      const card = DeskPanel.tile(document, t, { guest: isGuest(), branchHover: true, branchNames: (v) => globalThis.DeskBoard?.branchNames?.(v) ?? [] }); // Delta 2026-12-29 (T-0324): three lines, built in panel.js
      card.onclick = () => openTicket(t.key);
`;
const H3 = `  const r = await panel.openKey(key); // Delta 2026-12-29 (T-0324): one door by key
  if (r === 'unknown') { $('count').className = 'count'; $('count').textContent = 'No ticket ' + key; }
  else if (r === 'failed' && panel.why()) { $('count').className = 'count'; $('count').textContent = panel.why(); }
`;
const H5 = `      // Delta 2026-12-29 (T-0324): on a branch name the branch card shows, never the quick look with it
      let onName = false;
      const lookSoon = () => { clearTimeout(hover); hover = setTimeout(() => { if (!drag && !onName) quickLook(t.key, card, true); }, 450); };
      card.onmouseenter = lookSoon;
      card.onmouseover = (e) => { const was = onName; onName = Boolean(e.target?.closest?.('[data-branch]'));
        if (onName) { clearTimeout(hover); if (lookBox.hidden) lookFor = null; else if (lookFor === t.key && !lookHover) DeskOverlay.close(lookBox); }
        else if (was) lookSoon(); };
      card.onmouseleave = () => { onName = false; clearTimeout(hover);`;

// The page's own reader of a ticket picture: an <img> cannot send x-desk-user, and a desk with no sign-in needs it (as Branches does).
const SHOT = "shot: (key, n) => fetch(`/api/tickets/${key}/shot?n=${n}`, { headers: { 'x-desk-user': me() } }),";
export function withCardHunks(html) {
  if (html.includes('DeskPanel.tile(')) { // a page with the first H2 or H3 gets only what came later
    const h = html.includes('shot: (key, n) =>') ? html : swap('H2', html, /guest: isGuest,(?= live:)/, `guest: isGuest, ${SHOT}`);
    return h.includes('panel.why()') ? h : swap('H3', h, /^ +const r = await panel\.openKey\(key\);[^\n]*\n +if \(r === 'unknown'\)[^\n]*\n/m, H3);
  }
  let s = swap('H1', html, /^ +const v = DeskPanel\.cardView\(t\);[\s\S]*?^ +if \(am && [^\n]*\n/m, H1);
  s = swap('H1', s, /^ +if \(v\.pause\) card\.append\([^\n]*\n/m, '');
  s = swap('H2', s, /readOnly: viewOnly,(?=[^\n]*isOwner:)/, `readOnly: viewOnly, guest: isGuest, ${SHOT} live: (key) => data.tickets.find((x) => x.key === key) ?? null,`);
  s = swap('H3', s, /^ +try \{ panel\.open\(await api\('GET', '\/api\/tickets\/' \+ key\)\); \}[^\n]*\n/m, H3);
  s = swap('H4', s, 'DeskPanel.quickLook(document, t)', 'DeskPanel.quickLook(document, t, { guest: isGuest() })');
  return swap('H5', s, /^ +card\.onmouseenter = [^\n]*\n +card\.onmouseleave = \(\) => \{ clearTimeout\(hover\);/m, H5);
}
export const landed = (html) => ['DeskPanel.tile(document, t, {', 'guest: isGuest,', 'shot: (key, n) =>', 'panel.openKey(', 'panel.why()', "closest?.('[data-branch]')"].every((x) => html.includes(x)) && /DeskPanel\.quickLook\(document, t, \{ guest: isGuest\(\) \}\)/.test(html);

// The server side is the lead's own patch, kept word for word in test/fixtures, so CRD-T6 proves the lines that go in.
function leadHunks(file, text, landed) {
  if (text.includes(landed)) return text;
  const part = readFileSync(join(ROOT, 'test/fixtures/crd-lead-hunks.patch'), 'utf8').split(/^diff --git /m).find((x) => x.startsWith(`a/${file} `)); if (!part) throw new Error(`the patch has nothing for ${file}`);
  return part.split(/^@@ .*\n/m).slice(1).reduce((s, hunk, i) => {
    const lines = hunk.split('\n').filter((l) => /^[ +-]/.test(l)); const side = (sign) => lines.filter((l) => l[0] === ' ' || l[0] === sign).map((l) => `${l.slice(1)}\n`).join('');
    return swap(`${file} ${i + 1}`, s, side('-'), side('+'));
  }, text);
}
export const withServerHunks = (s) => leadHunks('src/server.mjs', s, 'ticketShot(');
export const withGuestHunks = (s) => leadHunks('src/guest-view.mjs', s, 'crd-t6-ticket-shot-route');
export const withRolesHunks = (s) => leadHunks('src/signin-roles.mjs', s, "'ticket-shot'");
export const withRoutesHunks = (s) => leadHunks('test/sgn-t2-routes.mjs', s, '/api/tickets/T-1/shot');

if (process.argv[1] && resolve(process.argv[1]) === HERE) {
  const at = process.argv.indexOf('--write'), file = at > 0 && process.argv[at + 1] ? resolve(process.argv[at + 1]) : null;
  if (!file) { console.error('use: crd-hunks.mjs --write <scratch copy of public/index.html>'); process.exit(2); }
  if (realpathSync(file) === realpathSync(join(ROOT, 'public/index.html'))) { console.error('refused: that is the page of this checkout; give a scratch copy'); process.exit(2); }
  writeFileSync(file, withCardHunks(readFileSync(file, 'utf8'))); console.log(`card hunks in: ${file}`);
}
