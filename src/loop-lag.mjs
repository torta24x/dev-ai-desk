// Loop lag: one log line when the main thread was blocked for more than limitMs in a window (T-0215). Log only.
// Δ 2026-12-24 (T-0245): the line names the longest stop: its clock time, the load, the steps in it (stop-marks.mjs) and the
// rest as "unnamed". A plain timer in place of monitorEventLoopDelay: the same figure, and it knows when the stop began.
// The fields are in docs/architecture.md, "Stops of the main thread".
import { PerformanceObserver } from 'node:perf_hooks';
import { loadavg } from 'node:os';
import { marksOff, marksOn, takeMarks } from './stop-marks.mjs';

const GC_MIN_MS = 10, GC_KEPT = 64, STEPS_TOLD = 6;

// [[name, own ms]], longest first. Marks come in the order of their end, so a step inside another comes before it; its time is
// taken off the outer one. A mark that began before the stop held a wait (a file read), so it is no step here: see waitedIn.
export function stepsOf(marks, from) {
  const open = [], sums = new Map();
  for (const [name, t0, t1] of marks) {
    if (t0 < from) continue;
    let own = t1 - t0; while (open.length && open.at(-1).t0 >= t0) own -= open.pop().ms;
    open.push({ t0, ms: t1 - t0 }); sums.set(name, (sums.get(name) ?? 0) + own);
  }
  return [...sums].sort((a, b) => b[1] - a[1]);
}
// [name, ms inside the stop] of the longest mark that began before the stop and still ran in it, or null. It held a wait, so
// how much of it was work is not known: the line tells it behind "unnamed", apart from the steps.
export function waitedIn(marks, from, to) {
  let most = null;
  for (const [name, t0, t1] of marks) { const ms = Math.min(t1, to) - from; if (t0 < from && ms > (most?.[1] ?? 0)) most = [name, ms]; }
  return most;
}
const timeOf = (at) => { const d = new Date(at); return `${d.toTimeString().slice(0, 8)}.${String(d.getMilliseconds()).padStart(3, '0')}`; }; // local time

export function startLoopLag({ windowMs = 30_000, limitMs = 100, resolution = 10, log = console.error, clock = Date.now, load = () => loadavg()[0], uptime = process.uptime } = {}) {
  let last = performance.now(), best = null, stops = 0; const gcs = [];
  marksOn();
  const reset = () => { best = null; stops = 0; }; // `last` stays: a block in the very pass that ends a window is told in the next one
  // A stop is all the work between two beats: steps with no turn of the timers between them are one stop.
  const beat = setInterval(() => {
    const t = performance.now(), ms = Math.round(t - last), marks = takeMarks();
    if (ms > limitMs) stops++;
    if (ms > (best?.ms ?? 0)) best = { ms, from: last, to: t, at: clock() - ms, marks };
    last = t;
  }, resolution); beat.unref?.();
  const gc = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) if (e.duration >= GC_MIN_MS) gcs.push([e.startTime, e.startTime + e.duration]);
    if (gcs.length > GC_KEPT) gcs.splice(0, gcs.length - GC_KEPT);
  }); gc.observe({ entryTypes: ['gc'] });
  const line = ({ ms, from, to, at, marks }) => {
    const steps = stepsOf(marks, from), named = steps.reduce((n, [, own]) => n + own, 0);
    const told = steps.slice(0, STEPS_TOLD).map(([name, own]) => `${name} ${Math.round(own)}`).join(', ') || 'none';
    const inGc = gcs.reduce((n, [a, b]) => n + Math.max(0, Math.min(b, to) - Math.max(a, from)), 0); // it falls inside the steps, so it is not taken off them
    const unnamed = Math.max(0, Math.round(ms - named)), waited = waitedIn(marks, from, to), waitedMs = Math.min(unnamed, Math.round(waited?.[1] ?? 0));
    return `main thread blocked for ${ms} ms in the last ${windowMs / 1000} s; at ${timeOf(at)}; load ${load().toFixed(1)}; up ${Math.round(uptime())} s; `
      + `stops ${stops}; steps ${told}; unnamed ${unnamed}${waitedMs > 0 ? ` (${waited[0]}, with a wait, ${waitedMs})` : ''}; gc ${Math.round(inGc)}`;
  };
  const timer = setInterval(() => { if (best?.ms > limitMs) log(line(best)); reset(); }, windowMs); timer.unref?.();
  return { max: () => best?.ms ?? 0, reset, stop: () => { clearInterval(beat); clearInterval(timer); gc.disconnect(); marksOff(); } };
}
