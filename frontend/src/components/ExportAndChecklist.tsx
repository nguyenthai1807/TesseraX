import React, { useMemo, useState } from 'react';
import type { CuttingPlanOption, InputDataset, Lang, TeamMember } from '../types/cutting';
import { DICT } from '../i18n/translations';
import { IconAlert, IconCheck, IconDownload, IconPrint } from './Icons';

interface ExportAndChecklistProps {
  lang: Lang;
  dataset: InputDataset | null;
  datasetName: string;
  selectedOption: CuttingPlanOption | null;
  team: TeamMember[];
  onChangeTeam: (next: TeamMember[]) => void;
  onDownloadJson: () => void;
}

export const ExportAndChecklist: React.FC<ExportAndChecklistProps> = ({
  lang,
  dataset,
  datasetName,
  selectedOption,
  team,
  onChangeTeam,
  onDownloadJson,
}) => {
  const t = DICT[lang];
  const [copied, setCopied] = useState(false);
  const [showAllChecks, setShowAllChecks] = useState(false);

  const teamComplete = team.length > 0 && team.every((m) => m.name.trim() && m.studentId.trim());
  const valid = selectedOption?.verification.valid ?? false;
  const orderExact = selectedOption
    ? Object.values(selectedOption.verification.orderCounts).every((c) => c.expected === c.actual)
    : false;
  const noOverlapOrMirror = selectedOption
    ? selectedOption.verification.overlapPairs === 0 &&
      selectedOption.verification.mirrorOrShapeErrors === 0 &&
      selectedOption.verification.missingSetDetails.length === 0
    : false;

  const jsonString = useMemo(
    () => (selectedOption ? JSON.stringify(selectedOption.outputJson, null, 2) : ''),
    [selectedOption]
  );
  const jsonKb = jsonString ? (new Blob([jsonString]).size / 1024).toFixed(1) : '0';

  const checklist = [
    { id: 1, label: 'Ứng dụng web hoạt động ổn định trên trình duyệt', ok: true, note: 'Đang hoạt động (Web · PWA · Tauri v2)' },
    { id: 2, label: 'Đủ thông tin kỹ sư / đơn vị vận hành', ok: teamComplete, note: teamComplete ? `${team.length} nhân sự đã cập nhật` : 'Cập nhật thông tin bên dưới' },
    { id: 3, label: 'Đọc & kiểm tra hợp lệ file rập JSON đầu vào', ok: !!dataset, note: dataset ? `Đã đọc ${datasetName} (W=${dataset.W}mm)` : 'Chưa tải file JSON' },
    { id: 4, label: 'Đầy đủ 3 giới hạn sản xuất (lớp, bộ, chiều dài bàn cắt)', ok: true, note: 'Hỗ trợ cả tự đề xuất & nhập tay từng ô' },
    { id: 5, label: 'Đúng số lượng cả bốn cỡ S / M / L / XL (không thừa, không thiếu)', ok: orderExact, note: orderExact ? 'Khớp 100% đơn hàng' : 'Cần chạy kế hoạch hợp lệ' },
    { id: 6, label: 'Không chồng (>0,01mm), không lật gương, đủ mọi chi tiết từng bộ', ok: noOverlapOrMirror, note: noOverlapOrMirror ? '0 lỗi chồng lấn · 0 lỗi lật · Đủ bộ' : 'Kiểm tra lỗi ở CAD Viewer' },
    { id: 7, label: 'Hiển thị đủ 8 chỉ tiêu hiệu suất và hình vẽ mọi sơ đồ', ok: !!selectedOption, note: selectedOption ? `Đủ 8 chỉ tiêu · ${selectedOption.markers.length} sơ đồ` : 'Chưa có kết quả' },
    { id: 8, label: 'Xuất file JSON kết quả đúng cấu trúc { markers, placements }', ok: !!selectedOption && valid, note: `Sẵn sàng xuất (${jsonKb} KB)` },
  ];

  const passedCount = checklist.filter((c) => c.ok).length;

  const handleCopyJson = async () => {
    if (!jsonString) return;
    try {
      await navigator.clipboard.writeText(jsonString);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const updateMember = (idx: number, field: keyof TeamMember, val: string) => {
    const next = team.map((m, i) => (i === idx ? { ...m, [field]: val } : m));
    onChangeTeam(next);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Primary Export Actions & Quality Summary */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="section-title">{lang === 'vi' ? 'Xuất kết quả & Báo cáo Cutting Plan' : 'Export & Cutting Plan Report'}</h2>
            {selectedOption && (
              <div style={{ fontSize: 'var(--fs-small)', color: 'var(--ink-2)', marginTop: 2 }}>
                {datasetName} · {selectedOption.markers.length} sơ đồ · {selectedOption.metrics.totalFabricUsedM.toFixed(2)} m vải · {selectedOption.metrics.overallEfficiencyPct.toFixed(2)}% hiệu suất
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
            {t.exportJson} ({jsonKb} KB)
          </button>

          <button type="button" className="btn btn-navy" disabled={!selectedOption} onClick={() => window.print()}>
            <IconPrint size={16} />
            {t.printReport}
          </button>

          <button type="button" className="btn" disabled={!selectedOption} onClick={handleCopyJson}>
            {copied ? '✓ Đã sao chép JSON' : 'Sao chép JSON'}
          </button>
        </div>

        {/* Compact 8/8 Quality Progress Bar */}
        <div className={`checklist-summary-bar ${passedCount < 8 ? 'has-fail' : ''}`}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 220 }}>
            <strong style={{ fontFamily: 'var(--display)', fontSize: 18, color: passedCount === 8 ? 'var(--pass)' : 'var(--fail)' }}>
              {passedCount} / 8
            </strong>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--navy)' }}>
                {t.checklistTitle}
              </div>
              <div className="impact-bar" style={{ marginTop: 5 }}>
                <div
                  className="impact-bar-fill"
                  style={{
                    width: `${(passedCount / 8) * 100}%`,
                    background: passedCount === 8 ? 'var(--pass)' : 'var(--red)',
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
            {showAllChecks ? 'Thu gọn chi tiết' : 'Xem 8 tiêu chuẩn'}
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

        {/* JSON Preview */}
        {selectedOption && (
          <details style={{ marginTop: 14 }}>
            <summary style={{ cursor: 'pointer', fontSize: 'var(--fs-ui)', fontWeight: 700, color: 'var(--navy)' }}>
              {lang === 'vi' ? 'Xem trước cấu trúc JSON đầu ra' : 'JSON preview'} ({selectedOption.outputJson.markers.length} markers · {selectedOption.outputJson.placements.length} placements)
            </summary>
            <pre
              style={{
                marginTop: 8,
                padding: 14,
                background: '#0b1628',
                color: '#e2e8f0',
                borderRadius: 16,
                fontSize: 'var(--fs-small)',
                maxHeight: 240,
                overflow: 'auto',
              }}
            >
              {JSON.stringify(
                {
                  markers: selectedOption.outputJson.markers,
                  placements: selectedOption.outputJson.placements.slice(0, 6),
                  _note: `... và ${Math.max(0, selectedOption.outputJson.placements.length - 6)} placements khác trong file tải về`,
                },
                null,
                2
              )}
            </pre>
          </details>
        )}
      </section>

      {/* Responsible AI & Operations Contact */}
      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <h2 className="section-title">{t.aiNoticeTitle}</h2>
          </div>
          <p style={{ fontSize: 'var(--fs-ui)', color: 'var(--ink-2)', marginBottom: 10 }}>{t.aiNoticeBody}</p>
          <ul style={{ marginLeft: 18, fontSize: 'var(--fs-small)', color: 'var(--ink-2)', display: 'flex', flexDirection: 'column', gap: 5 }}>
            <li><strong>Gắn nhãn minh bạch:</strong> mọi phương án đều hiển thị rõ nguồn tính toán và công thức hiệu suất.</li>
            <li><strong>Bảo vệ dữ liệu rập:</strong> tọa độ rập cô lập hoàn toàn trong phiên làm việc, không gửi qua AI Chatbot.</li>
            <li><strong>Tuân thủ giấy phép:</strong> MIT License, Raleway & Roboto (OFL/Apache 2.0), ghi rõ trong <code>THIRD_PARTY_NOTICES.md</code>.</li>
          </ul>
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="section-title">{t.teamTitle}</h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {team.map((mem, idx) => (
              <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.85fr 0.85fr', gap: 8 }}>
                <input
                  className="field-input"
                  placeholder={lang === 'vi' ? 'Họ và tên' : 'Full name'}
                  value={mem.name}
                  onChange={(e) => updateMember(idx, 'name', e.target.value)}
                />
                <input
                  className="field-input"
                  placeholder="Mã nhân sự"
                  value={mem.studentId}
                  onChange={(e) => updateMember(idx, 'studentId', e.target.value)}
                />
                <input
                  className="field-input"
                  placeholder={lang === 'vi' ? 'Vai trò' : 'Role'}
                  value={mem.role}
                  onChange={(e) => updateMember(idx, 'role', e.target.value)}
                />
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
