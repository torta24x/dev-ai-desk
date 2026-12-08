// CI tab contract (T-0112, plan section 3): the one run-record shape every source is normalised to,
// and the stage parsers the ci-run wrapper feeds. Pure: no file system, no clock, no process access.
// STUB: the constants are final; every function throws until the implementation commit lands.
const notBuilt = () => { throw new Error('not built'); };

export const RUN_STATES = Object.freeze(['queued', 'running', 'passed', 'failed', 'cancelled']);
export const JOB_STATES = Object.freeze(['pending', 'queued', 'running', 'passed', 'failed', 'cancelled', 'skipped']);
export const STEP_STATES = Object.freeze(['pending', 'running', 'passed', 'failed', 'warned', 'skipped']);
export const KINDS = Object.freeze(['replay', 'nightly', 'prepush', 'preflight', 'gate', 'other']);
export const ID_RE = /^[a-z0-9][a-z0-9._-]{0,99}$/;
export const KEY_RE = /^[A-Za-z0-9._-]{1,120}$/;

export function jobKey(name) { return notBuilt(name); }
export function shardOf(name) { return notBuilt(name); }
export function normaliseRecord(raw, opts) { return notBuilt(raw, opts); }
export function stagesOf(jobs) { return notBuilt(jobs); }
export function prepushParser() { return notBuilt(); }
export function preflightParser() { return notBuilt(); }
export function genericParser() { return notBuilt(); }
