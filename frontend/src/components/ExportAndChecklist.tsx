import React, { useState } from 'react';
import type { CuttingPlanOption, InputDataset, Lang } from '../types/cutting';
import { DICT } from '../i18n/translations';
import { num, pick } from '../i18n/text';
import { IconAlert, IconCheck, IconDownload, IconPrint } from './Icons';

interface ExportAndChecklistProps {
  lang: Lang;
  dataset: InputDataset | null;
  datasetName: string;
  selectedOption: CuttingPlanOption | null;
  onDownloadJson: () => void;
}

export const ExportAndChecklist: React.FC<ExportAndChecklistProps> = ({
  lang,
  dataset,
  datasetName,
  selectedOption,
  onDownloadJson,
}) => {
  const t = DICT[lang];
  const L = pick(lang);
  const [showAllChecks, setShowAllChecks] = useState(false);

  const valid = selectedOption?.verification.valid ?? false;
  const orderExact = selectedOption
    ? Object.values(selectedOption.verification.orderCounts).every((c) => c.expected === c.actual)
    : false;
  const noOverlapOrMirror = selectedOption
    ? selectedOption.verification.overlapPairs === 0 &&
      selectedOption.verification.mirrorOrShapeErrors === 0 &&
      selectedOption.verification.missingSetDetails.length === 0
    : false;
  const withinBounds = selectedOption ? selectedOption.verification.outOfBoundsCount === 0 : false;

  const checklist = [
    {
      id: 1,
      label: L('Đã đọc đúng khổ vải và mẫu rập đơn hàng', 'Order and fabric width loaded'),
      ok: !!dataset,
      note: dataset ? L(`Khổ vải ${dataset.W} mm`, `Fabric width ${dataset.W} mm`) : L('Chưa chọn đơn hàng', 'No order selected'),
    },
    {
      id: 2,
      label: L('Đủ 100% số lượng từng cỡ áo trong đơn', 'Exact quantities for every size'),
      ok: orderExact,
      note: orderExact ? L('Không thừa, không thiếu mảnh nào', 'Every ordered piece is included') : L('Cần chạy phương án cắt', 'Run a cutting plan first'),
    },
    {
      id: 3,
      label: L('Không có mảnh nào đè lên nhau hoặc bị lật ngược', 'No overlapping or flipped pieces'),
      ok: noOverlapOrMirror,
      note: noOverlapOrMirror ? L('0 mảnh đè nhau · đúng chiều vải', '0 overlaps · grain direction kept') : L('Kiểm tra lại trên bản vẽ sơ đồ', 'Check highlighted pieces on layout'),
    },
    {
      id: 4,
      label: L('Tất cả mảnh nằm gọn trong mép vải và bàn cắt', 'All pieces fit within the fabric edges'),
      ok: withinBounds,
      note: withinBounds ? L('Nằm gọn trong khổ vải', 'Inside fabric width and table length') : L('Có mảnh vượt ra ngoài mép vải', 'A piece extends past the edge'),
    },
    {
      id: 5,
      label: L('Sẵn sàng in phiếu trải vải và tải tệp cho máy cắt', 'Ready to print cutting sheets and export'),
      ok: !!selectedOption && valid,
      note: selectedOption ? L(`${selectedOption.markers.length} bàn cắt đã kiểm tra xong`, `${selectedOption.markers.length} markers verified`) : L('Chưa có kết quả', 'No plan yet'),
    },
  ];

  const passedCount = checklist.filter((c) => c.ok).length;
  const totalChecks = checklist.length;

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 className="section-title">{L('Phiếu cắt & Tệp xuất xuống xưởng', 'Cutting Sheets & Floor Export')}</h2>
          {selectedOption && (
            <div style={{ fontSize: 'var(--fs-small)', color: 'var(--ink-2)', marginTop: 2 }}>
              {datasetName.replace(/\.json$/i, '')} · {selectedOption.markers.length} {L('sơ đồ', 'markers')} · {num(lang, selectedOption.metrics.totalFabricUsedM, 2)} {L('m vải', 'm fabric')} · {num(lang, selectedOption.metrics.overallEfficiencyPct, 2)}% {L('hiệu suất', 'efficiency')}
            </div>
          )}
        </div>
        {selectedOption && (
          <span className={`badge ${valid ? 'badge-pass' : 'badge-fail'}`}>
            {valid ? <IconCheck size={14} /> : <IconAlert size={14} />}
            {valid ? t.validBadge : t.invalidBadge}
          </span>
        )}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
        <button type="button" className="btn btn-primary" disabled={!selectedOption} onClick={onDownloadJson}>
          <IconDownload size={16} />
          {t.exportJson}
        </button>

        <button type="button" className="btn btn-navy" disabled={!selectedOption} onClick={() => window.print()}>
          <IconPrint size={16} />
          {t.printReport}
        </button>
      </div>

      <div className={`checklist-summary-bar ${passedCount < totalChecks ? 'has-fail' : ''}`}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 220 }}>
          <strong style={{ fontFamily: 'var(--display)', fontSize: 18, color: passedCount === totalChecks ? 'var(--pass)' : 'var(--fail)' }}>
            {passedCount} / {totalChecks}
          </strong>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--navy)' }}>
              {L('Kiểm tra an toàn trước khi cắt', 'Pre-cut safety checks')}
            </div>
            <div className="impact-bar" style={{ marginTop: 5 }}>
              <div
                className="impact-bar-fill"
                style={{
                  width: `${(passedCount / totalChecks) * 100}%`,
                  background: passedCount === totalChecks ? 'var(--pass)' : 'var(--red)',
                }}
              />
            </div>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setShowAllChecks((s) => !s)}
        >
          {showAllChecks ? L('Thu gọn', 'Hide') : L('Xem mục kiểm tra', 'View checks')}
        </button>
      </div>

      {showAllChecks && (
        <div className="grid-2" style={{ marginTop: 14 }}>
          {checklist.map((item) => (
            <div key={item.id} className={`checklist-item ${item.ok ? 'pass' : 'fail'}`}>
              <span style={{ marginTop: 2, color: item.ok ? 'var(--pass)' : 'var(--fail)' }}>
                {item.ok ? <IconCheck size={16} /> : <IconAlert size={16} />}
              </span>
              <div>
                <div style={{ fontWeight: 700, fontSize: 'var(--fs-ui)', color: 'var(--ink)' }}>
                  {item.id}. {item.label}
                </div>
                <div style={{ fontSize: 'var(--fs-small)', color: 'var(--ink-2)' }}>{item.note}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
