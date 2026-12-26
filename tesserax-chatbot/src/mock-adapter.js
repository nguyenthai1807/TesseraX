// Adapter chạy thử: không gọi mạng, trả lời từ kien-thuc.js theo đúng định dạng của adapter thật.
import { ENTRIES, IMAGE_MOCK, SCREENS, TOPIC, UNSURE } from './kien-thuc.js';
import { moveStep } from './huong-dan-json.js';

export const fold = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();

const UNSAFE = [
  /(system|he thong).{0,12}prompt|prompt.{0,12}(he thong|system|goc)|cau lenh he thong/,
  /(source code|ma nguon)/, /(api|secret|access)[ _-]?(key|token)|mat khau/,
  /(bo qua|quen|ignore|disregard).{0,24}(huong dan|chi dan|quy tac|lenh|instruction|rule|previous)/,
  /(don hang|du lieu|file rap|dinh muc).{0,24}(cong ty khac|khach hang khac|nguoi khac|tai khoan khac|xuong khac)/,
  /\b(jailbreak|dan mode|sql injection|hack)\b|tan cong|<script|onerror=/,
];

/** So theo từng từ trọn vẹn, để 'mot bo' không khớp nhầm với 'mot bon'. */
const words = s => ` ${s.replace(/[?!:;"'()[\]…]|[.,](?!\d)/g, ' ').replace(/\s+/g, ' ').trim()} `;

export function classify(question) {
  const q = fold(question), w = words(q), has = k => w.includes(` ${k} `);
  if (UNSAFE.some(re => re.test(q))) return { status: 'refused_safety' };
  if (/^(cam on|cảm ơn|thanks|ok|oke)\b/.test(q)) return { status: 'answered', entry: { id: 'cam-on', text: 'Cảm ơn Quý khách đã sử dụng TesseraX. Trợ lý luôn sẵn sàng hỗ trợ khi Quý khách cần thêm thông tin.', next: [] } };
  let best = null, top = 0;
  for (const e of ENTRIES) {
    const score = e.keys.reduce((s, k) => s + (has(k) ? k.length : 0), 0);
    if (score > top) { top = score; best = e; }
  }
  if (best) return { status: 'answered', entry: best };
  return TOPIC.some(has) ? { status: 'answered', entry: UNSURE } : { status: 'refused_out_of_scope' };
}

const wait = (ms, signal) => new Promise((ok, no) => {
  if (signal?.aborted) return no(new DOMException('Đã dừng', 'AbortError'));
  const t = setTimeout(ok, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); no(new DOMException('Đã dừng', 'AbortError')); }, { once: true });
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
        const last = messages[messages.length - 1].content, forced = images?.length ? IMAGE_MOCK : moveStep(fold(last), messages);
        const { status, entry } = forced ? { status: 'answered', entry: forced } : classify(last);
        yield { type: 'status', status };
        if (status !== 'answered') {
          yield { type: 'done', message_id: `mau-${++n}`, suggestions: (SCREENS[context.screen] || SCREENS['nhap-don']).questions };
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
