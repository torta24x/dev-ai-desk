// D24 (T-0405, 2026-12-31): the names of the teams. One file, names.json in the Atlas folder: { "dev": "Dax", ... }. A role that is not in it has the name of the first heading of its MD file.
//   openTeamNames({ dir }) -> { all() -> { role: name }, of(role) -> name or null, rename(role, name) -> { role, name } }
// The roles are the files that are there: ATLAS.md = atlas, team-dev.md = dev. A rename writes names.json and that one heading; both or none. No fault holds a path.
import { closeSync, constants, fstatSync, openSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DeskError } from './store.mjs';

const NAME = /^\p{L}[\p{L}\p{N} .'-]{0,23}$/u, FILE = /^(?:(ATLAS)|team-([a-z0-9][a-z0-9-]{0,30}))\.md$/, H1 = /^#[ \t]+(.+?)[ \t]*$/m, MAX = 262_144, KEEP_MS = 5000;
// "Atlas - the manager" -> Atlas; "Dev team: Dax" -> Dax; else all of it. [before, name, after]
const partsOf = (h) => { const role = /^([^:]+:\s+)(.+)$/.exec(h); if (role) return [role[1], role[2], '']; const dash = /^(.+?)(\s+[–—-]\s+.*)$/.exec(h); return dash ? ['', dash[1], dash[2]] : ['', h, '']; };
// D26 (T-0407): the sections of a persona page. persona-sections.json = [ { title, from: [words] } ]; "@agents" and "@name" are fixed words. Broken or missing = the usual list.
export const DEFAULT_SECTIONS = [
  { title: 'Who', from: ['Persona', 'Who Atlas is'] }, { title: 'Jobs', from: ['What Atlas does', 'Must do', 'Must produce'] }, { title: 'Rules', from: ['Rules'] },
  { title: 'Done when', from: ['Done when'] }, { title: 'Names', from: ['@agents', '@name'] },
];
const str = (v, max) => typeof v === 'string' && v.length >= 1 && v.length <= max;
function goodSections(v) {
  if (!Array.isArray(v) || v.length < 1 || v.length > 12) return null; const seen = new Set();
  for (const s of v) { if (!isObj(s) || !str(s.title, 40) || seen.has(s.title) || !Array.isArray(s.from) || s.from.length > 12 || !s.from.every((w) => str(w, 60))) return null; seen.add(s.title); }
  return v.map((s) => ({ title: s.title, from: [...s.from] }));
}
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function openTeamNames({ dir, now = Date.now }) {
  let kept = null;
  // A plain file of this folder only: no link is followed.
  const read = (name) => { const fd = openSync(join(dir, name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK); try { const s = fstatSync(fd); if (!s.isFile() || s.size > MAX) throw new Error('not a plain file'); return readFileSync(fd, 'utf8'); } finally { closeSync(fd); } };
  function look() {
    const files = new Map(), names = {}; let list = [], own = {}, broken = false, sections = DEFAULT_SECTIONS, note; try { list = readdirSync(dir).sort(); } catch { /* no folder: no names */ }
    if (list.includes('names.json')) try { own = JSON.parse(read('names.json')); if (!isObj(own)) throw new Error('not a list of names'); } catch { own = {}; broken = true; }
    if (list.includes('persona-sections.json')) try { sections = goodSections(JSON.parse(read('persona-sections.json'))); if (!sections) throw new Error('not a list of sections'); } catch { sections = DEFAULT_SECTIONS; note = 'persona-sections.json cannot be read, so the usual sections are shown'; }
    for (const file of list) {
      const m = FILE.exec(file); if (!m) continue; let text; try { text = read(file); } catch { continue; }
      const role = m[1] ? 'atlas' : m[2], h = H1.exec(text)?.[1]; if (!h) continue; files.set(role, { file, text });
      const said = Object.hasOwn(own, role) && typeof own[role] === 'string' && NAME.test(own[role]) ? own[role] : partsOf(h)[1]; if (NAME.test(said)) names[role] = said;
    }
    return { at: now(), files, names, own, broken, sections, note };
  }
  const fresh = () => { if (!kept || now() - kept.at >= KEEP_MS || now() < kept.at) kept = look(); return kept; };
  const put = (name, text) => { const half = join(dir, `.${name}.${process.pid}.new`); try { writeFileSync(half, text, { flag: 'wx', mode: 0o644 }); renameSync(half, join(dir, name)); } catch (e) { rmSync(half, { force: true }); throw e; } };
  return {
    all: () => ({ ...fresh().names }), sections: () => { const k = fresh(); return { sections: k.sections.map((x) => ({ title: x.title, from: [...x.from] })), ...(k.note ? { note: k.note } : {}) }; }, of: (role) => { const n = fresh().names; return Object.hasOwn(n, role) ? n[role] : null; },
    rename(role, given) {
      const name = typeof given === 'string' ? given.trim() : ''; if (!NAME.test(name)) throw new DeskError('bad_name', 'a name is 1 to 24 letters, numbers, spaces, dots or dashes, and starts with a letter');
      kept = null; const { files, names, own, broken } = look(), f = files.get(role); if (!f) throw new DeskError('not_found', 'no such team'); if (broken) throw new DeskError('names_broken', 'names.json cannot be read, so nothing was changed');
      if (Object.entries(names).some(([r, n]) => r !== role && n.toLowerCase() === name.toLowerCase())) throw new DeskError('name_taken', 'another team has this name');
      const [before, , after] = partsOf(H1.exec(f.text)[1]), at = H1.exec(f.text), line = `# ${before}${name}${after}`;
      put(f.file, f.text.slice(0, at.index) + line + f.text.slice(at.index + at[0].length));
      try { put('names.json', `${JSON.stringify({ ...own, ...names, [role]: name }, null, 2)}\n`); } catch (e) { put(f.file, f.text); throw e; }
      return { role, name };
    },
  };
}
