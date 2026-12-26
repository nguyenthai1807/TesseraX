// Đọc file đơn hàng, kiểm tra sơ đồ và ghép file kết quả theo định dạng của đề. Chỉ chạy trong trình duyệt, không gửi file đi đâu.
export const TOL = 0.01;
const MAX_BYTES = 20e6, int = n => Number.isInteger(n) && n > 0;
const bad = m => { throw new Error(m); };

/** Trả về đơn hàng đã kiểm tra, hoặc ném lỗi có câu giải thích cho người dùng. */
export function parseOrder(text) {
  if (text.length > MAX_BYTES) bad('File lớn hơn 20 MB.');
  let d; try { d = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { bad('File không phải JSON hợp lệ.'); }
  if (!d || typeof d !== 'object' || Array.isArray(d)) bad('File không đúng định dạng đơn hàng.');
  if (Array.isArray(d.markers) && Array.isArray(d.placements)) bad('Đây là file kết quả. Quý khách vui lòng chọn file đơn hàng có W, order và pieces.');
  if (!(Number.isFinite(d.W) && d.W > 0)) bad('Thiếu khổ vải W hoặc W không phải số dương.');
  if (!d.order || typeof d.order !== 'object' || Array.isArray(d.order)) bad('Thiếu phần order (số sản phẩm từng cỡ).');
  const sizes = Object.keys(d.order); if (!sizes.length) bad('Phần order chưa có cỡ nào.');
  for (const s of sizes) if (!(Number.isInteger(d.order[s]) && d.order[s] >= 0)) bad(`Số sản phẩm cỡ ${s} phải là số nguyên không âm.`);
  if (!Array.isArray(d.pieces) || !d.pieces.length) bad('Thiếu phần pieces (các chi tiết rập).');
  d.pieces.forEach((p, i) => {
    const ten = `Chi tiết ${p?.id ?? `thứ ${i + 1}`} cỡ ${p?.size ?? '?'}`;
    if (!p || typeof p.id !== 'string' || typeof p.size !== 'string') bad(`Chi tiết thứ ${i + 1} thiếu id hoặc size.`);
    if (!int(p.quantity)) bad(`${ten}: quantity phải là số nguyên dương.`);
    if (!Array.isArray(p.vertices) || p.vertices.length < 3 || !p.vertices.every(v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite))) bad(`${ten}: tọa độ các đỉnh không hợp lệ.`);
    const b = box(p.vertices); if (b[3] - b[1] > d.W + TOL) bad(`${ten} rộng hơn khổ vải.`);
  });
  for (const s of sizes) if (d.order[s] > 0 && !d.pieces.some(p => p.size === s)) bad(`Cỡ ${s} có trong đơn nhưng không có chi tiết nào.`);
  return { W: d.W, order: d.order, pieces: d.pieces.map(({ id, size, quantity, vertices }) => ({ id, size, quantity, vertices })) };
}
const key = o => JSON.stringify([o.W, Object.entries(o.order).sort(), o.pieces.map(p => [p.id, p.size, p.quantity, p.vertices])]);
export const sameOrder = (a, b) => key(a) === key(b);
/** Số chi tiết trong một bộ của một cỡ. */
export const perSet = (o, size) => o.pieces.reduce((n, p) => n + (p.size === size ? p.quantity : 0), 0);

export const box = v => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of v) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a, b, c, d]; };
/** Dời chi tiết, làm tròn độ dời tới 0,001 mm để hình không bị méo. */
export const shift = (v, dx, dy) => { const r = n => Math.round(n * 1000) / 1000, X = r(dx), Y = r(dy); return X || Y ? v.map(([x, y]) => [r(x + X), r(y + Y)]) : v; };

/** Điểm nằm trong đa giác và cách viền hơn t. */
function deep([x, y], v, t) {
  let inside = false;
  for (let i = 0, j = v.length - 1; i < v.length; j = i++) {
    const [ax, ay] = v[j], [bx, by] = v[i], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, k = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
    if (Math.hypot(ax + k * dx - x, ay + k * dy - y) <= t) return false;
    if ((ay > y) !== (by > y) && x < ax + (y - ay) / dy * dx) inside = !inside;
  }
  return inside;
}
/** Cạnh của a, cắt nhỏ tại các chỗ gặp b, có đoạn nào nằm sâu trong b không. */
function cuts(a, b, t) {
  const B = box(b);
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    const [px, py] = a[j], [qx, qy] = a[i], rx = qx - px, ry = qy - py;
    if (Math.max(px, qx) < B[0] || Math.min(px, qx) > B[2] || Math.max(py, qy) < B[1] || Math.min(py, qy) > B[3]) continue;
    const at = [0, 1];
    for (let m = 0, n = b.length - 1; m < b.length; n = m++) {
      const [cx, cy] = b[n], sx = b[m][0] - cx, sy = b[m][1] - cy, det = rx * sy - ry * sx; if (!det) continue;
      const u = ((cx - px) * sy - (cy - py) * sx) / det, w = ((cx - px) * ry - (cy - py) * rx) / det;
      if (u > 0 && u < 1 && w >= 0 && w <= 1) at.push(u);
    }
    at.sort((x, y) => x - y);
    for (let k = 0; k < at.length; k++) for (const u of k ? [at[k], (at[k] + at[k - 1]) / 2] : [at[k]]) if (deep([px + u * rx, py + u * ry], b, t)) return true;
  }
  return false;
}
/** Một điểm chắc chắn nằm trong đa giác, để bắt trường hợp hai hình trùng khít. */
function middle(v) {
  const b = box(v), y = b[1] + (b[3] - b[1]) * 0.4973, xs = [];
  for (let i = 0, j = v.length - 1; i < v.length; j = i++) if ((v[j][1] > y) !== (v[i][1] > y)) xs.push(v[j][0] + (y - v[j][1]) / (v[i][1] - v[j][1]) * (v[i][0] - v[j][0]));
  xs.sort((p, q) => p - q); let best = [0, 0]; for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > best[1]) best = [(xs[i] + xs[i + 1]) / 2, xs[i + 1] - xs[i]];
  return [best[0], y];
}
export function overlap(a, b, t = TOL) {
  const A = box(a), B = box(b);
  if (A[2] - t <= B[0] || B[2] - t <= A[0] || A[3] - t <= B[1] || B[3] - t <= A[1]) return false;
  return cuts(a, b, t) || cuts(b, a, t) || deep(middle(a), b, t) || deep(middle(b), a, t);
}
/** pieces: mảng các đa giác. Trả về chỉ số chi tiết ra ngoài vải và các cặp chồng nhau. */
export function checkMarker(pieces, W, length) {
  const out = [], pairs = [];
  pieces.forEach((v, i) => { const b = box(v); if (b[0] < -TOL || b[1] < -TOL || b[2] > length + TOL || b[3] > W + TOL) out.push(i); });
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) if (overlap(pieces[i], pieces[j])) pairs.push([i, j]);
  return { out, pairs };
}
/** Đối chiếu kết quả với đơn: đúng số sản phẩm từng cỡ, mỗi bộ đủ chi tiết. Trả về danh sách lỗi. */
export function checkResult(order, result) {
  const err = [], made = {}, layers = new Map(result.markers.map(m => [m.marker_id, m.spreads.reduce((a, b) => a + b, 0)])), sets = new Map();
  for (const p of result.placements) { const k = `${p.marker_id}/${p.set_id}`; if (!sets.has(k)) sets.set(k, { m: p.marker_id, size: p.size, n: {} }); const s = sets.get(k); if (s.size !== p.size) err.push(`Bộ ${k} lẫn cỡ`); s.n[p.piece_id] = (s.n[p.piece_id] || 0) + 1; }
  for (const [k, s] of sets) {
    made[s.size] = (made[s.size] || 0) + (layers.get(s.m) || 0);
    const need = {}; order.pieces.filter(p => p.size === s.size).forEach(p => { need[p.id] = (need[p.id] || 0) + p.quantity; });
    for (const id of new Set([...Object.keys(need), ...Object.keys(s.n)])) if (need[id] !== s.n[id]) err.push(`Bộ ${k} sai số lượng ${id}`);
  }
  for (const s of new Set([...Object.keys(order.order), ...Object.keys(made)])) if ((made[s] || 0) !== (order.order[s] || 0)) err.push(`Cỡ ${s}: cắt ${made[s] || 0}, đơn cần ${order.order[s] || 0}`);
  return err;
}
/** File kết quả đúng định dạng đề: chỉ có markers và placements. */
export const toResultJson = r => JSON.stringify({
  markers: r.markers.map(({ marker_id, spreads }) => ({ marker_id, spreads })),
  placements: r.placements.map(({ marker_id, set_id, size, piece_id, vertices }) => ({ marker_id, set_id, size, piece_id, vertices })),
});
