// Test worker for FRZ (T-0215): the REAL worker behind a gate, steered by small files in the parent of the scanned folder.
//   hold    the thread waits here while the file exists, before it reads anything
//   mode    asked at each answer: ok (default) | throw | exit | silent | error. Anything but ok loses the answer.
//   pulse   while the thread lives it adds to beats, when this file was there at its start
//   starts  one letter is added per thread start; answers: one line per answer the real worker gave
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';

if (!isMainThread) { // node --test also opens this file by itself: then it does nothing
  const at = (f) => join(dirname(workerData.dir), f);
  const nap = new Int32Array(new SharedArrayBuffer(4));
  appendFileSync(at('starts'), 's');
  while (existsSync(at('hold'))) Atomics.wait(nap, 0, 0, 20);
  const post = parentPort.postMessage.bind(parentPort);
  parentPort.postMessage = (m) => {
    let mode = 'ok'; try { mode = readFileSync(at('mode'), 'utf8').trim(); } catch { /* ok */ }
    appendFileSync(at('answers'), `${m?.type} ${mode}\n`);
    if (mode === 'throw') { setImmediate(() => { throw new Error('zz worker broke'); }); return; }
    if (mode === 'exit') process.exit(3);
    if (mode === 'silent') return;
    if (mode === 'error') { post({ type: 'error', seq: m.seq, message: 'EACCES zz' }); return; }
    post(m);
  };
  if (existsSync(at('pulse'))) setInterval(() => appendFileSync(at('beats'), 'b'), 20);
  await import('../../../src/activity-worker.mjs');
}
