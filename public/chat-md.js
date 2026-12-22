// Delta 2026-12-22 (T-0210): a session's answer (markdown) as DOM nodes for the chat panel.
// Every character goes in as a text node, so markup in an answer is only text. Links open https only; an image is its words.
// Each search is bounded, so a long or hostile answer costs about the same as a plain one.

const MAX_DEPTH = 6;
const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([\w+#.-]{0,30})/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const ITEM = /^( *)([-*+]|\d{1,9}[.)])[ \t]+(.*)$/;
const HEAD = /^ {0,3}(#{1,6})[ \t]+(.*)$/;
const QUOTE = /^ {0,3}> ?/;
const DELIM = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
const blank = (s) => s.trim() === '';

// https only, and never a name before the host ("https://good.test@evil.test")
export function safeLink(raw) {
  try { const u = new URL(raw); return u.protocol === 'https:' && !u.username && !u.password ? u.href : null; } catch { return null; }
}

export function renderMarkdown(document, source, { copy = null } = {}) {
  const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids); return n; };
  const say = (s) => document.createTextNode(s);

  const link = (href, kids) => {
    const a = el('a', null, ...kids); a.setAttribute('href', href); a.setAttribute('title', href);
    a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); return a;
  };

  // The end of *text*, _text_, **text** or ~~text~~ that starts at `from`; -1 when there is none near.
  const closing = (s, mark, from) => {
    let at = from;
    for (let tries = 0; tries < 20; tries++) {
      at = s.indexOf(mark, at); if (at < 0) return -1;
      const single = mark.length === 1 && (s[at + 1] === mark || s[at - 1] === mark);
      const inWord = mark[0] === '_' && /\w/.test(s[at + mark.length] ?? '');
      if (at > from && !/\s/.test(s[at - 1]) && !single && !inWord) return at;
      at += mark.length;
    }
    return -1;
  };
  const target = (s, from) => { // the end of "(address)", with paired brackets inside the address
    let open = 0;
    for (let i = from; i < s.length && i < from + 2000; i++) {
      if (/\s/.test(s[i])) return -1;
      if (s[i] === '(') open++; else if (s[i] === ')' && open-- === 0) return i;
    }
    return -1;
  };

  function inline(s, depth = 0) {
    const out = []; const dead = new Set(); let plain = 0; let i = 0;
    const flush = (to) => { if (to > plain) out.push(say(s.slice(plain, to))); };
    const put = (node, next) => { flush(i); out.push(node); i = plain = next; };
    while (i < s.length) {
      const c = s[i];
      if (c === '\\' && /[!-/:-@[-`{-~]/.test(s[i + 1] ?? '')) { flush(i); plain = i + 1; i += 2; continue; }
      if (c === '`') {
        let n = 1; while (s[i + n] === '`') n++;
        const mark = '`'.repeat(n); let end = -1;
        if (!dead.has(mark)) { end = s.indexOf(mark, i + n); while (end >= 0 && s[end + n] === '`') { let k = end; while (s[k] === '`') k++; end = s.indexOf(mark, k); } if (end < 0) dead.add(mark); }
        if (end >= 0) { const t = s.slice(i + n, end); put(el('code', null, say(/^ .*[^ ].* $/s.test(t) ? t.slice(1, -1) : t)), end + n); } else i += n;
        continue;
      }
      if ((c === '*' || c === '_' || c === '~') && depth < MAX_DEPTH) {
        const twice = s[i + 1] === c; const mark = twice ? c + c : c;
        const opens = (c !== '~' || twice) && !dead.has(mark) && /\S/.test(s[i + mark.length] ?? ' ') && !(c === '_' && /\w/.test(s[i - 1] ?? ''));
        const end = opens ? closing(s, mark, i + mark.length) : -1;
        if (end >= 0) { put(el(c === '~' ? 'del' : twice ? 'strong' : 'em', null, ...inline(s.slice(i + mark.length, end), depth + 1)), end + mark.length); continue; }
        if (opens && s.indexOf(mark, i + mark.length) < 0) dead.add(mark);
        i += mark.length; continue;
      }
      if (c === '[' && !dead.has('](')) {
        const mid = s.indexOf('](', i);
        if (mid < 0) dead.add(']('); else if (mid - i < 500) {
          const end = target(s, mid + 2); const href = end < 0 ? null : safeLink(s.slice(mid + 2, end));
          const label = s.slice(i + 1, mid);
          if (href && s[i - 1] !== '!' && !label.includes('[')) { put(link(href, depth < MAX_DEPTH ? inline(label, MAX_DEPTH) : [say(label)]), end + 1); continue; }
          if (end >= 0 && s[i - 1] === '!') { i = end + 1; continue; } // a picture is never loaded: its words stay
        }
      }
      if (c === 'h' && s.startsWith('https://', i) && !/\w/.test(s[i - 1] ?? '')) {
        const raw = /^[^\s<>"'`|\\]{9,2000}/.exec(s.slice(i, i + 2000))?.[0] ?? '';
        let cut = raw.replace(/[.,;:!?*_~\]]+$/, ''); if (cut.endsWith(')') && !cut.includes('(')) cut = cut.slice(0, -1);
        const href = safeLink(cut); if (href) { put(link(href, [say(cut)]), i + cut.length); continue; }
        i += 8; continue;
      }
      i++;
    }
    flush(s.length);
    return out;
  }

  const code = (lines, lang) => {
    const text = lines.join('\n'); const box = el('div', 'chtcode'); const pre = el('pre', null, el('code', null, say(text)));
    pre.setAttribute('tabindex', '0'); pre.setAttribute('aria-label', lang ? `Code, ${lang}` : 'Code');
    if (copy) box.append(copy(text)); box.append(pre); return box;
  };
  const cells = (line) => {
    const s = line.trim().replace(/^\|/, ''); const out = []; let cur = ''; let ticks = false;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '\\' && s[i + 1] === '|') { cur += '|'; i++; } else if (s[i] === '|' && !ticks) { out.push(cur); cur = ''; } else { if (s[i] === '`') ticks = !ticks; cur += s[i]; }
    }
    if (cur.trim()) out.push(cur);
    return out.map((x) => x.trim());
  };
  const table = (lines) => {
    const head = cells(lines[0]); const side = cells(lines[1]).map((x) => (/^:-+:$/.test(x) ? 'center' : /-:$/.test(x) ? 'right' : null));
    const row = (tag, list) => el('tr', null, ...head.map((_, i) => { const n = el(tag, null, ...inline(list[i] ?? '')); if (side[i]) n.dataset.side = side[i]; return n; }));
    const box = el('div', 'chttable', el('table', null, el('thead', null, row('th', head)), el('tbody', null, ...lines.slice(2).map((l) => row('td', cells(l))))));
    box.setAttribute('tabindex', '0'); return box;
  };

  function blocks(lines, depth) {
    const out = []; let i = 0;
    const isTable = (at) => lines[at].includes('|') && at + 1 < lines.length && lines[at + 1].includes('-') && DELIM.test(lines[at + 1]) && cells(lines[at]).length === cells(lines[at + 1]).length;
    const starts = (at) => FENCE.test(lines[at]) || HEAD.test(lines[at]) || RULE.test(lines[at]) || (depth < MAX_DEPTH && (QUOTE.test(lines[at]) || ITEM.test(lines[at]))) || isTable(at);
    while (i < lines.length) {
      const line = lines[i]; let m;
      if (blank(line)) { i++; continue; }
      if ((m = FENCE.exec(line))) {
        const body = []; const end = m[1]; i++;
        while (i < lines.length && !(lines[i].trim().startsWith(end) && !lines[i].trim().slice(end.length).replaceAll(end[0], '').trim())) body.push(lines[i++]);
        i++; out.push(code(body, m[2])); continue;
      }
      if ((m = HEAD.exec(line))) { out.push(el(m[1].length < 3 ? 'h3' : m[1].length === 3 ? 'h4' : 'h5', null, ...inline(m[2].replace(/[ \t]#+[ \t]*$/, '').trim()))); i++; continue; }
      if (RULE.test(line)) { out.push(el('hr')); i++; continue; }
      if (depth < MAX_DEPTH && QUOTE.test(line)) {
        const body = []; while (i < lines.length && QUOTE.test(lines[i])) body.push(lines[i++].replace(QUOTE, ''));
        out.push(el('blockquote', null, ...blocks(body, depth + 1))); continue;
      }
      if (depth < MAX_DEPTH && (m = ITEM.exec(line))) {
        const base = m[1].length; const numbered = /\d/.test(m[2]); const list = el(numbered ? 'ol' : 'ul');
        if (numbered && parseInt(m[2], 10) !== 1) list.setAttribute('start', String(parseInt(m[2], 10)));
        while (i < lines.length && (m = ITEM.exec(lines[i])) && m[1].length <= base + 1 && m[1].length >= base - 1 && /\d/.test(m[2]) === numbered && !RULE.test(lines[i])) {
          const body = [m[3]]; const inner = m[1].length + 2; i++;
          while (i < lines.length) {
            if (blank(lines[i])) { let k = i; while (k < lines.length && blank(lines[k])) k++; if (k < lines.length && lines[k].search(/\S/) >= inner) { body.push(''); i = k; continue; } break; }
            const lead = lines[i].search(/\S/); if (lead < inner && starts(i)) break;
            body.push(lines[i++].slice(Math.min(lead, inner)));
          }
          const task = /^\[([ xX])\] +/.exec(body[0]); if (task) body[0] = body[0].slice(task[0].length);
          const kids = blocks(body, depth + 1); const item = el('li', null, ...kids);
          if (task) { const box = el('span', 'chttask', say(task[1] === ' ' ? 'To do' : 'Done')); box.dataset.done = task[1] === ' ' ? '0' : '1'; item.prepend(box); }
          list.append(item);
          if (i < lines.length && blank(lines[i])) { let k = i; while (k < lines.length && blank(lines[k])) k++; const n = k < lines.length && ITEM.exec(lines[k]); if (n && Math.abs(n[1].length - base) <= 1 && /\d/.test(n[2]) === numbered) i = k; }
        }
        out.push(list); continue;
      }
      if (isTable(i)) { const body = [lines[i++], lines[i++]]; while (i < lines.length && !blank(lines[i]) && lines[i].includes('|')) body.push(lines[i++]); out.push(table(body)); continue; }
      const text = [line.trim()]; i++;
      while (i < lines.length && !blank(lines[i]) && !starts(i)) text.push(lines[i++].trim());
      out.push(el('p', null, ...inline(text.join('\n'))));
    }
    return out;
  }
  return blocks(String(source ?? '').replace(/\r\n?/g, '\n').replaceAll('\t', '  ').split('\n'), 0);
}
