// Marks: which step of the desk held the main thread, and for how long (T-0245). Log only; loop-lag.mjs reads them.
// Δ 2026-12-24 (T-0245): new file. One more step is one line: const v = step('my step', () => work());
// - A name is fixed text in the code: never a ticket, a branch, a path or the text of a person. It goes into the log.
// - Not inside a loop per row. Round an async call, step() measures only its start, up to the first await.
// - The marks are shared: one startLoopLag in a process. Off (tests, other processes) a step costs no clock read.
let on = false, marks = [];
export const note = (name, t0, t1) => { if (on && t1 - t0 >= 0.5) marks.push([name, t0, t1]); }; // a stretch timed by the caller
export function step(name, fn) {
  if (!on) return fn();
  const t0 = performance.now(); try { return fn(); } finally { note(name, t0, performance.now()); }
}
export const marksOn = () => { on = true; marks = []; };
export const marksOff = () => { on = false; marks = []; };
export const takeMarks = () => { const taken = marks; marks = []; return taken; };
