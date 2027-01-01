// T-0406 (2026-12-31): the rules of the GitHub board sync: which repos, what text goes out, what a card says, who changed what. Pure: no GitHub, no store.
// Owner answers 12-31: the named repos and every new one; GitHub never closes a ticket; title, state, key and acceptance go out, and to a public repo no acceptance.
import { createHash } from 'node:crypto';
import { maskDoc } from './docs-mask.mjs';

export const WORDS = Object.freeze({ inbox: 'Inbox', ready: 'Ready', building: 'Building', paused: 'Paused', review: 'Review', waiting_owner: 'Waiting for owner', done: 'Done', duplicate: 'Duplicate' });
export const ENDED = new Set(['done', 'duplicate']);
const TITLE_MAX = 250, BODY_MAX = 20_000;
const clean = (text) => maskDoc(String(text ?? '')).replace(/@(?=[\p{L}\p{N}_-])/gu, '@​'); // no name in a ticket calls a person on GitHub
export const shortOf = (repo) => String(repo ?? '').split('/').at(-1).toLowerCase();

// list = the repos of one account. Named: always; made after the start: always, but no fork. notRepos: never, whatever else says yes (a public repo: tickets would go out, and issues of strangers would come in).
export function chosen(list, { repos = [], notRepos = [], newAfter = null }) {
  const never = new Set(notRepos.map((x) => x.toLowerCase())), named = new Set(repos.map((x) => x.toLowerCase())), from = Date.parse(newAfter ?? '');
  return list.filter((r) => !r.archived && r.issues && !never.has(r.name.toLowerCase()) && (named.has(r.name.toLowerCase()) || (!r.fork && Date.parse(r.at) >= from)));
}
export const titleOf = (t) => maskDoc(String(t.name ?? '')).replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX) || t.key;
export const textsOf = (t) => ({ repo: bare(t.repo), agent: maskDoc(String(t.agent ?? '')).replace(/\s+/g, ' ').trim().slice(0, 100) }); // the two text fields of a card (1 Jan 2027)
const bare = (r) => { const s = String(r ?? '').trim(); return s.toLowerCase() === 'none' ? '' : s.slice(0, 100); };
export const deskSide = (t) => ({ title: titleOf(t), state: Object.hasOwn(WORDS, t.status) ? t.status : 'inbox' });
export const markOf = (body) => /<!-- desk:(T-\d{4,}) -->/.exec(String(body ?? ''))?.[1] ?? null;
export function bodyOf(t, { open }) { // open = a public repo
  const said = open ? '' : clean(t.acceptance).trim().slice(0, BODY_MAX);
  return [`Dev Desk ticket ${t.key}`, ...(said ? [`### Done when\n${said}`] : []), 'Dev Desk writes this text. Change the title or move the card; Done waits for the owner on the desk.', `<!-- desk:${t.key} -->`].join('\n\n');
}
export const hashOf = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);
export function stateOf({ status, closed }) {
  const state = Object.keys(WORDS).find((k) => WORDS[k].toLowerCase() === String(status ?? '').trim().toLowerCase()) ?? null;
  return closed && !ENDED.has(state) ? 'done' : state;
}
// base = what both sides said after the last round. One side changed: the other follows. Both changed one field: the desk wins.
export function decide({ desk, gh, base }) {
  const out = { toGh: {}, toDesk: {}, clash: [] };
  for (const f of ['title', 'state']) {
    if (desk[f] === gh[f]) continue; if (gh[f] == null) { out.toGh[f] = desk[f]; continue; }
    if (f === 'state' && ENDED.has(desk[f]) && ENDED.has(gh[f])) { out.toGh[f] = desk[f]; continue; } // GitHub moves each closed issue to Done, a Duplicate too: the desk says which
    const mine = desk[f] !== base.desk[f], theirs = gh[f] !== base.gh[f]; if (!mine && !theirs) continue;
    if (!mine) out.toDesk[f] = gh[f]; else { out.toGh[f] = desk[f]; if (theirs) out.clash.push({ field: f, lost: gh[f] }); }
  }
  return out;
}
