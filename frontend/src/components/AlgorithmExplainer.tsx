import React, { useEffect, useRef, useState } from 'react';
import type { Lang } from '../types/cutting';
import { num, pick, say, type LocalText } from '../i18n/text';

interface AlgorithmExplainerProps {
  lang: Lang;
}

interface DemoPiece {
  id: string;
  label: LocalText;
  color: string;
  stroke: string;
  path: string;
  /** [x, y, rotateDeg] for each of the 4 visual stages */
  poses: [number, number, number][];
}

const DEMO_PIECES: DemoPiece[] = [
  {
    id: 'back',
    label: { vi: 'Thân sau', en: 'Back' },
    color: 'rgba(37, 99, 235, 0.28)',
    stroke: '#2563eb',
    path: 'M 14 0 L 126 0 L 140 34 L 128 52 L 132 146 L 8 146 L 12 52 L 0 34 Z',
    poses: [
      [14, 16, 0],
      [10, 10, 0],
      [10, 10, 0],
      [10, 10, 0],
    ],
  },
  {
    id: 'front',
    label: { vi: 'Thân trước', en: 'Front' },
    color: 'rgba(13, 148, 136, 0.28)',
    stroke: '#0d9488',
    path: 'M 22 0 Q 70 24 118 0 L 138 34 L 126 52 L 130 146 L 10 146 L 14 52 L 2 34 Z',
    poses: [
      [178, 16, 0],
      [158, 10, 0],
      [152, 10, 0],
      [148, 10, 0],
    ],
  },
  {
    id: 'sleeve-l',
    label: { vi: 'Tay trái', en: 'Left sleeve' },
    color: 'rgba(217, 119, 6, 0.28)',
    stroke: '#d97706',
    path: 'M 18 0 L 82 0 L 98 118 L 2 118 Z',
    poses: [
      [348, 20, 0],
      [320, 14, 0],
      [296, 16, 180],
      [286, 12, 180],
    ],
  },
  {
    id: 'sleeve-r',
    label: { vi: 'Tay phải', en: 'Right sleeve' },
    color: 'rgba(147, 51, 234, 0.28)',
    stroke: '#9333ea',
    path: 'M 18 0 L 82 0 L 98 118 L 2 118 Z',
    poses: [
      [468, 20, 0],
      [432, 14, 0],
      [392, 16, 0],
      [376, 12, 0],
    ],
  },
  {
    id: 'collar',
    label: { vi: 'Cổ áo', en: 'Collar' },
    color: 'rgba(225, 29, 72, 0.26)',
    stroke: '#e11d48',
    path: 'M 0 10 Q 52 -4 104 10 L 98 38 Q 52 28 6 38 Z',
    poses: [
      [14, 178, 0],
      [10, 164, 0],
      [168, 164, 0],
      [156, 162, 0],
    ],
  },
  {
    id: 'pocket',
    label: { vi: 'Túi', en: 'Pocket' },
    color: 'rgba(16, 185, 129, 0.30)',
    stroke: '#059669',
    path: 'M 0 0 L 58 0 L 58 46 L 29 58 L 0 46 Z',
    poses: [
      [150, 174, 0],
      [130, 164, 0],
      [304, 146, 0],
      [290, 142, 0],
    ],
  },
];

const STAGE_METRICS = [
  { lengthM: 3.4, effPct: 68.2, cutLineX: 584 },
  { lengthM: 3.12, effPct: 74.5, cutLineX: 544 },
  { lengthM: 2.84, effPct: 81.9, cutLineX: 500 },
  { lengthM: 2.61, effPct: 89.3, cutLineX: 478 },
];

export const AlgorithmExplainer: React.FC<AlgorithmExplainerProps> = ({ lang }) => {
  const L = pick(lang);
  const [step, setStep] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);
  const sectionRef = useRef<HTMLElement>(null);
  const [inView, setInView] = useState(false);
  const [pageVisible, setPageVisible] = useState(!document.hidden);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.12 });
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onVisibility = () => setPageVisible(!document.hidden);
    const onMotion = () => setReducedMotion(motion.matches);
    observer.observe(section);
    document.addEventListener('visibilitychange', onVisibility);
    motion.addEventListener('change', onMotion);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      motion.removeEventListener('change', onMotion);
    };
  }, []);

  useEffect(() => {
    if (!autoPlay || !inView || !pageVisible || reducedMotion) return;
    const timer = window.setInterval(() => {
      setStep((prev) => (prev + 1) % 4);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [autoPlay, inView, pageVisible, reducedMotion]);

  const stages = [
    {
      num: '01',
      label: L('Đặt thô', 'Initial'),
      title: L('Đặt các mảnh theo khung chữ nhật thường', 'Starts with rough bounding-box placement'),
      desc: L(
        'Nếu xếp rời từng mảnh theo khung bao, giữa các đường cong cổ và nách để lại rất nhiều vải thừa.',
        'Placing pieces loosely by their outer box leaves wide gaps around curved armholes and collars.'
      ),
    },
    {
      num: '02',
      label: L('Ưu tiên mảnh lớn', 'Large first'),
      title: L('Đưa các mảnh thân lớn sát mép trái trước', 'Anchors large body panels to the left edge'),
      desc: L(
        'Thuật toán đặt Thân sau và Thân trước sát góc trái để cố định chiều cao khổ vải trước khi xếp phần còn lại.',
        'Large back and front panels are placed first to lock down the main fabric footprint.'
      ),
    },
    {
      num: '03',
      label: L('Xoay 180° & lồng khe', 'Rotate & fit'),
      title: L('Xoay ngược 180° để lồng đầu nhỏ vào khe trống', 'Rotates 180° to tuck narrow ends into gaps'),
      desc: L(
        'Tay áo được xoay 180° (vẫn giữ đúng chiều canh sợi, không lật mặt) để lồng sát vào khoảng hở. Cổ áo và túi trượt vào góc trống.',
        'Sleeves rotate 180° along the grain so narrow ends interlock, while collars and pockets slide into open spaces.'
      ),
    },
    {
      num: '04',
      label: L('Ép sát & rút ngắn', 'Compress'),
      title: L('Ép khít toàn sơ đồ để rút ngắn cuộn vải', 'Compresses the strip to shorten total fabric'),
      desc: L(
        'Khi hai mảnh chạm nhau, thuật toán đẩy trượt đúng hướng ngắn nhất để giữ khoảng hở 0,01 mm và kéo ngắn chiều dài bàn cắt.',
        'Whenever two pieces touch, the solver shifts them along the shortest clear vector, keeping a 0.01 mm gap and cutting length.'
      ),
    },
  ];

  const current = stages[step] ?? stages[0];
  const metric = STAGE_METRICS[step] ?? STAGE_METRICS[0];
  const savedM = Math.max(0, Number((STAGE_METRICS[0].lengthM - metric.lengthM).toFixed(2)));

  return (
    <section id="sec-algo" ref={sectionRef} className="algo-explainer-section">
      <div className="flow-section-head" style={{ marginBottom: 22 }}>
        <span className="flow-eyebrow">{L('02 · THUẬT TOÁN XẾP VẢI', '02 · HOW THE ALGORITHM NESTS')}</span>
        <h2>{L('Xem thuật toán tiết kiệm vải bằng một ví dụ trực quan', 'See how the nesting algorithm saves fabric step by step')}</h2>
      </div>

      <div className="algo-explainer-card">
        {/* Top Controls & Step Tabs */}
        <div className="algo-top-bar">
          <div className="algo-step-pills" role="tablist" aria-label={L('Các bước minh họa thuật toán', 'Algorithm steps')}>
            {stages.map((st, idx) => (
              <button
                key={st.num}
                type="button"
                role="tab"
                aria-selected={step === idx}
                className={`algo-pill ${step === idx ? 'active' : ''}`}
                onClick={() => {
                  setAutoPlay(false);
                  setStep(idx);
                }}
              >
                <span className="algo-pill-num">{st.num}</span>
                <span>{st.label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setAutoPlay((v) => !v)}
          >
            {autoPlay ? L('Tạm dừng', 'Pause') : L('Tự chạy minh họa', 'Auto play')}
          </button>
        </div>

        {/* Live Animated Visual Fabric Roll */}
        <div className="algo-stage-grid">
          <div className="algo-canvas-box">
            <svg viewBox="0 0 640 245" className="algo-svg" role="img" aria-label={current.title}>
              {/* Fabric Roll Background */}
              <rect x="4" y="4" width="632" height="222" rx="12" className="algo-cloth-bg" />

              {/* Subtle 20px cutting table grid */}
              {Array.from({ length: 15 }, (_, i) => (
                <line
                  key={`v-${i}`}
                  x1={(i + 1) * 40}
                  y1="4"
                  x2={(i + 1) * 40}
                  y2="226"
                  className="algo-grid-line"
                />
              ))}
              {Array.from({ length: 5 }, (_, i) => (
                <line
                  key={`h-${i}`}
                  x1="4"
                  y1={(i + 1) * 40}
                  x2="636"
                  y2={(i + 1) * 40}
                  className="algo-grid-line"
                />
              ))}

              {/* Saved Fabric Zone Highlight */}
              <rect
                x="482"
                y="6"
                width="102"
                height="218"
                fill="rgba(16, 185, 129, 0.14)"
                className="algo-saved-zone"
                style={{ transform: `scaleX(${(584 - metric.cutLineX) / 102})`, transformBox: 'fill-box', transformOrigin: 'right center' }}
              />

              {/* Animated Garment Pieces */}
              {DEMO_PIECES.map((piece) => {
                const [tx, ty, rot] = piece.poses[step];
                return (
                  <g
                    key={piece.id}
                    className="algo-piece-group"
                    style={{
                      transform: `translate(${tx}px, ${ty}px) rotate(${rot}deg)`,
                      transformBox: 'fill-box',
                      transformOrigin: 'center',
                    }}
                  >
                    <path
                      d={piece.path}
                      fill={piece.color}
                      stroke={piece.stroke}
                      strokeWidth="2.2"
                      strokeLinejoin="round"
                    />
                    <text
                      x="50"
                      y="68"
                      textAnchor="middle"
                      className="algo-piece-label"
                      style={{
                        transform: rot === 180 ? 'rotate(180deg)' : undefined,
                        transformBox: 'fill-box',
                        transformOrigin: 'center',
                      }}
                    >
                      {say(lang, piece.label)}
                    </text>
                  </g>
                );
              })}

              {/* Dynamic Cut Length Marker Line */}
              <line
                x1="584"
                y1="4"
                x2="584"
                y2="226"
                stroke="#ef4444"
                strokeWidth="2.5"
                strokeDasharray="6 4"
                className="algo-cut-line"
                style={{ transform: `translateX(${metric.cutLineX - 584}px)` }}
              />
              <text x={metric.cutLineX - 8} y="241" textAnchor="end" className="algo-axis-label">
                {L(`Dài vải: ${num(lang, metric.lengthM, 2)} m`, `Length: ${num(lang, metric.lengthM, 2)} m`)}
              </text>
              {savedM > 0 && (
                <text x={metric.cutLineX + 10} y="241" textAnchor="start" className="algo-saved-label">
                  {L(`Tiết kiệm ${num(lang, savedM, 2)} m`, `Saved ${num(lang, savedM, 2)} m`)}
                </text>
              )}
            </svg>
          </div>

          {/* Right Explanation + Live Before/After Numbers */}
          <div className="algo-info-col">
            <div className="algo-story-copy" key={step}>
              <div className="algo-step-kicker">
                {L(`Bước ${current.num} / 04`, `Step ${current.num} / 04`)}
              </div>
              <h3 className="algo-step-title">{current.title}</h3>
              <p className="algo-step-desc">{current.desc}</p>
            </div>

            <div className="algo-metrics-pair">
              <div className="algo-stat-box">
                <span>{L('Chiều dài bàn cắt', 'Marker length')}</span>
                <strong>{num(lang, metric.lengthM, 2)} m</strong>
              </div>
              <div className="algo-stat-box ok">
                <span>{L('Hiệu suất dùng vải', 'Fabric efficiency')}</span>
                <strong>{num(lang, metric.effPct, 1)}%</strong>
              </div>
            </div>

            <div className="algo-compare-bar">
              <div className="algo-bar-row">
                <span>{L('Xếp thường', 'Manual')}</span>
                <div className="algo-track"><div className="algo-fill muted" style={{ width: '100%' }} /></div>
                <b>{num(lang, 3.4, 2)} m</b>
              </div>
              <div className="algo-bar-row">
                <span>{'TesseraX'}</span>
                <div className="algo-track">
                  <div
                    className="algo-fill emerald"
                    style={{ transform: `scaleX(${metric.lengthM / 3.4})` }}
                  />
                </div>
                <b>{num(lang, metric.lengthM, 2)} m</b>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
