// The routes of the desk as SGN-T2 reads them from the code (T-0269), and the reader that finds a route nobody has listed.
// No test in here: sgn-t2 uses it, and SGN-T10 may use ROUTES.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const ID = '0'.repeat(36), RUN = 'H-20261225-101500-a1b2';

// Delta 2026-12-29 (T-0326, owner "almost every tab every card need to have its own URL"): the page addresses (row page-view), for a person only, as `/` is.
// Written from the code, not from RULES. One row: method, path, doors, who may (a = admin, v = view, g = agent; own = the route has its
// own gate), change. A ? before the kinds = what is not named there is not said in the plan, so it is not held.
const T = (text) => text.trim().split('\n').map((l) => { const [method, path, doors, who, change] = l.trim().split(/\s+/);
  return { method, path: path.replace('<id>', ID).replace('<run>', RUN), doors, own: who === 'own', loose: who.startsWith('?'), change: change === 'change',
    kinds: who === 'own' ? [] : [['a', 'admin'], ['v', 'view'], ['g', 'agent']].filter(([c]) => who.includes(c)).map(([, k]) => k) }; });
export const ROUTES = T(`
  GET   /                                       both   av
  GET   /index.html                             both   av
  GET   /board                                  both   av
  GET   /board/T-1                              both   av
  GET   /login                                  both   own
  POST  /login                                  both   own  change
  POST  /logout                                 both   own  change
  POST  /login/forgot                           public own  change
  POST  /login/reset                            public own  change
  GET   /app.webmanifest                        both   own
  GET   /app-180.png                            both   own
  GET   /app-192.png                            both   own
  GET   /app-512.png                            both   own
  GET   /app-maskable-512.png                   both   own
  GET   /api/health                             local  own
  POST  /api/inbox/x                            public own  change
  GET   /api/people                             local  a
  GET   /api/board                              both   avg
  GET   /api/tickets/T-1                        both   avg
  GET   /api/tickets/T-1/moves                  both   avg
  GET   /api/tickets/T-1/shot                   both   av
  GET   /api/similar                            both   avg
  GET   /api/activity                           both   avg
  GET   /api/reports                            both   avg
  GET   /api/pipeline                           both   ag
  GET   /api/flow                               both   avg
  GET   /api/flow/agents                        both   avg
  GET   /api/flow/agents/x                      both   avg
  GET   /api/flow/tasks                         both   avg
  GET   /api/flow/usage                         both   avg
  GET   /api/flow/later                         both   a      T-0447
  GET   /api/system                             both   ag
  GET   /api/chainflow                          both   avg
  GET   /api/layout                             both   av
  GET   /api/branches                           both   a
  GET   /api/branches/shot                      both   a
  GET   /api/branches/events                    both   a
  GET   /api/branches/run                       both   a
  GET   /api/ci/runs                            both   a
  GET   /api/ci/runs/x                          both   a
  GET   /api/ci/runs/x/log                      both   a
  GET   /api/ci/runs/x/log/download             both   a
  GET   /api/accounts                           both   a
  GET   /api/limits                             both   a
  GET   /api/accounts/live                      both   ag
  GET   /api/accounts/sessions                  both   a
  GET   /api/docs                               both   a
  GET   /api/docs/map                           any    a
  GET   /api/docs/file                          any    a
  GET   /api/docs/flows                         any    a
  GET   /api/docs/graphs                        any    a
  GET   /api/docs/graph                         any    a
  GET   /api/gh-sync                            both   a
  GET   /api/view-projects                      both   a
  GET   /api/keepers                            both   a
  POST  /api/keepers/switch                     both   a    change
  GET   /api/connectors                         both   a
  GET   /api/connectors/prompt                  both   a
  GET   /api/modules                            both   a
  GET   /api/m/a                                both   a
  GET   /api/m/a/                               both   a
  GET   /api/docs/names                         any    a
  POST  /api/docs/names                         local  a    change
  POST  /api/docs/save                          local  a    change
  GET   /api/chat/sessions                      both   a
  GET   /api/chat/rows                          both   a
  GET   /api/chat/history                       both   a
  GET   /api/chat/audit                         both   a
  GET   /api/prompts                            both   ag
  GET   /api/prompts/P-1111                     both   ag   change
  GET   /api/auto-move                          local  a
  GET   /api/usage                              both   a
  GET   /api/system/usage                       both   ag
  GET   /api/handover                           local  a
  GET   /api/handover/<run>                     local  a
  POST  /api/tickets                            both   ag   change
  PATCH /api/tickets/T-1                        both   ag   change
  POST  /api/tickets/T-1/move                   both   ag   change
  POST  /api/tickets/T-1/claim                  both   ag   change
  POST  /api/tickets/T-1/autofill               both   ag   change
  POST  /api/prompts/P-1111/reply               local  ?ag  change
  POST  /api/prompts                            both   a    change
  POST  /api/prompts/P-1111/messages            both   a    change
  POST  /api/chat/send                          both   a    change
  POST  /api/chat/stop                          both   a    change
  POST  /api/chat/pick                          both   a    change
  POST  /api/chat/switch                        both   a    change
  POST  /api/chat/cancel                        both   a    change
  POST  /api/chainflow                          both   a    change
  POST  /api/layout                             both   a    change
  GET   /api/my-time                            both   a
  GET   /api/my-time/bar                        both   a
  POST  /api/my-time/groups                     both   a    change
  POST  /api/my-time/timer                      both   a    change
  POST  /api/my-time/beat                       both   a    change
  POST  /api/my-time/dismiss                    both   a    change
  POST  /api/my-time/delete                     both   a    change
  POST  /api/my-time/moment                     local  ag   change
  POST  /api/my-time/slots                      local  ag   change
  POST  /api/system/refresh                     both   a    change
  POST  /api/usage/refresh                      both   a    change
  POST  /api/limits/save                        both   a    change
  POST  /api/limits/switch                      both   a    change
  POST  /api/reports/switch                     both   a    change
  POST  /api/view-projects                      both   a    change
  POST  /api/connectors                         both   a    change
  POST  /api/connectors/test                    both   a    change
  POST  /api/connectors/remove                  both   a    change
  POST  /api/connectors/secret                  both   a    change
  POST  /api/connectors/import                  both   a    change
  POST  /api/modules/a/connect                  both   a    change
  POST  /api/modules/a/disconnect               both   a    change
  POST  /api/modules/a/test                     both   a    change
  POST  /api/modules/a/secret                   both   a    change
  POST  /api/modules/a/delete-data              both   a    change
  POST  /api/m/a                                both   a    change
  POST  /api/limits/resume                      both   a    change
  POST  /api/accounts/login                     both   a    change
  POST  /api/accounts/login/<id>/code           both   a    change
  POST  /api/accounts/a/use                     both   a    change
  POST  /api/accounts/restart-sessions          both   a    change
  POST  /api/handover/start                     local  a    change
  POST  /api/handover/dry-run                   local  a    change
  POST  /api/handover/<run>/continue            local  a    change
  POST  /api/handover/<run>/abort               local  a    change
  POST  /api/handover/<run>/accept-all          local  a    change
  POST  /api/handover/<run>/close               local  a    change
  POST  /api/handover/<run>/back-out            local  a    change
  POST  /api/handover/<run>/back                local  a    change
  POST  /api/handover/<run>/session             local  a    change`);

// Delta 2027-01-01 (T-0437): the two rows of the reset link (public listener only, own gate); literals read /login/forgot and /login/reset too.
// file -> its code without comments; lines stay lines. dir can be a copy. 2027-01-01 (T-0425): with the two files that open the addresses of the modules. The
// folders src/modules/<kind>/ and the seed only name addresses that server.mjs answers already; MOD-T5 holds them to this table.
const OF_MODULES = ['modules/api.mjs', 'modules/contract.mjs'];
export const readCode = (dir = SRC) => Object.fromEntries([...readdirSync(dir).filter((f) => /\.m?js$/.test(f)).sort(), ...OF_MODULES].map((f) => [f, noComments(readFileSync(join(dir, f), 'utf8'))]));
export const noComments = (text) => text.replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, (c) => c.replace(/[^\n]/g, '')).split('\n').map((l) => (/^\s*\/\//.test(l) ? '' : l.replace(/\s\/\/\s[^'"`\n]*$/, ''))).join('\n');

// The page files that server.mjs serves by name.
export const assetsOf = (server) => [...new Set(server.split('\n').filter((l) => /ASSETS\b/.test(l) || /^\s+'\/[\w-]+\.\w+':/.test(l)).flatMap((l) => [...l.matchAll(/'(\/[\w.-]+\.\w+)': '/g)].map((m) => m[1])))];

// Every address a route RegExp stands for: each alternative, with and without each optional part. An unknown sign throws.
export function samples(source) {
  let i = 0; const s = source.replace(/^\^/, '').replace(/\$$/, '');
  const join2 = (a, b) => a.flatMap((x) => b.map((y) => x + y));
  function choice() { let all = [], one = ['']; for (;;) { if (i >= s.length || s[i] === ')') return [...all, ...one]; if (s[i] === '|') { i++; all = [...all, ...one]; one = ['']; } else one = join2(one, times(atom())); } }
  function atom() {
    if (s[i] === '(') { i += s.startsWith('(?:', i) ? 3 : 1; const got = choice(); i++; return got; }
    if (s[i] === '[') { const end = s.indexOf(']', i + 2), body = s.slice(i + 1, end); i = end + 1; return [body[0] === '^' ? 'x' : body.includes('0-9a-f') ? '0' : body.includes('A-Z') || body.includes('a-z') ? 'a' : body[0]]; }
    if (s[i] === '\\') { i += 2; const c = s[i - 1]; if (c === 'd') return ['1']; if (c === 'w') return ['a']; if (/\w/.test(c)) throw new Error(`sgn-t2-routes: \\${c} in ${source}`); return [c]; }
    if (/[*+?{.^$]/.test(s[i])) throw new Error(`sgn-t2-routes: ${s[i]} in ${source}`); return [s[i++]];
  }
  function times(got) {
    if (s[i] === '?') { i++; return ['', ...got]; } if (s[i] === '+' || s[i] === '*') { i++; return got; }
    const n = /^\{(\d+)(?:,\d*)?\}/.exec(s.slice(i)); if (!n) return got; i += n[0].length; return got.map((g) => g.repeat(Number(n[1])));
  }
  return choice();
}

const REGEX = /\/(\^?\\\/api\\\/(?:\\.|\[(?:\\.|[^\]\\])*\]|[^\/\\\n[])*)\/[a-z]*/g;
const NOT_GET = /'(POST|PATCH|PUT|DELETE)'/g;
const fill = (p) => p.replace(/\?.*$/, '').replace(/\$\{[^}]*\}/g, () => (p.startsWith('/api/prompts') ? 'P-1111' : p.startsWith('/api/tickets') ? 'T-1' : 'x'));
const literals = (line) => [...line.matchAll(/(startsWith\()?(['"`])(?:(?:GET|POST|PATCH) )?(\/api\/[^'"`]*|\/log(?:in|out)(?:\/(?:forgot|reset))?)\2/g)].map((m) => ({ prefix: Boolean(m[1]), path: fill(m[3]) }));

// -> { paths: [{ file, line, path }], prefixes: [...], changes: [{ file, line, method, path }], unread: ['file: line'] }
// paths = each address in the code. changes = each address a line asks for together with a method that is not GET.
// unread = such a line whose address the reader cannot tell; the test holds the list of those that are known.
export function readRoutes(code) {
  const paths = [], prefixes = [], changes = [], unread = [];
  const listed = Object.fromEntries(literals((code['handover-contract.mjs'] ?? '').split('\n').find((l) => /const ROUTES\b/.test(l)) ?? '').map((l, i) => [['list', 'dryRun', 'start'][i], l.path]));
  for (const [file, text] of Object.entries(code)) {
    const lines = text.split('\n'), vars = {};
    const verbs = lines.flatMap((l) => [...l.matchAll(REGEX)].flatMap((m) => samples(m[1])));
    lines.forEach((l, i) => {
      const line = i + 1; const found = [...l.matchAll(REGEX)].map((m) => samples(m[1]));
      for (const path of found.flat()) paths.push({ file, line, path });
      const name = /const (\w+) = \/\^/.exec(l)?.[1]; if (name && found.length) vars[name] = found[0];
      for (const x of literals(l)) (x.prefix ? prefixes : paths).push({ file, line, path: x.path });
      const methods = [...l.matchAll(NOT_GET)]; if (!methods.length) return;
      for (const m of methods) {
        // the condition: from the `if (` before it (or the start of the line) to where its bracket closes
        const from = l.lastIndexOf('if (', m.index), at = from < 0 ? 0 : from + 3; let depth = 0, end = l.length;
        for (let k = at; k < l.length && from >= 0; k++) { if (l[k] === '(') depth++; else if (l[k] === ')' && --depth === 0) { end = k + 1; break; } }
        const cond = m.index < end ? l.slice(at, end) : ''; // a method behind the condition is not part of it
        const verb = /\bverb === '([\w-]+)'/.exec(cond)?.[1];
        const got = [...literals(cond).filter((x) => !x.prefix).map((x) => x.path), ...[...cond.matchAll(/ROUTES\.(\w+)/g)].map((x) => listed[x[1]]).filter(Boolean),
          ...[...cond.matchAll(/&& (\w+)\b(?!\.| ===|\()/g)].flatMap((x) => vars[x[1]] ?? []),
          ...(verb ? verbs.filter((p) => p.endsWith(`/${verb}`)) : /!verb\b/.test(cond) ? verbs.filter((p) => /-\d+$/.test(p)) : [])];
        if (got.length && !/method !==/.test(cond)) for (const path of got) changes.push({ file, line, method: m[1], path }); else unread.push(`${file}: ${l.trim()}`);
      }
    });
  }
  return { paths, prefixes, changes, unread };
}
