import React from 'react';
import type { CuttingPlanOption, Lang } from '../types/cutting';
import { DICT } from '../i18n/translations';
import { num, pick, say } from '../i18n/text';

interface PlanComparisonProps {
  lang: Lang;
  options: CuttingPlanOption[];
  selectedOptionId: string;
  selectedMarkerId: number;
  onSelectOption: (id: string) => void;
  onOpenMarkerInCad: (markerId: number) => void;
}

export const PlanComparison: React.FC<PlanComparisonProps> = ({
  lang,
  options,
  selectedOptionId,
  selectedMarkerId,
  onSelectOption,
  onOpenMarkerInCad,
}) => {
  const t = DICT[lang];
  const L = pick(lang);
  if (options.length === 0) return null;

  const selected = options.find((o) => o.id === selectedOptionId) ?? options[0];
  const m = selected.metrics;
  const p = selected.proposedConstraints;
  const sizes = Object.keys(m.perSizeConsumptionMPerPc);

  return (
    <>
      {/* 8 Easy-to-Read Factory Metrics + Clean >=3 Plan Switcher + 3 Proposed Limits */}
      <section className="card">
        <div className="card-header">
          <h2 className="section-title">{t.metricsTitle}</h2>
          <span className="badge badge-navy">{say(lang, selected.name)}</span>
        </div>

        {/* Clean >=3 Feasible Plan Selector (auto-picks best efficiency) */}
        {options.length > 1 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
            {options.map((opt) => {
              const isSel = opt.id === selected.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`btn btn-sm ${isSel ? 'btn-navy' : ''}`}
                  onClick={() => onSelectOption(opt.id)}
                >
                  {say(lang, opt.name)} · {num(lang, opt.metrics.overallEfficiencyPct, 2)}% ({opt.markers.length} {L('sơ đồ', 'markers')})
                </button>
              );
            })}
          </div>
        )}

        {/* 3 Proposed / Applied Limits (Slide 13 & 14 requirement) */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            marginBottom: 14,
            padding: '10px 12px',
            borderRadius: 12,
            background: 'var(--surface-2)',
            border: '1px solid var(--line)',
            fontSize: 'var(--fs-small)',
          }}
        >
          <span style={{ fontWeight: 700, color: 'var(--navy)', marginRight: 4 }}>
            {L('3 giới hạn đề xuất:', '3 proposed limits:')}
          </span>
          <span>
            {L('Số lớp tối đa', 'Max plies')}: <strong>{p.maxLayers}</strong>{' '}
            ({p.userProvided.maxLayers ? L('đã nhập', 'input') : L('đề xuất', 'auto')})
          </span>
          <span>·</span>
          <span>
            {L('Số bộ / sơ đồ', 'Max sets/marker')}: <strong>{p.maxSetsPerMarker}</strong>{' '}
            ({p.userProvided.maxSetsPerMarker ? L('đã nhập', 'input') : L('đề xuất', 'auto')})
          </span>
          <span>·</span>
          <span>
            {L('Chiều dài bàn cắt', 'Table length')}: <strong>{num(lang, p.maxMarkerLengthMm, 0)} mm</strong>{' '}
            ({p.userProvided.maxMarkerLengthMm ? L('đã nhập', 'input') : L('đề xuất', 'auto')})
          </span>
        </div>

        <div className="grid-4">
          <div className="metric-tile">
            <div className="metric-tile-label">{t.m1}</div>
            <div className="metric-tile-val">{m.markerCount}</div>
            <div className="metric-tile-sub">{L('Số mẫu sơ đồ cần in', 'Distinct marker layouts')}</div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t.m2}</div>
            <div className="metric-tile-val">{m.spreadCount}</div>
            <div className="metric-tile-sub">{L('Tổng số lần trải vải', 'Total fabric spreads')}</div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t.m3}</div>
            <div className="metric-tile-val" style={{ fontSize: 'var(--fs-lead)' }}>
              {m.markerLengthsM.map((x) => `#${x.marker_id}:\u00a0${num(lang, x.lengthM, 2)}\u00a0m`).slice(0, 3).join(' · ')}
            </div>
            <div className="metric-tile-sub">{L('Chiều dài mỗi bàn trải', 'Length of each marker')}</div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t.m4}</div>
            <div className="metric-tile-val" style={{ color: 'var(--pass)' }}>
              {num(lang, m.overallEfficiencyPct, 2)}%
            </div>
            <div className="metric-tile-sub">{L('Tỷ lệ mặt vải dùng được', 'Usable fabric ratio')}</div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t.m5}</div>
            <div className="metric-tile-val">{num(lang, m.totalFabricUsedM, 2)} m</div>
            <div className="metric-tile-sub">{L('Tổng số mét vải cần xuất kho', 'Total fabric required')}</div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t.m6}</div>
            <div className="metric-tile-val">{num(lang, m.avgConsumptionMPerPc, 3)}{L(' m/áo', ' m/pc')}</div>
            <div className="metric-tile-sub">
              {sizes.map((sz) => `${sz}: ${num(lang, m.perSizeConsumptionMPerPc[sz], 2)}`).join(' · ')}
            </div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t.m7}</div>
            <div className="metric-tile-val" style={{ color: 'var(--red)' }}>
              {num(lang, m.totalWasteM, 2)} m
            </div>
            <div className="metric-tile-sub">{L('Phần vải vụn còn lại', 'Remaining fabric offcuts')}</div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t.m8}</div>
            <div className="metric-tile-val">{num(lang, m.processingTimeMin, 2)}{L(' phút', ' min')}</div>
            <div className="metric-tile-sub">
              {num(lang, m.processingTimeMin * 60, 1)}{L(' giây xử lý', ' sec runtime')}
            </div>
          </div>
        </div>
      </section>

      {/* Marker Breakdown Table */}
      <section className="card">
        <div className="card-header">
          <h2 className="section-title">{L('Chi tiết từng bàn cắt', 'Spread breakdown')}</h2>
          <span style={{ fontSize: 'var(--fs-small)', color: 'var(--ink-2)' }}>
            {L('Bấm Xem trên bản vẽ để kéo chỉnh từng mảnh', 'Click View layout to adjust pieces')}
          </span>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{L('Sơ đồ', 'Marker')}</th>
                {sizes.map((sz) => (
                  <th key={sz}>{sz}</th>
                ))}
                <th>{L('Số lớp trải', 'Layers')}</th>
                <th>{L('Chiều dài', 'Length')}</th>
                <th>{L('Hiệu suất', 'Efficiency')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {selected.markers.map((mk) => {
                const isCurr = mk.marker_id === selectedMarkerId;
                return (
                  <tr key={mk.marker_id} style={isCurr ? { background: 'rgba(13, 159, 110, 0.08)' } : undefined}>
                    <td><strong>#{mk.marker_id}</strong></td>
                    {sizes.map((sz) => (
                      <td key={sz}>{mk.sizeRatio[sz] ?? 0}</td>
                    ))}
                    <td>{mk.totalLayers} ({mk.spreads.join(' + ')})</td>
                    <td>{num(lang, mk.lengthM, 2)} m</td>
                    <td style={{ fontWeight: 700, color: 'var(--pass)' }}>{num(lang, mk.efficiencyPct, 2)}%</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onOpenMarkerInCad(mk.marker_id)}
                      >
                        {L('Xem trên bản vẽ', 'View layout')}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
};
