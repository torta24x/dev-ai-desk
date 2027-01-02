#!/usr/bin/env node
// Public-safe check before each push (T-0413). Reads what the pushed commits ADD and refuses a private word, address, picture, key or person.
// Usage: node scripts/public-safe.mjs --pre-push <remote> <url>   (git hook; ref lines on stdin)
//        node scripts/public-safe.mjs --range a..b | --commits n [--git-dir d] [--words f] [--counts]
//        node scripts/public-safe.mjs --install [--words f] [--author mail]
// The word file lies outside the repo: one expression a line; "folder: <name>" allows one folder name after ~/code/.
// Exit 0 clean, 1 refused, 2 bad usage. Output never holds a value: no word, address, e-mail, line text or push URL.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { lineRules, pathRules } from './scan-rules.mjs';
import { denyRules, folderNames } from './scan.mjs';

// Made-up values that are public by nature. Each entry matches the WHOLE value, never a part.
const NAME = '(?:ciuser|user|x|person|me|someone|zz[A-Za-z0-9-]*)';
const NAME_END = '(?![A-Za-z0-9._-])';
const HOST_END = '(?![A-Za-z0-9-]|\\.[A-Za-z0-9])';
const MAIL_LOCAL = '[A-Za-z0-9._%+-]+';
export const ALLOW = {
  home: new RegExp('(?:/home|/Users)/' + NAME + NAME_END, 'g'),
  mail: new RegExp(MAIL_LOCAL + '@(?:(?:[A-Za-z0-9-]+\\.)*(?:example\\.(?:com|org)|test|invalid)|users\\.noreply\\.github\\.com|anthropic\\.com)' + HOST_END, 'g'),
  ssh: new RegExp('(?<![A-Za-z0-9._%+-])git@github\\.com' + HOST_END, 'g'),
  ip: /(?<![\d.])(?:192\.168\.1\.50|10\.1\.1\.1|10\.9\.8\.7)(?![\d.])/g,
  code: new RegExp('^(?:' + NAME.slice(3, -1) + '|dev-ai-desk)$'),
  pictures: [
    { path: 'public/apple-touch-icon.png', blob: 'daf2bd7dcfc61b46af1564cccd50fb3ba9be2f6d' },
    { path: 'public/app-192.png', blob: 'e1a5300e156f8b2d08780aab3a765956b488fb9e' }, // 2027-01-02 (T-0446): drawn by scripts/make-app-icons.mjs
    { path: 'public/app-512.png', blob: '495d7fec5f5a4b335679c851a96b32953ca4a203' },
    { path: 'public/app-maskable-512.png', blob: '414af50d3f8d969120f8799bf873aab5e715407f' },
  ],
};
const TOKEN2 = /(?:gho_|ghu_|ghs_|ghr_)[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[A-Z0-9]{16}|AIza[A-Za-z0-9_-]{30}/;
const ARTIFACT = /claude\.ai\/(?:artifact|code)\/[A-Za-z0-9_-]{8,}/;
const CODE_RES = [
  /(?:~|\$HOME|\$\{HOME\}|\/home\/[^/\s]+|\/Users\/[^/\s]+)\/code\/([A-Za-z0-9_][A-Za-z0-9_.-]*)/g,
  /(?<![A-Za-z0-9_.-])code\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\//g,
  /['"]code['"]\s*,\s*['"]([A-Za-z0-9_][A-Za-z0-9_.-]*)['"]/g,
];
const PIC_EXT = /\.(?:png|jpe?g|gif|webp|bmp|ico|heic|tiff?|pdf|mp4|webm|mov)$/i;
const MAGIC = ['\x89PNG', '\xff\xd8\xff', 'GIF8', 'RIFF', '%PDF'];
const DATA_IMG = /data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{201,}/;
const NOREPLY = /@users\.noreply\.github\.com$/;
const ZERO = /^0+$/;
const CHUNK = 4000;
const OVERLAP = 200;

function codePath(line, folders) {
  for (const re of CODE_RES) for (const m of line.matchAll(re)) if (!ALLOW.code.test(m[1]) && !folders.has(m[1])) return true;
  return false;
}
function stripAllowed(line) {
  return line.replace(ALLOW.home, ' ').replace(ALLOW.mail, ' ').replace(ALLOW.ssh, ' ').replace(ALLOW.ip, ' ');
}
// Kinds that one text value earns: private-word on the text as it is, then the rules on the text without made-up values.
function textKinds(text, rules) {
  const kinds = new Set();
  for (const re of rules.deny) if (re.test(text)) kinds.add('private-word');
  if (codePath(text, rules.folders)) kinds.add('code-path');
  const rest = stripAllowed(text);
  for (const r of lineRules) if (r.test(rest)) kinds.add(r.id);
  if (TOKEN2.test(rest)) kinds.add('token');
  if (ARTIFACT.test(rest)) kinds.add('artifact-link');
  return kinds;
}
function longTextKinds(text, rules) {
  if (text.length <= CHUNK) return textKinds(text, rules);
  const all = new Set();
  for (let i = 0; i < text.length; i += CHUNK - OVERLAP) {
    for (const k of textKinds(text.slice(i, i + CHUNK), rules)) all.add(k);
    if (i + CHUNK >= text.length) break;
  }
  return all;
}

function loadWords(path) {
  if (!path || !existsSync(path)) return { error: 'word file missing' };
  let deny;
  try {
    deny = denyRules(path);
  } catch {
    const lines = readFileSync(path, 'utf8').split('\n');
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i].trim();
      if (!l || l.startsWith('#')) continue;
      try {
        new RegExp(l, 'i');
      } catch {
        return { error: 'word file line ' + (i + 1) + ' is not a valid expression' };
      }
    }
    return { error: 'word file cannot be read' };
  }
  if (!deny.length) return { error: 'word file has no rules' };
  // 2027-01-01 (T-0425): a made-up folder name of one house is no business of this file; the word file, outside the repo, names it.
  return { deny, folders: folderNames(path) };
}

const gitSync = (gitDir, args, input) => spawnSync('git', gitDir ? ['--git-dir=' + gitDir, ...args] : args, { encoding: 'latin1', input, maxBuffer: 1 << 28 });
const defaultRun = (args) => spawn('git', args, { stdio: ['pipe', 'pipe', 'ignore'] });

// check({ gitDir, tips, not, remote, words, author, run, max }) -> { hits, commits, error }
export async function check(o) {
  const w = loadWords(o.words);
  if (w.error) return { hits: [], commits: 0, error: w.error, kind: 'no-word-file' };
  let author = o.author;
  if (author === undefined) {
    const c = gitSync(o.gitDir, ['config', '--get', 'publicsafe.author']);
    author = c.status === 0 ? c.stdout.trim() : '';
  }
  const marker = randomBytes(12).toString('hex');
  const args = [
    ...(o.gitDir ? ['--git-dir=' + o.gitDir] : []),
    '--no-replace-objects', '-c', 'core.quotePath=false', '-c', 'log.showSignature=false', '-c', 'i18n.logOutputEncoding=UTF-8',
    'log', '-p', '--text', '-U0', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/', '-O/dev/null',
    '--submodule=short', '-m', '--root', '--raw', '--no-abbrev', ...(o.max ? ['--max-count=' + o.max] : []),
    '--format=' + marker + 'C%x00%H%x00%an%x00%ae%x00%cn%x00%ce%x00%B%x00' + marker + 'E', '--stdin',
  ];
  const input = [...(o.tips || []), ...(o.not || []).map((n) => '^' + n)].join('\n') + '\n';
  const hits = new Map();
  const seen = new Set();
  const add = (c, place, line, kind) => {
    const key = c + '|' + place + '|' + line + '|' + kind;
    if (!hits.has(key)) hits.set(key, { commit: c, place, line, kind });
  };
  const child = (o.run || defaultRun)(args);
  let exit = null;
  const closed = new Promise((res) => {
    child.on('close', (code) => {
      exit = code;
      res();
    });
    child.on('error', () => {
      exit = -1;
      res();
    });
  });
  child.stdin.on('error', () => {});
  child.stdin.end(input);
  child.stdout.setEncoding('latin1');

  let head = null; // lines of a commit head being read
  let cur = null; // { sha, files:[{path,blob,status}], fi, dirty }
  let remOld = 0;
  let remNew = 0;
  let lineNo = 0;
  let file = null;
  const startMark = marker + 'C';
  const endMark = marker + 'E';

  const checkPath = (c, f) => {
    const p = f.path;
    const quoted = p.startsWith('"');
    const kinds = longTextKinds(p, w);
    if (quoted) kinds.add('file-name');
    for (const r of pathRules) if (r.test(p)) kinds.add(r.id);
    const picAllowed = ALLOW.pictures.some((a) => a.path === p && a.blob === f.blob);
    f.picAllowed = picAllowed;
    if (!picAllowed && PIC_EXT.test(quoted ? p.replace(/"$/, '') : p)) kinds.add('picture');
    f.dirty = [...kinds].some((k) => !['picture', 'private-file'].includes(k));
    f.place = f.dirty ? '(file name)' : p;
    for (const k of kinds) add(c, f.place, 0, k);
  };
  const finishHead = (text) => {
    const [, sha, an, ae, cn, ce, msg] = text.split('\0');
    cur = { sha, files: [], fi: -1 };
    file = null;
    if (seen.has(sha)) {
      cur.dup = true;
      return;
    }
    seen.add(sha);
    for (const [who, name, mail] of [['author', an, ae], ['committer', cn, ce]]) {
      if (w.deny.some((re) => re.test(name) || re.test(mail))) add(sha, '(' + who + ')', 0, 'private-word');
      if (!NOREPLY.test(mail) || (author && mail !== author)) add(sha, '(' + who + ')', 0, 'author');
    }
    msg.split('\n').forEach((l, i) => {
      for (const k of longTextKinds(l, w)) add(sha, '(message)', i + 1, k);
    });
  };
  const addedLine = (text) => {
    if (cur.dup || !file) return;
    const c = cur.sha;
    if (file.picAllowed) return;
    if (text.includes('\0')) {
      if (!file.bin) {
        file.bin = true;
        add(c, file.place, lineNo, 'binary');
      }
      text = text.replace(/\0/g, '');
    }
    if ((MAGIC.some((m) => text.startsWith(m)) || DATA_IMG.test(text)) && !file.pic) {
      file.pic = true;
      add(c, file.place, lineNo, 'picture');
    }
    for (const k of longTextKinds(text, w)) add(c, file.place, lineNo, k);
  };
  const onLineFn = (ln) => {
    if (head) {
      head.push(ln);
      if (ln.includes(endMark)) {
        const text = head.join('\n');
        head = null;
        finishHead(text);
      }
      return;
    }
    if (ln.startsWith(startMark)) {
      if (ln.includes(endMark)) finishHead(ln);
      else head = [ln];
      return;
    }
    if (!cur) return;
    if (remOld > 0 || remNew > 0) {
      const c = ln[0];
      if (c === '-') {
        remOld--;
        return;
      }
      if (c === '+') {
        remNew--;
        addedLine(ln.slice(1));
        lineNo++;
        return;
      }
      if (c === '\\') return;
      remOld = remNew = 0;
    }
    if (ln.startsWith(':') && !ln.startsWith('::')) {
      const tab = ln.indexOf('\t');
      if (tab < 0) return;
      const f = ln.slice(0, tab).split(' ');
      cur.files.push({ path: ln.slice(tab + 1), blob: f[3], skip: f[4] === 'D' || cur.dup });
      return;
    }
    if (ln.startsWith('diff --git ')) {
      cur.fi++;
      file = cur.files[cur.fi] || null;
      if (file && file.skip) file = null;
      if (file) checkPath(cur.sha, file);
      return;
    }
    const m = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(ln);
    if (m) {
      remOld = m[1] === undefined ? 1 : Number(m[1]);
      remNew = m[3] === undefined ? 1 : Number(m[3]);
      lineNo = Number(m[2]);
    }
  };
  let buf = '';
  let broken = false;
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const ln = buf.slice(0, i);
      buf = buf.slice(i + 1);
      try {
        onLineFn(ln);
      } catch {
        broken = true;
      }
    }
  });
  await closed;
  if (buf) onLineFn(buf);
  if (exit !== 0 || broken || head) return { hits: [...hits.values()], commits: seen.size, error: 'git log failed or ended inside a commit', kind: 'git-fault' };
  return { hits: [...hits.values()], commits: seen.size };
}

function report(res, out, countsOnly) {
  const by = {};
  const commits = new Set();
  for (const h of res.hits) {
    by[h.kind] = (by[h.kind] || 0) + 1;
    commits.add(h.commit);
    if (!countsOnly) out(h.commit.slice(0, 7) + ' ' + h.place + (h.line > 0 ? ':' + h.line : '') + ' ' + h.kind);
  }
  out('refused: ' + res.hits.length + ' hit(s) in ' + commits.size + ' commit(s)');
  for (const [k, n] of Object.entries(by).sort()) out('  ' + k + ': ' + n);
}

async function prePush(remote, url, stdin) {
  const gitDir = gitSync(null, ['rev-parse', '--absolute-git-dir']).stdout.trim();
  const wcfg = gitSync(gitDir, ['config', '--get', 'publicsafe.words']);
  const words = wcfg.status === 0 && wcfg.stdout.trim() ? wcfg.stdout.trim() : join(homedir(), '.config', 'dev-desk', 'public-safe-words.txt');
  const w = loadWords(words);
  if (w.error) {
    console.log('refused: no-word-file, ' + w.error);
    return 1;
  }
  const extra = [];
  const tips = [];
  const remoteSpec = remote && remote !== url ? remote : url;
  for (const l of stdin.split('\n')) {
    const p = l.trim().split(/\s+/);
    if (p.length < 4 || ZERO.test(p[1])) continue;
    const [, sha, rref] = p;
    const type = gitSync(gitDir, ['cat-file', '-t', sha]).stdout.trim();
    if (w.deny.some((re) => re.test(rref))) extra.push({ commit: sha, place: '(ref name)', line: 0, kind: 'private-word' });
    if (type !== 'commit') {
      extra.push({ commit: sha, place: '(tag)', line: 0, kind: 'tag-object' });
      continue;
    }
    tips.push(sha);
  }
  let not = [];
  if (tips.length) {
    const ls = gitSync(gitDir, ['ls-remote', remoteSpec]);
    if (ls.status !== 0) {
      console.log('refused: the remote did not answer, nothing was checked');
      return 1;
    }
    const shas = [...new Set(ls.stdout.split('\n').map((x) => x.split('\t')[0]).filter((x) => /^[0-9a-f]{40,64}$/.test(x)))];
    if (shas.length) {
      const bc = gitSync(gitDir, ['cat-file', '--batch-check=%(objectname) %(objecttype)'], shas.join('\n') + '\n');
      not = bc.stdout.split('\n').filter((x) => x.endsWith(' commit')).map((x) => x.split(' ')[0]);
    }
  }
  const res = tips.length ? await check({ gitDir, tips, not, words }) : { hits: [], commits: 0 };
  if (res.error) {
    console.log('refused: ' + res.error);
    return 1;
  }
  res.hits.push(...extra);
  if (!res.hits.length) return 0;
  report(res, (s) => console.log(s));
  return 1;
}

function install(values) {
  const common = gitSync(null, ['rev-parse', '--git-common-dir']).stdout.trim();
  if (!common) {
    console.log('not a git clone');
    return 2;
  }
  const hooks = join(dirname(resolve(common)), '.githooks');
  gitSync(null, ['config', 'core.hooksPath', hooks]);
  if (values.words) gitSync(null, ['config', 'publicsafe.words', resolve(values.words)]);
  if (values.author) gitSync(null, ['config', 'publicsafe.author', values.author]);
  console.log('hooks path set to ' + hooks);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  let code = 2;
  try {
    if (argv[0] === '--pre-push') {
      const stdin = readFileSync(0, 'latin1');
      code = await prePush(argv[1], argv[2], stdin);
    } else {
      const { values } = parseArgs({
        args: argv,
        strict: true,
        options: { range: { type: 'string' }, commits: { type: 'string' }, 'git-dir': { type: 'string' }, words: { type: 'string' }, author: { type: 'string' }, counts: { type: 'boolean' }, install: { type: 'boolean' } },
      });
      if (values.install) code = install(values);
      else if (values.range || values.commits) {
        const gitDir = values['git-dir'] ? resolve(values['git-dir']) : gitSync(null, ['rev-parse', '--absolute-git-dir']).stdout.trim();
        const wcfg = gitSync(gitDir, ['config', '--get', 'publicsafe.words']);
        const words = values.words || (wcfg.status === 0 && wcfg.stdout.trim()) || join(homedir(), '.config', 'dev-desk', 'public-safe-words.txt');
        const o = { gitDir, words, author: values.author };
        if (values.range) {
          const [a, b] = values.range.split('..');
          Object.assign(o, { tips: [b || 'HEAD'], not: a ? [a] : [] });
        } else Object.assign(o, { tips: ['HEAD'], not: [], max: Number(values.commits) });
        const t0 = Date.now();
        const res = await check(o);
        if (res.error) {
          console.log('refused: ' + res.kind + ', ' + res.error);
          code = 1;
        } else {
          if (!res.hits.length) console.log('clean: ' + res.commits + ' commit(s) read');
          else report(res, (s) => console.log(s), values.counts);
          console.log('seconds: ' + ((Date.now() - t0) / 1000).toFixed(1) + ', commits read: ' + res.commits);
          code = res.hits.length ? 1 : 0;
        }
      } else console.log('usage: public-safe.mjs --pre-push <remote> <url> | --range a..b | --commits n | --install');
    }
  } catch {
    console.log('refused: bad usage or a fault');
    code = code === 2 ? 2 : 1;
  }
  process.exit(code);
}
