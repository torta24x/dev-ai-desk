// Built-in rules for scripts/scan.mjs: private values that must not reach a public repo.
// Text rules look at one line; path rules look at the file path relative to the scanned root.

const OK_EMAIL = /@(example\.com|example\.org|users\.noreply\.github\.com|anthropic\.com)$/i;
const OK_HOME = /^(user|me)$/;

const ipv4 = /(?<![\d.])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?![\d.]*\d)/g;

function privateIp(line) {
  for (const m of line.matchAll(ipv4)) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return true;
  }
  return false;
}

function homePath(line) {
  for (const m of line.matchAll(/(?:\/home|\/Users)\/([A-Za-z0-9_.-]+)/g)) {
    if (!OK_HOME.test(m[1])) return true;
  }
  return false;
}

function email(line) {
  for (const m of line.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) {
    if (!OK_EMAIL.test(m[0])) return true;
  }
  return false;
}

export const lineRules = [
  { id: 'private-ip', test: privateIp },
  { id: 'home-path', test: homePath },
  { id: 'email', test: email },
  { id: 'pem-key', test: (l) => /-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(l) },
  { id: 'token', test: (l) => /(?:sk-|ghp_|xoxb-|xoxp-)[A-Za-z0-9_-]{20,}|eyJ[A-Za-z0-9_-]{10,}/.test(l) },
  { id: 'tunnel-host', test: (l) => /\.trycloudflare\.com/i.test(l) },
];

export const pathRules = [
  {
    id: 'private-file',
    test: (p) =>
      /(^|\/)(config\.json|passcodes\.json)$/.test(p) ||
      /(^|\/)\.env(\..+)?$/.test(p) && !/(^|\/)\.env\.example$/.test(p) ||
      /\.sqlite/.test(p) ||
      /^data\//.test(p),
  },
];
