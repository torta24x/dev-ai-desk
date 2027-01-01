// The harness of MOD-T102 (T-0425): off, ask all, on, ask all again, for each kind. A helper, not a test. It knows no desk: the test gives it one.
// matrix({ kinds, reads, open, clean }) -> [{ kind, step, read, want, got }], [] = every answer is as it must be.
//   kinds   the kinds that can be connected and disconnected on a running desk
//   reads   names of what is asked: the board and the main read of each kind. All are asked each time, also the one of the kind that is off.
//   open({ off })  -> a running desk of its own, started without the kinds in off: { read(name), disconnect(kind), connect(kind), close() }
//                     disconnect gives { ok, stopped: [kinds, the needers first] }, connect gives { ok }
//   clean(name, answer) -> the answer without what differs between any two desks (a time, a port, a folder of its own)
// A read that throws is a fault, also when the other desk throws too. Three steps for each kind:
//   off    the answers after disconnect equal those of a desk that was started without it (and without those that need it)
//   on     connected again, in the order of start, the answers equal those of the start
//   change a disconnect that changes no answer at all is a fault: then no read looks at this kind, and the row proves nothing
import { isDeepStrictEqual } from 'node:util';

export async function matrix({ kinds, reads, open, clean = (_, answer) => answer }) {
  const faults = [];
  const ask = async (desk) => { const out = {}; for (const r of reads) { try { out[r] = clean(r, await desk.read(r)); } catch (e) { out[r] = { fell: String(e?.message ?? e).split('\n')[0] }; } } return structuredClone(out); };
  const same = (kind, step, want, got) => { for (const read of reads) if (got[read]?.fell || !isDeepStrictEqual(want[read], got[read])) faults.push({ kind, step, read, want: want[read], got: got[read] }); };
  for (const kind of kinds) {
    const desk = await open({ off: [] });
    try {
      const start = await ask(desk), fell = reads.filter((r) => start[r]?.fell); if (fell.length) { for (const read of fell) faults.push({ kind, step: 'start', read, want: 'an answer', got: start[read] }); continue; }
      const done = await desk.disconnect(kind); if (!done?.ok) { faults.push({ kind, step: 'disconnect', read: null, want: 'ok', got: done }); continue; }
      const after = await ask(desk), without = await open({ off: done.stopped });
      try { same(kind, 'off', await ask(without), after); } finally { await without.close(); }
      if (isDeepStrictEqual(start, after)) faults.push({ kind, step: 'change', read: null, want: 'an answer that changes', got: 'none did' });
      let back = null; for (const k of [...done.stopped].reverse()) { back = await desk.connect(k); if (!back?.ok) break; }
      if (!back?.ok) { faults.push({ kind, step: 'connect', read: null, want: 'ok', got: back }); continue; }
      same(kind, 'on', start, await ask(desk));
    } finally { await desk.close(); }
  }
  return faults;
}
// The first place where two answers differ, for the line of the red.
export function differs(a, b, at = '') {
  if (isDeepStrictEqual(a, b)) return null; const obj = (v) => v !== null && typeof v === 'object'; if (!obj(a) || !obj(b)) return `${at || 'all'}: want ${JSON.stringify(a)}, got ${JSON.stringify(b)}`.slice(0, 300);
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = differs(a[k], b[k], at ? `${at}.${k}` : k); if (d) return d; } return `${at}: another order`;
}
export const say = (faults) => faults.map((f) => `${f.kind} ${f.step}${f.read ? ` ${f.read}` : ''}: ${differs(f.want, f.got)}`);
