// Lọc ngay trên trình duyệt trước khi gửi. Đây là lớp đầu tiên, backend vẫn phải lọc lại.

const RULES = [
  [{ vi: 'email', en: 'email' }, /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, { vi: '[đã che email]', en: '[email masked]' }],
  [{ vi: 'mã truy cập', en: 'access key' }, /\b(?:sk|pk|ghp|gho|xox[abp])[-_][\w-]{12,}|\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/g, { vi: '[đã che mã truy cập]', en: '[access key masked]' }],
  [{ vi: 'số điện thoại', en: 'phone number' }, /(?<![\d.,])(?:\+?84|0)(?:[ .-]?\d){9}(?![\d])/g, { vi: '[đã che số điện thoại]', en: '[phone number masked]' }],
  [{ vi: 'mã số thuế', en: 'tax code' }, /(?<![\d.,])\d{10}(?:-\d{3})?(?![\d.,]?\d)/g, { vi: '[đã che mã số thuế]', en: '[tax code masked]' }],
];

export function redact(text, lang = 'vi') {
  let out = String(text); const kinds = [];
  for (const [kind, re, mask] of RULES) {
    const next = out.replace(re, mask[lang]);
    if (next !== out) { kinds.push(kind[lang]); out = next; }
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

/** Chỉ các trường này được rời khỏi máy cùng câu hỏi. Trường lạ bị bỏ. */
export function safeContext(ctx = {}, screens = []) {
  const out = {};
  if (screens.includes(ctx.screen)) out.screen = ctx.screen;
  if (ctx.lang === 'en') out.lang = 'en'; // không có nghĩa là tiếng Việt
  if (MODES.includes(ctx.mode)) out.mode = ctx.mode;
  const codes = (Array.isArray(ctx.errorCodes) ? ctx.errorCodes : []).filter(c => /^[A-Z][A-Z0-9_]{1,39}$/.test(c)).slice(0, 5);
  if (codes.length) out.error_codes = codes;
  return out;
}
