// CHT-T10 [sev:critical] Dev Desk T-0210: what a chat row may hold. Everything else stays on the server.
// Owner words (verbatim): "same exact functionality and option to tracka nd maintain deatils and promtps and outpu there same as vscode"
// CHT-T10 s1 each kind of transcript row becomes its fixed row; an unknown one is dropped or is a grey word.
// CHT-T10 s2 only a person's typed words are a user row; a message from a program never looks like one.
// CHT-T10 s3 no email, home folder, token, key, secret or URL password in any row, for an owner too; also when a cut falls in one.
// CHT-T10 s4 tool output, thinking text, images, folders, ids and raw rows are never sent; the command only to an owner.
// CHT-T10 s6 (12-22 lead) masking hides only the value after a key, token, secret or password word.
// CHT-T10 s5 the same on the wire, on both listeners (through the route).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { load } from './fixtures/chat/pane-sim.mjs';
import { ID, LEAKS, PRIVATE, compacted, lines, meta, noise, notice, result, said, thought, title, typed, typedBlocks, used } from './fixtures/chat/rows.mjs';

async function view(t, rows, isOwner = true) { const { openChatReader } = await load('src/chat-read.mjs'); const dir = mkdtempSync(join(tmpdir(), 'cht-t10-')); t.after(() => rmSync(dir, { recursive: true, force: true })); mkdirSync(join(dir, 'p')); writeFileSync(join(dir, 'p', `${ID(1)}.jsonl`), lines(...rows)); return openChatReader({ projectsDir: dir, limits: { firstBytes: 1048576, maxBytes: 4194304, maxRows: 400 } }).first(ID(1), { isOwner }); }
const every = Object.values(PRIVATE);

test('CHT-T10 s1 each row kind', async (t) => {
  const v = await view(t, [title('Made up title'), typed('do it'), thought('PRIVATE-THOUGHT', 1000), said('**done**'), used('a', 'Bash', { command: 'ls -la', description: 'List files' }), result('a', '12345'), used('b', 'Bash', { command: 'whoami' }), result('b', 'no', { bad: true }), used('c', 'Edit', { file_path: '/home/madeup/work/x/branches.js', old_string: 'OLD-TEXT', new_string: 'NEW-TEXT' }), used('d', 'mcp__made__up', { secretArg: 'ARG-TEXT' }), compacted('LONG-SUMMARY'), ...noise]);
  assert.equal(v.title, 'Made up title'); assert.deepEqual(v.rows.map((r) => r.kind), ['user', 'think', 'text', 'tool', 'tool', 'tool', 'tool', 'note']); const [u, th, tx, a, b, c, d, n] = v.rows; assert.deepEqual([u.text, u.from], ['do it', null]); assert.equal(th.seconds, 1, 'the row says 1000 ms and stands 1 s after the row before it'); assert.deepEqual([tx.md, tx.cut], ['**done**', false]); assert.deepEqual([a.name, a.summary, a.ok, a.size], ['Bash', 'List files', true, 5]); assert.deepEqual([b.summary, b.ok], ['Ran a command', false]); assert.equal(c.summary, 'Edit branches.js'); assert.equal(d.summary, 'mcp__made__up'); assert.equal(n.word, 'Conversation compacted');
  assert.doesNotMatch(JSON.stringify(v), /NOISE|LONG-SUMMARY|PRIVATE-THOUGHT|OLD-TEXT|NEW-TEXT|ARG-TEXT/);
});
test('CHT-T10 s2 who typed it', async (t) => {
  const v = await view(t, [notice('NOTICE-BODY'), meta('META-BODY'), typed('SIDE', { isSidechain: true }), typed('PEER-BODY', { origin: { kind: 'peer', name: 'x' } }), typed('UNKNOWN-BODY', { origin: { kind: 'made-up-kind' } }), typed('NO-ORIGIN-BODY', { origin: undefined, promptSource: undefined }), typed('From the desk, owner1, P-0012:\nnow open the PR'), typed('I wrote From the desk, owner1, P-0013: myself'), typedBlocks('see picture')]);
  const users = v.rows.filter((r) => r.kind === 'user'); assert.deepEqual(users.map((r) => r.from), [{ who: 'owner1', id: 'P-0012' }, null, null]); assert.equal(users[0].text, 'now open the PR'); assert.match(users[2].text, /^see picture/); assert.doesNotMatch(JSON.stringify(v), /NOTICE-BODY|META-BODY|SIDE|PEER-BODY|UNKNOWN-BODY|NO-ORIGIN-BODY|QUJDREVG/); for (const r of v.rows.filter((q) => q.kind === 'note')) assert.match(r.word, /^[A-Z][a-z ]{3,40}$/, 'a fixed word');
});
test('CHT-T10 s3 private text is masked for everybody, before any cut', async (t) => {
  const text = every.join(' and ') + '\nend of it'; const rows = [title(text), typed(text), said(text), used('a', 'Bash', { command: `curl ${text}`, description: `Look at ${text}` }), result('a', text), used('b', 'Read', { file_path: `${PRIVATE.home}/${PRIVATE.token}` })];
  for (const isOwner of [true, false]) { const v = await view(t, rows, isOwner); const s = JSON.stringify(v); for (const leak of LEAKS) assert.ok(!s.includes(leak), `${isOwner ? 'owner' : 'other'}: ${leak}`); assert.match(v.rows[0].text, /end of it$/, 'the words around it stay'); }
  for (let pad = 19_960; pad <= 20_000; pad += 5) { const v = await view(t, [said('w '.repeat(pad / 2) + PRIVATE.token + ' ' + 'q'.repeat(50))]); assert.equal(v.rows[0].cut, true); assert.ok(v.rows[0].md.length <= 20_000); assert.doesNotMatch(v.rows[0].md, /gh[p]_[A-Z]/, `a cut at ${pad} leaves half a token`); }
  const win = await view(t, [said('see C:\\Users\\made-up-name\\file.txt now')]); assert.ok(!win.rows[0].md.includes('made-up-name'), 'a Windows home folder');
  const link = await view(t, [said('see https://example.com/docs/page/one now')]); assert.equal(link.rows[0].md, 'see https://example.com/docs/page/one now', 'a plain link stays whole');
});
test('CHT-T10 s6 only the value behind a key, token, secret or password word is hidden, not the rest of the line', async (t) => {
  for (const word of ['API_KEY', 'my_token', 'client_secret', 'password']) { const v = await view(t, [typed(`set ${word}=${'hunter2hunter2'} then run the tests`)]); assert.ok(!v.rows[0].text.includes('hunter2'), word); assert.match(v.rows[0].text, /^set .*then run the tests$/, `${word}: the words behind it stay`); } const plain = await view(t, [typed('the token count is 5 and the key point is speed')]); assert.equal(plain.rows[0].text, 'the token count is 5 and the key point is speed', 'the words alone hide nothing');
});
test('CHT-T10 s4 what never leaves, and what only an owner gets', async (t) => {
  const rows = [typedBlocks('hi'), thought('THINK-TEXT'), used('a', 'Bash', { command: 'echo MY-COMMAND', description: 'Say it' }), result('a', 'TOOL-OUTPUT', { extra: { structuredPatch: [{ lines: ['-OLD-LINE', '+NEW-LINE'] }] } })]; const own = await view(t, rows, true); const other = await view(t, rows, false);
  for (const v of [own, other]) { const s = JSON.stringify(v); assert.doesNotMatch(s, /TOOL-OUTPUT|THINK-TEXT|OLD-LINE|NEW-LINE|QUJDREVG|c2lnbmF0/); assert.ok(!s.includes(ID(1)), 'no session id'); assert.doesNotMatch(s, /"(?:cwd|pid|pane|tmux|sessionId|session_id|uuid|output|diff|file|path|peerToken|messagingSocketPath|bridgeSessionId|passcode)"/); const allowed = new Set(['id', 'kind', 'at', 'text', 'cut', 'from', 'seconds', 'md', 'name', 'summary', 'ok', 'size', 'cmd', 'word']); for (const r of v.rows) for (const k of Object.keys(r)) assert.ok(allowed.has(k), `an unexpected key: ${k}`); }
  assert.equal(own.rows.find((r) => r.kind === 'tool').cmd, 'echo MY-COMMAND'); assert.ok(!JSON.stringify(other).includes('MY-COMMAND')); assert.ok(!Object.hasOwn(other.rows.find((r) => r.kind === 'tool'), 'cmd'));
});
test('CHT-T10 s5 on the wire, both listeners, every reading route', async (t) => {
  const { PASS, ROW, chatDesk } = await import('./fixtures/chat/chat-desk.mjs'); const text = every.join(' and '); const x = await chatDesk(t, { chat: { publicOn: true, publicAccess: 'not_required' }, rows: [title(text), typed(text), said(text), used('a', 'Bash', { command: `echo MY-COMMAND ${text}`, description: 'Say it' }), result('a', 'TOOL-OUTPUT')] }); assert.equal((await x.call('local', 'owner1', 'POST', '/api/chat/send', x.body({ text }))).status, 202); await x.tick(); await x.tick();
  for (const side of ['local', 'public']) for (const who of ['owner1', 'guest1']) for (const p of [`sessions?row=${ROW.open}`, `rows?row=${ROW.open}&session=${x.ref}`, `history?row=${ROW.open}`, ...(who === 'owner1' ? ['audit'] : [])]) { const r = await x.call(side, who, 'GET', `/api/chat/${p}`); assert.equal(r.status, 200, p); const where = `${side} ${who} ${p}`; for (const l of LEAKS) assert.ok(!r.text.includes(l), `${where}: ${l}`); assert.doesNotMatch(r.text, /TOOL-OUTPUT|PEER-TOKEN|SOCK|BRIDGE|%7|@3\b|pass for/, where); assert.ok(!r.text.includes(ID(1)) && !r.text.includes(x.dir) && !r.text.includes(`:${process.pid}`), where); assert.equal(r.text.includes('MY-COMMAND'), who === 'owner1' && p.startsWith('rows'), `${where}: the command`); }
  const board = await x.call('public', 'owner1', 'GET', '/api/board'); assert.ok(!board.text.includes(x.dir) && !board.text.includes('denyFolders'), 'the board does not carry the chat settings'); assert.ok(PASS('owner1'));
});
