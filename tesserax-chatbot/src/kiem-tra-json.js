// Đọc file đơn hàng đang làm dở ngay trên trình duyệt và chỉ ra bước tiếp theo. Không gửi nội dung đi đâu.
import { KB } from './chu.js';

const clean = s => String(s).replace(/[*`[\]()\r\n]/g, '').slice(0, 30) || '?';
const chon = lang => (vi, en) => (lang === 'en' ? en : vi);

/** Bộ đọc JSON giữ lại phần đã đọc được và nói lỗi đầu tiên bằng lời. */
export function readPartial(src, lang = 'vi') {
  const L = chon(lang), s = src.replace(/^\uFEFF/, ''); let i = 0, root, end = 0;
  const stop = (msg, at = i, eof = false) => { const e = new Error(msg); e.line = s.slice(0, at).split('\n').length; e.eof = eof; throw e; };
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; if (s[i] === '/' && /[/*]/.test(s[i + 1] || '')) stop(L('định dạng JSON không hỗ trợ ghi chú, vui lòng xóa phần ghi chú này', 'JSON does not support comments, please delete this comment')); };
  const eof = () => { if (i >= s.length) stop(L('nội dung kết thúc tại đây và chưa đóng đủ ngoặc', 'the content ends here and some brackets are not closed'), end, true); };
  const quote = () => { if (/[“”‘’']/.test(s[i])) stop(L('vui lòng dùng ngoặc kép thẳng " thay cho dấu ngoặc hiện tại', 'please use straight quotes " instead of the current quotation marks')); };
  const str = () => { const a = i++; while (i < s.length && s[i] !== '"') { if (s[i] === '\n') stop(L('chuỗi chữ thiếu ngoặc kép đóng', 'the text is missing its closing quotation mark'), a); i += s[i] === '\\' ? 2 : 1; } if (i >= s.length) stop(L('chuỗi chữ thiếu ngoặc kép đóng', 'the text is missing its closing quotation mark'), a, true); i++; end = i; try { return JSON.parse(s.slice(a, i)); } catch { stop(L('chuỗi chữ có ký tự không hợp lệ', 'the text contains an invalid character'), a); } };
  function list(close, item) {
    i++; end = i;
    for (let first = true; ; first = false) {
      ws(); eof(); if (s[i] === close && first) break;
      if (s[i] === close) stop(L(`thừa dấu phẩy trước dấu ${close}`, `extra comma before ${close}`), end - 1);
      item(); ws(); eof();
      if (s[i] === ',') { i++; end = i; continue; }
      if (s[i] === close) break;
      if (/[}\]]/.test(s[i])) stop(L(`cần đóng bằng ${close} nhưng đang là ${s[i]}`, `expected closing ${close} but found ${s[i]}`));
      stop(L('thiếu dấu phẩy sau mục này', 'missing comma after this item'), end - 1);
    }
    i++; end = i;
  }
  function value(set, depth) {
    ws(); eof(); quote(); if (depth > 40) stop(L('ngoặc lồng quá sâu', 'brackets are nested too deeply'));
    const c = s[i];
    if (c === '{') { const o = Object.create(null); set(o); list('}', () => { quote(); if (s[i] !== '"') stop(L('tên mục phải nằm trong ngoặc kép', 'the item name must be in quotation marks')); const k = str(); ws(); eof(); if (s[i] !== ':') stop(L(`thiếu dấu hai chấm sau "${clean(k)}"`, `missing colon after "${clean(k)}"`)); i++; end = i; value(v => { o[k] = v; }, depth + 1); }); }
    else if (c === '[') { const a = []; set(a); list(']', () => value(v => a.push(v), depth + 1)); }
    else if (c === '"') set(str());
    else {
      const m = /^[^\s,\]}:"{[]+/.exec(s.slice(i, i + 60)); if (!m) stop(L('chưa có giá trị ở đây', 'a value is missing here'));
      let v; try { v = JSON.parse(m[0]); } catch { stop(/^[-+.\d]/.test(m[0]) ? L(`số ${clean(m[0])} viết chưa đúng`, `the number ${clean(m[0])} is not written correctly`) : L(`chữ ${clean(m[0])} phải nằm trong ngoặc kép`, `the text ${clean(m[0])} must be in quotation marks`)); }
      i += m[0].length; end = i; set(v);
    }
  }
  try { value(v => { root = v; }, 0); ws(); if (i < s.length) stop(L('có phần thừa sau dấu đóng cuối cùng', 'there is extra content after the final closing bracket')); return { value: root, error: null }; }
  catch (e) { if (!e.line) throw e; return { value: root, error: { line: e.line, message: e.message, eof: e.eof } }; }
}

/** Trả về { done, step, text, suggestions }. text là markdown để hiện trong khung chat. */
export function analyseDraft(src, name = 'file', lang = 'vi') {
  const L = chon(lang), { ASK, STEPS, SCREENS } = KB[lang], nice = n => Number(n).toLocaleString(L('vi-VN', 'en-US')), ten = `**${clean(name)}**`, say = (done, step, text, suggestions) => ({ done, step, text, suggestions });
  if (!src.trim()) return say(false, 1, L(`${ten} chưa có nội dung. Quý khách vui lòng bắt đầu từ khung mẫu ở bước 1.`, `${ten} is empty. Please start from the template in step 1.`), [STEPS[0], ASK.mau, ASK.loi]);
  const { value: d, error } = readPartial(src, lang), obj = x => x && typeof x === 'object' && !Array.isArray(x);
  if (obj(d) && (d.markers || d.placements)) return say(false, 6, L(`${ten} là file **kết quả** (có \`markers\`, \`placements\`), không phải file đơn hàng. File đơn hàng cần có \`W\`, \`order\` và \`pieces\`.`, `${ten} is a **result** file (it has \`markers\` and \`placements\`), not an order file. An order file needs \`W\`, \`order\` and \`pieces\`.`), [ASK.mau, STEPS[0], STEPS[5]]);
  const have = [], miss = [], hint = []; const need = (step, t) => miss.push({ step, t });
  if (d !== undefined && !obj(d)) need(1, L('Toàn bộ nội dung phải nằm trong một cặp ngoặc nhọn `{ }`.', 'All the content must be inside one pair of curly braces `{ }`.'));
  const o = obj(d) ? d : {}, W = o.W, order = obj(o.order) ? o.order : null, sizes = order ? Object.keys(order) : [], pcs = Array.isArray(o.pieces) ? o.pieces : [];
  if (typeof W === 'number' && W > 0) { have.push(L(`khổ vải ${nice(W)} mm`, `fabric width ${nice(W)} mm`)); if (W < 300) hint.push(L(`Khổ vải đang là ${nice(W)} mm. Nếu giá trị này tính theo cm, Quý khách vui lòng đổi sang mm.`, `The fabric width is ${nice(W)} mm. If this value is in cm, please convert it to mm.`)); }
  else need(2, W === undefined ? L('Chưa có khổ vải `W`.', 'The fabric width `W` is missing.') : typeof W === 'string' ? L('Khổ vải `W` phải là số, vui lòng bỏ ngoặc kép.', 'The fabric width `W` must be a number, please remove the quotation marks.') : L('Khổ vải `W` phải là số dương.', 'The fabric width `W` must be a positive number.'));
  if (!sizes.length) need(2, L('Chưa có số lượng từng cỡ trong `order`.', 'The quantity of each size is missing in `order`.'));
  else {
    const wrong = sizes.filter(k => !(Number.isInteger(order[k]) && order[k] >= 0));
    if (wrong.length) need(2, L(`Số lượng cỡ ${wrong.map(clean).join(', ')} trong \`order\` phải là số nguyên, không có ngoặc kép.`, `The quantity of size ${wrong.map(clean).join(', ')} in \`order\` must be a whole number without quotation marks.`));
    else if (sizes.every(k => order[k] === 0)) need(2, L('Số lượng trong `order` đều bằng 0.', 'All quantities in `order` are 0.'));
    else have.push(L(`số lượng của ${sizes.length} cỡ (${sizes.map(clean).slice(0, 8).join(', ')})`, `quantities of ${sizes.length} ${sizes.length === 1 ? 'size' : 'sizes'} (${sizes.map(clean).slice(0, 8).join(', ')})`));
  }
  const good = [];
  if (!pcs.length) need(3, L('Chưa có chi tiết nào trong `pieces`.', 'There are no pieces in `pieces` yet.'));
  pcs.forEach((p, i) => {
    if (!obj(p)) return need(3, L(`Mục thứ ${i + 1} trong \`pieces\` phải nằm trong ngoặc nhọn \`{ }\`.`, `Item ${i + 1} in \`pieces\` must be inside curly braces \`{ }\`.`));
    const who = L(`Chi tiết thứ ${i + 1}${typeof p.id === 'string' ? ` (${clean(p.id)}${typeof p.size === 'string' ? `, cỡ ${clean(p.size)}` : ''})` : ''}`, `Piece ${i + 1}${typeof p.id === 'string' ? ` (${clean(p.id)}${typeof p.size === 'string' ? `, size ${clean(p.size)}` : ''})` : ''}`);
    const f = [typeof p.id !== 'string' && '`id`', typeof p.size !== 'string' && '`size`', !(Number.isInteger(p.quantity) && p.quantity > 0) && '`quantity`'].filter(Boolean);
    if (f.length) need(3, L(`${who} thiếu hoặc sai ${f.join(', ')}.`, `${who}: missing or incorrect ${f.join(', ')}.`));
    const v = p.vertices, k = Array.isArray(v) ? v.findIndex(q => !(Array.isArray(q) && q.length === 2 && q.every(Number.isFinite))) : -1;
    if (!Array.isArray(v) || !v.length) need(4, L(`${who} chưa có tọa độ \`vertices\`.`, `${who} has no \`vertices\` coordinates yet.`));
    else if (k >= 0) need(4, Array.isArray(v[k]) && v[k].length > 2 ? L(`${who}: đỉnh thứ ${k + 1} có ${v[k].length} số. Số lẻ phải dùng dấu chấm, ví dụ 12.5.`, `${who}: vertex ${k + 1} has ${v[k].length} numbers. Use a point for decimals, for example 12.5.`) : L(`${who}: đỉnh thứ ${k + 1} phải là một cặp hai số.`, `${who}: vertex ${k + 1} must be a pair of two numbers.`));
    else if (v.length < 3) need(4, L(`${who} mới có ${v.length} đỉnh, cần ít nhất 3.`, `${who} has only ${v.length} vertices, at least 3 are needed.`));
    else {
      let lo = Infinity, hi = -Infinity; for (const q of v) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); }
      if (W > 0 && hi - lo > W + 0.01) need(4, L(`${who} rộng ${nice(Math.round(hi - lo))} mm, lớn hơn khổ vải.`, `${who} is ${nice(Math.round(hi - lo))} mm wide, more than the fabric width.`)); else if (!f.length) good.push(p);
    }
    if (typeof p.size === 'string' && sizes.length && !Object.hasOwn(order, p.size)) hint.push(L(`${who} có cỡ không nằm trong \`order\` nên sẽ không được cắt.`, `${who} has a size that is not in \`order\`, so it will not be cut.`));
  });
  if (good.length) {
    have.push(L(`${good.length} chi tiết đủ thông tin`, `${good.length} complete ${good.length === 1 ? 'piece' : 'pieces'}`));
    const ids = new Set(good.map(p => p.id)), of = k => new Set(good.filter(p => p.size === k).map(p => p.id));
    for (const k of sizes) if (order[k] > 0) { const g = of(k); if (!g.size) need(5, L(`Cỡ ${clean(k)} có trong đơn nhưng chưa có chi tiết nào đủ thông tin.`, `Size ${clean(k)} is in the order but has no complete piece yet.`)); else { const m = [...ids].filter(x => !g.has(x)); if (m.length) hint.push(L(`Cỡ ${clean(k)} chưa có chi tiết ${m.slice(0, 4).map(clean).join(', ')}${m.length > 4 ? ` và ${m.length - 4} chi tiết khác` : ''} mà cỡ khác có.`, `Size ${clean(k)} is missing ${m.slice(0, 4).map(clean).join(', ')}${m.length > 4 ? ` and ${m.length - 4} more` : ''}, found in other sizes.`)); } }
  }
  const out = [L(`Trợ lý đã kiểm tra ${ten}.`, `The assistant has checked ${ten}.`)]; if (have.length) out.push(L(`**Đã hoàn thành:** ${have.join(', ')}.`, `**Completed:** ${have.join(', ')}.`));
  if (error) out.push(error.eof ? L(`**Chưa hoàn chỉnh từ dòng ${error.line}:** ${error.message}.`, `**Incomplete from line ${error.line}:** ${error.message}.`) : L(`**Cần sửa tại dòng ${error.line}:** ${error.message}.${miss.length ? ' Nội dung sau dòng này sẽ được kiểm tra khi lỗi đã được sửa.' : ''}`, `**To fix on line ${error.line}:** ${error.message}.${miss.length ? ' The content after this line will be checked once the error is fixed.' : ''}`));
  miss.sort((a, b) => a.step - b.step); const step = miss.length ? miss[0].step : error ? (error.eof ? 5 : 6) : 6;
  // Lỗi cú pháp làm phần sau chưa đọc được, nên chưa kết luận là thiếu.
  const list = error && !error.eof ? [] : miss;
  if (list.length) out.push(L(`**Cần bổ sung:**\n${list.slice(0, 4).map(m => `- ${m.t}`).join('\n')}${list.length > 4 ? `\n- Và ${list.length - 4} mục khác.` : ''}`, `**To add:**\n${list.slice(0, 4).map(m => `- ${m.t}`).join('\n')}${list.length > 4 ? `\n- And ${list.length - 4} more.` : ''}`));
  if (hint.length) out.push(L(`**Cần xem lại:**\n${hint.slice(0, 3).map(t => `- ${t}`).join('\n')}${hint.length > 3 ? `\n- Và ${hint.length - 3} mục khác.` : ''}`, `**To review:**\n${hint.slice(0, 3).map(t => `- ${t}`).join('\n')}${hint.length > 3 ? `\n- And ${hint.length - 3} more.` : ''}`));
  const done = !error && !miss.length;
  if (done) out.push(L('File đã đủ thông tin. Quý khách có thể kéo thả file vào ô đơn hàng ở màn hình **Nhập đơn** để sử dụng.', 'The file is complete. You can drag and drop it into the order box on the **Cutting Plan** page.'));
  else if (error && !error.eof) out.push(L('Sau khi sửa, Quý khách vui lòng gửi lại file để trợ lý kiểm tra tiếp.', 'After fixing it, please send the file again for another check.'));
  else out.push(L(`Quý khách vui lòng tiếp tục từ **bước ${step}** và gửi lại file để trợ lý kiểm tra tiếp.`, `Please continue from **step ${step}** and send the file again for another check.`));
  const lead = done ? [STEPS[5], SCREENS['nhap-don'].questions[3], SCREENS['nhap-don'].questions[2]] : error && !error.eof ? [ASK.loi, STEPS[step - 1], ASK.mau] : [STEPS[step - 1], { 1: ASK.mau, 2: ASK.mm, 3: ASK.sl, 4: ASK.layDinh, 5: ASK.id, 6: ASK.loi }[step], ASK.mau];
  return say(done, step, out.join('\n\n'), lead);
}
/** Chữ dán vào ô chat có phải một đoạn file đơn hàng không. */
export const looksLikeDraft = t => /"(?:W|order|pieces|vertices|quantity|placements|markers)"\s*:/.test(t) || /^\s*\{\s*("|$)/.test(t);
