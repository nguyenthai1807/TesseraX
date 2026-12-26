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

  const stages: StageItem[] = [
    {
      num: '01',
      tag: L('Nạp rập', 'Input'),
      title: L('Đọc trực tiếp đơn hàng & hình dạng rập', 'Reads exact order counts & piece geometry'),
      desc: L(
        'Nhận khổ vải W, số lượng từng cỡ S–XL và biên dạng chi tiết — giữ nguyên chiều canh sợi.',
        'Parses fabric width W, S–XL quantities, and polygon shapes while preserving grain direction.'
      ),
      mode: 'code',
      codeComment: L('// 1 đơn hàng đầu vào tiêu chuẩn', '// standard garment order input'),
      codeBody: L(
        `{
  "W": 1500,                        // mm (khổ vải)
  "order": { "S": 180, "M": 280, "L": 240, "XL": 160 },
  "grain_mode": "FREE_180",         // 0° / 180° · không lật
  "max_plies": 100,                 // giới hạn lớp trải
  "pieces": 76                      // mảnh rập đa giác
}`,
        `{
  "W": 1500,                        // mm (fabric width)
  "order": { "S": 180, "M": 280, "L": 240, "XL": 160 },
  "grain_mode": "FREE_180",         // 0° / 180° · no mirroring
  "max_plies": 100,                 // max spread plies
  "pieces": 76                      // polygon pattern pieces
}`
      ),
    },
    {
      num: '02',
      tag: L('Phối cỡ', 'Mix'),
      title: L('Phân rã tỷ lệ S · M · L · XL tối ưu bàn trải', 'Splits S · M · L · XL ratios across spreads'),
      desc: L(
        'Tự động tính tổ hợp cỡ & số lớp trải để đủ 100% đơn hàng với ít sơ đồ nhất.',
        'Computes exact marker ratios and ply counts to hit 100% order accuracy with minimal spreads.'
      ),
      mode: 'metrics',
      metrics: [
        { k: 'global_eff', v: '86.79 %' },
        { k: 'mean_eff', v: '87.66 %' },
        { k: 'ppj_qjm_002', v: '86.25 %' },
        { k: 'dev3_105_pcs', v: '96.21 %' },
        { k: 'z80252_eff', v: '90.28 %' },
        { k: 'solve_time', v: '9.8 s' },
        { k: 'valid_sets', v: '11 / 11' },
        { k: 'min_gap', v: '0.01 mm' },
      ],
    },
    {
      num: '03',
      tag: L('Giác NFP', 'Nest'),
      title: L('Nén dải chính xác bằng Exact-NFP Sparrow', 'Exact-NFP strip compression in C++17'),
      desc: L(
        'Tính khoảng cách tách hình học thực thay vì xấp xỉ, ép chặt chiều dài sơ đồ trong < 10 giây.',
        'Uses exact no-fit polygon separation distances to compress marker length in under 10 seconds.'
      ),
      mode: 'code',
      codeComment: L('// Lõi C++17 Exact-NFP · BE v10.1', '// C++17 Exact-NFP core · BE v10.1'),
      codeBody: `for (auto &piece : marker_pieces) {
  double sep = exact_nfp_distance(piece, placed);
  if (sep < 0.01) {
    piece.shift(resolve_nfp_vector(piece, placed));
  }
}
return compress_strip_length(marker_pieces); // 86.79%`,
    },
    {
      num: '04',
      tag: L('Kiểm định', 'Verify'),
      title: L('Kiểm tra độc lập 0,01 mm trước khi hạ dao', 'Independent 0.01 mm sign-off before cutting'),
      desc: L(
        'Mỗi phương án đều đi kèm kiểm định chồng lấn, mép vải và cho phép kỹ sư tự khóa chỉnh tay.',
        'Every marker passes overlap, boundary, and count checks while keeping technicians in control.'
      ),
      mode: 'metrics',
      metrics: [
        { k: 'overlap_pairs', v: '0' },
        { k: 'mirror_errors', v: '0' },
        { k: 'out_of_fabric', v: '0' },
        { k: 'order_match', v: '100 %' },
        { k: 'tolerance', v: '0.01 mm' },
        { k: 'status', v: 'VALID ✓' },
      ],
    },
  ];

  useEffect(() => {
    const cards = cardRefs.current.filter(Boolean) as HTMLElement[];
    if (cards.length === 0) return;

    const io = new IntersectionObserver(
      (entries) => {
        // Pick the card closest to the middle band of the viewport
        let bestIdx = -1;
        let bestRatio = 0;
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= bestRatio) {
            const idx = Number(entry.target.getAttribute('data-stage-idx'));
            if (!Number.isNaN(idx)) {
              bestRatio = entry.intersectionRatio;
              bestIdx = idx;
            }
          }
        });
        if (bestIdx >= 0) setActiveIdx(bestIdx);
      },
      { rootMargin: '-28% 0px -36% 0px', threshold: [0.15, 0.4, 0.7] }
    );

    cards.forEach((c) => io.observe(c));
    return () => io.disconnect();
  }, []);

  const current = stages[activeIdx] ?? stages[0];

  return (
    <section id="sec-how" className="innate-scroll-section">
      <div className="innate-scroll-grid">
        {/* Left column: scrollable step cards */}
        <div className="innate-steps-col">
          {stages.map((st, idx) => (
            <article
              key={st.num}
              ref={(el) => {
                cardRefs.current[idx] = el;
              }}
              data-stage-idx={idx}
              className={`innate-step-card ${activeIdx === idx ? 'active' : ''}`}
              onClick={() => setActiveIdx(idx)}
            >
              <div className="innate-step-kicker">
                {st.num} / {st.tag}
              </div>
              <h3 className="innate-step-title">{st.title}</h3>
              <p className="innate-step-desc">{st.desc}</p>
            </article>
          ))}
        </div>

        {/* Right column: sticky dark code & metrics panel */}
        <div className="innate-sticky-col">
          <div className="innate-terminal-card">
            <div className="innate-terminal-tabs" role="tablist" aria-label={L('Các bước xử lý', 'Processing stages')}>
              {stages.map((st, idx) => (
                <button
                  key={st.num}
                  type="button"
                  role="tab"
                  aria-selected={activeIdx === idx}
                  className={`innate-tab-pill ${activeIdx === idx ? 'active' : ''}`}
                  onClick={() => {
                    setActiveIdx(idx);
                    cardRefs.current[idx]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }}
                >
                  {st.tag}
                </button>
              ))}
            </div>

            <div key={current.num} className="innate-terminal-body">
              {current.mode === 'code' ? (
                <pre className="innate-code-block">
                  <span className="code-comment">{current.codeComment}</span>
                  {'\n'}
                  <code>{current.codeBody}</code>
                </pre>
              ) : (
                <div className="innate-metrics-grid">
                  {current.metrics?.map((m) => (
                    <div key={m.k} className="innate-metric-row">
                      <span className="mk">{m.k}</span>
                      <span className="mv">{m.v}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
