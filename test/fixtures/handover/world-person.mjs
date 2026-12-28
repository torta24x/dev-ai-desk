// The owner after the whole machine has stopped (T-0247, HND-T81). He knows nothing but what the page, the shell command and the papers of
// the run say: he presses the buttons they show and types the lines they give. Where they give no line for what they ask, that is written
// down as bad, and he does it anyway, so that the next fault can be seen too.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nowOf, stepLines } from '../../../public/handover-now.js';

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : ''), SIGN_IN = ['to_dead', 'switch_failed', 'no_way_back', 'as_live_unproven', 'save_failed', 'live_older', 'live_unknown', 'wrong_live'];
const papers = (v) => ({ card: read(join(v.run.dir, 'CARD.txt')), list: read(join(v.run.dir, 'resume-by-hand.sh')) });
export function said(v) { const n = nowOf(v); return [n.what, n.waits, n.you, ...(v.card?.lines ?? []), v.waiting?.words, v.waiting?.fix, ...v.progress.flatMap((p) => [p.words, p.fix]), ...v.checks.filter((c) => !['PASS', 'SKIP'].includes(c.level)).flatMap((c) => [c.words, c.fix])].filter(Boolean); }
// The line of a block of resume-by-hand.sh.
function lineOf(v, name, letter) { const all = papers(v).list.split('\n# ---- ').slice(1).find((x) => new RegExp(`^\\d+ of \\d+: ${name} `).test(x))?.split('\n') ?? [], i = all.indexOf(`# ${letter}`); return i < 0 ? null : all.slice(i + 1).find((l) => l && !l.startsWith('#')) ?? null; }
// A whole command that begins tmux or its keeper, if one is given.
const tmuxLine = (texts) => texts.flatMap((x) => x.split('\n')).map((x) => /(?:^|[:\s])((?:systemd-run\s[^\n]*\btmux\b|tmux (?:new-session|new)\b|(?:bash |sh )?~?\/[^\s;]*\.sh\b)[^\n]*?)(?:\.?$|\. (?=[A-Z])|; (?=then\b)| - (?=then\b))/.exec(x)?.[1]).find(Boolean) ?? null;

// ---- lines a person copies. A shown line without its number or its label; only what begins as a command counts.
const COMMAND = /^(?:[A-Z_]+=\S+ )*(?:systemd-run|tmux|claude|cd|ps|exec|\/\S+)(?: |$)/;
const bare = (l) => { const x = l.trim().replace(/^\d+[.)]\s+/, ''), y = x.replace(/^[^:'"]{1,60}:\s+/, ''); return (COMMAND.test(x) ? x : y).replace(/\s{2,}\(.*$/, ''); };
export const commandsIn = (text) => String(text).split('\n').map(bare).filter((l) => COMMAND.test(l));
// Can it be typed as it stands? null = yes. A real bash reads it and runs nothing; words of a sentence behind a command are no part of it.
export function typable(line) {
  if (/[;&|]\s*(?:then|and|or|after)\b(?! *$)|\s-\s+then\b|\bin that window\b/i.test(line.replace(/'[^']*'/g, "''"))) return 'a sentence is glued to it';
  try { execFileSync('/bin/bash', ['--norc', '-n', '-c', line], { stdio: 'pipe', env: {} }); return null; } catch (e) { return `bash does not take it: ${String(e.stderr).split('\n')[0].slice(0, 120)}`; }
}
// What the page and the shell show of a run that has ended.
const shownAtEnd = (v) => { const n = nowOf(v); return [n.what, n.you, ...(stepLines(v)?.lines ?? []).map((l) => (typeof l === 'string' ? l : [l.name, l.text, l.line, ...(l.lines ?? [])].filter(Boolean).join('\n')))].join('\n'); };
// The law of every end: the page, the shell and the card name each session that is not living, with lines that start it as they stand, and say
// no more than is true. mend() = what the person repairs before he types (a program that did not start). -> what is bad.
export function trueEnd(w, v, { mend = () => {} } = {}) {
  const bad = [], note = (x) => bad.push(x), now = nowOf(v), card = papers(v).card, shown = shownAtEnd(v), known = v.sessions.map((s) => s.name), gone = known.filter((n) => !w.up(n)), list = v.options?.notBack ?? [];
  if (!v.run.closedAt) return [`the run does not end: ${v.run.state} ${v.waiting?.code ?? ''}`]; if (w.hold()) note('the HOLD is left behind');
  if (JSON.stringify(list.map((x) => x.name).sort()) !== JSON.stringify([...gone].sort())) note(`not open: ${gone.join(', ') || 'none'}; the record says: ${list.map((x) => x.name).join(', ') || 'none'}`);
  if (gone.length && /\bDone\b|sessions work|before any session was ended/.test(now.what)) note(`false: "${now.what}"`);
  for (const a of ['amber', 'beryl', 'coral']) if (new RegExp(`(?:still|under) ${a}\\b`).test(now.what) && w.liveAccount() !== a) note(`false: "${now.what}", live is ${w.liveAccount()}`);
  const mark = read(join(w.slots, '.current')).trim(), at = w.tokenIn(join(w.slots, `${mark}.json`)); if (mark && /^tok-([a-z]+)-/.exec(at ?? '')?.[1] !== w.liveAccount() && w.dead.has(at) && !w.dead.has(w.liveToken())) note(`.current says ${mark}, live is ${w.liveAccount()}`);
  for (const c of new Set([...commandsIn(shown), ...commandsIn(card), ...v.checks.flatMap((x) => commandsIn(x.fix ?? '')), ...commandsIn(papers(v).list)])) { const no = typable(c); if (no) note(`${no}: ${c.slice(0, 200)}`); }
  if (gone.length) mend();
  for (const n of gone) {
    for (const [where, text] of [['the page', shown], ['the card', card]]) if (!new RegExp(`\\b${n}\\b`).test(text)) note(`${where} does not name ${n}`);
    const x = list.find((y) => y.name === n), lines = x ? x.lines ?? [x.line] : []; if (!lines.length) { note(`${n}: no line to type`); continue; } if (!lines.some((l) => /\btmux attach\b/.test(l))) note(`${n}: no line brings him into its window`);
    for (const l of lines) for (const [where, text] of [['the page', shown], ['the card', card]]) if (!text.includes(l)) note(`${where} does not show the line: ${l.slice(0, 80)}`);
    // Typed one after the other: what begins with tmux in a shell of his own, the rest in the window he is in then.
    if (!w.b.tmuxUp && !/new-session/.test(lines[0])) note(`${n}: there is no tmux server, and the first line does not make one`);
    for (const l of lines) { const no = typable(l); if (no) { note(`${no}: ${l.slice(0, 200)}`); continue; } if (/^(?:systemd-run|tmux) /.test(l)) { if (!w.typeInShell(l)) note(`it does not work: ${l.slice(0, 120)}`); } else w.typeInWindow(n, l); }
    if (!w.up(n)) note(`${n} is lost: its lines do not start it`); else if (w.sessions.get(n).odd) note(`${n} runs in a window that hides it from the next run`);
  }
  return [...new Set(bad)];
}

export async function person(w, v, { then = 'continue', third = null } = {}) {
  const bad = [], story = [], seen = new Map(); let went = false, asLive = false; const names = [...w.sessions.keys()], note = (x) => { if (!bad.includes(x)) bad.push(x); };
  const press = async (what, more) => { story.push(`${what}${more?.name ? ` ${more.action} ${more.name}` : more?.asLive ? ' as live' : ''}`); try { v = await w[what](more); } catch (e) { note(`${what} was shown but is refused: ${e.code}`); v = await w.view(); return false; } story.push(`-> ${v.run.state} ${v.waiting?.code ?? ''}${v.waiting?.names?.length ? ` (${v.waiting.names})` : ''}`); return true; };
  const byHand = (name) => { // line C makes the window; when Claude is not in it, line B is typed there
    const c = lineOf(v, name, 'C'), b = lineOf(v, name, 'B'); if (!c) return note(`${name}: the paper has no line C`); if (!w.typeInShell(c)) return note(`${name}: line C does not work`);
    if (!w.up(name) && !(b && w.typeInWindow(name, b))) return note(`${name}: line C and line B do not start it`); story.push(`by hand ${name}`); return undefined; };
  const tmux = () => { const line = tmuxLine([v.waiting?.fix, v.waiting?.words, ...said(v)].filter(Boolean)); story.push('tmux'); if (line && w.typeInShell(line)) return; note(line ? `the line for tmux does not work: ${line}` : 'tmux or its keeper has to be started, and no line says how'); w.keeperUp(); };
  for (let i = 0; i < 24 && !v.run.closedAt; i++) {
    const code = v.waiting?.code ?? '', texts = said(v), all = texts.join('\n'), key = JSON.stringify([v.run.state, code, v.waiting?.names, v.actions, names.map((n) => w.up(n)), v.progress.map((p) => [p.state, p.code])]); seen.set(key, (seen.get(key) ?? 0) + 1);
    if (seen.get(key) > 2) { note(`no way on from ${v.run.state} ${code} (${v.waiting?.names ?? ''}): it goes round`); break; }
    if ((!w.b.tmuxUp || !w.b.clients) && /tmux|window/.test(`${v.waiting?.words} ${v.waiting?.fix}`)) tmux();
    const row = (fn) => v.progress.find(fn), named = (n) => (v.waiting?.names ?? []).some((x) => x.split(/[\s(]/)[0] === n) || Boolean(row((p) => p.name === n && p.code));
    if (/line C\b|resume-by-hand/.test(all) && w.b.tmuxUp) for (const n of names.filter((x) => named(x) && !w.up(x) && !['VERIFYING'].includes(x))) byHand(n);
    if (!went && then !== 'continue') { went = true; if (v.actions.includes(then === 'backOut' ? 'back_out' : then)) { await press(then); continue; } note(`${then} is not offered at ${v.run.state}`); }
    const alone = row((p) => p.actions.includes('snapshot_only') && !w.up(p.name)); if (alone) { await press('session', { name: alone.name, action: 'snapshot_only' }); continue; }
    const again = row((p) => p.actions.includes('send_again') && w.up(p.name) && !w.told.some((m) => m.name === p.name && m.pid === w.sessions.get(p.name).main.pid)); if (again && await press('session', { name: again.name, action: 'send_again' })) continue;
    const fine = row((p) => p.actions.includes('accept') && w.up(p.name) && seen.get(key) > 1); if (fine) { await press('session', { name: fine.name, action: 'accept' }); continue; }
    if (SIGN_IN.includes(code) && seen.get(key) > 1 && /claude \/login/.test(`${all}`)) { w.login(third ?? 'coral'); story.push('signed in by hand'); if (v.actions.includes('continue_as_live')) { asLive = true; await press('continue', { asLive: true }); continue; } note(`a sign-in by hand is asked at ${v.run.state} ${code}, and "as live" is not offered`); }
    if (!v.actions.includes('continue')) { note(`no order is possible at ${v.run.state} ${code}`); break; } await press('continue');
  }
  // ---- the end: every session once, or named with the lines that start it; no HOLD; no false word; each shown line can be typed
  for (const x of trueEnd(w, v)) note(x);
  if (v.run.closedAt && v.run.state !== 'ABORTED') for (const n of v.sessions.map((s) => s.name)) if (w.up(n) && w.opens.some((o) => o.name === n) && !w.told.some((m) => m.name === n && ['resume', 'cancel'].includes(m.kind) && m.pid === w.sessions.get(n).main.pid)) note(`${n} works, and nobody told it what happened`);
  for (const x of w.faults()) note(x);
  return { v, bad, story, asLive };
}
