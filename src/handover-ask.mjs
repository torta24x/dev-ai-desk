// Account handover (T-0247): the shell asks for the desk passcode. It is read from the terminal key by key, never shown, and only
// returned to the caller: not in an argument, a log, a file or the history of the shell.
// Δ 2026-12-25 (T-0247): new file. Without a terminal there is nobody to ask: a script, a cron line or a Claude session gets a refusal.
import { DeskError } from './store.mjs';

export function needTerminal({ input = process.stdin, output = process.stderr } = {}) {
  if (!input.isTTY || !output.isTTY) throw new DeskError('needs_terminal', 'this needs a person at a terminal, who types the desk passcode', 'open a shell yourself and run it there; or use the Handover tab');
}
// -> the text, or null when the person gave up (Ctrl-C, Ctrl-D, or the terminal went away).
export function askSecret(question, { input = process.stdin, output = process.stderr } = {}) {
  needTerminal({ input, output });
  return new Promise((resolve) => {
    let text = '', key = false; // key = inside the bytes of an arrow or another special key
    const end = (value) => { input.off('data', take); input.off('end', gone); input.setRawMode(false); input.pause(); output.write('\n'); resolve(value); };
    const gone = () => end(null);
    function take(chunk) {
      for (const c of chunk) {
        if (key) { if (/[A-Za-z~]/.test(c)) key = false; continue; }
        if (c === '\r' || c === '\n') return end(text);
        if (c === '\x03' || c === '\x04') return end(null);
        if (c === '\x1b') key = chunk.length > 1; else if (c === '\x7f' || c === '\b') text = [...text].slice(0, -1).join(''); else if (c === '\x15') text = ''; else if (c >= ' ') text += c;
      }
      return undefined;
    }
    input.setRawMode(true); input.setEncoding('utf8'); input.on('data', take); input.on('end', gone); output.write(question); input.resume(); // no echo before the question stands
  });
}
