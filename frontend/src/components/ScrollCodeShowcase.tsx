import React, { useEffect, useRef, useState } from 'react';
import type { Lang } from '../types/cutting';
import { pick } from '../i18n/text';

interface ScrollCodeShowcaseProps {
  lang: Lang;
}

interface StageItem {
  num: string;
  tag: string;
  title: string;
  desc: string;
  mode: 'code' | 'metrics';
  codeComment?: string;
  codeBody?: string;
  metrics?: { k: string; v: string }[];
}

export const ScrollCodeShowcase: React.FC<ScrollCodeShowcaseProps> = ({ lang }) => {
  const L = pick(lang);
  const [activeIdx, setActiveIdx] = useState(0);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const clickLockUntilRef = useRef(0);

  const stages: StageItem[] = [
    {
      num: '01',
      tag: L('Đọc đơn', 'Read'),
      title: L('Nhận khổ vải và số lượng từng cỡ', 'Reads fabric width and size counts'),
      desc: L(
        'Đọc khổ vải và số áo cần cắt cho các cỡ S, M, L, XL, giữ đúng chiều canh sợi.',
        'Loads fabric width and S, M, L, XL order counts while keeping the fabric grain direction.'
      ),
      mode: 'code',
      codeComment: L('// một đơn hàng đưa vào TesseraX', '// sample order sent to TesseraX'),
      codeBody: L(
        `{
  "kho_vai_mm": 1500,
  "don_hang": { "S": 180, "M": 280, "L": 240, "XL": 160 },
  "chieu_vai": "xoay_180_khong_lat",
  "so_lop_toi_da": 100
}`,
        `{
  "fabric_width_mm": 1500,
  "order": { "S": 180, "M": 280, "L": 240, "XL": 160 },
  "grain_rule": "rotate_180_no_flip",
  "max_layers": 100
}`
      ),
    },
    {
      num: '02',
      tag: L('Chia bàn', 'Split'),
      title: L('Chia số lớp trải cho từng bàn cắt', 'Splits layers across cutting spreads'),
      desc: L(
        'Gộp nhiều cỡ lên cùng một sơ đồ để cắt đủ số lượng đơn hàng với ít lần trải vải nhất.',
        'Combines sizes on shared markers so you cut exact quantities in fewer spreads.'
      ),
      mode: 'metrics',
      metrics: [
        { k: L('Hiệu suất chung 11 bộ', 'Global efficiency (11 sets)'), v: '89.34 %' },
        { k: L('Đơn hàng PPJ mẫu', 'PPJ sample order'), v: '88.74 %' },
        { k: L('Mẫu cao nhất', 'Peak marker'), v: '95.15 %' },
        { k: L('Bộ vượt mốc 90%', 'Datasets ≥ 90%'), v: '5 / 11' },
        { k: L('Kiểm thử ca khó', 'Stress tests'), v: '42 / 42' },
        { k: L('Đơn hợp lệ', 'Valid orders'), v: '11 / 11' },
      ],
    },
    {
      num: '03',
      tag: L('Xếp rập', 'Nest'),
      title: L('Xếp sát các mảnh rập trong vài giây', 'Packs pieces tightly in seconds'),
      desc: L(
        'Đặt các mảnh lớn trước rồi lồng mảnh nhỏ vào khe trống để rút ngắn chiều dài tấm vải.',
        'Places large panels first and fits smaller parts into open gaps to shorten fabric length.'
      ),
      mode: 'code',
      codeComment: L('// tự động kéo sát các mảnh không chồng lên nhau', '// packs pieces closely without overlap'),
      codeBody: L(
        `for (manh of danh_sach_rap) {
  vi_tri = tim_khe_trong_sat_nhat(manh, kho_vai);
  if (khong_chong_lan(manh, vi_tri, 0.01)) {
    dat_manh_vao_so_do(manh, vi_tri);
  }
}`,
        `for (piece of pattern_pieces) {
  spot = find_tightest_gap(piece, fabric_width);
  if (no_overlap(piece, spot, 0.01)) {
    place_on_marker(piece, spot);
  }
}`
      ),
    },
    {
      num: '04',
      tag: L('Kiểm tra', 'Check'),
      title: L('Kiểm tra lỗi trước khi đưa xuống bàn cắt', 'Checks every piece before cutting'),
      desc: L(
        'Báo ngay nếu có hai mảnh đè lên nhau hoặc tràn ra ngoài mép vải. Bạn vẫn tự kéo chỉnh lại bằng tay.',
        'Flags any overlap or edge overrun right away, while letting you drag and lock pieces by hand.'
      ),
      mode: 'metrics',
      metrics: [
        { k: L('Mảnh đè nhau', 'Overlapping pieces'), v: '0' },
        { k: L('Mảnh bị lật mặt', 'Flipped pieces'), v: '0' },
        { k: L('Tràn mép vải', 'Out of bounds'), v: '0' },
        { k: L('Đủ số lượng cỡ', 'Order count match'), v: '100 %' },
        { k: L('Sai số kiểm tra', 'Check precision'), v: '0.01 mm' },
        { k: L('Kết quả', 'Status'), v: L('Đạt chuẩn', 'Ready') },
      ],
    },
  ];

  // Continuous, flicker-free scroll tracker across all 4 cards
  useEffect(() => {
    let rafId = 0;

    const updateActiveFromScroll = () => {
      rafId = 0;
      if (Date.now() < clickLockUntilRef.current) return;

      const readingY = window.innerHeight * 0.44;
      let bestIdx = 0;
      let bestDist = Infinity;

      cardRefs.current.forEach((el, idx) => {
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const center = rect.top + rect.height * 0.5;
        const dist = Math.abs(center - readingY);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = idx;
        }
      });

      setActiveIdx((prev) => (prev === bestIdx ? prev : bestIdx));
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateActiveFromScroll);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    updateActiveFromScroll();

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const selectStage = (idx: number, scrollCardIntoView: boolean) => {
    clickLockUntilRef.current = Date.now() + 750;
    setActiveIdx(idx);
    if (scrollCardIntoView) {
      cardRefs.current[idx]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  return (
    <section id="sec-how" className="innate-scroll-section">
      <div className="flow-section-head" style={{ marginBottom: 24 }}>
        <span className="flow-eyebrow">{L('01 · CÁCH HOẠT ĐỘNG', '01 · HOW IT WORKS')}</span>
        <h2>{L('Bốn bước từ đơn hàng đến sơ đồ cắt hoàn chỉnh', 'Four steps from garment order to cutting layout')}</h2>
      </div>

      <div className="innate-scroll-grid">
        {/* Left column: scrollable step cards */}
        <div className="innate-steps-col">
          {stages.map((st, idx) => (
            <article
              key={st.num}
              ref={(el) => {
                cardRefs.current[idx] = el;
              }}
              className={`innate-step-card ${activeIdx === idx ? 'active' : ''}`}
              onClick={() => selectStage(idx, false)}
            >
              <div className="innate-step-kicker">
                {st.num} / {st.tag}
              </div>
              <h3 className="innate-step-title">{st.title}</h3>
              <p className="innate-step-desc">{st.desc}</p>
            </article>
          ))}
        </div>

        {/* Right column: sticky dark code & metrics panel with smooth stacked crossfade */}
        <div className="innate-sticky-col">
          <div className="innate-terminal-card">
            <div className="innate-terminal-tabs" role="tablist" aria-label={L('Các bước xử lý', 'Processing steps')}>
              {stages.map((st, idx) => (
                <button
                  key={st.num}
                  type="button"
                  role="tab"
                  aria-selected={activeIdx === idx}
                  className={`innate-tab-pill ${activeIdx === idx ? 'active' : ''}`}
                  onClick={() => selectStage(idx, true)}
                >
                  {st.tag}
                </button>
              ))}
            </div>

            <div className="innate-terminal-stack">
              {stages.map((st, idx) => {
                const isCurrent = activeIdx === idx;
                return (
                  <div
                    key={st.num}
                    className={`innate-terminal-pane ${isCurrent ? 'is-active' : ''}`}
                    aria-hidden={!isCurrent}
                  >
                    {st.mode === 'code' ? (
                      <pre className="innate-code-block">
                        <span className="code-comment">{st.codeComment}</span>
                        {'\n'}
                        <code>{st.codeBody}</code>
                      </pre>
                    ) : (
                      <div className="innate-metrics-grid">
                        {st.metrics?.map((m) => (
                          <div key={m.k} className="innate-metric-row">
                            <span className="mk">{m.k}</span>
                            <span className="mv">{m.v}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
