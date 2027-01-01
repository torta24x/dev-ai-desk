// 2027-01-01 (T-0425): a part of a module that can be closed. Who still holds it after a disconnect (a request that was reading its body)
// gets a refusal in words, and close() waits for the calls that are on, so nothing of the module works after its stop.
import { DeskError } from './store.mjs';

// target -> { door, shut(), close() }. door has the same names; a name that is no function is read as it is.
export function closable(target, label) {
  const busy = new Set(); let off = false;
  const door = new Proxy({}, { get: (_, key) => {
    const value = target[key]; if (typeof value !== 'function') return value;
    return (...args) => {
      if (off) throw new DeskError('module_off', `${label} is off now; nothing was changed`, `Connect ${label} on the Modules page, then try again.`);
      const got = value.apply(target, args); if (typeof got?.then !== 'function') return got;
      const done = () => busy.delete(got); busy.add(got); got.then(done, done); return got;
    };
  } });
  const shut = () => { off = true; };
  return { door, shut, close: async () => { shut(); while (busy.size) await Promise.allSettled([...busy]); } };
}
