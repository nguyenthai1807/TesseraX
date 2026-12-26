import React from 'react';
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

  const checklist = [
    { id: 1, label: 'Ứng dụng web hoạt động ổn định trên trình duyệt', ok: true, note: 'Đang hoạt động (Web · PWA · Tauri v2)' },
    { id: 2, label: 'Đủ thông tin kỹ sư / đơn vị vận hành', ok: teamComplete, note: teamComplete ? `${team.length} nhân sự đã cập nhật` : 'Cập nhật thông tin bên dưới' },
    { id: 3, label: 'Đọc & kiểm tra hợp lệ file rập JSON đầu vào', ok: !!dataset, note: dataset ? `Đã đọc ${datasetName} (W=${dataset.W}mm)` : 'Chưa tải file JSON' },
    { id: 4, label: 'Đầy đủ 3 giới hạn sản xuất (lớp, bộ, chiều dài bàn cắt)', ok: true, note: 'Hỗ trợ cả tự đề xuất & nhập tay từng ô' },
    { id: 5, label: 'Đúng số lượng cả bốn cỡ S / M / L / XL (không thừa, không thiếu)', ok: orderExact, note: orderExact ? 'Khớp 100% đơn hàng' : 'Cần chạy kế hoạch hợp lệ' },
    { id: 6, label: 'Không chồng (>0,01mm), không lật gương, đủ mọi chi tiết từng bộ', ok: noOverlapOrMirror, note: noOverlapOrMirror ? '0 lỗi chồng lấn · 0 lỗi lật · Đủ bộ' : 'Kiểm tra lỗi ở CAD Viewer' },
    { id: 7, label: 'Hiển thị đủ 8 chỉ tiêu hiệu suất và hình vẽ mọi sơ đồ', ok: !!selectedOption, note: selectedOption ? `Đủ 8 chỉ tiêu · ${selectedOption.markers.length} sơ đồ` : 'Chưa có kết quả' },
    { id: 8, label: 'Xuất file JSON kết quả đúng cấu trúc { markers, placements }', ok: !!selectedOption && valid, note: 'Sẵn sàng tải xuống JSON chuẩn' },
  ];

  const updateMember = (idx: number, field: keyof TeamMember, val: string) => {
    const next = team.map((m, i) => (i === idx ? { ...m, [field]: val } : m));
    onChangeTeam(next);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Export Actions */}
      <section className="card">
        <div className="card-header">
          <h2 className="section-title">{lang==='vi'?'Xuất kết quả & Báo cáo Cutting Plan':'Export & cutting report'}</h2>
          {selectedOption && (
            <span className={`badge ${valid ? 'badge-pass' : 'badge-fail'}`}>
              {valid ? t.validBadge : t.invalidBadge}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!selectedOption}
            onClick={onDownloadJson}
          >
            <IconDownload size={16} />
            {t.exportJson}
          </button>

          <button
            type="button"
            className="btn btn-navy"
            disabled={!selectedOption}
            onClick={() => window.print()}
          >
            <IconPrint size={16} />
            {t.printReport}
          </button>
        </div>

        {selectedOption && (
          <details style={{ marginTop: 14 }}>
            <summary style={{ cursor: 'pointer', fontSize: 'var(--fs-ui)', fontWeight: 700, color: 'var(--navy)' }}>
              {lang==='vi'?'Xem trước cấu trúc JSON đầu ra':'JSON preview'} ({selectedOption.outputJson.markers.length} markers · {selectedOption.outputJson.placements.length} placements)
            </summary>
            <pre
              style={{
                marginTop: 8,
                padding: 12,
                background: '#0f172a',
                color: '#e2e8f0',
                borderRadius: 'var(--radius)',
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

      {/* Slide 23: 8-item Pre-Submission Checklist */}
      <section className="card">
        <div className="card-header">
          <h2 className="section-title">{t.checklistTitle}</h2>
          <span className="badge badge-navy">
            {lang==='vi'?'Đạt ':'Passed '}{checklist.filter((c) => c.ok).length} / 8{lang==='vi'?' mục':' items'}
          </span>
        </div>

        <div className="grid-2">
          {checklist.map((item) => (
            <div key={item.id} className={`checklist-item ${item.ok ? 'pass' : 'fail'}`}>
              <span style={{ marginTop: 2, color: item.ok ? 'var(--pass)' : 'var(--fail)' }}>
                {item.ok ? <IconCheck size={16} /> : <IconAlert size={16} />}
              </span>
              <div>
                <div style={{ fontWeight: 700, fontSize: 'var(--fs-ui)', color: 'var(--ink)' }}>
                  {item.id}. {lang==='vi'?item.label:['Public web access','Team names and student IDs','JSON order loaded','Three production limits','Exact order by size','Complete sets, no mirroring or overlap above 0.01 mm','Eight metrics and marker drawings','JSON with markers and placements'][item.id-1]}
                </div>
                <div style={{ fontSize: 'var(--fs-small)', color: 'var(--ink-2)' }}>{lang==='vi'?item.note:item.ok?'Pass':'Review'}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Responsible AI & Team Roster */}
      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <h2 className="section-title">{t.aiNoticeTitle}</h2>
          </div>
          <p style={{ fontSize: 'var(--fs-ui)', color: 'var(--ink-2)', marginBottom: 10 }}>{t.aiNoticeBody}</p>
          <ul style={{ marginLeft: 18, fontSize: 'var(--fs-small)', color: 'var(--ink-2)', display: 'flex', flexDirection: 'column', gap: 4 }}>
             {lang==='en'?<><li>Engine and efficiency formula are shown in the workspace.</li><li>Pattern geometry stays outside the assistant.</li><li>See THIRD_PARTY_NOTICES.md for licenses.</li></>:<><li><strong>Gắn nhãn minh bạch:</strong> mọi phương án đều hiển thị rõ nguồn tính toán (Client Exact Engine hoặc Rust API) và công thức tính hiệu suất.</li>
            <li><strong>Bảo vệ dữ liệu rập:</strong> không gửi tọa độ rập bí mật lên AI Chatbot; phiên làm việc cô lập.</li>
            <li><strong>Tuân thủ giấy phép:</strong> MIT License, Google Fonts (Raleway & Roboto — OFL/Apache 2.0), ghi rõ trong <code>THIRD_PARTY_NOTICES.md</code>.</li></>}
          </ul>
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="section-title">{t.teamTitle}</h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {team.map((mem, idx) => (
              <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.9fr 0.7fr', gap: 8 }}>
                <input
                  className="field-input"
                  placeholder={lang==='vi'?'Họ và tên':'Full name'}
                  value={mem.name}
                  onChange={(e) => updateMember(idx, 'name', e.target.value)}
                />
                <input
                  className="field-input"
                  placeholder="MSSV"
                  value={mem.studentId}
                  onChange={(e) => updateMember(idx, 'studentId', e.target.value)}
                />
                <input
                  className="field-input"
                  placeholder={lang==='vi'?'Vai trò':'Role'}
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
