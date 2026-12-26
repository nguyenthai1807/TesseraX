import React, { useEffect, useRef, useState } from 'react';
import type { InputDataset, Lang, MarkerSummary, PlanConstraints } from '../types/cutting';
import { DICT } from '../i18n/translations';
import { num, pick } from '../i18n/text';
import { suggestSizeRatio } from '../engine/cuttingPlan';
import { packMarkerInWorker } from '../services/engineWorker';
import { SIZE_FILL, SIZE_STROKE } from './CadViewer';

interface RatioNestingPanelProps {
  lang: Lang;
  dataset: InputDataset | null;
  constraints: PlanConstraints;
  onInspectRatioMarker: (marker: MarkerSummary) => void;
}

export const RatioNestingPanel: React.FC<RatioNestingPanelProps> = ({
  lang,
  dataset,
  constraints,
  onInspectRatioMarker,
}) => {
  const t = DICT[lang];
  const L = pick(lang);
  const [ratio, setRatio] = useState<Record<string, number>>({ S: 2, M: 1, L: 1, XL: 1 });
  const [result, setResult] = useState<MarkerSummary | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(false);
  const jobRef = useRef<AbortController | null>(null);

  useEffect(() => () => jobRef.current?.abort(), [dataset]);

  useEffect(() => {
    if (!dataset) return;
    const suggested = suggestSizeRatio(dataset, constraints.maxSetsPerMarker ?? 5);
    setRatio(suggested);
    setResult(null);
  }, [dataset, constraints.maxSetsPerMarker]);

  if (!dataset) {
    return (
      <section className="card">
        <h2 className="section-title">{t.ratioTitle}</h2>
        <p style={{ marginTop: 8, color: 'var(--ink-2)' }}>
          {lang === 'vi' ? 'Vui lòng tải hoặc chọn một bộ dữ liệu JSON ở mục Lập kế hoạch trước.' : 'Load an order first.'}
        </p>
      </section>
    );
  }

  const sizes = Object.keys(dataset.order);
  const totalOrder = Object.values(dataset.order).reduce((a, b) => a + b, 0) || 1;
  const totalRatio = sizes.reduce((sum, sz) => sum + (ratio[sz] ?? 0), 0);

  const stepSize = (sz: string, delta: number) => {
    setRatio((prev) => ({
      ...prev,
      [sz]: Math.max(0, Math.min(20, (prev[sz] ?? 0) + delta)),
    }));
  };

  const handleSuggest = () => {
    setRatio(suggestSizeRatio(dataset, constraints.maxSetsPerMarker ?? 6));
  };

  const handleRun = async () => {
    if (totalRatio <= 0) return;
    const job = new AbortController();
    jobRef.current = job;
    setRunning(true);
    setError(false);
    setResult(null);
    try {
      const mk = await packMarkerInWorker(
        dataset,
        constraints,
        { marker_id: 99, sizeRatio: ratio, spreads: [1] },
        [],
        job.signal
      );
      setResult(mk);
    } catch (err) {
      if (!job.signal.aborted) {
        console.error(err);
        setError(true);
      }
    } finally {
      if (jobRef.current === job) setRunning(false);
    }
  };

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 className="section-title">{t.ratioTitle}</h2>
          <p style={{ color: 'var(--ink-2)', fontSize: 'var(--fs-small)', marginTop: 2 }}>{t.ratioSub}</p>
        </div>
        <span className="badge badge-navy">
          {lang === 'vi' ? 'Tổng trên sơ đồ' : 'Sets on marker'}: {totalRatio}
        </span>
      </div>

      {/* Color-coded tactile stepper cards */}
      <div className="grid-4" style={{ marginBottom: 16 }}>
        {sizes.map((sz) => {
          const val = ratio[sz] ?? 0;
          const orderPct = Math.round(((dataset.order[sz] ?? 0) / totalOrder) * 100);
          const ratioPct = totalRatio > 0 ? Math.round((val / totalRatio) * 100) : 0;
          return (
            <div className="ratio-stepper-card" key={sz}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className={`size-pill sz-${sz}`}>{lang === 'vi' ? `Cỡ ${sz}` : `Size ${sz}`}</span>
                <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                  {lang === 'vi' ? 'Đơn' : 'Order'}: {dataset.order[sz]} ({orderPct}%)
                </span>
              </div>

              <div className="ratio-stepper-controls">
                <button
                  type="button"
                  className="stepper-btn"
                  disabled={val <= 0}
                  onClick={() => stepSize(sz, -1)}
                  aria-label={L(`Giảm cỡ ${sz}`, `Decrease size ${sz}`)}
                >
                  −
                </button>
                <span className="stepper-val">{val}</span>
                <button
                  type="button"
                  className="stepper-btn"
                  disabled={val >= 20}
                  onClick={() => stepSize(sz, 1)}
                  aria-label={L(`Tăng cỡ ${sz}`, `Increase size ${sz}`)}
                >
                  +
                </button>
              </div>

              <div style={{ fontSize: 11.5, color: 'var(--ink-2)' }}>
                {lang === 'vi' ? 'Tỷ trọng đang chọn' : 'Selected share'}: <strong>{ratioPct}%</strong>
                <div className="impact-bar" style={{ marginTop: 4 }}>
                  <div
                    className="impact-bar-fill"
                    style={{ width: `${ratioPct}%`, background: SIZE_STROKE[sz] ?? 'var(--navy)' }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        <button type="button" className="btn" onClick={handleSuggest}>
          {t.ratioSuggest}
        </button>
        <button type="button" className="btn btn-primary" disabled={running || totalRatio <= 0} onClick={handleRun}>
          {running ? (lang === 'vi' ? 'Đang giác sơ đồ…' : 'Nesting…') : t.ratioRun}
        </button>
      </div>

      {running && (
        <div className="solve-progress-strip" style={{ marginTop: 12 }}>
          <div className="solve-progress-bar" />
        </div>
      )}

      {error && <p role="alert" style={{ marginTop: 12, color: 'var(--fail)' }}>{L('Không giác được sơ đồ. Vui lòng kiểm tra dữ liệu và số bộ rồi thử lại.', 'The marker could not be nested. Please check the data and set counts, then try again.')}</p>}

      {result && (
        <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
          <div className="grid-4" style={{ marginBottom: 14 }}>
            <div className="metric-tile">
              <div className="metric-tile-label">{lang === 'vi' ? 'Chiều dài sơ đồ (từ x = 0)' : 'Length from x = 0'}</div>
              <div className="metric-tile-val">{num(lang, result.lengthM, 3)} m</div>
              <div className="metric-tile-sub">{num(lang, result.lengthMm, 1)} mm</div>
            </div>
            <div className="metric-tile">
              <div className="metric-tile-label">{lang === 'vi' ? 'Hiệu suất giác sơ đồ' : 'Marker efficiency'}</div>
              <div className="metric-tile-val" style={{ color: 'var(--pass)' }}>
                {num(lang, result.efficiencyPct, 2)}%
              </div>
              <div className="metric-tile-sub">{lang === 'vi' ? 'Khổ vải W' : 'Width W'} = {dataset.W} mm</div>
            </div>
            <div className="metric-tile">
              <div className="metric-tile-label">{lang === 'vi' ? 'Tổng số bộ trên sơ đồ' : 'Total sets'}</div>
              <div className="metric-tile-val">{result.totalSetsOnMarker}</div>
              <div className="metric-tile-sub">{result.placements.length} {lang === 'vi' ? 'chi tiết đã đặt' : 'placed pieces'}</div>
            </div>
            <div className="metric-tile" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <button
                type="button"
                className="btn btn-navy"
                onClick={() => onInspectRatioMarker(result)}
              >
                {lang === 'vi' ? 'Mở & chỉnh tay trong CAD →' : 'Open in CAD →'}
              </button>
            </div>
          </div>

          {/* Instant Inline Live SVG Preview right inside Ratio Tab! */}
          <div className="ratio-preview-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, fontSize: 12, color: 'var(--ink-2)' }}>
              <strong>{lang === 'vi' ? 'Xem trước sơ đồ trực tiếp' : 'Live marker preview'}</strong>
              <span>x = 0 → {num(lang, result.lengthM, 3)} m · W = {dataset.W} mm</span>
            </div>
            <svg
              viewBox={`-20 -20 ${Math.max(400, result.lengthMm + 60)} ${dataset.W + 40}`}
              style={{ width: '100%', maxHeight: 240, display: 'block' }}
            >
              <rect x="0" y="0" width={result.lengthMm} height={dataset.W} fill="var(--card-solid)" stroke="var(--navy)" strokeWidth="4" />
              {result.placements.map((pl) => {
                const pts = pl.vertices.map(([x, y]) => `${x},${dataset.W - y}`).join(' ');
                const [v0x, v0y] = pl.vertices[0];
                return (
                  <g key={pl.uid}>
                    <polygon
                      points={pts}
                      fill={SIZE_FILL[pl.size] ?? 'rgba(7,29,60,0.22)'}
                      stroke={SIZE_STROKE[pl.size] ?? '#071d3c'}
                      strokeWidth="3"
                    />
                    <circle cx={v0x} cy={dataset.W - v0y} r="8" fill="#dc2626" />
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}
    </section>
  );
};
