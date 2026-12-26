// Lọc ngay trên trình duyệt trước khi gửi. Đây là lớp đầu tiên, backend vẫn phải lọc lại.

const RULES = [
  ['email', /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[đã che email]'],
  ['mã truy cập', /\b(?:sk|pk|ghp|gho|xox[abp])[-_][\w-]{12,}|\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/g, '[đã che mã truy cập]'],
  ['số điện thoại', /(?<![\d.,])(?:\+?84|0)(?:[ .-]?\d){9}(?![\d])/g, '[đã che số điện thoại]'],
  ['mã số thuế', /(?<![\d.,])\d{10}(?:-\d{3})?(?![\d.,]?\d)/g, '[đã che mã số thuế]'],
];

export function redact(text) {
  let out = String(text); const kinds = [];
  for (const [kind, re, mask] of RULES) {
    const next = out.replace(re, mask);
    if (next !== out) { kinds.push(kind); out = next; }
  }
  return { text: out, kinds };
}

/** Nhận ra nội dung file rập hoặc file sơ đồ bị dán vào ô chat. */
export function looksLikePatternData(text) {
  const s = String(text);
  if (/"(?:vertices|placements|pieces|markers|spreads)"\s*:/.test(s)) return true;
  return (s.match(/\[\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*\]/g) || []).length >= 4;
}

export const MODES = ['ALL_ONE_WAY', 'SET_ONE_WAY', 'FREE_180'];

/** Chỉ ba trường này được rời khỏi máy cùng câu hỏi. Trường lạ bị bỏ. */
export function safeContext(ctx = {}, screens = []) {
  const out = {};
  if (screens.includes(ctx.screen)) out.screen = ctx.screen;
  if (MODES.includes(ctx.mode)) out.mode = ctx.mode;
  const codes = (Array.isArray(ctx.errorCodes) ? ctx.errorCodes : []).filter(c => /^[A-Z][A-Z0-9_]{1,39}$/.test(c)).slice(0, 5);
  if (codes.length) out.error_codes = codes;
  return out;
}
