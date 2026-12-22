// CHT-T14 [sev:high] Dev Desk T-0210: what the desk keeps of each prompt and its answer, and finding it again.
// Owner words (verbatim): "option to tracka nd maintain deatils and promtps and outpu there same as vscode"
// CHT-T14 s1 the answer is the text after the prompt's own row, up to the next person; masked; "tools used" is a count.
// CHT-T14 s2 it closes when the next person writes, when the idle session adds nothing for two looks, or after 30 minutes.
// CHT-T14 s3 search: this branch only, wildcards are plain signs, 30 a page, a masked word is not found by its secret.
// CHT-T14 s6 a prompt to a session of a private folder is history for owners only: no row, no count, no search hit for others.
// CHT-T14 s4 text is gone after the kept days; the line that it happened stays.
// CHT-T14 s5 P-n is made once, also by two desks at the same time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { load } from './fixtures/chat/pane-sim.mjs';
import { ID, LEAKS, PRIVATE, lines, result, said, thought, typed, used } from './fixtures/chat/rows.mjs';

const DAY = 86_400_000;
async function book(t, { keepDays = 90 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'cht-t14-')); t.after(() => rmSync(dir, { recursive: true, force: true })); mkdirSync(join(dir, 'p')); let at = Date.parse('2026-12-20T09:00:00Z'); const now = () => at; const { openChatReader } = await load('src/chat-read.mjs'); const { openChatLog } = await load('src/chat-log.mjs');
  const reader = openChatReader({ projectsDir: dir, limits: { firstBytes: 1048576, maxBytes: 4194304, maxRows: 400 }, now }); const file = join(dir, 'desk.sqlite'); const open = () => { const l = openChatLog({ file, reader, keepDays, now }); t.after(() => { try { l.close(); } catch { /* closed */ } }); return l; }; const log = open(); const chat = join(dir, 'p', `${ID(1)}.jsonl`); writeFileSync(chat, lines(typed('older words'), said('OLDER ANSWER'))); let n = 0;
  const find = (...a) => log.search(...a.concat(Array(4 - a.length).fill(null)), { isOwner: true }); const put = (text = 'do it', o = {}) => log.open({ who: 'owner1', nonce: `nonce-nonce-nonce-${++n}`, text, repo: 'alpha', branch: 'work/a', row: '1'.repeat(16), session: ID(1), name: 'one', private: false, ...o }).id;
  const confirmed = (text) => { const id = put(text); const st = statSync(chat); for (const s of ['sending', 'sent', 'confirmed']) assert.equal(log.state(id, s, null, s === 'sending' ? `${st.ino}:${st.size}` : null), true, s); appendFileSync(chat, lines(typed(`From the desk, owner1, ${id}:\n${text}`))); return id; };
  return { dir, file, log, open, chat, put, confirmed, add: (...r) => appendFileSync(chat, lines(...r)), later: (ms = 2000) => { at += ms; }, find, one: (id) => find('alpha', 'work/a').items.find((i) => i.id === id) };
}

test('CHT-T14 s1 the answer', async (t) => {
  const x = await book(t); const id = x.confirmed('open the PR'); x.add(thought('THOUGHT'), said('First part.'), used('a', 'Bash', { command: 'echo CMD' }), result('a', 'OUTPUT')); await x.log.answer(id, { idle: false }); let a = x.one(id).answer; assert.deepEqual([a.md, a.done, a.tools], ['First part.', false, 1]); x.later(); x.add(said(`Second ${Object.values(PRIVATE).join(' ')}`), used('b', 'Read', { file_path: '/x/y' })); await x.log.answer(id, { idle: false }); a = x.one(id).answer; assert.match(a.md, /^First part\.\s+Second /); assert.equal(a.tools, 2);
  const s = JSON.stringify(x.find('alpha', 'work/a')); for (const l of [...LEAKS, 'THOUGHT', 'CMD', 'OUTPUT', 'OLDER ANSWER', ID(1)]) assert.ok(!s.includes(l), l); const db = new DatabaseSync(x.file, { readOnly: true }); const kept = db.prepare("SELECT text FROM prompt_messages WHERE role = 'agent'").all().map((r) => r.text).join(); db.close(); for (const l of LEAKS) assert.ok(!kept.includes(l), `kept masked: ${l}`);
  const big = await book(t); const b = big.confirmed('long'); big.add(said('w '.repeat(9000)), said('v '.repeat(9000))); await big.log.answer(b, {}); a = big.one(b).answer; assert.ok(a.md.length <= 20_000); assert.equal(a.cut, true);
});
test('CHT-T14 s2 when it closes', async (t) => {
  const x = await book(t); const id = x.confirmed('one'); x.add(said('Mine.'), typed('a person types'), said('NOT-MINE')); await x.log.answer(id, {}); let a = x.one(id).answer; assert.deepEqual([a.md, a.done], ['Mine.', true]); x.later(); x.add(said('LATER')); await x.log.answer(id, {}); assert.equal(x.one(id).answer.md, 'Mine.');
  const y = await book(t); const q = y.confirmed('two'); y.add(said('Done.')); for (let i = 0; i < 4 && !y.one(q).answer?.done; i++) { await y.log.answer(q, { idle: true }); y.later(); } assert.equal(y.one(q).answer.done, true, 'idle with nothing new'); const z = await book(t); const w = z.confirmed('three'); z.add(said('Working.')); for (let i = 0; i < 6; i++) { await z.log.answer(w, { idle: false }); z.later(); } assert.equal(z.one(w).answer.done, false, 'a busy session keeps it open'); z.later(31 * 60_000); await z.log.answer(w, { idle: false }); assert.equal(z.one(w).answer.done, true, 'half an hour at most');
  const v = await book(t); const u = v.put(); assert.equal(await v.log.answer(u, { idle: true }), false, 'an unsent prompt has no answer'); assert.equal(v.one(u).answer, null);
});
test('CHT-T14 s3 search', async (t) => {
  const x = await book(t); const ids = Array.from({ length: 65 }, (_, i) => x.put(`note ${i}`)); x.put('OTHER-BRANCH', { branch: 'work/b' }); x.put('OTHER-REPO', { repo: 'beta' }); const p1 = x.find('alpha', 'work/a'); assert.deepEqual([p1.count, p1.more, p1.items.length, p1.items[0].id], [65, true, 30, ids[64]]); const p2 = x.find('alpha', 'work/a', null, p1.items.at(-1).id); const p3 = x.find('alpha', 'work/a', null, p2.items.at(-1).id); assert.deepEqual([p2.items.length, p3.items.length, p3.more], [30, 5, false]); assert.equal(new Set([p1, p2, p3].flatMap((p) => p.items.map((i) => i.id))).size, 65); assert.doesNotMatch(JSON.stringify([p1, p2, p3]), /OTHER/);
  const id = x.put('100% of a_b\\c'); for (const q of ['100%', 'a_b', 'b\\c']) assert.deepEqual(x.find('alpha', 'work/a', q).items.map((i) => i.id), [id], q); for (const q of ['%%', '__', '1%o', "' OR 1=1 --"]) assert.equal(x.find('alpha', 'work/a', q).count, 0, q); for (const q of ['x', '', 'y'.repeat(81), 7]) assert.throws(() => x.find('alpha', 'work/a', q), (e) => e.code === 'bad_query', String(q)); assert.throws(() => x.find('alpha', 'work/a', null, "P-1' OR 1"), (e) => e.code === 'bad_query');
  const sec = x.put(`use ${PRIVATE.token} here`); assert.equal(x.find('alpha', 'work/a', 'Abcd1234').count, 0, 'the search does not confirm a masked word'); assert.ok(!JSON.stringify(x.one(sec)).includes('Abcd1234')); const c = x.confirmed('ask'); x.add(said('A pineapple answer')); await x.log.answer(c, {}); assert.deepEqual(x.find('alpha', 'work/a', 'PINEAPPLE').items.map((i) => i.id), [c], 'also in answers, any case');
});
test('CHT-T14 s4 kept days', async (t) => {
  const x = await book(t, { keepDays: 10 }); const id = x.confirmed('OLD-PROMPT'); x.add(said('OLD-ANSWER')); await x.log.answer(id, {}); x.later(11 * DAY); const fresh = x.put('NEW-PROMPT'); const s = JSON.stringify([x.find('alpha', 'work/a'), x.log.audit(50)]); assert.doesNotMatch(s, /OLD-PROMPT|OLD-ANSWER/); assert.match(s, /NEW-PROMPT/); assert.ok(x.log.audit(50).some((l) => l.id === id), 'the line stays'); assert.ok(x.one(fresh)); const db = new DatabaseSync(x.file, { readOnly: true }); const all = JSON.stringify(['prompt_messages', 'chat_meta', 'prompt_threads'].flatMap((n) => db.prepare(`SELECT * FROM ${n}`).all())); db.close(); assert.doesNotMatch(all, /OLD-PROMPT|OLD-ANSWER/, 'gone from every table');
  const y = await book(t, { keepDays: 10 }); y.put('OLD-TWO'); y.later(11 * DAY); const again = y.open(); assert.doesNotMatch(JSON.stringify(again.search('alpha', 'work/a', null, null, { isOwner: true })), /OLD-TWO/, 'a start does it too');
});
test('CHT-T14 s5 one number for one prompt', async (t) => {
  const x = await book(t); const other = x.open(); const nonce = 'same-nonce-same-nonce'; const mk = (l, n, who = 'owner1') => l.open({ who, nonce: n, text: 't', repo: 'alpha', branch: 'work/a', row: '1'.repeat(16), session: ID(1), name: 'one', private: false }); const a = mk(x.log, nonce); const b = mk(other, nonce); assert.deepEqual([b.id, a.again, b.again], [a.id, false, true]); assert.notEqual(mk(x.log, nonce, 'guest1').id, a.id, 'the same nonce of another person is another prompt'); const ids = Array.from({ length: 10 }, (_, i) => mk(i % 2 ? other : x.log, `n-n-n-n-n-n-n-n-${i}`).id); assert.equal(new Set(ids).size, 10);
  for (const n of ['short', '', undefined, 'x'.repeat(65), 'has space has space', "quote'quote'quote'"]) assert.throws(() => mk(x.log, n), String(n)); for (const [from, to] of [['queued', 'sent'], ['queued', 'confirmed']]) { const id = x.put(); assert.equal(x.log.state(id, to), false, `${from} to ${to}`); }
});
test('CHT-T14 s6 private ones', async (t) => {
  const x = await book(t); x.put('PUBLIC-PINE'); x.put('PRIVATE-PINE', { private: true }); x.put('UNSAID-PINE', { private: undefined }); const see = (viewer, q = null) => x.log.search('alpha', 'work/a', q, null, viewer); for (const v of [{ isOwner: false }, null, undefined, {}]) for (const q of [null, 'pine']) { const r = see(v, q); assert.deepEqual([r.count, r.items.map((i) => i.prompt)], [1, ['PUBLIC-PINE']], JSON.stringify([v, q])); } assert.equal(see({ isOwner: true }).count, 3);
});
