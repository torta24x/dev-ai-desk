// Invented transcript rows with the key names of real ones (T-0210). No value here comes from a real session.
export const ID = (n) => `${String(n).padStart(8, '0')}-1111-4222-8333-${String(n).padStart(12, '0')}`;
let tick = 0; export const T0 = Date.parse('2026-12-20T08:00:00Z');
const base = (type, o = {}) => ({ parentUuid: null, isSidechain: false, userType: 'external', cwd: '/home/madeup/work', sessionId: ID(1), version: '2.1.329', gitBranch: 'work/made-up', entrypoint: 'cli', type, uuid: `u-${++tick}`, timestamp: new Date(T0 + tick * 1000).toISOString(), ...o });
export const typed = (text, o = {}) => base('user', { promptSource: 'typed', origin: { kind: 'human' }, message: { role: 'user', content: text }, ...o });
export const typedBlocks = (text, o = {}) => base('user', { promptSource: 'typed', origin: { kind: 'human' }, message: { role: 'user', content: [{ type: 'text', text }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'QUJDREVGR0hJSktMTU5PUA'.repeat(8) } }] }, ...o });
export const notice = (text, o = {}) => base('user', { promptSource: 'system', origin: { kind: 'task-notification', producer: 'made-up', runId: 'r1' }, message: { role: 'user', content: text }, ...o });
export const meta = (text, o = {}) => base('user', { isMeta: true, message: { role: 'user', content: text }, ...o });
export const compacted = (text, o = {}) => base('user', { isCompactSummary: true, isVisibleInTranscriptOnly: true, message: { role: 'user', content: text }, ...o });
export const said = (text, o = {}) => base('assistant', { message: { role: 'assistant', model: 'made-up', content: [{ type: 'text', text }] }, ...o });
export const thought = (text, ms = 4200, o = {}) => base('assistant', { thinkingDurationMs: ms, message: { role: 'assistant', content: [{ type: 'thinking', thinking: text, signature: 'c2lnbmF0dXJl' }] }, ...o });
export const used = (id, name, input, o = {}) => base('assistant', { message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input }] }, ...o });
export const result = (id, text, { bad = false, extra = {}, ...o } = {}) => base('user', { sourceToolAssistantUUID: 'u-0', toolUseResult: { stdout: text, ...extra }, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, is_error: bad, content: text }] }, ...o });
export const title = (text) => ({ type: 'ai-title', aiTitle: text, sessionId: ID(1) });
export const noise = [{ type: 'api-request-blob', hash: 'h', message: { role: 'user', content: 'NOISE-BLOB' }, sessionId: ID(1) }, { type: 'queue-operation', operation: 'enqueue', content: 'NOISE-QUEUE', sessionId: ID(1) }, { type: 'attachment', attachment: { type: 'x', text: 'NOISE-ATTACH' }, sessionId: ID(1) }, { type: 'last-prompt', lastPrompt: 'NOISE-LAST', sessionId: ID(1) }, { type: 'system', subtype: 'informational', content: 'NOISE-SYSTEM', sessionId: ID(1) }, { type: 'some-new-type', text: 'NOISE-NEW', sessionId: ID(1) }];
export const lines = (...rows) => rows.flat().map((r) => JSON.stringify(r) + '\n').join('');
// Text that must never reach a browser. Built from pieces so that no scanner takes this file for a leak.
export const PRIVATE = { email: ['some.person', 'example.org'].join('@'), home: `/home/${'madeup'}/secret-place/file.txt`, token: `gh${'p_'}Abcd1234Efgh5678Ijkl9012Mnop3456Qrst`, key: `sk-${'ant-'}api03-Abcd1234Efgh5678`, pair: `API_KEY=${'hunter2hunter2hunter2'}`, url: `postgres://app:${'s3cretpass'}@db.example.org/x` };
export const LEAKS = [PRIVATE.email, 'secret-place', 'Abcd1234Efgh', 'hunter2hunter2', 's3cretpass'];
