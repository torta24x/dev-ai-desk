// D23 (T-0404, 2026-12-31): the Atlas tree of the Docs tab. Three levels on the left, the picked MD file as a page on the right.
// D24 (T-0405): the names of the teams come from the desk, and a team page has Rename.
// Level 1 is the file with the name of the home (ATLAS.md), level 3 the team-*.md files, level 2 the rest. No copy: each file is asked for by its id, again when it changed.
//   mountTree({ document, host, ask, onAddress(name), names() -> { names: { role: name } }, rename(role, name) }) -> { show(files, name) -> false when that name is not there, update(files), hide(), name() }
//   files = rows of the map { id, name, rev }; ask(id, alive) -> the file answer or null
// D27 (T-0408): Side by side, Preview and File of one editor (docs-edit.js): save(body), drafts = Map of what is typed and not saved.
// D26 (T-0407): two tabs above the page, Preview and File (the choice is a variable of the mount: not storage, not the address). ATLAS.md and team-*.md are drawn as cards (docs-persona.js).
//   mountTree({ ..., copy(text) -> Promise<boolean> }); names() may also answer sections: [{ title, from }] and sectionsNote.
import { drawMd, slugOf } from './docs-md.js';
import { mountEditor } from './docs-edit.js'; // D27 (T-0408)
import { DEFAULT_SECTIONS, groupMd, splitAgents } from './docs-persona.js';

export const TREE_HOME = 'atlas';
export const nameOf = (file) => file.name.replace(/\.md$/i, '').toLowerCase();
const levelOf = (name) => (name === TREE_HOME ? 1 : name.startsWith('team-') ? 3 : 2);
// "Atlas — the manager" -> Atlas, the manager; "Dev team: Dax" -> Dax, Dev team
function titleOf(text, name) {
  const h = /^#\s+(.+?)\s*$/m.exec(text ?? '')?.[1]; if (!h) return { title: name, note: '' };
  const role = /^([^:]+):\s+(.+)$/.exec(h); if (role) return { title: role[2], note: role[1] };
  const [title, note = ''] = h.split(/\s+[–—-]\s+/); return { title, note };
}

const roleOf = (name) => (name === TREE_HOME ? name : /^team-(.+)$/.exec(name)?.[1] ?? null);

export function mountTree({ document, host, ask, onAddress = () => {}, names = async () => ({ names: {} }), rename = null, copy = async () => false, save = async () => { throw new Error('The file was not saved'); }, drafts = new Map(), later }) {
  const el = (tag, id, ...kids) => { const n = document.createElement(tag); n.className = id; n.dataset.testid = id; n.append(...kids); return n; };
  const nav = el('nav', 'docs-tree-nav'); nav.setAttribute('aria-label', 'Atlas'); const page = el('article', 'docs-tree-page'); let view = 'both', ed = null; // 'both' = side by side, 'view' = Preview, 'file' = File; ed = { id, n, box } the editor on show
  const tabs = el('div', 'docs-tree-tabs'); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Show the file as');
  const tabBy = Object.fromEntries([['both', 'Side by side'], ['view', 'Preview'], ['file', 'File']].map(([k, words]) => { const b = el('button', 'docs-tree-tab', words); b.setAttribute('type', 'button'); b.setAttribute('role', 'tab'); b.dataset.tab = k; b.addEventListener('click', () => { if (view === k) return; view = k; draw(); }); return [k, b]; }));
  const ORDER = Object.keys(tabBy); tabs.append(...Object.values(tabBy)); const main = el('div', 'docs-tree-main', tabs, page); host.replaceChildren(nav, main);
  const marks = () => { for (const [k, b] of Object.entries(tabBy)) { b.setAttribute('aria-selected', String(view === k)); b.setAttribute('tabindex', view === k ? '0' : '-1'); } };
  tabs.addEventListener('keydown', (ev) => { if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return; ev.preventDefault(); view = ORDER[(ORDER.indexOf(view) + (ev.key === 'ArrowRight' ? 1 : ORDER.length - 1)) % ORDER.length]; draw(); tabBy[view].focus(); });
  let teams = {}, sections = DEFAULT_SECTIONS, sectionsNote = null, form = null, reads = 0; // form = the name that is being typed: { role, fault, busy }
  let files = [], picked = null, on = false, turn = 0, heading = null; const texts = new Map(); // id -> { rev, text, failed }

  const at = (name) => files.find((f) => nameOf(f) === name);
  function button(f, id, kids) { const b = el('button', id, ...kids); b.setAttribute('type', 'button'); b.dataset.name = nameOf(f); b.addEventListener('click', () => open(nameOf(f))); return b; }
  const teamName = (n) => { const r = roleOf(n); return r && Object.hasOwn(teams, r) ? teams[r] : null; };
  const words = (f) => { const n = nameOf(f), said = titleOf(texts.get(f.id)?.text, n), title = teamName(n) ?? said.title, { note } = said; return [el('b', 'docs-tree-title', title), ...(note ? [' ', el('span', 'docs-tree-note', note)] : [])]; };
  function open(name, to = null) { if (picked !== name) { form = null; picked = name; page.scrollTop = 0; } heading = to; onAddress(name); draw(); read(); }
  // manage.md, manage.md#report or #teams; a heading is found by its whole name or by the first words of it
  function onLink(href) { const [file, frag = null] = href.replace(/^\.\//, '').split('#'); const name = file ? file.replace(/\.md$/i, '').toLowerCase() : picked; return at(name) && (!file || /\.md$/i.test(file)) ? () => open(name, frag && slugOf(frag)) : null; }

  function draw() {
    marks();
    const had = nav.contains(document.activeElement) ? document.activeElement.dataset.name : null;
    nav.replaceChildren(...files.map((f) => { const n = nameOf(f), b = button(f, 'docs-tree-node', words(f)); b.dataset.level = String(levelOf(n)); if (n === picked) b.setAttribute('aria-current', 'page'); return b; }));
    if (had) [...nav.children].find((b) => b.dataset.name === had)?.focus({ preventScroll: true });
    const f = at(picked), got = f && texts.get(f.id); if (!got) { page.replaceChildren(el('p', 'docs-tree-says', 'Reading the file')); ed = null; delete page.dataset.edit; marksOf(); return; }
    if (got.failed) { page.replaceChildren(el('p', 'docs-tree-says', 'The file could not be read')); ed = null; delete page.dataset.edit; marksOf(); return; }
    marksOf();
    // One editor for each picked file; a new version of the file, another name or other sections change it in its place, so what is typed stays.
    if (ed?.id !== f.id) { page.dataset.edit = f.id; ed = { id: f.id, n: got.n, box: mountEditor({ document, file: got.file, draw: pageOf, save, copy, drafts, later, onDraft: () => { if (drafts.has(f.id)) form = null; marksOf(); }, onSaved: (file) => { const was = texts.get(f.id); texts.set(f.id, { ...was, n: ++reads, text: file.text, file }); draw(); } }) }; page.replaceChildren(ed.box.el); page.dataset.as = ''; }
    ed.box.as(view); ed.box.sync(); if (ed.n !== got.n) { ed.n = got.n; ed.box.disk(got.file); }
    const as = JSON.stringify([teamName(picked), form && [form.fault, form.busy], levelOf(picked) !== 2 && [sections, sectionsNote], levelOf(picked) === 1 && files.map((x) => texts.get(x.id)?.n ?? null)]); // not what is typed as a name: a new read must not take the field away
    if (page.dataset.as !== as) { const first = page.dataset.as === ''; page.dataset.as = as; if (!first) ed.box.redraw(); if (form && !form.busy) { const i = page.querySelector('[data-testid="docs-tree-name"]'); i?.focus(); i?.select?.(); } }
    after();
  }
  // The preview of a text: the saved one, or the one that is being typed.
  function pageOf(text) {
    const f = at(picked), persona = levelOf(picked) !== 2, cut = persona ? splitAgents(text) : { text, agents: null }, md = drawMd(document, cut.text, { onLink });
    const h1 = [...md.children].find((n) => n.tagName === 'H1'); if (rename && h1 && teamName(picked) && !drafts.has(f.id)) { const next = [...md.children][[...md.children].indexOf(h1) + 1], n = form ? editor() : again(); if (next) md.insertBefore(n, next); else md.append(n); }
    if (persona) groupMd(md, sections, { document, agents: cut.agents, name: teamName(picked), note: sectionsNote });
    if (levelOf(picked) === 1 && files.length > 1) { const cards = el('div', 'docs-tree-cards', ...files.filter((x) => x !== f).map((x) => button(x, 'docs-tree-card', words(x)))); const first = [...md.children].find((n) => n.classList.contains('docs-persona-card') || n.tagName === 'H2'); if (first) md.insertBefore(cards, first); else md.append(cards); }
    return md;
  }
  function marksOf() { for (const b of nav.children) { const f = at(b.dataset.name), old = [...b.children].find((n) => n.dataset.testid === 'docs-tree-draft'), has = f && drafts.has(f.id); if (has && !old) b.append(el('span', 'docs-tree-draft', 'Not saved')); else if (!has) old?.remove(); } }
  function after() {
    if (heading) { const all = [...page.querySelectorAll('[data-slug]')], h = all.find((x) => x.dataset.slug === heading) ?? all.find((x) => x.dataset.slug.startsWith(`${heading}-`)); heading = null; h?.scrollIntoView?.({ block: 'start' }); h?.focus?.({ preventScroll: true }); }
  }
  function again() { const b = el('button', 'docs-tree-rename', 'Rename'); b.setAttribute('type', 'button'); b.addEventListener('click', () => { form = { role: roleOf(picked), text: teamName(picked), fault: '', busy: false }; draw(); }); return b; }
  function editor() {
    const mine = form, field = el('input', 'docs-tree-name'); field.value = mine.text; for (const [k, v] of [['aria-label', 'New name'], ['maxlength', '24'], ['autocomplete', 'off'], ['spellcheck', 'false']]) field.setAttribute(k, v); field.addEventListener('input', () => { mine.text = field.value; });
    const save = el('button', 'docs-tree-save', 'Save'); save.setAttribute('type', 'submit'); const stop = el('button', 'docs-tree-stop', 'Cancel'); stop.setAttribute('type', 'button'); const close = () => { form = null; draw(); page.querySelector('[data-testid="docs-tree-rename"]')?.focus(); }; stop.addEventListener('click', close);
    const n = el('form', 'docs-tree-form', field, save, stop, ...(mine.fault ? [el('span', 'docs-tree-fault', mine.fault)] : [])); n.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); } });
    n.addEventListener('submit', async (ev) => {
      ev.preventDefault(); if (mine.busy) return; mine.busy = true; mine.text = field.value; save.disabled = true;
      try { await rename(mine.role, field.value); if (form === mine) form = null; for (const f of files) if (roleOf(nameOf(f)) === mine.role) texts.delete(f.id); await load(); } catch (e) { mine.fault = e?.message ?? 'The name was not saved'; }
      mine.busy = false; if (on) { draw(); read(); }
    });
    return n;
  }
  async function load() { try { const got = await names(); teams = got?.names ?? {}; sections = Array.isArray(got?.sections) && got.sections.length ? got.sections : DEFAULT_SECTIONS; sectionsNote = typeof got?.sectionsNote === 'string' ? got.sectionsNote : null; } catch { /* the names stay as they were */ } }
  // One after the other, the picked one first: the server takes only a few questions at a time.
  async function read() {
    const mine = ++turn, alive = () => on && mine === turn;
    for (const f of [at(picked), ...files.filter((x) => nameOf(x) !== picked)]) {
      const old = f && texts.get(f.id); if (!f || (old && !old.failed && old.rev === f.rev)) continue;
      try { const got = await ask(f.id, alive); if (!alive()) return; if (got) texts.set(f.id, { rev: f.rev, n: ++reads, text: got.text ?? '', file: { ...got, id: f.id, rev: got.rev ?? f.rev, text: got.text ?? '' } }); } catch { if (!alive()) return; texts.set(f.id, { rev: f.rev, failed: true }); }
      draw();
    }
  }
  function update(list) { files = [...list].sort((a, b) => levelOf(nameOf(a)) - levelOf(nameOf(b)) || nameOf(a).localeCompare(nameOf(b))); if (!at(picked)) picked = files[0] ? nameOf(files[0]) : null; if (on) { draw(); read(); load().then(() => { if (on && !form) draw(); }); } }
  return {
    show(list, name = null) { on = true; const known = !name || list.some((f) => nameOf(f) === name); if (name && known && picked !== name) { form = null; picked = name; page.scrollTop = 0; } else if (name && !known) picked = null; update(list); return known; },
    took(file) { const old = texts.get(file.id); if (!old) return; texts.set(file.id, { ...old, n: ++reads, text: file.text ?? '', file }); if (on) draw(); }, // saved in the side panel
    update, hide() { on = false; turn++; }, name: () => picked,
  };
}
