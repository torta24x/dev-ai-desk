// Account handover (T-0247): the proofs after the resume. Each looks at the files again; none gives back text of a conversation.
// A transcript can be hundreds of megabytes: it is read in slices through one buffer, with a pause after each, so the desk
// can go on. What cannot be read is null or false, never "fine".
import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { say } from './handover-contract.mjs';
import { DeskError } from './store.mjs';

const SLICE = 1024 * 1024, LINE_MAX = SLICE; // a longer line is a tool result or a picture, never the short answer looked for
const END = 64 * 1024; // zero bytes this near to the end are the mark of a machine that stopped while it wrote
const breath = () => new Promise((r) => setImmediate(r));

// Gives each slice of [from, to) to fn until fn answers true. The buffer is used again: fn copies what it keeps.
async function slices(fd, from, to, fn) {
  const buf = Buffer.allocUnsafe(Math.max(1, Math.min(SLICE, to - from)));
  for (let at = from; at < to;) {
    const { bytesRead } = await fd.read(buf, 0, Math.min(buf.length, to - at), at); if (!bytesRead) return at;
    at += bytesRead; if (fn(buf.subarray(0, bytesRead))) return at;
    await breath();
  }
  return to;
}
async function withFile(session, bad, fn) {
  let fd; try { fd = await open(session.transcript.path, 'r'); return await fn(fd); } catch { return bad; } finally { await fd?.close().catch(() => {}); }
}
async function hashOf(fd, bytes) {
  const h = createHash('sha256'); return await slices(fd, 0, bytes, (part) => { h.update(part); }) === bytes ? h.digest('hex') : null;
}

// Why the end of this file cannot be whole: shorter than the desk saw it, empty, no line end, or zero bytes near the end.
async function isCut(fd, size, seen) {
  if (!size || size < (seen ?? 0)) return true;
  const buf = Buffer.alloc(Math.min(END, size)), { bytesRead } = await fd.read(buf, 0, buf.length, size - buf.length);
  return bytesRead !== buf.length || buf.at(-1) !== 10 || buf.includes(0);
}
// The whole transcript at rest -> { bytes, sha256 }. null = not readable, or somebody wrote into it meanwhile. A cut one is refused:
// its sums would call the damage fine for ever. cutOk = the owner said that it may come back as it is; then the answer says cut: true.
export async function sums(session, { cutOk = false } = {}) {
  const v = await withFile(session, null, async (fd) => {
    const a = await fd.stat(), cut = await isCut(fd, a.size, session.transcript.bytes), sha256 = await hashOf(fd, a.size), b = await fd.stat();
    return sha256 && a.size === b.size && a.mtimeMs === b.mtimeMs ? { bytes: a.size, sha256, ...(cut && { cut }) } : null;
  });
  if (!v?.cut || cutOk) return v;
  let w; try { w = say('transcript_cut', { names: [session.name] }); }
  catch { w = { words: `the saved conversation is cut or damaged at its end: ${session.name}`, fix: 'look at its last lines, then say if it may start as it is' }; }
  throw Object.assign(new DeskError('transcript_cut', w.words, w.fix), { session: session.name });
}
// The old transcript is still the beginning of the new one, byte for byte.
export const prefix = (session, old) => withFile(session, false, async (fd) => (
  Boolean(old?.sha256) && Number.isInteger(old.bytes) && (await fd.stat()).size >= old.bytes && await hashOf(fd, old.bytes) === old.sha256));

// An answer of the main conversation begins with the line "HANDOVER <run> BACK <name>". The resume prompt holds the same words,
// so only an answer counts. from = where to begin, the size of the transcript at rest.
export const marker = (session, run, { from = 0 } = {}) => withFile(session, false, async (fd) => {
  const id = run?.id ?? run, want = `HANDOVER ${id} BACK ${session.name}`;
  return await has(fd, from, (line) => {
    if (!line.includes(id)) return false;
    let j; try { j = JSON.parse(line.toString('utf8')); } catch { return false; }
    if (j?.type !== 'assistant' || j.isSidechain) return false;
    const c = j.message?.content, texts = typeof c === 'string' ? [c] : Array.isArray(c) ? c.filter((x) => x?.type === 'text').map((x) => String(x.text)) : [];
    return texts.some((t) => t.trimStart().split('\n')[0].trimEnd() === want);
  }) === true;
});
// Did a message of the desk reach this conversation? header = its first line, with the number; run = the run it names. true, false,
// or null when the file cannot be read or is shorter than it was: then nobody can tell.
export const told = (session, header, run, { from = 0 } = {}) => withFile(session, null, async (fd) => {
  if ((await fd.stat()).size < from) return null;
  return has(fd, from, (line) => {
    if (!line.includes(run) || !line.includes(header)) return false;
    let j; try { j = JSON.parse(line.toString('utf8')); } catch { return null; } return ['user', 'queue-operation'].includes(j?.type) && !j.isSidechain;
  });
});
// Is there a line from that byte on for which isIt answers true? null = no, but one could not be told: isIt said null, or a line without
// an end holds zero bytes, so something may be hidden in it. Zero bytes before a line are what a stopped machine left; they are passed over.
async function has(fd, from, isIt) {
  let held = [], size = 0, zero = false, found = false;
  const test = (line) => { const v = isIt(line); if (v === null && found === false) found = null; else if (v) found = true; };
  const bare = (p) => { let at = 0; while (at < p.length && p[at] === 0) at += 1; return p.subarray(at); };
  const keep = (part) => {
    const p = size ? part : bare(part); if (!p.length) return;
    size += p.length; zero ||= p.includes(0); if (size > LINE_MAX) held = []; else held.push(Buffer.from(p));
  };
  const ended = () => { if (size > LINE_MAX) { if (zero && !found) found = null; } else if (size) test(Buffer.concat(held)); held = []; size = 0; zero = false; };
  await slices(fd, from, (await fd.stat()).size, (part) => {
    let at = 0; for (let nl; !found && (nl = part.indexOf(10, at)) >= 0; at = nl + 1) {
      if (size) { keep(part.subarray(at, nl)); ended(); } else test(bare(part.subarray(at, nl)));
    }
    if (!found) keep(part.subarray(at)); return found === true;
  });
  if (!found) ended(); return found;
}

// Names of the sessions whose conversation is not open now. One without an id cannot be proven, so it counts as missing.
export function missing(snapshot, now) {
  const open = new Set(now.sessions.map((s) => s.sessionId).filter(Boolean));
  return snapshot.sessions.filter((s) => !open.has(s.sessionId)).map((s) => s.name);
}
// The windows whose conversation is open more than once now, all of them by name.
export function doubles(now) {
  const count = new Map(); for (const { sessionId: id } of now.sessions) if (id) count.set(id, (count.get(id) ?? 0) + 1);
  return now.sessions.filter((s) => count.get(s.sessionId) > 1).map((s) => s.name);
}
// Two answers of manifest() -> paths only. A file that could not be read is not proven to be the same: it is in changed.
export function manifestDiff(a, b) {
  if (!a?.files || !b?.files) throw new Error('handover: a list of sums is missing');
  const has = (m, f) => Object.hasOwn(m.files, f), before = Object.keys(a.files).sort(), after = Object.keys(b.files).sort();
  return { added: after.filter((f) => !has(a, f)), removed: before.filter((f) => !has(b, f)),
    changed: before.filter((f) => has(b, f) && (a.files[f] !== b.files[f] || b.files[f] === 'unreadable')) };
}
