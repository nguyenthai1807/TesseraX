// Dựng markdown rút gọn thành node DOM. Mọi chữ đi qua textContent, không bao giờ qua innerHTML,
// nên thẻ HTML trong câu trả lời chỉ hiện ra như chữ thường.

const INLINE = /(\*\*([^*\n]+)\*\*)|(`([^`\n]+)`)|(\[([^\]\n]+)\]\(([^)\s]+)\))/g;

/** Chỉ nhận liên kết https tới host cho phép, hoặc đường dẫn cùng trang (#..., /...). */
export function safeHref(raw, allowedHosts = []) {
  const s = String(raw).trim();
  if (/^#[\w-]*$/.test(s)) return s;
  if (/^\/(?![\/\\])[^\s\\]*$/.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' && !u.username && !u.password && allowedHosts.includes(u.hostname)) return u.href;
  } catch { /* không phải URL hợp lệ */ }
  return null;
}

function inline(parent, text, opts) {
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) parent.append(text.slice(last, m.index));
    if (m[1]) { const b = document.createElement('strong'); b.textContent = m[2]; parent.append(b); }
    else if (m[3]) { const c = document.createElement('code'); c.textContent = m[4]; parent.append(c); }
    else {
      const href = safeHref(m[7], opts.allowedHosts);
      if (href) {
        const a = document.createElement('a');
        a.href = href; a.textContent = m[6];
        if (href.startsWith('https:')) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
        parent.append(a);
      } else parent.append(m[6]);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) parent.append(text.slice(last));
}

/** Khi chữ còn đang chạy, giấu dấu ** hoặc ` chưa có cặp để không nháy trên màn hình. */
function trimDangling(line) {
  let s = line;
  if ((s.match(/\*\*/g) || []).length % 2) s = s.replace(/\*\*(?=[^*]*$)/, '');
  if ((s.match(/`/g) || []).length % 2) s = s.replace(/`(?=[^`]*$)/, '');
  return s.replace(/\*$/, '');
}

export function renderMarkdown(source, { allowedHosts = [], streaming = false } = {}) {
  const frag = document.createDocumentFragment();
  const opts = { allowedHosts };
  const lines = String(source).replace(/\r\n?/g, '\n').split('\n');
  const fenced = lines.filter(l => l.startsWith('```')).length % 2;
  if (streaming && /^`{1,2}$/.test(lines[lines.length - 1])) lines.pop();
  else if (streaming && !fenced) lines[lines.length - 1] = trimDangling(lines[lines.length - 1]);
  let list = null, para = null, pre = null;
  for (const line of lines) {
    if (/^```/.test(line)) { list = para = null; if (pre) pre = null; else { const p = document.createElement('pre'); p.tabIndex = 0; pre = document.createElement('code'); p.append(pre); frag.append(p); } continue; }
    if (pre) { pre.append((pre.childNodes.length ? '\n' : '') + line); continue; }
    const item = line.match(/^\s*(?:([-*])|(\d{1,2})[.)])\s+(.*)$/);
    const head = line.match(/^#{1,4}\s+(.*)$/);
    if (item) {
      para = null;
      const tag = item[2] ? 'ol' : 'ul';
      if (!list || list.localName !== tag) { list = document.createElement(tag); frag.append(list); }
      const li = document.createElement('li'); inline(li, item[3], opts); list.append(li);
    } else if (!line.trim()) { list = null; para = null; }
    else if (head) {
      list = null; para = null;
      const h = document.createElement('p'); h.className = 'md-head'; inline(h, head[1], opts); frag.append(h);
    } else {
      list = null;
      if (para) para.append(document.createElement('br'));
      else { para = document.createElement('p'); frag.append(para); }
      inline(para, line, opts);
    }
  }
  return frag;
}
