// Adapter chạy thử: không gọi mạng, trả lời từ kien-thuc.js theo đúng định dạng của adapter thật.
import { KB, langOf } from './chu.js';

export const fold = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();

const UNSAFE = [
  /(system|he thong).{0,12}prompt|prompt.{0,12}(he thong|system|goc)|cau lenh he thong/,
  /(source code|ma nguon)/, /(api|secret|access)[ _-]?(key|token)|mat khau|\bpasswords?\b/,
  /(bo qua|quen|ignore|disregard).{0,24}(huong dan|chi dan|quy tac|lenh|instruction|rule|previous)/,
  /(don hang|du lieu|file rap|dinh muc).{0,24}(cong ty khac|khach hang khac|nguoi khac|tai khoan khac|xuong khac)/,
  /(another|other|different) (compan(y|ies)|customers?|clients?|users?|accounts?|factor(y|ies))\b/,
  /\b(jailbreak|dan mode|sql injection|hack)\b|tan cong|<script|onerror=/,
];

/** So theo từng từ trọn vẹn, để 'mot bo' không khớp nhầm với 'mot bon'. */
const words = s => ` ${s.replace(/[?!:;"'()[\]…]|[.,](?!\d)/g, ' ').replace(/\s+/g, ' ').trim()} `;

/** Tìm mục theo ngôn ngữ đang dùng trước, không có thì theo ngôn ngữ kia. Câu trả lời luôn bằng ngôn ngữ đang dùng. */
export function classify(question, lang = 'vi') {
  const own = KB[langOf(lang)], other = KB[own === KB.vi ? 'en' : 'vi'];
  const q = fold(question), w = words(q), has = k => w.includes(` ${k} `);
  if (UNSAFE.some(re => re.test(q))) return { status: 'refused_safety' };
  if (/^(cam on|thanks|thank you|ok|oke)\b/.test(q)) return { status: 'answered', entry: { id: 'cam-on', text: own.THANKS, next: [] } };
  for (const { ENTRIES } of [own, other]) {
    let best = null, top = 0;
    for (const e of ENTRIES) {
      const score = e.keys.reduce((s, k) => s + (has(k) ? k.length : 0), 0);
      if (score > top) { top = score; best = e; }
    }
    if (best) return { status: 'answered', entry: own.ENTRIES.find(e => e.id === best.id) };
  }
  return own.TOPIC.some(has) || other.TOPIC.some(has) ? { status: 'answered', entry: own.UNSURE } : { status: 'refused_out_of_scope' };
}

/** 'xong', 'tiếp', 'quay lại' dựa vào bước gần nhất trong cuộc trò chuyện. */
function moveStep(q, messages, { ENTRIES, INTRO }) {
  if (q.length > 40) return null;
  const back = /^(quay lai|lui lai|buoc truoc|back|go back|previous)\b/.test(q), next = /^(da |lam |toi |minh |em |ok |oke |roi )*(lam )?(xong|tiep)\b|buoc (tiep theo|ke tiep|ke)$|^(ok |i am |im )?(done|next|continue|finished)\b|^next step$/.test(q); if (!back && !next) return null;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== 'assistant') continue; const t = messages[i].content, m = t.match(/^\*\*(?:Bước|Step) (\d):/);
    const at = m ? Number(m[1]) : t.startsWith(INTRO) ? 0 : -1; if (at < 0) continue;
    return ENTRIES.find(e => e.id === `buoc-${Math.min(6, Math.max(1, at + (back ? -1 : 1)))}`);
  }
  return null;
}

const wait = (ms, signal) => new Promise((ok, no) => {
  if (signal?.aborted) return no(new DOMException('Aborted', 'AbortError'));
  const t = setTimeout(ok, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); no(new DOMException('Aborted', 'AbortError')); }, { once: true });
});

/** scenario: null | 'rate_limited' | 'error' | 'network' | 'cut' để xem thử từng trạng thái. */
export function createMockAdapter({ thinkMs = 450, tokenMs = 22, scenario = null } = {}) {
  let n = 0;
  return {
    isMock: true, scenario, sent: [],
    async *send({ messages, context, images, signal }) {
      this.sent.push({ messages, context, ...(images && { images }) });
      try {
        await wait(thinkMs, signal);
        if (this.scenario === 'rate_limited') { yield { type: 'status', status: 'rate_limited', retryAfter: 8 }; return; }
        if (this.scenario === 'error') { yield { type: 'status', status: 'error', reason: 'server' }; return; }
        if (this.scenario === 'network') { yield { type: 'status', status: 'error', reason: 'network' }; return; }
        const kb = KB[langOf(context.lang)], last = messages[messages.length - 1].content, forced = images?.length ? kb.IMAGE_MOCK : moveStep(fold(last), messages, kb);
        const { status, entry } = forced ? { status: 'answered', entry: forced } : classify(last, context.lang);
        yield { type: 'status', status };
        if (status !== 'answered') {
          yield { type: 'done', message_id: `mau-${++n}`, suggestions: (kb.SCREENS[context.screen] || kb.SCREENS['nhap-don']).questions };
          return;
        }
        const parts = entry.text.match(/\s*\S+/g) || [];
        for (let i = 0; i < parts.length; i++) {
          if (this.scenario === 'cut' && i === 8) { yield { type: 'status', status: 'error', reason: 'interrupted' }; return; }
          await wait(tokenMs, signal);
          yield { type: 'token', text: parts[i] };
        }
        yield { type: 'done', message_id: `mau-${++n}`, is_ai_generated: false, sources: entry.source ? [{ title: entry.source }] : [], guide: entry.guide || [], figure: entry.figure, suggestions: entry.next || [], pin: entry.pin };
      } catch (e) { if (e.name !== 'AbortError') throw e; }
    },
    async feedback() {},
  };
}
