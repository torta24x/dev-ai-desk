// The one place that knows how the modules of T-0247 part 3 are opened, so that a changed name is one edit here.
import * as resume from '../../../src/handover-resume.mjs';
import * as verify from '../../../src/handover-verify.mjs';
import { openKeys } from '../../../src/handover-keys.mjs';
import { say } from './resume-box.mjs';

export const opener = (w) => resume.openResume({ box: w.box, keys: w.keys(), config: w.config, say, sleep: w.box.sleep });
export const starter = (w, row) => opener(w).start(row);
// With the keys of writer C, on a tmux server of the test.
export const realKeys = (r) => openKeys({ box: r.box, config: r.config, sleep: r.sleep });
export const realStarter = (r) => resume.openResume({ box: r.box, keys: realKeys(r), config: r.config, say, sleep: r.sleep }).start(r.row);
export const { pilot, batches } = resume;
export const checker = (box = {}, config = {}) => verify.openVerify?.({ box, config, say }) ?? verify;
