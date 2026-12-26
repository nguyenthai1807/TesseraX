import '../src/tx-chat.js';
import { createMockAdapter } from '../src/mock-adapter.js';
import { createHttpAdapter } from '../src/sse-client.js';
import { parseOrder, sameOrder, perSet, box, shift, checkMarker, checkResult, toResultJson } from './don-hang.js';

const $ = s => document.querySelector(s), chat = $('tx-chat'), so = n => n.toLocaleString('vi-VN');
// Đơn mẫu và kết quả TesseraX đã chạy trước cho đúng đơn này.
const [MAU, KQ] = await Promise.all(['mau/9968.json', 'mau/9968_ketqua.json'].map(async u => (await fetch(u)).json())), W = MAU.W;
const real = new URLSearchParams(location.search).get('api');
const mock = createMockAdapter();
chat.adapter = real ? createHttpAdapter({ url: '/api/chat' }) : mock;
$('#scenario').onchange = e => { mock.scenario = e.target.value || null; };

let mode = 'FREE_180', cadErr = [], fileErr = [], order = MAU, ten = '9968.json';
const share = () => { chat.context = { mode, errorCodes: chat.screen === 'nhap-don' ? fileErr : chat.screen === 'so-do' && order === MAU ? cadErr : [] }; };
const tin = (id, text, kind = '') => { const p = $(id); p.hidden = !text; p.textContent = text; p.className = `msg ${kind}`; };
function go(id) {
  document.querySelectorAll('main>section').forEach(s => { s.hidden = s.id !== id; });
  document.querySelectorAll('nav button').forEach(b => b.dataset.go === id ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  chat.screen = id; chat.toggleAttribute('compact', id === 'so-do'); share(); scrollTo(0, 0);
}
document.querySelectorAll('nav button').forEach(b => { b.onclick = () => go(b.dataset.go); });
document.querySelectorAll('[name=mode]').forEach(r => { r.onchange = () => { mode = r.value; share(); }; });

chat.navigate = go;
const at = (screen, sel) => ({ screen, el: () => $(sel) });
chat.guideTargets = {
  'tai-file': at('nhap-don', '#g-file'), 'so-lop': at('nhap-don', '#g-lop'), 'so-bo': at('nhap-don', '#g-bo'), 'ban-cat': at('nhap-don', '#g-ban'), 'che-do': at('nhap-don', '#g-chedo'), 'tinh': at('nhap-don', '#g-tinh'),
  'phuong-an': at('ke-hoach', '#g-pa'), 'bang-so-do': at('ke-hoach', '#g-sodo'), 'dinh-muc': at('ke-hoach', '#g-dm'), 'xuat': at('ke-hoach', '#g-xuat'),
  'khung-so-do': at('so-do', '#cad'), 'khoa': at('so-do', '#g-khoa'), 'giac-lai': at('so-do', '#g-giaclai'), 'kiem-tra': at('so-do', '#g-kt'),
};

// ---------- file đơn hàng ----------
function show() {
  const rows = Object.entries(order.order).map(([size, n]) => { const tr = document.createElement('tr'); for (const t of [size, so(n), so(perSet(order, size))]) { const td = document.createElement('td'); td.textContent = t; tr.append(td); } return tr; });
  $('#bang-don').replaceChildren(...rows); $('#kho-vai').textContent = `${so(order.W)} mm`; $('#ten-file').textContent = ten;
  document.querySelectorAll('.ten').forEach(x => { x.textContent = ten; });
  for (const id of ['#ke-hoach', '#so-do']) $(id).classList.toggle('trong', order !== MAU);
  tin('#tin-tinh', ''); tin('#tin-xuat', ''); share();
}
let luotDoc = 0;
async function load(file) {
  if (!file) return; go('nhap-don'); const luot = ++luotDoc;
  try {
    const text = await file.text(); if (luot !== luotDoc) return; // đã có file khác thả vào sau
    const o = parseOrder(text); fileErr = [];
    // So nội dung chứ không so tên file, để không gán nhầm kết quả của đơn 9968.
    order = sameOrder(o, MAU) ? MAU : o; ten = file.name; show();
    tin('#tin-file', order === MAU ? 'Đã đọc file. Đơn này có sẵn kết quả để xem và xuất.' : 'Đã đọc file, dữ liệu hợp lệ. Trang chạy thử chưa nối với bộ giác nên chưa tính được kế hoạch cho đơn này.', order === MAU ? 'good' : '');
  } catch (e) { fileErr = ['BAD_FILE']; share(); tin('#tin-file', `Không đọc được ${file.name}. ${e.message} Trang vẫn giữ đơn ${ten}.`, 'bad'); }
}
const drop = $('#g-file'), pickFile = $('#chon-file');
drop.onclick = () => pickFile.click();
pickFile.onchange = () => { load(pickFile.files[0]); pickFile.value = ''; };
// Nhận file thả ở bất cứ đâu, để trình duyệt không mở file và rời trang.
addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) drop.classList.remove('over'); });
addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); load(e.dataTransfer.files[0]); });
document.querySelectorAll('.ve-mau').forEach(b => { b.onclick = () => { order = MAU; ten = '9968.json'; fileErr = []; tin('#tin-file', ''); show(); }; });
$('#g-tinh').onclick = () => {
  const gioiHan = ['#g-lop', '#g-bo', '#g-ban'].some(s => $(`${s} input`).value.trim());
  if (order !== MAU) return tin('#tin-tinh', `Chưa tính được. Trang chạy thử chưa nối với bộ giác, nên chưa có kết quả cho ${ten}.`);
  if (mode !== 'FREE_180' || gioiHan) return tin('#tin-tinh', 'Chưa tính lại được theo lựa chọn này. Kết quả có sẵn của đơn 9968 dùng chế độ Tự do và để trống các giới hạn.');
  go('ke-hoach');
};

// ---------- sơ đồ ----------
// Khung tối giản để thử kéo, khóa và báo lỗi. Tọa độ giữ theo đề (gốc dưới bên trái), chỉ lật trục y khi vẽ.
const svg = $('#cad'), NS = 'http://www.w3.org/2000/svg', el = (t, a) => { const n = document.createElementNS(NS, t); for (const k in a) n.setAttribute(k, a[k]); return n; };
const first = KQ.placements.filter(p => p.marker_id === 1), length = Math.max(...first.map(p => box(p.vertices)[2]));
svg.setAttribute('viewBox', `-60 -60 ${length + 120} ${W + 120}`);
svg.append(el('rect', { class: 'cloth', x: 0, y: 0, width: length, height: W }));
let sel = null;
const items = first.map(p => { const n = el('path', { d: `M${p.vertices.map(([x, y]) => [x, W - y]).join('L')}z`, class: `s${p.set_id}` }); svg.append(n); return { p, n, x: 0, y: 0, lock: false }; });
const place = i => i.n.setAttribute('transform', `translate(${i.x} ${-i.y})`);
const now = i => shift(i.p.vertices, i.x, i.y);
function check() {
  const { out, pairs } = checkMarker(items.map(now), W, length), hit = new Set([...out, ...pairs.flat()]);
  items.forEach((i, k) => i.n.classList.toggle('err', hit.has(k)));
  cadErr = [...(out.length ? ['OUT_OF_FABRIC'] : []), ...(pairs.length ? ['OVERLAP'] : [])];
  const k = $('#g-kt'), name = i => items[i].p.piece_id; k.className = hit.size ? 'bad' : '';
  k.textContent = out.length ? `${out.map(name).join(', ')} đang nằm ngoài vải` : pairs.length ? `${pairs.length} cặp chi tiết chồng nhau, ví dụ ${name(pairs[0][0])} và ${name(pairs[0][1])}` : 'Đủ 2 bộ, 40 chi tiết, không chồng nhau'; share();
}
const pick = i => { sel?.n.classList.remove('sel'); sel = i; i?.n.classList.add('sel'); const b = $('#g-khoa'); b.disabled = !i; b.textContent = i?.lock ? 'Mở khóa' : 'Khóa vị trí'; };
let drag = null; const pt = e => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
svg.onpointerdown = e => { const i = items.find(i => i.n === e.target); pick(i || null); if (!i || i.lock) return; const p = pt(e); drag = { i, dx: p.x - i.x, dy: p.y + i.y }; svg.setPointerCapture(e.pointerId); };
svg.onpointermove = e => { if (!drag) return; const p = pt(e); drag.i.x = p.x - drag.dx; drag.i.y = drag.dy - p.y; place(drag.i); };
svg.onpointerup = svg.onpointercancel = () => { if (drag) { drag = null; tin('#tin-xuat', ''); check(); } };
$('#g-khoa').onclick = () => { sel.lock = !sel.lock; sel.n.classList.toggle('lock', sel.lock); pick(sel); };
$('#g-giaclai').onclick = () => {
  items.forEach(i => { if (!i.lock) { i.x = i.y = 0; place(i); } }); check();
  $('#tin-cad').textContent = 'Trang chạy thử chưa nối với bộ giác. Nút này mới chỉ đưa các chi tiết chưa khóa về vị trí ban đầu, chưa xếp lại quanh chi tiết đã khóa.';
};

// ---------- xuất kết quả ----------
$('#g-xuat').onclick = () => {
  if (cadErr.length) return tin('#tin-xuat', 'Chưa xuất file vì Sơ đồ 1 đang có chi tiết chồng nhau hoặc nằm ngoài vải. Quý khách vui lòng mở Sơ đồ để điều chỉnh rồi tải lại.', 'bad');
  let k = 0; const r = { markers: KQ.markers, placements: KQ.placements.map(p => p.marker_id === 1 ? { ...p, vertices: now(items[k++]) } : p) }, err = checkResult(MAU, r);
  if (err.length) return tin('#tin-xuat', `Chưa xuất file. ${err[0]}.`, 'bad');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([toResultJson(r)], { type: 'application/json' })); a.download = '9968_ketqua.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  tin('#tin-xuat', `Đã tải 9968_ketqua.json, gồm ${r.markers.length} sơ đồ và ${r.placements.length} chi tiết.`, 'good');
};
show(); check();

// Mở sẵn màn hình hoặc câu hỏi khi trình bày: /demo/?man=ke-hoach&hoi=Tôi nên bắt đầu từ đâu?
const man = new URLSearchParams(location.search).get('man'); if (['nhap-don', 'ke-hoach', 'so-do'].includes(man)) go(man);
const q = new URLSearchParams(location.search).get('hoi'); if (q) chat.ask(q);
