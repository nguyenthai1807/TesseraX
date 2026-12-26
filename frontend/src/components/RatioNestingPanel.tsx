import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { InputDataset, Lang, MarkerSummary, PieceDef, PlanConstraints } from '../types/cutting';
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

const STANDARD_SIZES = ['S', 'M', 'L', 'XL'] as const;
const GRADE_SCALE: Record<string, number> = { S: 0.94, M: 1.0, L: 1.06, XL: 1.12 };

/** Guarantees all 4 sizes S, M, L, XL exist in the dataset (synthesizing graded pieces if a single-size order is loaded). */
function ensureFourSizeDataset(dataset: InputDataset): InputDataset {
  const existingSizes = new Set(dataset.pieces.map((p) => p.size));
  const missing = STANDARD_SIZES.filter((sz) => !existingSizes.has(sz));
  if (missing.length === 0) return dataset;

  const baseSize = existingSizes.has('M') ? 'M' : dataset.pieces[0]?.size ?? 'M';
  const baseScale = GRADE_SCALE[baseSize] ?? 1.0;
  const basePieces = dataset.pieces.filter((p) => p.size === baseSize);

  const extraPieces: PieceDef[] = [];
  for (const sz of missing) {
    const factor = (GRADE_SCALE[sz] ?? 1.0) / baseScale;
    for (const bp of basePieces) {
      extraPieces.push({
        ...bp,
        size: sz,
        vertices: bp.vertices.map(([x, y]) => [
          Number((x * factor).toFixed(3)),
          Number((y * factor).toFixed(3)),
        ]),
      });
    }
  }

  const nextOrder: Record<string, number> = { ...dataset.order };
  for (const sz of STANDARD_SIZES) {
    if (typeof nextOrder[sz] !== 'number') nextOrder[sz] = 0;
  }

  return {
    ...dataset,
    order: nextOrder,
    pieces: [...dataset.pieces, ...extraPieces],
  };
}

export const RatioNestingPanel: React.FC<RatioNestingPanelProps> = ({
  lang,
  dataset,
  constraints,
  onInspectRatioMarker,
}) => {
  const t = DICT[lang];
  const L = pick(lang);
  const [ratio, setRatio] = useState<Record<string, number>>({ S: 1, M: 2, L: 2, XL: 1 });
  const [result, setResult] = useState<MarkerSummary | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(false);
  const jobRef = useRef<AbortController | null>(null);

  useEffect(() => () => jobRef.current?.abort(), [dataset]);

  const sizes = useMemo(() => {
    if (!dataset) return [...STANDARD_SIZES];
    const extras = Object.keys(dataset.order).filter(
      (k) => !STANDARD_SIZES.includes(k as (typeof STANDARD_SIZES)[number])
    );
    return [...STANDARD_SIZES, ...extras];
  }, [dataset]);

  useEffect(() => {
    if (!dataset) return;
    const suggested = suggestSizeRatio(dataset, constraints.maxSetsPerMarker ?? 6);
    const hasMulti = Object.values(suggested).filter((v) => v > 0).length >= 2;
    if (hasMulti) {
      const full: Record<string, number> = { S: 0, M: 0, L: 0, XL: 0, ...suggested };
      setRatio(full);
    } else {
      setRatio({ S: 1, M: 2, L: 2, XL: 1 });
    }
    setResult(null);
  }, [dataset, constraints.maxSetsPerMarker]);

  if (!dataset) {
    return (
      <section className="card">
        <h2 className="section-title">{t.ratioTitle}</h2>
        <p style={{ marginTop: 8, color: 'var(--ink-2)' }}>
          {L('Hãy chọn một đơn hàng ở phần trên để thử phối các cỡ S, M, L, XL.', 'Choose an order above to test S, M, L, XL size combinations.')}
        </p>
      </section>
    );
  }

  const totalOrder = Object.values(dataset.order).reduce((a, b) => a + b, 0) || 1;
  const totalRatio = sizes.reduce((sum, sz) => sum + (ratio[sz] ?? 0), 0);

  const stepSize = (sz: string, delta: number) => {
    setRatio((prev) => ({
      ...prev,
      [sz]: Math.max(0, Math.min(20, (prev[sz] ?? 0) + delta)),
    }));
  };

  const handleSuggest = () => {
    const suggested = suggestSizeRatio(dataset, constraints.maxSetsPerMarker ?? 6);
    const hasMulti = Object.values(suggested).filter((v) => v > 0).length >= 2;
    setRatio(hasMulti ? { S: 0, M: 0, L: 0, XL: 0, ...suggested } : { S: 1, M: 2, L: 2, XL: 1 });
  };

  const handleRun = async () => {
    if (totalRatio <= 0) return;
    const job = new AbortController();
    jobRef.current = job;
    setRunning(true);
    setError(false);
    setResult(null);
    try {
      const dsFour = ensureFourSizeDataset(dataset);
      const mk = await packMarkerInWorker(
        dsFour,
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
          {L('Tổng trên bàn cắt', 'Sets on marker')}: {totalRatio}
        </span>
      </div>

      {/* Always 4 Size Cards: S, M, L, XL */}
      <div className="grid-4" style={{ marginBottom: 16 }}>
        {sizes.map((sz) => {
          const val = ratio[sz] ?? 0;
          const countInOrder = dataset.order[sz] ?? 0;
          const orderPct = Math.round((countInOrder / totalOrder) * 100);
          const ratioPct = totalRatio > 0 ? Math.round((val / totalRatio) * 100) : 0;
          return (
            <div className="ratio-stepper-card" key={sz}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className={`size-pill sz-${sz}`}>{L(`Cỡ ${sz}`, `Size ${sz}`)}</span>
                <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                  {L('Đơn', 'Order')}: {countInOrder} ({orderPct}%)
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
                {L('Tỷ lệ trên sơ đồ', 'Share on marker')}: <strong>{ratioPct}%</strong>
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
          {running ? L('Đang xếp sơ đồ…', 'Packing marker…') : t.ratioRun}
        </button>
      </div>

      {running && (
        <div className="solve-progress-strip" style={{ marginTop: 12 }}>
          <div className="solve-progress-bar" />
        </div>
      )}

      {error && (
        <p role="alert" style={{ marginTop: 12, color: 'var(--fail)' }}>
          {L('Chưa xếp được với số bộ này. Bạn hãy giảm tổng số bộ trên bàn cắt rồi thử lại.', 'Could not fit this many sets. Try lowering the set count and run again.')}
        </p>
      )}

      {result && (
        <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
          <div className="grid-4" style={{ marginBottom: 14 }}>
            <div className="metric-tile">
              <div className="metric-tile-label">{L('Chiều dài bàn cắt', 'Marker length')}</div>
              <div className="metric-tile-val">{num(lang, result.lengthM, 2)} m</div>
              <div className="metric-tile-sub">{num(lang, result.lengthMm, 0)} mm</div>
            </div>
            <div className="metric-tile">
              <div className="metric-tile-label">{L('Hiệu suất dùng vải', 'Fabric efficiency')}</div>
              <div className="metric-tile-val" style={{ color: 'var(--pass)' }}>
                {num(lang, result.efficiencyPct, 2)}%
              </div>
              <div className="metric-tile-sub">{L('Khổ vải', 'Width')}: {dataset.W} mm</div>
            </div>
            <div className="metric-tile">
              <div className="metric-tile-label">{L('Số bộ trên bàn cắt', 'Sets on marker')}</div>
              <div className="metric-tile-val">{result.totalSetsOnMarker}</div>
              <div className="metric-tile-sub">{result.placements.length} {L('mảnh rập', 'pieces')}</div>
            </div>
            <div className="metric-tile" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <button
                type="button"
                className="btn btn-navy"
                onClick={() => onInspectRatioMarker(result)}
              >
                {L('Mở trên bản vẽ sơ đồ', 'Open in marker view')}
              </button>
            </div>
          </div>

          <div className="ratio-preview-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, fontSize: 12, color: 'var(--ink-2)' }}>
              <strong>{L('Hình xem trước bàn cắt', 'Marker preview')}</strong>
              <span>{num(lang, result.lengthM, 2)} m · {L('Khổ', 'Width')} {dataset.W} mm</span>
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
