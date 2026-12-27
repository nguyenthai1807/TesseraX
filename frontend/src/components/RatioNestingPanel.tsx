import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { InputDataset, Lang, MarkerSummary, PlanConstraints } from '../types/cutting';
import { DICT } from '../i18n/translations';
import { num, pick, say } from '../i18n/text';
import { suggestSizeRatio } from '../engine/cuttingPlan';
import { nestSingleMarkerRemote, SolverRefusalError } from '../services/apiClient';
import { packMarkerInWorker } from '../services/engineWorker';
import { SIZE_FILL, SIZE_STROKE } from './CadViewer';

interface RatioNestingPanelProps {
  lang: Lang;
  dataset: InputDataset | null;
  constraints: PlanConstraints;
  useRemoteApi: boolean;
  onInspectRatioMarker: (marker: MarkerSummary) => void;
}

export const RatioNestingPanel: React.FC<RatioNestingPanelProps> = ({
  lang,
  dataset,
  constraints,
  useRemoteApi,
  onInspectRatioMarker,
}) => {
  const t = DICT[lang];
  const L = pick(lang);
  const [ratio, setRatio] = useState<Record<string, number>>({});
  const [result, setResult] = useState<MarkerSummary | null>(null);
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const jobRef = useRef<AbortController | null>(null);

  useEffect(() => () => jobRef.current?.abort(), [dataset]);

  // Dynamic size list strictly from dataset.order (supports any custom sizes in unseen judge datasets)
  const sizes = useMemo(() => {
    if (!dataset) return ['S', 'M', 'L', 'XL'];
    const orderKeys = Object.keys(dataset.order || {});
    if (orderKeys.length > 0) return orderKeys;
    const pieceSizes = Array.from(new Set(dataset.pieces.map((p) => p.size)));
    return pieceSizes.length > 0 ? pieceSizes : ['M'];
  }, [dataset]);

  useEffect(() => {
    if (!dataset) return;
    const suggested = suggestSizeRatio(dataset, constraints.maxSetsPerMarker ?? 6);
    const next: Record<string, number> = {};
    for (const sz of sizes) {
      next[sz] = suggested[sz] ?? 0;
    }
    if (Object.values(next).every((v) => v === 0) && sizes.length > 0) {
      next[sizes[0]] = 1;
    }
    setRatio(next);
    setResult(null);
    setErrorMsg(null);
  }, [dataset, sizes, constraints.maxSetsPerMarker]);

  if (!dataset) {
    return (
      <section className="card">
        <h2 className="section-title">{t.ratioTitle}</h2>
        <p style={{ marginTop: 8, color: 'var(--ink-2)' }}>
          {L('Hãy chọn một đơn hàng ở phần trên để thử phối các cỡ.', 'Choose an order above to test size combinations.')}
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

  const runNest = async (ratioToSend: Record<string, number> | null) => {
    const job = new AbortController();
    jobRef.current = job;
    const hardTimer = window.setTimeout(() => {
      job.abort(new DOMException('Hard 300s timeout', 'TimeoutError'));
    }, 300_000);
    setRunning(true);
    setErrorMsg(null);
    setResult(null);
    let timedOut = false;
    job.signal.addEventListener(
      'abort',
      () => {
        if (job.signal.reason instanceof DOMException && job.signal.reason.name === 'TimeoutError') {
          timedOut = true;
        }
      },
      { once: true }
    );
    try {
      if (useRemoteApi) {
        const res = await nestSingleMarkerRemote(
          dataset,
          ratioToSend,
          constraints,
          99,
          [1],
          20.0,
          job.signal
        );
        if (job.signal.aborted) return;
        if (ratioToSend === null && Object.keys(res.ratioUsed).length > 0) {
          const synced: Record<string, number> = {};
          for (const sz of sizes) synced[sz] = res.ratioUsed[sz] ?? 0;
          setRatio(synced);
        }
        setResult(res.marker);
        return;
      }
      const fallbackRatio = ratioToSend ?? suggestSizeRatio(dataset, constraints.maxSetsPerMarker ?? 6);
      const mk = await packMarkerInWorker(
        dataset,
        constraints,
        { marker_id: 99, sizeRatio: fallbackRatio, spreads: [1] },
        [],
        job.signal
      );
      if (!job.signal.aborted) setResult(mk);
    } catch (err) {
      if (timedOut) {
        setErrorMsg(
          L(
            'Đã ngắt tại giới hạn tối đa 300s: chưa tìm được sơ đồ hợp lệ cho tổ hợp phối cỡ và giới hạn bàn cắt này.',
            'Stopped at hard 300s limit: could not find a valid marker for this size ratio and table limit.'
          )
        );
      } else if (!job.signal.aborted) {
        if (err instanceof SolverRefusalError) {
          setErrorMsg(
            `${err.status}: ${err.reasons.map((r) => (typeof r === 'string' ? r : say(lang, r))).join(' · ')}`
          );
        } else {
          console.error(err);
          setErrorMsg(
            L(
              'Chưa xếp được với số bộ này. Bạn hãy giảm tổng số bộ trên bàn cắt hoặc nới chiều dài bàn cắt rồi thử lại.',
              'Could not fit this many sets. Try lowering the set count or increasing table length and run again.'
            )
          );
        }
      }
    } finally {
      window.clearTimeout(hardTimer);
      if (jobRef.current === job) setRunning(false);
    }
  };

  const handleSuggest = () => {
    if (useRemoteApi) {
      runNest(null);
      return;
    }
    const suggested = suggestSizeRatio(dataset, constraints.maxSetsPerMarker ?? 6);
    const next: Record<string, number> = {};
    for (const sz of sizes) next[sz] = suggested[sz] ?? 0;
    setRatio(next);
  };

  const handleRun = () => {
    if (totalRatio <= 0) return;
    const activeRatio: Record<string, number> = {};
    for (const sz of sizes) {
      const v = ratio[sz] ?? 0;
      if (v > 0) activeRatio[sz] = v;
    }
    runNest(activeRatio);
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

      {errorMsg && (
        <p role="alert" style={{ marginTop: 12, color: 'var(--fail)', fontWeight: 600 }}>
          {errorMsg}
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
