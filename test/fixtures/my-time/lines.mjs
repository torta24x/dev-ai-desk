// T-0429 (MYT): one made-up transcript line of a person. Invented words only.
let u = 0;
export const uuid = () => `00000000-0000-4000-8000-${String(++u).padStart(12, '0')}`;

// one transcript line of a person. kind 'user' (message.content) or 'attachment' (queued_command). more = extra keys of the line.
export function line({ text = 'hello', at, kind = 'user', origin = 'human', sessionId = 's1', cwd = '/work/alpha', uid = uuid(), more = {}, blocks = false } = {}) {
  const ts = new Date(at).toISOString();
  if (kind === 'attachment') { const { attachment = {}, ...rest } = more; return JSON.stringify({ type: 'attachment', uuid: uid, sessionId, cwd, timestamp: ts, attachment: { type: 'queued_command', prompt: text, origin: { kind: origin }, ...attachment }, ...rest }); }
  const content = blocks ? [{ type: 'text', text }] : text;
  return JSON.stringify({ type: 'user', uuid: uid, sessionId, cwd, timestamp: ts, ...(origin ? { origin: { kind: origin } } : {}), message: { role: 'user', content }, ...more });
}

