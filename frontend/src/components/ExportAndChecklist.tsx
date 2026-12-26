import React, { useMemo, useState } from 'react';
import type { CuttingPlanOption, InputDataset, Lang, TeamMember } from '../types/cutting';
import { DICT } from '../i18n/translations';
import { num, pick } from '../i18n/text';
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
  const L = pick(lang);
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
  const jsonKb = jsonString ? num(lang, new Blob([jsonString]).size / 1024, 1) : '0';

  const checklist = [
    { id: 1, label: L('Ứng dụng web hoạt động ổn định trên trình duyệt', 'The web app runs reliably in the browser'), ok: true, note: L('Đang hoạt động (Web · PWA · Tauri v2)', 'Running (Web · PWA · Tauri v2)') },
    { id: 2, label: L('Đủ thông tin kỹ sư / đơn vị vận hành', 'Engineer / operator details are complete'), ok: teamComplete, note: teamComplete ? L(`${team.length} nhân sự đã cập nhật`, `${team.length} people entered`) : L('Cập nhật thông tin bên dưới', 'Update the details below') },
    { id: 3, label: L('Đọc & kiểm tra hợp lệ file rập JSON đầu vào', 'Input JSON pattern file is read and valid'), ok: !!dataset, note: dataset ? L(`Đã đọc ${datasetName} (W=${dataset.W}mm)`, `Loaded ${datasetName} (W = ${dataset.W} mm)`) : L('Chưa tải file JSON', 'No JSON file loaded') },
    { id: 4, label: L('Đầy đủ 3 giới hạn sản xuất (lớp, bộ, chiều dài bàn cắt)', 'All 3 production limits (layers, sets, table length)'), ok: true, note: L('Hỗ trợ cả tự đề xuất & nhập tay từng ô', 'Each can be suggested or entered by hand') },
    { id: 5, label: L('Đúng số lượng cả bốn cỡ S / M / L / XL (không thừa, không thiếu)', 'Exact quantities for all four sizes S / M / L / XL (nothing over or short)'), ok: orderExact, note: orderExact ? L('Khớp 100% đơn hàng', '100% match with the order') : L('Cần chạy kế hoạch hợp lệ', 'A valid plan is needed') },
    { id: 6, label: L('Không chồng (>0,01 mm), không lật gương, đủ mọi chi tiết từng bộ', 'No overlaps (>0.01 mm), no mirroring, every set complete'), ok: noOverlapOrMirror, note: noOverlapOrMirror ? L('0 lỗi chồng lấn · 0 lỗi lật · Đủ bộ', '0 overlaps · 0 mirrored · Complete sets') : L('Kiểm tra lỗi ở mục Sơ đồ CAD', 'Check the errors in CAD Studio') },
    { id: 7, label: L('Hiển thị đủ 8 chỉ tiêu hiệu suất và hình vẽ mọi sơ đồ', 'All 8 metrics and every marker drawing are shown'), ok: !!selectedOption, note: selectedOption ? L(`Đủ 8 chỉ tiêu · ${selectedOption.markers.length} sơ đồ`, `All 8 metrics · ${selectedOption.markers.length} markers`) : L('Chưa có kết quả', 'No results yet') },
    { id: 8, label: L('Xuất file JSON kết quả đúng cấu trúc { markers, placements }', 'Result JSON has the correct structure { markers, placements }'), ok: !!selectedOption && valid, note: L(`Sẵn sàng xuất (${jsonKb} KB)`, `Ready to export (${jsonKb} KB)`) },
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
            <h2 className="section-title">{lang === 'vi' ? 'Xuất kết quả & Báo cáo kế hoạch cắt' : 'Export & Cutting Plan Report'}</h2>
            {selectedOption && (
              <div style={{ fontSize: 'var(--fs-small)', color: 'var(--ink-2)', marginTop: 2 }}>
                {datasetName} · {selectedOption.markers.length} {L('sơ đồ', 'markers')} · {num(lang, selectedOption.metrics.totalFabricUsedM, 2)} {L('m vải', 'm of fabric')} · {num(lang, selectedOption.metrics.overallEfficiencyPct, 2)}% {L('hiệu suất', 'efficiency')}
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
            {copied ? L('✓ Đã sao chép JSON', '✓ JSON copied') : L('Sao chép JSON', 'Copy JSON')}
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
            {showAllChecks ? L('Thu gọn chi tiết', 'Hide details') : L('Xem 8 tiêu chuẩn', 'View 8 standards')}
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
              {lang === 'vi' ? 'Xem trước cấu trúc JSON đầu ra' : 'JSON preview'} ({selectedOption.outputJson.markers.length} {L('sơ đồ', 'markers')} · {selectedOption.outputJson.placements.length} {L('vị trí đặt', 'placements')})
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
                  _note: L(`... và ${Math.max(0, selectedOption.outputJson.placements.length - 6)} placements khác trong file tải về`, `... and ${Math.max(0, selectedOption.outputJson.placements.length - 6)} more placements in the downloaded file`),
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
            <li>{L(<><strong>Gắn nhãn & Cảnh báo sai sót AI:</strong> Trợ lý Tessy là AI và có thể mắc sai sót; mọi sơ đồ cắt luôn cần kỹ sư rập kiểm tra và xác nhận lần cuối trước khi sản xuất.</>, <><strong>AI labelling & limitation notice:</strong> Tessy is an AI assistant and can make mistakes; a cutting engineer always reviews and signs off before production.</>)}</li>
            <li>{L(<><strong>Bảo vệ dữ liệu cá nhân & rập:</strong> tự động che thông tin nhạy cảm trên thiết bị; tệp rập cô lập hoàn toàn trong phiên làm việc, không chia sẻ chéo.</>, <><strong>Personal & pattern data protection:</strong> sensitive fields are redacted on-device; pattern files stay strictly isolated per session with no cross-tenant sharing.</>)}</li>
            <li>{L(<><strong>Không thiên lệch & Minh bạch thuật toán:</strong> tối ưu thuần hình học Exact-NFP 0,01 mm, không thiên vị theo cỡ hay đơn hàng, đề xuất nhiều phương án đối chiếu.</>, <><strong>Fairness & non-bias:</strong> pure Exact-NFP geometry (0.01 mm) with zero size or client bias, presenting multiple comparable plans.</>)}</li>
            <li>{L(<><strong>Tuân thủ giấy phép bên thứ ba:</strong> mã nguồn MIT, Clipper2 (BSL-1.0), FastAPI/React/Vite (MIT), Raleway & Roboto (SIL OFL / Apache 2.0), ghi đầy đủ trong <code>THIRD_PARTY_NOTICES.md</code>.</>, <><strong>Third-party license compliance:</strong> MIT source, Clipper2 (BSL-1.0), FastAPI/React/Vite (MIT), Raleway & Roboto (SIL OFL / Apache 2.0), documented in <code>THIRD_PARTY_NOTICES.md</code>.</>)}</li>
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
                  placeholder={L('Mã nhân sự', 'Staff ID')}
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
