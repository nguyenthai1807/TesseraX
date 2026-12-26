import React from 'react';
import type { CuttingPlanOption, Lang } from '../types/cutting';
import { DICT } from '../i18n/translations';
import { num, pick, say } from '../i18n/text';
import { IconAlert, IconCheck } from './Icons';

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
  const pc = selected.proposedConstraints;
  const sizes = Object.keys(m.perSizeConsumptionMPerPc);
  const worstFabricM = Math.max(...options.map((o) => o.metrics.totalFabricUsedM));

  return (
    <>
      {/* >= 3 Feasible Plan Cards */}
      <section className="card">
        <div className="card-header">
          <h2 className="section-title">{t.plansTitle} · {options.length}</h2>
          <span className={`badge ${selected.verification.valid ? 'badge-pass' : 'badge-fail'}`}>
            {selected.verification.valid ? <IconCheck size={14} /> : <IconAlert size={14} />}
            {selected.verification.valid ? t.validBadge : `${t.invalidBadge} (${selected.verification.errors.length})`}
          </span>
        </div>

        <div className="grid-3 strategies">
          {options.map((opt) => (
            <div
              key={opt.id}
              className={`plan-card ${opt.id === selected.id ? 'selected' : ''}`}
              onClick={() => onSelectOption(opt.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') onSelectOption(opt.id);
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <strong style={{ color: 'var(--navy)', fontFamily: 'var(--display)' }}>{say(lang, opt.name).split(' · ').pop()}</strong>
                {opt.isBest && opt.verification.valid && <span className="badge badge-best">{t.bestBadge}</span>}
              </div>

              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                <span className="plan-eff">{num(lang, opt.metrics.overallEfficiencyPct, 2)}%</span>
                <span style={{ fontSize: 'var(--fs-small)', color: 'var(--ink-2)' }}>
                  {num(lang, opt.metrics.totalFabricUsedM, 2)} m
                </span>
              </div>

              <div className="meters">
                <progress aria-label={t.m4} max={100} value={opt.metrics.overallEfficiencyPct}/>
                <progress aria-label={t.m5} max={Math.max(1,...options.map(o=>o.metrics.totalFabricUsedM))} value={opt.metrics.totalFabricUsedM}/>
              </div>
              <p style={{ fontSize: 'var(--fs-small)', color: 'var(--ink-2)' }}>{say(lang, opt.description)}</p>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span className={`badge ${opt.verification.valid ? 'badge-pass' : 'badge-fail'}`}>
                  {opt.verification.valid ? (lang==='vi'?'Đúng 100% đơn hàng':'Exact order') : `${opt.verification.errors.length} ${lang==='vi'?'lỗi':'errors'}`}
                </span>
                {worstFabricM - opt.metrics.totalFabricUsedM > 0.05 && (
                  <span className="badge badge-pass">
                    {lang === 'vi' ? 'Tiết kiệm' : 'Saves'} +{num(lang, worstFabricM - opt.metrics.totalFabricUsedM, 2)} m
                  </span>
                )}
                <span className="badge badge-navy">
                  {lang==='vi'?'Vải thừa':'Waste'}: {num(lang, opt.metrics.totalWasteM, 2)} m
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Auto-proposed vs user-entered constraints */}
        <details><summary>{lang==='vi'?'Giới hạn áp dụng':'Applied limits'}</summary><div style={{ marginTop: 14, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', fontSize: 'var(--fs-small)' }}>
          <strong style={{ color: 'var(--navy)' }}>{lang==='vi'?'Giá trị giới hạn đang áp dụng':'Applied constraints'}:</strong>
          <span className="badge badge-navy">
            {lang==='vi'?'Số lớp tối đa/bàn':'Max layers'}: {pc.maxLayers} ({pc.userProvided.maxLayers ? (lang==='vi'?'Nhập tay':'Manual') : L('Tự động', 'Auto')})
          </span>
          <span className="badge badge-navy">
            {lang==='vi'?'Số bộ tối đa/sơ đồ':'Max sets'}: {pc.maxSetsPerMarker} ({pc.userProvided.maxSetsPerMarker ? (lang==='vi'?'Nhập tay':'Manual') : L('Tự động', 'Auto')})
          </span>
          <span className="badge badge-navy">
            {lang==='vi'?'Chiều dài bàn cắt':'Table length'}: {num(lang, pc.maxMarkerLengthMm / 1000, 3)} m ({pc.userProvided.maxMarkerLengthMm ? (lang==='vi'?'Nhập tay':'Manual') : L('Tự động', 'Auto')})
          </span>
        </div>
      </details></section>

      {/* 8 Mandatory Metrics */}
      <section className="card">
        <div className="card-header">
          <h2 className="section-title">{t.metricsTitle}</h2>
          <span className="badge badge-navy">{say(lang, selected.name)}</span>
        </div>

        <div className="grid-4">
          <div className="metric-tile">
            <div className="metric-tile-label">{t.m1}</div>
            <div className="metric-tile-val">{m.markerCount}</div>
            <div className="metric-tile-sub">{lang==='vi'?'Số sơ đồ khác nhau trong phương án':'Distinct markers'}</div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t.m2}</div>
            <div className="metric-tile-val">{m.spreadCount}</div>
            <div className="metric-tile-sub">{lang==='vi'?'Tổng số lần trải vải để cắt':'Total spreads'}</div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t.m3}</div>
            <div className="metric-tile-val" style={{ fontSize: 'var(--fs-lead)' }}>
              {m.markerLengthsM.map((x) => `#${x.marker_id}:\u00a0${num(lang, x.lengthM, 2)}\u00a0m`).slice(0, 3).join(' · ')}
            </div>
            <div className="metric-tile-sub">{lang==='vi'?'Đo từ x = 0 đến điểm xa nhất (xem bảng dưới)':'From x = 0 to the last vertex'}</div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t.m4}</div>
            <div className="metric-tile-val" style={{ color: 'var(--pass)' }}>
              {num(lang, m.overallEfficiencyPct, 2)}%
            </div>
            <div className="metric-tile-sub">{lang==='vi'?'Hiệu suất chung toàn đơn hàng':'Order efficiency'}</div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t.m5}</div>
            <div className="metric-tile-val">{num(lang, m.totalFabricUsedM, 2)} m</div>
            <div className="metric-tile-sub">{lang==='vi'?'Σ (chiều dài sơ đồ × số lớp)':'Σ (length × layers)'}</div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t.m6}</div>
            <div className="metric-tile-val">{num(lang, m.avgConsumptionMPerPc, 4)}{lang==='vi'?' m/sp':' m/pc'}</div>
            <div className="metric-tile-sub">
              {sizes.map((sz) => `${sz}: ${num(lang, m.perSizeConsumptionMPerPc[sz], 3)}`).join(' · ')}
            </div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t.m7}</div>
            <div className="metric-tile-val" style={{ color: 'var(--red)' }}>
              {num(lang, m.totalWasteM, 2)} m
            </div>
            <div className="metric-tile-sub">{lang==='vi'?'Phần vải ngoài chi tiết trên mọi lớp':'Unused fabric across all layers'}</div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t.m8}</div>
            <div className="metric-tile-val">{num(lang, m.processingTimeMin, 4)}{lang==='vi'?' phút':' min'}</div>
            <div className="metric-tile-sub">({num(lang, m.processingTimeMin * 60, 2)}{lang==='vi'?' giây':' sec'})</div>
          </div>
        </div>

        {/* Formula Explainer (annotated per ckw-design guidelines) */}
        <div className="formula-box" style={{ marginTop: 14 }}>
          <div><strong>{lang==='vi'?'Hiệu suất chung':'Overall efficiency'}</strong> = (Σ {lang==='vi'?'Diện tích chi tiết mọi lớp':'Piece area across layers'}) ÷ (Σ (Lᵢ × nᵢ) × W) × 100</div>
          <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--ink-2)', marginTop: 4, fontFamily: 'var(--sans)' }}>
            {lang==='en'?<>• <strong>Lᵢ</strong>: length of marker i (from x = 0 to max_x) · <strong>nᵢ</strong>: total layers of marker i · <strong>W</strong>: fixed fabric width · Ranking: (1) fewer incomplete sets → (2) higher efficiency → (3) shorter time when the difference is ≤ 1 cm.</>:<>• <strong>Lᵢ</strong>: chiều dài sơ đồ thứ i (tính từ x = 0 đến max_x) · <strong>nᵢ</strong>: tổng số lớp trải của sơ đồ i · <strong>W</strong>: khổ vải cố định · Xếp hạng: (1) ít bộ lỗi hơn → (2) hiệu suất cao hơn → (3) thời gian ngắn hơn khi chênh ≤ 1 cm.</>}
          </div>
        </div>
      </section>

      {/* Marker Breakdown Table */}
      <section className="card">
        <div className="card-header">
          <h2 className="section-title">{lang==='vi'?'Bảng kế hoạch cắt chi tiết':'Cutting plan'}</h2>
          <span style={{ fontSize: 'var(--fs-small)', color: 'var(--ink-2)' }}>
            {lang==='vi'?'Bấm ':'Click '}<strong>{lang==='vi'?'Xem & Chỉnh CAD':'Edit in CAD'}</strong> {lang==='vi'?'ở bất kỳ sơ đồ nào để mở bản vẽ chi tiết':'to inspect a marker'}
          </span>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{lang==='vi'?'Sơ đồ':'Marker'}</th>
                {sizes.map((sz) => (
                  <th key={sz}>{sz}</th>
                ))}
                <th>{lang==='vi'?'Tổng bộ':'Sets'}</th>
                <th>{lang==='vi'?'Các bàn trải (lớp)':'Spreads (layers)'}</th>
                <th>{lang==='vi'?'Tổng lớp':'Layers'}</th>
                <th>{lang==='vi'?'Dài sơ đồ (m)':'Length (m)'}</th>
                <th>{lang==='vi'?'Hiệu suất (%)':'Efficiency (%)'}</th>
                <th>{lang==='vi'?'Vải sử dụng (m)':'Fabric (m)'}</th>
                <th>{lang==='vi'?'Thao tác':'Action'}</th>
              </tr>
            </thead>
            <tbody>
              {selected.markers.map((mk) => (
                <tr key={mk.marker_id} className={mk.marker_id === selectedMarkerId ? 'active-row' : ''}>
                  <td><strong>#{mk.marker_id}</strong></td>
                  {sizes.map((sz) => (
                    <td key={sz}>{mk.sizeRatio[sz] ?? 0}</td>
                  ))}
                  <td>{mk.totalSetsOnMarker}</td>
                  <td>[{mk.spreads.join(', ')}]</td>
                  <td><strong>{mk.totalLayers}</strong></td>
                  <td>{num(lang, mk.lengthM, 3)} m</td>
                  <td><strong style={{ color: 'var(--pass)' }}>{num(lang, mk.efficiencyPct, 2)}%</strong></td>
                  <td>{num(lang, mk.lengthM * mk.totalLayers, 2)} m</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-sm btn-navy"
                      onClick={() => onOpenMarkerInCad(mk.marker_id)}
                    >
                      {lang==='vi'?'Xem & Chỉnh CAD':'Edit in CAD'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
};
