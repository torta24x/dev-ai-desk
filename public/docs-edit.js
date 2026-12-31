// D27 (T-0408, 2026-12-31): an MD file as Preview (left) and File (right). Typing in File shows in Preview at once; Save writes the file where it lives.
//   mountEditor({ document, file, draw(text) -> element, save(body) -> the answer of the server, copy, drafts, onSaved(file), onDraft(), later, cancel }) -> { el, as(mode), disk(file), sync(), redraw(), jump(line), dirty() }
//   file = the answer of GET /api/docs/file: { id, rev, text, edit: { locked: [line] } | null }; no `edit` in it = the desk does not let anybody change files: File is for reading.
//   mode: 'both' | 'view' | 'file'. drafts: Map id -> { text, rev, words }: what is typed and not saved outlives a change of the page. Every text goes in as text.
import { copyButton, lineEls } from './docs-file.js';

const FENCE = /^\s*(```+|~~~+)/, flat = (s) => String(s ?? '').replace(/\r\n?/g, '\n'), WAIT = 120;
const SAYS = { locked: 'A line marked with a bar holds a hidden part. It cannot be changed or taken out here, so nothing was saved', closed: 'This file cannot be changed here', big: 'The text is too long, so nothing was saved' };
const NOT = { branch_open: 'its docs branch is open in another folder', no_base: 'the base branch was not found', not_there: 'this file is not on the base branch yet', too_far: 'this copy differs too much from the base branch', same: null, git: 'git did not take it' };
export const saidOf = (commit) => (!commit ? 'Saved' : commit.sha ? `Saved. Commit ${commit.sha} on ${commit.branch}` : NOT[commit.why] ? `Saved in the file, not committed: ${NOT[commit.why]}` : 'Saved');

export function mountEditor({ document, file, draw, save, copy = async () => false, drafts = new Map(), onSaved = () => {}, onDraft = () => {}, later = (f, ms) => globalThis.setTimeout(f, ms), cancel = (t) => globalThis.clearTimeout(t) }) {
  const el = (tag, id, ...kids) => { const n = document.createElement(tag); if (id) { n.className = id; n.dataset.testid = id; } n.append(...kids.filter((k) => k !== null && k !== '')); return n; };
  const button = (id, text, act) => { const b = el('button', id, text); b.setAttribute('type', 'button'); b.addEventListener('click', act); return b; };
  let now = file, clash = null, busy = false, timer = null, mark = null; const can = () => Boolean(now.edit), kept = drafts.get(file.id);
  const see = el('div', 'docs-edit-view'), pre = el('pre', 'docs-file-text'), area = el('textarea', 'docs-edit-area'), under = el('div', 'docs-edit-text', pre, area), say = el('p', 'docs-edit-say'), both = el('div', 'docs-edit-clash'); say.setAttribute('role', 'status'); both.hidden = true;
  for (const [k, v] of [['aria-label', 'File text'], ['spellcheck', 'false'], ['autocomplete', 'off'], ['autocapitalize', 'off'], ['wrap', 'soft']]) area.setAttribute(k, v); pre.setAttribute('aria-hidden', 'true');
  const words = el('input', 'docs-edit-words'); for (const [k, v] of [['aria-label', 'What did you change'], ['placeholder', 'What did you change'], ['maxlength', '300'], ['autocomplete', 'off']]) words.setAttribute(k, v);
  const keep = button('docs-edit-save', 'Save', () => send()), undo = button('docs-edit-undo', 'Undo all', () => { drafts.delete(now.id); set(now.text); words.value = ''; tell(''); onDraft(); }); let dup = null;
  const bar = el('div', 'docs-edit-bar'), right = el('div', 'docs-edit-file', bar, say, both, under), root = el('div', 'docs-edit', see, right); root.dataset.as = 'both';
  const dirty = () => area.value !== flat(now.text), tell = (text, bad = false) => { say.textContent = text; say.hidden = !text; say.dataset.bad = String(bad); };

  // Only the lines that are another than before are made again; when a fence comes or goes, all lines after it can change, so all are.
  let was = null; const hidden = () => { const all = flat(now.text).split('\n'); return new Set((now.edit?.locked ?? []).map((n) => all[n - 1])); };
  const made = (list) => lineEls(document, [...list, ''], { md: true }).slice(0, -1);
  function lines(whole = true) {
    const next = area.value.split('\n'), hold = hidden(), held = (els, list) => { if (hold.size) els.forEach((n, i) => { if (hold.has(list[i])) n.dataset.locked = 'true'; }); return els; };
    let a = 0, b = 0; if (!whole && was) { const least = Math.min(was.length, next.length); while (a < least && was[a] === next[a]) a++; while (b < least - a && was.at(-1 - b) === next.at(-1 - b)) b++; }
    const mid = next.slice(a, next.length - b), old = was?.slice(a, was.length - b) ?? [];
    if (whole || !was || [...mid, ...old].some((l) => FENCE.test(l))) { const els = lineEls(document, [...next, ''], { md: true, mark }).slice(0, -1); pre.replaceChildren(...held(els, next)); }
    else { let fence = null; for (let i = 0; i < a; i++) { const f = FENCE.exec(next[i])?.[1]; if (f) fence = fence ? (f[0] === fence[0] ? null : fence) : f; } const els = fence ? made([fence, ...mid]).slice(1) : made(mid); for (const n of [...pre.children].slice(a, a + old.length)) n.remove(); const at = pre.children[a] ?? null; for (const n of held(els, mid)) pre.insertBefore(n, at); }
    was = next;
  }
  function buttons() { const d = dirty(); keep.disabled = busy || !d || Boolean(clash); undo.disabled = busy || !d || Boolean(clash); words.hidden = !d; keep.textContent = busy ? 'Saving' : 'Save'; }
  const preview = () => { const at = see.scrollTop; see.replaceChildren(draw(area.value)); see.scrollTop = at; };
  function set(text) { area.value = flat(text); lines(); preview(); buttons(); }
  function typed() {
    const all = mark !== null; mark = null; lines(all); if (dirty()) drafts.set(now.id, { text: area.value, rev: now.rev, words: words.value }); else { drafts.delete(now.id); tell(''); } buttons(); onDraft();
    cancel(timer); timer = later(preview, WAIT); timer?.unref?.();
  }
  area.addEventListener('input', typed); words.addEventListener('input', () => { const d = drafts.get(now.id); if (d) d.words = words.value; });
  root.addEventListener('keydown', (ev) => { if (ev.key.toLowerCase() === 's' && (ev.ctrlKey || ev.metaKey) && can()) { ev.preventDefault(); if (!keep.disabled) send(); } });

  // The file on the disk is another one than the one the typing began with. Both are shown; the owner picks.
  function meet(other) {
    const disk = flat(other.text); if (disk === area.value) { now = other; part(); drafts.delete(now.id); set(now.text); fresh(); tell(''); return; } // both say the same
    if (disk === flat(now.text)) { now = other; hold(); fresh(); lines(); buttons(); if (clash) part(); tell(can() ? 'The file was written again with the same text. Save once more' : SAYS.closed); return; }
    clash = other; const a = area.value.split('\n'), b = disk.split('\n'), mine = el('pre', 'docs-edit-mine', ...lineEls(document, a)), theirs = el('pre', 'docs-edit-disk', ...lineEls(document, b)); marked(mine, a, b); marked(theirs, b, a);
    both.replaceChildren(el('p', 'docs-edit-clash-says', 'The file changed on disk while you were typing. Nothing was saved.'), el('div', 'docs-edit-pair', el('section', null, el('b', null, 'Yours'), mine), el('section', null, el('b', null, 'On disk'), theirs)),
      el('div', 'docs-edit-pick', button('docs-edit-keep', 'Go on with yours', () => { now = clash; part(); hold(); fresh(); lines(); buttons(); tell(can() ? 'Save now replaces the version on disk' : SAYS.closed); onSaved(now); area.focus(); }), button('docs-edit-take', 'Take the one on disk', () => { now = clash; part(); drafts.delete(now.id); words.value = ''; set(now.text); fresh(); tell(''); onDraft(); onSaved(now); })));
    both.hidden = false; under.hidden = true; root.dataset.clash = 'true'; tell(''); buttons(); for (const n of [mine, theirs]) [...n.children].find((l) => l.dataset.other)?.scrollIntoView?.({ block: 'center' });
  }
  const hold = () => drafts.set(now.id, { text: area.value, rev: now.rev, words: words.value });
  // The lines the other side does not have; if there are none, they only moved: then all from the first to the last difference.
  function marked(box, list, other) {
    const there = new Set(other); let at = list.flatMap((l, i) => (there.has(l) ? [] : [i])); if (!at.length) { let a = 0, b = 0; const least = Math.min(list.length, other.length); while (a < least && list[a] === other[a]) a++; while (b < least - a && list.at(-1 - b) === other.at(-1 - b)) b++; at = list.map((_, i) => i).slice(a, Math.max(a + 1, list.length - b)); }
    for (const i of at) if (box.children[i]) box.children[i].dataset.other = 'true';
  }
  function part() { clash = null; both.hidden = true; both.replaceChildren(); under.hidden = false; delete root.dataset.clash; }

  async function send() {
    if (busy || !can() || !dirty() || clash) return; busy = true; area.readOnly = true; buttons(); tell('');
    try {
      const r = await save({ id: now.id, rev: now.rev, text: area.value, words: words.value });
      if (r?.saved && !r.file) { now = { ...now, text: area.value, rev: '' }; drafts.delete(now.id); tell(saidOf(r.commit)); onDraft(); }
      else if (r?.saved) { now = r.file; drafts.delete(now.id); words.value = ''; const at = area.selectionStart; set(now.text); try { area.setSelectionRange(at, at); } catch { /* no caret */ } fresh(); tell(saidOf(r.commit)); onDraft(); onSaved(now); }
      else if (r?.why === 'changed' && r.file) meet(r.file); else tell(SAYS[r?.why] ?? 'The file is no longer there, so nothing was saved', true);
    } catch (e) { tell(e?.message ?? 'The file was not saved', true); } // what is typed stays
    busy = false; area.readOnly = !can(); buttons();
  }
  function fresh() { dup?.remove(); dup = copyButton(document, now.text, { copy }); bar.replaceChildren(dup, ...(can() ? [words, undo, keep] : [])); area.readOnly = !can(); }

  const stale = (f, d) => { now = { ...f, text: '', rev: d.rev }; meet(f); }; // the typing began with another version than this one
  function sync() { // what was typed, undone or saved in another editor of the same file
    if (busy || clash) return; const d = drafts.get(now.id); if (d ? d.text === area.value : !dirty()) return; set(d ? d.text : now.text); words.value = d?.words ?? ''; if (d && d.rev !== now.rev) stale(now, d);
  }
  fresh(); set(kept ? kept.text : file.text); words.value = kept?.words ?? ''; tell(!('edit' in file) || can() ? '' : file.cut ? 'Only a part of this long file is shown, so it cannot be changed here' : SAYS.closed); if (kept && !dirty()) drafts.delete(file.id); else if (kept && kept.rev !== file.rev) stale(file, kept);
  return {
    el: root, dirty, sync, redraw: preview, as(mode) { root.dataset.as = mode; },
    disk(next) { if (busy || next.rev === now.rev || next.rev === clash?.rev) return; if (dirty()) return meet(next); now = next; part(); drafts.delete(now.id); fresh(); set(now.text); tell(''); }, // nothing typed: the new version comes in by itself
    jump(line) { mark = line; lines(true); const m = pre.querySelector('mark'); m?.scrollIntoView?.({ block: 'center' }); },
  };
}
