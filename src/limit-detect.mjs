// T-0248 step 1 (Detect): classify pane or agent-result text as a usage limit, expiry, rate limit or other stop.
// Owner words (2026-12-24): "As soon as you hit the limit, let me know."
// SKELETON: functions throw 'not built'; constants are real. Imports nothing (leaf).

export const WATCHDOG_STOP_RE = 'usage limit|limit reached|hit your limit|limit will reset|session expired|run /login|please log in|api error|overloaded|rate.limit|connection error|internal server error';
export const NOT_MODEL = ['usage', 'weekly', 'daily', 'monthly', 'session', '5-hour', 'five-hour', 'hourly', 'plan', 'account', 'spending'];
export const NOT_USAGE = ['context', 'token', 'turn', 'output', 'tool', 'file', 'size', 'length', 'depth', 'retry', 'time'];
export const KINDS = ['usage-limit', 'expiry', 'rate-limit', 'other', 'warning', 'none'];
export const BUSY = /esc to interrupt/i;

export function stripAnsi() { throw new Error('not built'); }
export function classify() { throw new Error('not built'); }
export function fromUsage() { throw new Error('not built'); }
export function usageFigures() { throw new Error('not built'); }
