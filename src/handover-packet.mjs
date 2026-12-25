// Account handover (T-0247): the packet of a session, the paper it reads when it comes back. checkPacket says whether one is
// whole; deskPacket makes one for a session that cannot write (at its limit, stuck, or parked with the snapshot only). Pure.
// What leaves checkPacket for a log or the page: code, names and warn. They hold heading names only, never text of the packet.
import { clean, secretLines } from './handover-secrets.mjs';
import { firstLine, lastLine, paperName } from './handover-words.mjs';

const MAX_BYTES = 64 * 1024, STATUS_CHARS = 16_000, ROWS = 60;
const NEEDED = ['STATUS', 'NEXT'], FIELDS = ['ticket', 'branch', 'sha', 'done', 'doing'];
const KNOWN = [...NEEDED, 'AGENTS', 'WORKFLOWS', 'CRONS', 'BACKGROUND', 'OWNER QUESTIONS'];

// "none", a sign, nothing: no word that a session could go on from
const EMPTY = /^[^\p{L}\p{N}]*(?:(?:none|n\/?a)[^\p{L}\p{N}]*)?$/iu;

// snapshot = the row of this session in the look (or the whole look). sentAt and mtime in ms.
export function checkPacket({ text, run, name, sentAt, mtime, snapshot = null }) {
  const out = (code, names = [], more = {}) => ({ ok: code === 'ok', code, names, headings: [], next: [], warn: [], ...more });
  if (typeof text !== 'string') return out('packet_missing');
  if (!(mtime >= sentAt)) return out('packet_old');
  if (Buffer.byteLength(text) > MAX_BYTES) return out('packet_big');
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).map((l) => l.trimEnd()); while (lines.length > 1 && lines.at(-1) === '') lines.pop();
  if (lines.includes('## REFUSED')) return out('packet_refused');

  // Which part a line stands in. A heading that is not known is called "other": its words may be private.
  const parts = [{ title: 'line 1', at: 0, body: [] }], partOf = [];
  for (const [i, l] of lines.entries()) {
    const title = /^## (.+)$/.exec(l)?.[1];
    if (title) parts.push({ title: KNOWN.includes(title) ? title : title.startsWith('END') ? 'END' : 'other', at: i, body: [] }); else parts.at(-1).body.push(l);
    partOf.push(parts.at(-1).title);
  }
  const headings = parts.map((p) => p.title).filter((t) => KNOWN.includes(t)), secret = secretLines(lines);
  if (!secret) return out('packet_secret', ['other'], { headings });
  if (secret.length) return out('packet_secret', [...new Set(secret.map((i) => partOf[i]))], { headings });

  const part = (t) => parts.find((p) => p.title === t), filled = (t) => (part(t)?.body ?? []).filter((l) => l.trim());
  const twice = (t) => headings.filter((h) => h === t).length > 1, steps = filled('NEXT').map((l) => l.replace(/^\s*(?:\d+[.)]|[-*])\s*/, '').trim()), next = steps.filter((l) => !EMPTY.test(l));
  // The text of a line such as "done:", with the lines under it up to the next name.
  const field = (k) => { let on = false; const out = [];
    for (const l of filled('STATUS')) { const m = /^\W*([a-z]+)\W*?:\s*(.*)$/i.exec(l), name = m?.[1].toLowerCase();
      if (FIELDS.includes(name)) { on = name === k; if (on) out.push(m[2]); } else if (on) out.push(l.trim()); }
    return out.join(' ').trim(); };
  const bad = [];
  if (lines[0] !== firstLine(run, name)) bad.push('line 1');
  if (twice('STATUS') || ['done', 'doing'].every((k) => EMPTY.test(field(k)))) bad.push('STATUS');
  if (next.length < 1 || steps.length > 3 || next.some((l) => l.startsWith('(your next step')) || twice('NEXT') || part('NEXT').at < (part('STATUS')?.at ?? 0)) bad.push('NEXT');
  if (lines.at(-1) !== lastLine(run) || parts.filter((p) => p.title === 'END').length !== 1) bad.push('END'); // also a file that is still being written
  if (bad.length) return out('packet_bad', bad, { headings });

  const same = (a, b) => a.startsWith(b) || b.startsWith(a); // a short and a long form of one sha
  const seen = snapshot?.sessions ? snapshot.sessions.find((s) => s.name === name) : snapshot, warn = [];
  const branch = field('branch').replace(/[`*]/g, '').trim().split(/\s/)[0], sha = /\b[0-9a-f]{7,40}\b/i.exec(field('sha'))?.[0]?.toLowerCase();
  for (const k of FIELDS) if (!field(k)) warn.push(`no ${k}`);
  if (branch && seen?.branch && branch !== seen.branch) warn.push('branch differs');
  if (field('sha') && seen?.sha && !(sha && same(sha, seen.sha.toLowerCase()))) warn.push('sha differs');
  return out('ok', [], { headings, next, warn });
}

// Its STATUS file as it stands: whole, or its beginning and its end. A mark before each line, so no line reads as a heading.
function quoted(text) {
  const s = clean(text.replace(/[\x00-\x09\x0b\x0c\x0e-\x1f\x7f]+/g, ' ')).trim(), half = STATUS_CHARS / 2;
  const kept = s.length <= STATUS_CHARS ? s : `${s.slice(0, half)}\n(... the middle is left out, read the file ...)\n${s.slice(-half)}`;
  return clean(kept).split('\n').map((l) => `> ${l}`); // again after the cut: a cut line may read in another way
}

// session = its row in the look. Nothing here is a guess: what the desk cannot know says so, and "restart: check" is left to the session.
export function deskPacket({ session: s, statusText = null, run }) {
  // each value is cleaned alone, so a mark beside it stays
  const one = (v) => clean(String(v).replace(/[\x00-\x1f\x7f]+/g, ' ')), or = (v) => (v == null ? 'not known' : one(v));
  const rows = (list, line) => [...(list.length ? list.slice(0, ROWS).map(line) : ['none']), ...(list.length > ROWS ? [`(${list.length - ROWS} more in snapshot/${paperName(s.name)}.md)`] : [])];
  const open = s.agents.filter((a) => a.running !== false), agents = [...open, ...s.agents.filter((a) => a.running === false)];
  const jobs = new Map(); // programs by name: the desk does not write down command lines
  for (const c of s.children) { const k = `${one(c.comm)} | ${c.detached ? 'goes on alone | restart: no' : 'ends with Claude | restart: check'}`; jobs.set(k, (jobs.get(k) ?? 0) + 1); }
  const state = { idle: 'nothing', busy: 'a turn or an agent was running', shell: 'a background shell was running', waiting: 'a question was open' }[s.status] ?? 'not known';
  const file = typeof statusText === 'string' && statusText.trim() ? statusText : null;
  const ended = (a) => (a.parked ? 'stopped by the park | restart: check' : a.running === false ? 'finished | restart: no'
    : `${a.running ? 'running when the desk looked' : 'not known if it still ran'} | restart: check`);
  const lines = [firstLine(run, s.name), 'Made by the desk from its look at this session, because the session wrote no packet.', '## STATUS',
    `ticket: ${or(s.ticket)}`, `branch: ${or(s.branch)}`, `sha: ${or(s.sha)}`,
    `done: not known to the desk; ${file ? 'read STATUS FILE below and your last replies' : 'read your last replies'}`,
    `doing: ${state}, when the desk looked; agents not finished: ${open.length}, background programs: ${s.children.length}`,
    `folder: ${one(s.cwd)}`, `model: ${or(s.model)}`, `conversation: ${or(s.sessionId)}`, `transcript: ${s.transcript ? one(s.transcript.path) : 'not found'}`,
    '## NEXT', '1. Read the end of this conversation: your last replies, and the last order you were given.',
    `2. ${file ? `Compare it with your STATUS file: ${or(s.statusFile)}` : 'Look at your branch: uncommitted files and the last commits show what was in work.'}`,
    '3. Go on with the first thing that is not finished.',
    '## AGENTS', ...rows(agents, (a) => `${one(a.id)} | ${one(a.description)} | ${ended(a)}`),
    '## WORKFLOWS', ...rows(s.workflows, (w) => `${one(w)} | restart: check`),
    '## CRONS', ...rows(s.crons, (c) => `${one(c.id)} | ${one(c.when)} | ${c.durable ? 'kept on disk | restart: no' : 'ends with Claude | restart: check'}`),
    '## BACKGROUND', ...rows([...jobs], ([k, n]) => `${n > 1 ? `${n} x ` : ''}${k}`), ...(jobs.size ? ['(program names only; the commands are in your conversation)'] : []),
    '## OWNER QUESTIONS', s.dialog ? 'A question was open on your screen when the desk looked. It has no answer yet: ask it again.' : 'not known to the desk; look in your last replies',
    ...(file ? ['## STATUS FILE', `(${or(s.statusFile)}, as it was when this packet was made)`, ...quoted(file)] : [])];
  return `${lines.join('\n')}\n${lastLine(run)}\n`;
}
