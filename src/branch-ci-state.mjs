// Delta (T-0276): can the GitHub CI of a project run at all. Two answers of GitHub say it: the state of the named
// workflows, and the runners of the repository. When it cannot, the Branches page says "CI off" and why, not "no run".
// Pure, but for readCiState. No date is written here: a day comes from GitHub's updated_at, a remark from the config (ciOffNote).
//
// state = { flows: [{ name, state, since, path }], runners: [{ name, online, labels }] | null (not read), runsOn: { <name>: runsOnOf },
//           alive?: true = a run of a named workflow went on or ended in the last day (set by src/branches.mjs) }
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanText } from '../public/branch-about.js';
import { dayMon, dayHm } from './branch-stages.mjs';

const MAX = 100, NOTE_MAX = 80, CALL_MS = 10_000;
const OFF = { disabled_manually: 'disabled by hand', disabled_inactivity: 'disabled for inactivity' };
const HOSTED = /^(ubuntu|windows|macos)-[a-z0-9.-]+$/i;
const FLOW_PATH = /^\.github\/workflows\/[A-Za-z0-9._-]{1,100}\.ya?ml$/;
const text = (v) => typeof v === 'string';

const listIn = (json, key) => {
  let v = json; if (text(json)) v = JSON.parse(json); // no JSON: a SyntaxError of its own
  if (!Array.isArray(v?.[key])) throw new SyntaxError(`no ${key} list`);
  return v[key].filter((x) => x && typeof x === 'object').slice(0, MAX);
};
export const parseFlows = (json) => listIn(json, 'workflows').filter((x) => text(x.name) && text(x.state))
  .map((x) => ({ name: x.name, state: x.state, since: text(x.updated_at) && Number.isFinite(Date.parse(x.updated_at)) ? x.updated_at : null, path: text(x.path) ? x.path : '' }));
export const parseRunners = (json) => listIn(json, 'runners')
  .map((x) => ({ name: cleanText(x.name, 60), online: x.status === 'online', labels: (Array.isArray(x.labels) ? x.labels : []).map((l) => l?.name).filter(text).slice(0, 30) }));

// What the jobs of a workflow file run on. An expression, no line, or a file that cannot be read: any runner may do (labels null).
export function runsOnOf(body) {
  const any = { selfHosted: true, labels: null };
  if (!text(body)) return any;
  const lines = body.split('\n'), sets = [];
  for (let i = 0; i < lines.length; i += 1) {
    const m = /^(\s*)(?:-\s+)?runs-on:\s*(.*)$/.exec(lines[i]); if (!m) continue;
    const word = (w) => w.trim().replace(/^["']|["']$/g, ''); let v = m[2].replace(/\s+#.*$/, '').trim(), set;
    if (v.includes('${{') || v.startsWith('{')) return any;
    if (v.startsWith('[')) set = v.replace(/^\[|\]$/g, '').split(',').map(word);
    else if (v) set = [word(v)];
    else { set = []; for (let j = i + 1; j < lines.length; j += 1) { const item = /^\s*-\s+(.+)$/.exec(lines[j].replace(/\s+#.*$/, '')); if (!item) break; set.push(word(item[1])); } }
    set = set.filter(Boolean);
    if (!set.length || set.some((w) => w.includes('${{'))) return any; // a map (group, labels) or an expression in the list
    sets.push(set);
  }
  if (!sets.length) return any;
  const own = sets.filter((s) => !s.every((w) => HOSTED.test(w)));
  if (!own.length) return { selfHosted: false, labels: [] };
  const key = (s) => s.map((w) => w.toLowerCase()).toSorted().join('\n');
  return { selfHosted: true, labels: own.every((s) => key(s) === key(own[0])) ? own[0] : null };
}

export const cleanNote = (v) => (text(v) && cleanText(v, NOTE_MAX)) || null;

export function offOf(state, names, note = null, readAt = null) {
  if (!state || !Array.isArray(state.flows) || !names?.length) return null;
  const flows = names.map((n) => state.flows.find((x) => x.name === n)); if (flows.some((x) => !x)) return null; // not read: nothing is claimed
  const runners = Array.isArray(state.runners) ? state.runners : null, alive = state.alive === true;
  const say = (why, reason, fix, since = null) => ({ why, reason, fix, since,
    note: `CI off: ${reason}${note ? ` (${note})` : ''}${Number.isFinite(readAt) ? `, read ${dayHm(readAt)}` : ''}` });
  const none = () => say('no-runner', 'no runner', 'connect a runner');
  const live = flows.filter((x) => !OFF[x.state]);
  if (!live.length) {
    if (runners && !runners.length && note && !alive) return none(); // ruling F8: with a remark in the config, the missing runner is what is said
    const x = flows[0], t = x.since === null ? NaN : Date.parse(x.since);
    return say('workflow', `${x.name} ${OFF[x.state]}${Number.isFinite(t) ? ` since ${dayMon(t)}` : ''}`, 'turn CI on', Number.isFinite(t) ? x.since : null);
  }
  if (!runners || !live.every((x) => state.runsOn?.[x.name]?.selfHosted === true)) return null;
  const fits = new Set(live.flatMap((x) => { const want = state.runsOn[x.name].labels?.map((l) => l.toLowerCase()) ?? [];
    return runners.filter((r) => want.every((l) => r.labels.some((have) => have.toLowerCase() === l))); }));
  if ([...fits].some((r) => r.online)) return null;
  // Runners of an organisation are not in the list of the repository: a run that went on lately proves there is one. It proves
  // nothing about a listed runner that is offline. No name of a runner is said: a guest reads the row too.
  if (!fits.size) return alive ? null : none();
  return say('runner-offline', runners.every((r) => !r.online) ? 'runner offline' : `${fits.size} of ${runners.length} runners offline`, 'start a runner');
}

const httpOf = (e) => /\bHTTP (\d{3})\b/.exec(e?.stderr ?? '')?.[0] ?? null;
// One call for the workflows; a second one for the runners only when their number can change the answer. A failed first call
// throws (e.why says why); a failed second one leaves the runners unread and says so in `miss`.
export async function readCiState({ run, gh, github, dir, env, names, readFile = (p) => readFileSync(p, 'utf8') }) {
  const api = (what) => run(gh, ['api', `repos/${github}/actions/${what}?per_page=${MAX}`], { cwd: dir, env, timeoutMs: CALL_MS });
  const whyOf = (e) => (e instanceof SyntaxError ? 'bad answer' : httpOf(e) ?? (e?.code === 'ENOENT' ? 'no gh' : e?.killed || e?.code === 'ETIMEDOUT' || e?.signal === 'SIGKILL' ? 'timeout' : 'failed'));
  let flows; try { flows = parseFlows(String(await api('workflows'))); } catch (e) { throw Object.assign(e, { why: e?.why ?? whyOf(e) }); }
  const mine = names.map((n) => flows.find((x) => x.name === n)), runsOn = {};
  for (const x of mine) if (x) { let body = null; try { if (FLOW_PATH.test(x.path)) body = readFile(join(dir, x.path)); } catch { /* not in this checkout */ } runsOn[x.name] = runsOnOf(body); }
  const live = mine.filter((x) => x && !OFF[x.state]);
  const ask = mine.every(Boolean) && (!live.length || live.some((x) => runsOn[x.name].selfHosted));
  let runners = null, miss = null;
  if (ask) try { runners = parseRunners(String(await api('runners'))); } catch (e) { miss = whyOf(e); }
  return { flows, runners, runsOn, miss };
}
