import React from 'react';
import type { CuttingPlanOption, InputDataset, Lang } from '../types/cutting';
import { SIZE_FILL, SIZE_STROKE } from './CadViewer';

interface PrintReportProps {
  dataset: InputDataset;
  datasetName: string;
  option: CuttingPlanOption;
  lang: Lang;
}

/** Paper version of the selected plan. Hidden on screen, the only thing shown when printing. */
export const PrintReport: React.FC<PrintReportProps> = ({ dataset, datasetName, option, lang }) => {
  const vi = lang === 'vi';
  const label = (vietnamese: string, english: string) => vi ? vietnamese : english;
  const num = (v: number, digits: number) =>
    v.toLocaleString(vi ? 'vi-VN' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const m = option.metrics;
  const sizes = Object.keys(m.perSizeConsumptionMPerPc);
  const order = Object.entries(dataset.order).map(([size, qty]) => `${size}: ${qty}`).join(' · ');
  const metrics: [string, string][] = [
    [label('Số lượng sơ đồ', 'Markers'), String(m.markerCount)],
    [label('Số bàn trải', 'Spreads'), String(m.spreadCount)],
    [label('Chiều dài từng sơ đồ', 'Marker lengths'), m.markerLengthsM.map((x) => `#${x.marker_id}: ${num(x.lengthM, 3)} m`).join(' · ')],
    [label('Hiệu suất chung', 'Overall efficiency'), `${num(m.overallEfficiencyPct, 2)}%`],
    [label('Tổng lượng vải sử dụng', 'Total fabric used'), `${num(m.totalFabricUsedM, 2)} m`],
    [
      label('Định mức bình quân', 'Average consumption'),
      `${num(m.avgConsumptionMPerPc, 4)} ${label('m/sp', 'm/pc')} (${sizes.map((s) => `${s}: ${num(m.perSizeConsumptionMPerPc[s], 3)}`).join(' · ')})`,
    ],
    [label('Lượng vải thừa', 'Fabric waste'), `${num(m.totalWasteM, 2)} m`],
    [label('Thời gian xử lý', 'Processing time'), `${num(m.processingTimeMin * 60, 1)} ${label('giây', 'seconds')}`],
  ];

  return (
    <article className="print-report" lang={vi ? 'vi' : 'en'}>
      <h1>{label('Báo cáo kế hoạch cắt', 'Cutting plan report')}</h1>
      <p>
        {label('Mã hàng', 'Dataset')}: <strong>{datasetName.replace(/\.json$/i, '')}</strong> · {label('Khổ vải', 'Fabric width')}: {dataset.W} mm · {label('Đơn hàng', 'Order')}: {order}
      </p>
      <p>
        {vi ? option.name : option.strategyLabel} · {option.verification.valid ? label('Hợp lệ (0 lỗi)', 'Valid (0 errors)') : `${label('Chưa hợp lệ', 'Invalid')} (${option.verification.errors.length} ${label('lỗi', 'errors')})`}
      </p>

      <h2>{label('Chỉ tiêu hiệu suất', 'Performance metrics')}</h2>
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

      <h2>{label('Kế hoạch cắt', 'Cutting plan')}</h2>
      <table>
        <thead>
          <tr>
            <th>{label('Sơ đồ', 'Marker')}</th>
            {sizes.map((s) => (
              <th key={s}>{s}</th>
            ))}
            <th>{label('Tổng bộ', 'Sets')}</th>
            <th>{label('Các bàn trải (lớp)', 'Spreads (layers)')}</th>
            <th>{label('Tổng lớp', 'Total layers')}</th>
            <th>{label('Dài (m)', 'Length (m)')}</th>
            <th>{label('Hiệu suất', 'Efficiency')}</th>
            <th>{label('Vải (m)', 'Fabric (m)')}</th>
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
              <td>{num(mk.lengthM, 3)}</td>
              <td>{num(mk.efficiencyPct, 2)}%</td>
              <td>{num(mk.lengthM * mk.totalLayers, 2)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>{label('Sơ đồ', 'Markers')}</h2>
      {option.markers.map((mk) => (
        <figure key={mk.marker_id}>
          <figcaption>
            {label('Sơ đồ', 'Marker')} #{mk.marker_id} · {num(mk.lengthM, 3)} m · {num(mk.efficiencyPct, 2)}% · {mk.totalLayers} {label('lớp', 'layers')}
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
