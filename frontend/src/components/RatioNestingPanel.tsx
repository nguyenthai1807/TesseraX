import React, { useEffect, useState } from 'react';
import type { InputDataset, Lang, MarkerSummary, PlanConstraints } from '../types/cutting';
import { DICT } from '../i18n/translations';
import { packMarker, suggestSizeRatio } from '../engine/cuttingPlan';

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
  const [ratio, setRatio] = useState<Record<string, number>>({ S: 2, M: 1, L: 1, XL: 1 });
  const [result, setResult] = useState<MarkerSummary | null>(null);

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
        <p style={{ marginTop: 8, color: 'var(--ink-2)' }}>{lang==='vi'?'Vui lòng tải hoặc chọn một bộ dữ liệu JSON ở Tab 1 trước.':'Load an order first.'}</p>
      </section>
    );
  }

  const sizes = Object.keys(dataset.order);

  const handleSuggest = () => {
    setRatio(suggestSizeRatio(dataset, constraints.maxSetsPerMarker ?? 6));
  };

  const handleRun = () => {
    const total = Object.values(ratio).reduce((a, b) => a + b, 0);
    if (total <= 0) return;
    const mk = packMarker(dataset, 99, ratio, [1], constraints);
    setResult(mk);
  };

  return (
    <section className="card">
      <div className="card-header">
        <h2 className="section-title">{t.ratioTitle}</h2>
        <span className="badge badge-navy">{lang==='vi'?'Mục 1.3':'Section 1.3'} · Slide 10</span>
      </div>
      <p style={{ color: 'var(--ink-2)', marginBottom: 14 }}>{t.ratioSub}</p>

      <div className="grid-4" style={{ marginBottom: 14 }}>
        {sizes.map((sz) => (
          <div className="field-group" key={sz}>
            <label className="field-label">
              <span>{lang==='vi'?'Số bộ cỡ':'Sets of size'} {sz}</span>
              <span style={{ color: 'var(--ink-3)' }}>{lang==='vi'?'Đơn:':'Order:'} {dataset.order[sz]}</span>
            </label>
            <input
              type="number"
              min={0}
              max={20}
              className="field-input"
              value={ratio[sz] ?? 0}
              onChange={(e) =>
                setRatio({ ...ratio, [sz]: Math.max(0, Math.floor(Number(e.target.value) || 0)) })
              }
            />
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        <button type="button" className="btn" onClick={handleSuggest}>
          {t.ratioSuggest}
        </button>
        <button type="button" className="btn btn-primary" onClick={handleRun}>
          {t.ratioRun}
        </button>
      </div>

      {result && (
        <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
          <div className="grid-4" style={{ marginBottom: 14 }}>
            <div className="metric-tile">
              <div className="metric-tile-label">{lang==='vi'?'Chiều dài sơ đồ (từ x = 0)':'Length from x = 0'}</div>
              <div className="metric-tile-val">{result.lengthM.toFixed(3)} m</div>
              <div className="metric-tile-sub">{result.lengthMm.toFixed(1)} mm</div>
            </div>
            <div className="metric-tile">
              <div className="metric-tile-label">{lang==='vi'?'Hiệu suất giác sơ đồ':'Marker efficiency'}</div>
              <div className="metric-tile-val" style={{ color: 'var(--pass)' }}>
                {result.efficiencyPct.toFixed(2)}%
              </div>
              <div className="metric-tile-sub">{lang==='vi'?'Khổ vải W':'Width W'} = {dataset.W} mm</div>
            </div>
            <div className="metric-tile">
              <div className="metric-tile-label">{lang==='vi'?'Tổng số bộ trên sơ đồ':'Total sets'}</div>
              <div className="metric-tile-val">{result.totalSetsOnMarker} </div>
              <div className="metric-tile-sub">{result.placements.length} {lang==='vi'?'chi tiết đã đặt':'placed pieces'}</div>
            </div>
            <div className="metric-tile" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <button
                type="button"
                className="btn btn-navy"
                onClick={() => onInspectRatioMarker(result)}
              >
                {lang==='vi'?'Mở sơ đồ này trong CAD Viewer':'Open in CAD'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
