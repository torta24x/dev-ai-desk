// Made-up box for ACS-T46..T51 (T-0334): the box of HND-T60 with the accounts a and b, a list of names, hidden slots and a sign-in
// whose tokens can differ from press to press. Temp folders and a loopback profile server only. No real account, no Anthropic.
import { REAL_HOME, blocked } from './no-real-home.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { box, bytes, cred, json, tokenIn } from '../hnd-t60-signin-box.mjs';

export const PAIR = Object.freeze(['a', 'b']);
export const tokenHash = (tok) => createHash('sha256').update(`token:${tok}`).digest('hex');
// The code "<who>/<id>" gives the tokens tok-<who>-new, "<who>/<id>/<tag>" gives tok-<who>-<tag>.
const LOGIN = `printf 'open https://claude.example/oauth?state=abc\\n'
IFS=/ read -r who id tag; [ -n "$tag" ] || tag=new
printf '{"claudeAiOauth":{"accessToken":"tok-%s-%s","refreshToken":"ref-%s-%s","expiresAt":1900000000000,"subscriptionType":"max"}}' "$who" "$tag" "$who" "$tag" > "$CLAUDE_CONFIG_DIR/.credentials.json"
printf '{"oauthAccount":{"accountUuid":"uuid-%s","planDisplayName":"Max 20x"}}' "$id" > "$CLAUDE_CONFIG_DIR/.claude.json"
`;

// a and b saved, a live and current. Then the slot of a holds tok-a-slot, that of b tok-b-slot, and the live file tok-a-live.
export async function pair(t, { only = [...PAIR], more = {} } = {}) {
  const e = await box(t, { more }); assert.equal(blocked(e.dir) || e.dir === REAL_HOME, false); if (only) e.options.only = only; // the box saves a and b before there is a list
  const login = join(e.dir, 'login-tags.sh'); writeFileSync(login, LOGIN); chmodSync(login, 0o700); e.options.loginCommand = ['sh', login];
  const root = join(e.dir, 'logins'); mkdirSync(root); e.options.loginRoot = root; e.logins = () => readdirSync(root);
  const plainOpen = e.open; const opened = []; e.open = (o) => { const acc = plainOpen(o); opened.push(acc); return acc; }; t.after(() => { for (const acc of opened) acc.stopLogins(); }); // a sign-in that a red test left waiting keeps no process
  e.acc = e.open(); e.metaFile = (n) => join(e.slots, `${n}.meta`); e.mark = (text) => writeFileSync(join(e.slots, '.current'), text);
  e.save = (name, tok, more = {}) => { writeFileSync(e.slot(name), cred(tok, more), { mode: 0o600 }); if (existsSync(e.metaFile(name))) writeFileSync(e.metaFile(name), JSON.stringify({ ...e.meta(name), token: tokenHash(tok) })); };
  // A name that is not in the list, or a twin: another file name with the ids of `like`.
  e.copyOf = (like, name, tok, more = {}) => { writeFileSync(e.metaFile(name), JSON.stringify(e.meta(like))); e.save(name, tok, more); };
  e.stranger = (name, who) => { e.save(name, `tok-${who}-kept`); writeFileSync(e.metaFile(name), JSON.stringify({ ids: [`u:${createHash('sha256').update(`uuid:uuid-${who}`).digest('hex')}`], token: tokenHash(`tok-${who}-kept`), plan: null, addedAt: null })); };
  e.press = async (name, code = `${name}/${name}`, how = {}, acc = e.acc) => { const { id } = await acc.startLogin(name); return acc.finishLogin(id, code, how); };
  e.past = (n) => e.history(n).map((f) => tokenIn(join(e.slots, f))).sort();
  e.kept = () => e.names().filter((n) => n.startsWith('before-desk-'));
  e.shown = (acc = e.acc) => acc.list().map((a) => a.name);
  e.tokens = () => new Set([...readdirSync(e.slots).map((f) => join(e.slots, f)), e.live].map(tokenIn).filter(Boolean));
  e.lost = (before) => [...before].filter((x) => !e.tokens().has(x));
  // Name, bytes, time, inode and mode of each file: what "nothing was moved, written or removed" is measured with.
  e.picture = () => JSON.stringify([...readdirSync(e.slots).filter((f) => !f.includes('.lock')).sort().map((f) => join(e.slots, f)), e.live].map((f) => { const s = lstatSync(f); return [f, s.ino, s.mtimeMs, s.mode, bytes(f)]; }));
  e.save('a', 'tok-a-slot'); e.save('b', 'tok-b-slot'); e.putLive(cred('tok-a-live')); e.profile.asked.length = 0;
  return e;
}
export { bytes, cred, json, readFileSync, tokenIn };

// A profile server whose answer the test gives: say(token, n) -> a status, or [status, body], or null (never answers).
export async function profileThat(t, say) {
  const asked = []; const server = createServer((req, res) => {
    const tok = (req.headers.authorization ?? '').slice(7); asked.push(tok); const a = say(tok, asked.length); if (a === null) return;
    const [status, body] = Array.isArray(a) ? a : [a, {}]; res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  return { asked, url: `http://127.0.0.1:${server.address().port}/profile` };
}
export const accountOf = (tok) => { const who = /^tok-([a-z0-9]+)/.exec(tok)?.[1]; return who ? [200, { account: { uuid: `uuid-${who}` } }] : 401; };
export const codeOf = async (work) => { try { await work(); return null; } catch (e) { if (!e?.code || e.name === 'TypeError') throw e; return e.code; } };
