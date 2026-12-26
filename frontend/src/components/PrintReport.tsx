import React from 'react';
import type { CuttingPlanOption, InputDataset } from '../types/cutting';
import { SIZE_FILL, SIZE_STROKE } from './CadViewer';

interface PrintReportProps {
  dataset: InputDataset;
  datasetName: string;
  option: CuttingPlanOption;
}

const num = (v: number, digits: number) =>
  v.toLocaleString('vi-VN', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Paper version of the selected plan. Hidden on screen, the only thing shown when printing. */
export const PrintReport: React.FC<PrintReportProps> = ({ dataset, datasetName, option }) => {
  const m = option.metrics;
  const sizes = Object.keys(m.perSizeConsumptionMPerPc);
  const order = Object.entries(dataset.order).map(([size, qty]) => `${size}: ${qty}`).join(' · ');
  const metrics: [string, string][] = [
    ['Số lượng sơ đồ', String(m.markerCount)],
    ['Số bàn trải', String(m.spreadCount)],
    ['Chiều dài từng sơ đồ', m.markerLengthsM.map((x) => `#${x.marker_id}: ${num(x.lengthM, 3)} m`).join(' · ')],
    ['Hiệu suất chung', `${num(m.overallEfficiencyPct, 2)}%`],
    ['Tổng lượng vải sử dụng', `${num(m.totalFabricUsedM, 2)} m`],
    [
      'Định mức bình quân',
      `${num(m.avgConsumptionMPerPc, 4)} m/sp (${sizes.map((s) => `${s}: ${num(m.perSizeConsumptionMPerPc[s], 3)}`).join(' · ')})`,
    ],
    ['Lượng vải thừa', `${num(m.totalWasteM, 2)} m`],
    ['Thời gian xử lý', `${num(m.processingTimeMin * 60, 1)} giây`],
  ];

  return (
    <article className="print-report" lang="vi">
      <h1>Báo cáo kế hoạch cắt</h1>
      <p>
        Mã hàng: <strong>{datasetName.replace(/\.json$/i, '')}</strong> · Khổ vải: {dataset.W} mm · Đơn hàng: {order}
      </p>
      <p>
        {option.name} · {option.verification.valid ? 'Hợp lệ (0 lỗi)' : `Chưa hợp lệ (${option.verification.errors.length} lỗi)`}
      </p>

      <h2>Chỉ tiêu hiệu suất</h2>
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

      <h2>Kế hoạch cắt</h2>
      <table>
        <thead>
          <tr>
            <th>Sơ đồ</th>
            {sizes.map((s) => (
              <th key={s}>{s}</th>
            ))}
            <th>Tổng bộ</th>
            <th>Các bàn trải (lớp)</th>
            <th>Tổng lớp</th>
            <th>Dài (m)</th>
            <th>Hiệu suất</th>
            <th>Vải (m)</th>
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

      <h2>Sơ đồ</h2>
      {option.markers.map((mk) => (
        <figure key={mk.marker_id}>
          <figcaption>
            Sơ đồ #{mk.marker_id} · {num(mk.lengthM, 3)} m · {num(mk.efficiencyPct, 2)}% · {mk.totalLayers} lớp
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
