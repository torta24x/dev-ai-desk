// Fixture for T-0128 (PRM-T5..T8, T11): a fake exec that records every (cmd, args) and answers tmux capture-pane from screens.
// Never touches a real tmux. Target names are invented.
const box = (inside = '') => ['╭' + '─'.repeat(30) + '╮', `│ > ${inside}`.padEnd(31) + '│', '╰' + '─'.repeat(30) + '╯', '  ? for shortcuts'];
export const SCREENS = {
  idle: ['Earlier output line', ...box()].join('\n'),
  busy: ['Earlier output line', '✻ Working... (12s, esc to interrupt)', ...box()].join('\n'),
  asking: ['Earlier output line', 'Do you want to proceed?', ' 1. Yes', ' 2. No', ...box()].join('\n'),
  draft: ['Earlier output line', ...box('half typed')].join('\n'),
  echoThenEmpty: ['> old echo', 'Some reply from the agent', 'More reply', ...box()].join('\n'),
  none: ['just some output', 'and another line', 'no input line anywhere'].join('\n'),
  // 20 non-blank lines of output after an old busy hint: the hint is outside the last 15 non-blank lines
  oldBusy: ['✻ Working... (esc to interrupt)', ...Array.from({ length: 20 }, (_, i) => `output line ${i}`), ...box()].join('\n'),
};

// screens: { target: text | [text, text, ...] } (a list is consumed one capture at a time, the last one repeats)
export function fakeExec(screens = {}) {
  const calls = []; const seq = new Map();
  const exec = async (cmd, args) => {
    calls.push({ cmd, args: [...args] });
    if (cmd === 'tmux' && args[0] === 'capture-pane') {
      const target = args[args.indexOf('-t') + 1];
      let s = exec.screens[target];
      if (s === undefined) return { code: 1, stdout: '', stderr: "can't find pane" };
      if (Array.isArray(s)) { const i = seq.get(target) ?? 0; seq.set(target, i + 1); s = s[Math.min(i, s.length - 1)]; }
      return { code: 0, stdout: s, stderr: '' };
    }
    if (cmd === 'tmux' && args[0] === 'display-message') { // T-0212: the look at the pane mode; exec.modes[target] = answer text or a list of them
      const target = args[args.indexOf('-t') + 1]; let m = exec.modes?.[target] ?? '0|0|0';
      if (Array.isArray(m)) { const i = seq.get('mode:' + target) ?? 0; seq.set('mode:' + target, i + 1); m = m[Math.min(i, m.length - 1)]; }
      return { code: 0, stdout: m + '\n', stderr: '' };
    }
    return { code: 0, stdout: '', stderr: '' };
  };
  exec.screens = screens; exec.calls = calls;
  exec.sent = () => calls.filter((c) => c.args[0] === 'send-keys');
  exec.captures = () => calls.filter((c) => c.args[0] === 'capture-pane');
  return exec;
}
