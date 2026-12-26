// Hình minh họa có sẵn. Backend chỉ gửi tên hình, không gửi được SVG hay HTML.
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs, ...kids) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); n.append(...kids); return n; };
const text = (x, y, s, cls = '') => { const t = el('text', { x, y, class: cls, 'text-anchor': 'middle' }); t.textContent = s; return t; };

// Một thân áo nhỏ, có khoét cổ ở phía trên nên nhìn là biết đang xuôi hay ngược.
const BODY = 'M-13-17h7q6 9 12 0h7l5 12-6 4v18h-24v-18l-6-4z';
const piece = (x, y, down, set) => el('path', { d: BODY, class: `f-set${set}`, transform: `translate(${x} ${y})${down ? ' rotate(180)' : ''}` });

function huong() {
  const svg = el('svg', { viewBox: '0 0 330 128' });
  [['Tất cả 1 chiều', [0, 0, 0, 0]], ['Mỗi bộ 1 chiều', [0, 0, 1, 1]], ['Tự do', [0, 1, 1, 0]]].forEach(([name, r], i) => {
    const x = i * 112;
    svg.append(el('rect', { x: x + 1, y: 1, width: 104, height: 98, rx: 4, class: 'f-cloth' }));
    r.forEach((d, k) => svg.append(piece(x + (k < 2 ? 29 : 77), k % 2 ? 74 : 26, d, k < 2 ? 1 : 2)));
    svg.append(text(x + 53, 118, name, 'f-label'));
  });
  return [svg, 'Mỗi màu là một bộ. Chi tiết quay ngược là đã xoay 180°.'];
}
function lop() {
  const svg = el('svg', { viewBox: '0 0 330 112' });
  [[10, 16, 'Bàn 1: 80 lớp'], [180, 4, 'Bàn 2: 20 lớp']].forEach(([x, n, name]) => {
    for (let i = 0; i < n; i++) svg.append(el('rect', { x, y: 78 - i * 4.2, width: 140, height: 3, class: i === n - 1 ? 'f-set2' : 'f-set1' }));
    svg.append(el('path', { d: `M${x - 6} 84h152`, class: 'f-line' }), text(x + 70, 104, name, 'f-label'));
  });
  return [svg, 'Cùng một sơ đồ cần 100 lớp, máy cắt tối đa 80 lớp.'];
}
function hieusuat() {
  const svg = el('svg', { viewBox: '0 0 330 104' });
  svg.append(el('rect', { x: 1, y: 1, width: 328, height: 72, rx: 4, class: 'f-cloth' }),
    el('path', { d: 'M8 8h92l-10 58H8z', class: 'f-set1' }), el('path', { d: 'M108 8h84v26l-14 32h-80z', class: 'f-set1' }),
    el('path', { d: 'M202 8h70v58h-86l16-34z', class: 'f-set1' }), el('path', { d: 'M282 26h40v40h-40z', class: 'f-set1' }),
    text(165, 94, 'Màu đậm: chi tiết. Phần nền còn lại: vải thừa.', 'f-label'));
  return [svg, null];
}
const ALT = { huong: 'Ba khung so sánh hướng của chi tiết trong ba chế độ', lop: 'Hai bàn trải cùng một sơ đồ, một bàn 80 lớp và một bàn 20 lớp', hieusuat: 'Các chi tiết xếp trên tấm vải, phần nền còn lại là vải thừa' };
const MAKE = { huong, lop, hieusuat };

export function figure(name) {
  if (!Object.hasOwn(MAKE, name)) return null;
  const [svg, cap] = MAKE[name]();
  svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', ALT[name]);
  const f = document.createElement('figure'); f.append(svg);
  if (cap) { const c = document.createElement('figcaption'); c.textContent = cap; f.append(c); }
  return f;
}
