// Account handover (T-0247): what a real run would miss in the config of this machine, and what that costs. Looked at in the dry run, in the
// real run and by doctor, so it is seen before the first real run and not in the middle of it. Pure.
import { say } from './handover-contract.mjs';

const WHY = {
  proofLock: 'a real run refuses to begin',
  tmuxStart: 'after a stop of the machine the desk cannot say which line starts tmux here',
  keeperStart: 'after a stop of the machine the desk cannot say which line attaches the keeper of tmux here',
  windowOptions: 'a window that the run makes has no options, so programs that look for one (cc-watchdog) do not see it',
  typerFiles: 'the scripts that type into sessions are not looked at',
};
const missing = (v) => v === undefined || v === null || v === '' || (typeof v === 'object' && !Object.keys(v).length);
export const setupChecks = (config) => Object.keys(WHY).filter((k) => missing(config[k])).map((k) => ({ ...say('not_set', { names: k, why: WHY[k] }), about: 'config' }));
