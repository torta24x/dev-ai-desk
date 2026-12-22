// Loop lag: one log line when the main thread was blocked for more than limitMs in a window (T-0215). Log only.
// Δ 2026-12-22 (T-0215): new file. The figure says that something blocked, not what; scanRunning says if a scan was on.
import { monitorEventLoopDelay } from 'node:perf_hooks';

export function startLoopLag({ windowMs = 30_000, limitMs = 100, resolution = 10, scanRunning = () => false, log = console.error } = {}) {
  const h = monitorEventLoopDelay({ resolution }); h.enable();
  // The tool measures from its first tick after a reset, so a block before that tick (the collector's timer fires in the
  // very pass that ends the window) is lost to it; one timer per reset measures that gap.
  let gap = 0, first = null;
  const reset = () => { h.reset(); gap = 0; clearTimeout(first); const from = performance.now();
    first = setTimeout(() => { gap = performance.now() - from; }, 2 * resolution); first.unref?.(); };
  reset();
  const max = () => Math.round(Math.max(h.max / 1e6, gap)); // ms, the longest wait since the last reset
  let ran = false; // a scan seen at any look in this window
  const look = () => { try { ran = Boolean(scanRunning()) || ran; } catch { /* log only */ } };
  const looker = setInterval(look, Math.min(1000, windowMs)); looker.unref?.();
  const timer = setInterval(() => {
    look(); const ms = max(); reset();
    if (ms > limitMs) log(`main thread blocked for ${ms} ms in the last ${windowMs / 1000} s, scan running: ${ran ? 'yes' : 'no'}`);
    ran = false;
  }, windowMs); timer.unref?.();
  return { max, reset, stop: () => { clearTimeout(first); clearInterval(timer); clearInterval(looker); h.disable(); } };
}
