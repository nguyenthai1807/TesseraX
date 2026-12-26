// Đọc file đơn hàng đang làm dở ngay trên trình duyệt và chỉ ra bước tiếp theo. Không gửi nội dung đi đâu.
import { ASK, STEPS } from './huong-dan-json.js';

const clean = s => String(s).replace(/[*`[\]()\r\n]/g, '').slice(0, 30) || '?';
const nice = n => Number(n).toLocaleString('vi-VN');

/** Bộ đọc JSON giữ lại phần đã đọc được và nói lỗi đầu tiên bằng lời. */
export function readPartial(src) {
  const s = src.replace(/^\uFEFF/, ''); let i = 0, root, end = 0;
  const stop = (msg, at = i, eof = false) => { const e = new Error(msg); e.line = s.slice(0, at).split('\n').length; e.eof = eof; throw e; };
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; if (s[i] === '/' && /[/*]/.test(s[i + 1] || '')) stop('định dạng JSON không hỗ trợ ghi chú, vui lòng xóa phần ghi chú này'); };
  const eof = () => { if (i >= s.length) stop('nội dung kết thúc tại đây và chưa đóng đủ ngoặc', end, true); };
  const quote = () => { if (/[“”‘’']/.test(s[i])) stop('vui lòng dùng ngoặc kép thẳng " thay cho dấu ngoặc hiện tại'); };
  const str = () => { const a = i++; while (i < s.length && s[i] !== '"') { if (s[i] === '\n') stop('chuỗi chữ thiếu ngoặc kép đóng', a); i += s[i] === '\\' ? 2 : 1; } if (i >= s.length) stop('chuỗi chữ thiếu ngoặc kép đóng', a, true); i++; end = i; try { return JSON.parse(s.slice(a, i)); } catch { stop('chuỗi chữ có ký tự không hợp lệ', a); } };
  function list(close, item) {
    i++; end = i;
    for (let first = true; ; first = false) {
      ws(); eof(); if (s[i] === close && first) break;
      if (s[i] === close) stop(`thừa dấu phẩy trước dấu ${close}`, end - 1);
      item(); ws(); eof();
      if (s[i] === ',') { i++; end = i; continue; }
      if (s[i] === close) break;
      if (/[}\]]/.test(s[i])) stop(`cần đóng bằng ${close} nhưng đang là ${s[i]}`);
      stop('thiếu dấu phẩy sau mục này', end - 1);
    }
    i++; end = i;
  }
  function value(set, depth) {
    ws(); eof(); quote(); if (depth > 40) stop('ngoặc lồng quá sâu');
    const c = s[i];
    if (c === '{') { const o = Object.create(null); set(o); list('}', () => { quote(); if (s[i] !== '"') stop('tên mục phải nằm trong ngoặc kép'); const k = str(); ws(); eof(); if (s[i] !== ':') stop(`thiếu dấu hai chấm sau "${clean(k)}"`); i++; end = i; value(v => { o[k] = v; }, depth + 1); }); }
    else if (c === '[') { const a = []; set(a); list(']', () => value(v => a.push(v), depth + 1)); }
    else if (c === '"') set(str());
    else {
      const m = /^[^\s,\]}:"{[]+/.exec(s.slice(i, i + 60)); if (!m) stop('chưa có giá trị ở đây');
      let v; try { v = JSON.parse(m[0]); } catch { stop(/^[-+.\d]/.test(m[0]) ? `số ${clean(m[0])} viết chưa đúng` : `chữ ${clean(m[0])} phải nằm trong ngoặc kép`); }
      i += m[0].length; end = i; set(v);
    }
  }
  try { value(v => { root = v; }, 0); ws(); if (i < s.length) stop('có phần thừa sau dấu đóng cuối cùng'); return { value: root, error: null }; }
  catch (e) { if (!e.line) throw e; return { value: root, error: { line: e.line, message: e.message, eof: e.eof } }; }
}

/** Trả về { done, step, text, suggestions }. text là markdown để hiện trong khung chat. */
export function analyseDraft(src, name = 'file') {
  const ten = `**${clean(name)}**`, say = (done, step, text, suggestions) => ({ done, step, text, suggestions });
  if (!src.trim()) return say(false, 1, `${ten} chưa có nội dung. Quý khách vui lòng bắt đầu từ khung mẫu ở bước 1.`, [STEPS[0], ASK.mau, ASK.loi]);
  const { value: d, error } = readPartial(src), obj = x => x && typeof x === 'object' && !Array.isArray(x);
  if (obj(d) && (d.markers || d.placements)) return say(false, 6, `${ten} là file **kết quả** (có \`markers\`, \`placements\`), không phải file đơn hàng. File đơn hàng cần có \`W\`, \`order\` và \`pieces\`.`, [ASK.mau, STEPS[0], STEPS[5]]);
  const have = [], miss = [], hint = []; const need = (step, t) => miss.push({ step, t });
  if (d !== undefined && !obj(d)) need(1, 'Toàn bộ nội dung phải nằm trong một cặp ngoặc nhọn `{ }`.');
  const o = obj(d) ? d : {}, W = o.W, order = obj(o.order) ? o.order : null, sizes = order ? Object.keys(order) : [], pcs = Array.isArray(o.pieces) ? o.pieces : [];
  if (typeof W === 'number' && W > 0) { have.push(`khổ vải ${nice(W)} mm`); if (W < 300) hint.push(`Khổ vải đang là ${nice(W)} mm. Nếu giá trị này tính theo cm, Quý khách vui lòng đổi sang mm.`); }
  else need(2, W === undefined ? 'Chưa có khổ vải `W`.' : typeof W === 'string' ? 'Khổ vải `W` phải là số, vui lòng bỏ ngoặc kép.' : 'Khổ vải `W` phải là số dương.');
  if (!sizes.length) need(2, 'Chưa có số lượng từng cỡ trong `order`.');
  else {
    const wrong = sizes.filter(k => !(Number.isInteger(order[k]) && order[k] >= 0));
    if (wrong.length) need(2, `Số lượng cỡ ${wrong.map(clean).join(', ')} trong \`order\` phải là số nguyên, không có ngoặc kép.`);
    else if (sizes.every(k => order[k] === 0)) need(2, 'Số lượng trong `order` đều bằng 0.');
    else have.push(`số lượng của ${sizes.length} cỡ (${sizes.map(clean).slice(0, 8).join(', ')})`);
  }
  const good = [];
  if (!pcs.length) need(3, 'Chưa có chi tiết nào trong `pieces`.');
  pcs.forEach((p, i) => {
    if (!obj(p)) return need(3, `Mục thứ ${i + 1} trong \`pieces\` phải nằm trong ngoặc nhọn \`{ }\`.`);
    const who = `Chi tiết thứ ${i + 1}${typeof p.id === 'string' ? ` (${clean(p.id)}${typeof p.size === 'string' ? `, cỡ ${clean(p.size)}` : ''})` : ''}`;
    const f = [typeof p.id !== 'string' && '`id`', typeof p.size !== 'string' && '`size`', !(Number.isInteger(p.quantity) && p.quantity > 0) && '`quantity`'].filter(Boolean);
    if (f.length) need(3, `${who} thiếu hoặc sai ${f.join(', ')}.`);
    const v = p.vertices, k = Array.isArray(v) ? v.findIndex(q => !(Array.isArray(q) && q.length === 2 && q.every(Number.isFinite))) : -1;
    if (!Array.isArray(v) || !v.length) need(4, `${who} chưa có tọa độ \`vertices\`.`);
    else if (k >= 0) need(4, Array.isArray(v[k]) && v[k].length > 2 ? `${who}: đỉnh thứ ${k + 1} có ${v[k].length} số. Số lẻ phải dùng dấu chấm, ví dụ 12.5.` : `${who}: đỉnh thứ ${k + 1} phải là một cặp hai số.`);
    else if (v.length < 3) need(4, `${who} mới có ${v.length} đỉnh, cần ít nhất 3.`);
    else {
      let lo = Infinity, hi = -Infinity; for (const q of v) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); }
      if (W > 0 && hi - lo > W + 0.01) need(4, `${who} rộng ${nice(Math.round(hi - lo))} mm, lớn hơn khổ vải.`); else if (!f.length) good.push(p);
    }
    if (typeof p.size === 'string' && sizes.length && !Object.hasOwn(order, p.size)) hint.push(`${who} có cỡ không nằm trong \`order\` nên sẽ không được cắt.`);
  });
  if (good.length) {
    have.push(`${good.length} chi tiết đủ thông tin`);
    const ids = new Set(good.map(p => p.id)), of = k => new Set(good.filter(p => p.size === k).map(p => p.id));
    for (const k of sizes) if (order[k] > 0) { const g = of(k); if (!g.size) need(5, `Cỡ ${clean(k)} có trong đơn nhưng chưa có chi tiết nào đủ thông tin.`); else { const m = [...ids].filter(x => !g.has(x)); if (m.length) hint.push(`Cỡ ${clean(k)} chưa có chi tiết ${m.slice(0, 4).map(clean).join(', ')}${m.length > 4 ? ` và ${m.length - 4} chi tiết khác` : ''} mà cỡ khác có.`); } }
  }
  const out = [`Trợ lý đã kiểm tra ${ten}.`]; if (have.length) out.push(`**Đã hoàn thành:** ${have.join(', ')}.`);
  if (error) out.push(error.eof ? `**Chưa hoàn chỉnh từ dòng ${error.line}:** ${error.message}.` : `**Cần sửa tại dòng ${error.line}:** ${error.message}.${miss.length ? ' Nội dung sau dòng này sẽ được kiểm tra khi lỗi đã được sửa.' : ''}`);
  miss.sort((a, b) => a.step - b.step); const step = miss.length ? miss[0].step : error ? (error.eof ? 5 : 6) : 6;
  // Lỗi cú pháp làm phần sau chưa đọc được, nên chưa kết luận là thiếu.
  const list = error && !error.eof ? [] : miss;
  if (list.length) out.push(`**Cần bổ sung:**\n${list.slice(0, 4).map(m => `- ${m.t}`).join('\n')}${list.length > 4 ? `\n- Và ${list.length - 4} mục khác.` : ''}`);
  if (hint.length) out.push(`**Cần xem lại:**\n${hint.slice(0, 3).map(t => `- ${t}`).join('\n')}${hint.length > 3 ? `\n- Và ${hint.length - 3} mục khác.` : ''}`);
  const done = !error && !miss.length;
  if (done) out.push('File đã đủ thông tin. Quý khách có thể kéo thả file vào ô đơn hàng ở màn hình **Nhập đơn** để sử dụng.');
  else if (error && !error.eof) out.push('Sau khi sửa, Quý khách vui lòng gửi lại file để trợ lý kiểm tra tiếp.');
  else out.push(`Quý khách vui lòng tiếp tục từ **bước ${step}** và gửi lại file để trợ lý kiểm tra tiếp.`);
  const lead = done ? [STEPS[5], 'So sánh 3 chế độ chiều hướng giác', 'Cách thiết lập số lớp tối đa'] : error && !error.eof ? [ASK.loi, STEPS[step - 1], ASK.mau] : [STEPS[step - 1], { 1: ASK.mau, 2: ASK.mm, 3: ASK.sl, 4: ASK.layDinh, 5: ASK.id, 6: ASK.loi }[step], ASK.mau];
  return say(done, step, out.join('\n\n'), lead);
}
/** Chữ dán vào ô chat có phải một đoạn file đơn hàng không. */
export const looksLikeDraft = t => /"(?:W|order|pieces|vertices|quantity|placements|markers)"\s*:/.test(t) || /^\s*\{\s*("|$)/.test(t);
