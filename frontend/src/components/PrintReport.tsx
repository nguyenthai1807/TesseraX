import React from 'react';
import type { CuttingPlanOption, InputDataset, Lang } from '../types/cutting';
import { num, pick, say } from '../i18n/text';
import { SIZE_FILL, SIZE_STROKE } from './CadViewer';

interface PrintReportProps {
  dataset: InputDataset;
  datasetName: string;
  option: CuttingPlanOption;
  lang: Lang;
}

/** Paper version of the selected plan. Hidden on screen, the only thing shown when printing. */
export const PrintReport: React.FC<PrintReportProps> = ({ dataset, datasetName, option, lang }) => {
  const L = pick(lang);
  const n = (v: number, digits: number) => num(lang, v, digits);
  const m = option.metrics;
  const sizes = Object.keys(m.perSizeConsumptionMPerPc);
  const order = Object.entries(dataset.order).map(([size, qty]) => `${size}: ${qty}`).join(' · ');
  const metrics: [string, string][] = [
    [L('Số lượng sơ đồ', 'Markers'), String(m.markerCount)],
    [L('Số bàn trải', 'Spreads'), String(m.spreadCount)],
    [L('Chiều dài từng sơ đồ', 'Marker lengths'), m.markerLengthsM.map((x) => `#${x.marker_id}: ${n(x.lengthM, 3)} m`).join(' · ')],
    [L('Hiệu suất chung', 'Overall efficiency'), `${n(m.overallEfficiencyPct, 2)}%`],
    [L('Tổng lượng vải sử dụng', 'Total fabric used'), `${n(m.totalFabricUsedM, 2)} m`],
    [
      L('Định mức bình quân', 'Average consumption'),
      `${n(m.avgConsumptionMPerPc, 4)} ${L('m/sp', 'm/pc')} (${sizes.map((s) => `${s}: ${n(m.perSizeConsumptionMPerPc[s], 3)}`).join(' · ')})`,
    ],
    [L('Lượng vải thừa', 'Fabric waste'), `${n(m.totalWasteM, 2)} m`],
    [L('Thời gian xử lý', 'Processing time'), `${n(m.processingTimeMin * 60, 1)} ${L('giây', 'seconds')}`],
  ];

  return (
    <article className="print-report" lang={lang}>
      <h1>{L('Báo cáo kế hoạch cắt', 'Cutting plan report')}</h1>
      <p>
        {L('Mã hàng', 'Dataset')}: <strong>{datasetName.replace(/\.json$/i, '')}</strong> · {L('Khổ vải', 'Fabric width')}: {dataset.W} mm · {L('Đơn hàng', 'Order')}: {order}
      </p>
      <p>
        {say(lang, option.name)} · {option.verification.valid ? L('Hợp lệ (0 lỗi)', 'Valid (0 errors)') : `${L('Chưa hợp lệ', 'Invalid')} (${option.verification.errors.length} ${L('lỗi', 'errors')})`}
      </p>

      <h2>{L('Chỉ tiêu hiệu suất', 'Performance metrics')}</h2>
      <table>
        <tbody>
          {metrics.map(([label, value]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{value}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>{L('Kế hoạch cắt', 'Cutting plan')}</h2>
      <table>
        <thead>
          <tr>
            <th>{L('Sơ đồ', 'Marker')}</th>
            {sizes.map((s) => (
              <th key={s}>{s}</th>
            ))}
            <th>{L('Tổng bộ', 'Sets')}</th>
            <th>{L('Các bàn trải (lớp)', 'Spreads (layers)')}</th>
            <th>{L('Tổng lớp', 'Total layers')}</th>
            <th>{L('Dài (m)', 'Length (m)')}</th>
            <th>{L('Hiệu suất', 'Efficiency')}</th>
            <th>{L('Vải (m)', 'Fabric (m)')}</th>
          </tr>
        </thead>
        <tbody>
          {option.markers.map((mk) => (
            <tr key={mk.marker_id}>
              <td>#{mk.marker_id}</td>
              {sizes.map((s) => (
                <td key={s}>{mk.sizeRatio[s] ?? 0}</td>
              ))}
              <td>{mk.totalSetsOnMarker}</td>
              <td>{mk.spreads.join(', ')}</td>
              <td>{mk.totalLayers}</td>
              <td>{n(mk.lengthM, 3)}</td>
              <td>{n(mk.efficiencyPct, 2)}%</td>
              <td>{n(mk.lengthM * mk.totalLayers, 2)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>{L('Sơ đồ', 'Markers')}</h2>
      {option.markers.map((mk) => (
        <figure key={mk.marker_id}>
          <figcaption>
            {L('Sơ đồ', 'Marker')} #{mk.marker_id} · {n(mk.lengthM, 3)} m · {n(mk.efficiencyPct, 2)}% · {mk.totalLayers} {L('lớp', mk.totalLayers === 1 ? 'layer' : 'layers')}
          </figcaption>
          <svg viewBox={`0 0 ${mk.lengthMm} ${dataset.W}`}>
            <rect width={mk.lengthMm} height={dataset.W} fill="#fff" stroke="#071d3c" strokeWidth={6} />
            {mk.placements.map((p) => (
              <polygon
                key={p.uid}
                points={p.vertices.map(([x, y]) => `${x},${dataset.W - y}`).join(' ')}
                fill={SIZE_FILL[p.size] ?? 'rgba(7, 29, 60, 0.2)'}
                stroke={SIZE_STROKE[p.size] ?? '#071d3c'}
                strokeWidth={3}
              />
            ))}
          </svg>
        </figure>
      ))}
    </article>
  );
};
