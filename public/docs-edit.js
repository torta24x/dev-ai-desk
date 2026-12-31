// D27 (T-0408, 2026-12-31): an MD file as Preview (left) and File (right). Typing in File shows in Preview at once; Save writes the file where it lives.
//   mountEditor({ document, file, draw(text) -> element, save(body) -> the answer of the server, copy, drafts, onSaved(file), onDraft(), later, cancel }) -> { el, as(mode), disk(file), redraw(), jump(line), dirty() }
//   file = the answer of GET /api/docs/file: { id, rev, text, edit: { locked: [line] } | null }; no `edit` in it = the desk does not let anybody change files: File is for reading.
//   mode: 'both' | 'view' | 'file'. drafts: Map id -> { text, rev, words }: what is typed and not saved outlives a change of the page. Every text goes in as text.
import { copyButton, lineEls } from './docs-file.js';

const flat = (s) => String(s ?? '').replace(/\r\n?/g, '\n'), WAIT = 120;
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

  function lines() {
    pre.replaceChildren(...lineEls(document, area.value.split('\n'), { md: true, mark })); const hold = new Set((now.edit?.locked ?? []).map((n) => flat(now.text).split('\n')[n - 1])); if (hold.size) for (const [i, l] of area.value.split('\n').entries()) if (hold.has(l)) pre.children[i].dataset.locked = 'true';
    pre.append('\n'); // a last empty line has its height too
  }
  function buttons() { const d = dirty(); keep.disabled = busy || !d || Boolean(clash); undo.disabled = busy || !d; words.hidden = !d; keep.textContent = busy ? 'Saving' : 'Save'; }
  const preview = () => { const at = see.scrollTop; see.replaceChildren(draw(area.value)); see.scrollTop = at; };
  function set(text) { area.value = flat(text); lines(); preview(); buttons(); }
  function typed() {
    mark = null; lines(); if (dirty()) drafts.set(now.id, { text: area.value, rev: now.rev, words: words.value }); else { drafts.delete(now.id); tell(''); } buttons(); onDraft();
    cancel(timer); timer = later(preview, WAIT); timer?.unref?.();
  }
  area.addEventListener('input', typed); words.addEventListener('input', () => { const d = drafts.get(now.id); if (d) d.words = words.value; });
  root.addEventListener('keydown', (ev) => { if (ev.key.toLowerCase() === 's' && (ev.ctrlKey || ev.metaKey) && can()) { ev.preventDefault(); if (!keep.disabled) send(); } });

  // The file on the disk is another one than the one the typing began with. Both are shown; the owner picks.
  function meet(other) {
    clash = other; const mine = el('pre', 'docs-edit-mine'), theirs = el('pre', 'docs-edit-disk'), a = area.value.split('\n'), b = flat(other.text).split('\n'), inA = new Set(a), inB = new Set(b); mine.append(...lineEls(document, a)); theirs.append(...lineEls(document, b));
    a.forEach((l, i) => { if (!inB.has(l)) mine.children[i].dataset.other = 'true'; }); b.forEach((l, i) => { if (!inA.has(l)) theirs.children[i].dataset.other = 'true'; });
    both.replaceChildren(el('p', 'docs-edit-clash-says', 'The file changed on disk while you were typing. Nothing was saved.'), el('div', 'docs-edit-pair', el('section', null, el('b', null, 'Yours'), mine), el('section', null, el('b', null, 'On disk'), theirs)),
      el('div', 'docs-edit-pick', button('docs-edit-keep', 'Go on with yours', () => { const next = clash; now = next; part(); drafts.set(now.id, { text: area.value, rev: now.rev, words: words.value }); lines(); buttons(); area.focus(); tell('Save now replaces the version on disk'); }), button('docs-edit-take', 'Take the one on disk', () => { now = clash; part(); drafts.delete(now.id); set(now.text); words.value = ''; tell(''); onDraft(); })));
    both.hidden = under.hidden = false; under.hidden = true; root.dataset.clash = 'true'; tell(''); buttons();
  }
  function part() { clash = null; both.hidden = true; both.replaceChildren(); under.hidden = false; delete root.dataset.clash; }

  async function send() {
    if (busy || !can() || !dirty() || clash) return; busy = true; area.readOnly = true; buttons(); tell('');
    try {
      const r = await save({ id: now.id, rev: now.rev, text: area.value, words: words.value });
      if (r?.saved && r.file) { now = r.file; drafts.delete(now.id); words.value = ''; const at = area.selectionStart; set(now.text); try { area.setSelectionRange(at, at); } catch { /* no caret */ } fresh(); tell(saidOf(r.commit)); onDraft(); onSaved(now); }
      else if (r?.why === 'changed' && r.file) meet(r.file); else tell(SAYS[r?.why] ?? 'The file is no longer there, so nothing was saved', true);
    } catch (e) { tell(e?.message ?? 'The file was not saved', true); } // what is typed stays
    busy = false; area.readOnly = !can(); buttons();
  }
  function fresh() { dup?.remove(); dup = copyButton(document, now.text, { copy }); bar.replaceChildren(dup, ...(can() ? [words, undo, keep] : [])); area.readOnly = !can(); }

  fresh(); set(kept ? kept.text : file.text); words.value = kept?.words ?? ''; tell(!('edit' in file) || can() ? '' : file.cut ? 'Only a part of this long file is shown, so it cannot be changed here' : SAYS.closed); if (kept && kept.rev !== file.rev && dirty()) meet(file);
  return {
    el: root, dirty, redraw: preview, as(mode) { root.dataset.as = mode; },
    disk(next) { if (busy || next.rev === now.rev || next.rev === clash?.rev) return; if (dirty()) return meet(next); now = next; part(); fresh(); set(now.text); tell(''); }, // nothing typed: the new version comes in by itself
    jump(line) { mark = line; lines(); const m = pre.querySelector('mark'); m?.scrollIntoView?.({ block: 'center' }); },
  };
}
