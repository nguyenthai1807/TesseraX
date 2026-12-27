import React, { useEffect, useRef, useState } from 'react';
import type { DirectionMode, InputDataset, Lang, PlanConstraints, RotationDeg } from '../types/cutting';
import type { QualifyingRecord } from '../services/apiClient';
import type { SecurityScanReport } from '../services/securityScanner';
import { DICT } from '../i18n/translations';
import { num, pick, say, type LocalText } from '../i18n/text';
import { IconUpload } from './Icons';

export interface SampleItem {
  id: string;
  label: string;
  file: string;
  meta: LocalText;
  optimalEffPct?: number;
}

export interface BatchQueueItem {
  id: string;
  fileName: string;
  status: 'queued' | 'running' | 'done' | 'refused' | 'error';
  efficiencyPct?: number;
  fabricM?: number;
  valid?: boolean;
  reason?: string;
}

export const OFFICIAL_SAMPLES: SampleItem[] = [
  { id: 'PPJ-QJM-002-100CT', label: 'PPJ-QJM-002-100CT.json', file: '/samples/PPJ-QJM-002-100CT.json', meta: { vi: 'Khổ 1500 mm · 965 áo (S–XL)', en: 'W=1500 mm · 965 pcs (S–XL)' }, optimalEffPct: 89.68 },
  { id: '228', label: '228.json', file: '/samples/228.json', meta: { vi: 'Khổ 1500 mm · 810 áo (S–XL)', en: 'W=1500 mm · 810 pcs (S–XL)' }, optimalEffPct: 87.76 },
  { id: '9968', label: '9968.json', file: '/samples/9968.json', meta: { vi: 'Khổ 1390 mm · 860 áo (S–XL)', en: 'W=1390 mm · 860 pcs (S–XL)' }, optimalEffPct: 86.33 },
  { id: 'dev3-105-pcs', label: 'dev3-105-pcs.json', file: '/samples/dev3-105-pcs.json', meta: { vi: 'Khổ 1500 mm · 105 áo', en: 'W=1500 mm · 105 pcs' }, optimalEffPct: 95.15 },
  { id: '282626', label: '282626.json', file: '/samples/282626.json', meta: { vi: 'Khổ 1500 mm · Đa cỡ S–XL', en: 'W=1500 mm · Multi-size' }, optimalEffPct: 91.35 },
  { id: 'Z80252', label: 'Z80252.json', file: '/samples/Z80252.json', meta: { vi: 'Khổ 1500 mm · Đa cỡ S–XL', en: 'W=1500 mm · Multi-size' }, optimalEffPct: 92.05 },
  { id: '44720', label: '44720.json', file: '/samples/44720.json', meta: { vi: 'Khổ 1500 mm · Đa cỡ S–XL', en: 'W=1500 mm · Multi-size' }, optimalEffPct: 91.16 },
  { id: 'IN51', label: 'IN51.json', file: '/samples/IN51.json', meta: { vi: 'Khổ 1500 mm · Đa cỡ S–XL', en: 'W=1500 mm · Multi-size' }, optimalEffPct: 91.53 },
  { id: '232161', label: '232161.json', file: '/samples/232161.json', meta: { vi: 'Khổ 1500 mm · Đa cỡ S–XL', en: 'W=1500 mm · Multi-size' }, optimalEffPct: 88.87 },
  { id: '54304', label: '54304.json', file: '/samples/54304.json', meta: { vi: 'Khổ 1500 mm · Đa cỡ S–XL', en: 'W=1500 mm · Multi-size' }, optimalEffPct: 90.38 },
  { id: 'V3207-BLUE', label: 'V3207-BLUE.json', file: '/samples/V3207-BLUE.json', meta: { vi: 'Khổ 1500 mm · Đa cỡ S–XL', en: 'W=1500 mm · Multi-size' }, optimalEffPct: 88.70 },
];

interface OrderInputPanelProps {
  lang: Lang;
  dataset: InputDataset | null;
  datasetName: string;
  constraints: PlanConstraints;
  solving: boolean;
  deepProgress: { elapsedSec: number; limitSec: number; status: string } | null;
  backendConnected: boolean;
  uploadError: string | null;
  refusalError: { status: string; reasons: (LocalText | string)[] } | null;
  securityAlert: SecurityScanReport | null;
  solveSource: 'remote' | 'local' | 'solver_cache' | null;
  batchQueue: BatchQueueItem[];
  qualifyingList: QualifyingRecord[];
  qualifyingLoading?: boolean;
  onAskUploadError: () => void;
  onDismissSecurityAlert: () => void;
  onTestMaliciousDemo: () => void;
  onLoadFiles: (files: File[]) => void;
  onSelectBatchResult: (id: string) => void;
  onDownloadBatchResult: (id: string) => void;
  onClearBatch: () => void;
  onLoadSample: (sample: SampleItem) => void;
  onLoadQualifyingSet: (sid: number) => void;
  onChangeConstraints: (next: PlanConstraints) => void;
  onRunSolve: () => void;
  onRunDeepSolve: () => void;
  onCancelSolve: () => void;
  onReplaySimulation?: () => void;
}

export const OrderInputPanel: React.FC<OrderInputPanelProps> = ({
  lang,
  dataset,
  datasetName,
  constraints,
  solving,
  deepProgress,
  backendConnected,
  uploadError,
  refusalError,
  securityAlert,
  solveSource,
  batchQueue,
  qualifyingList,
  qualifyingLoading,
  onAskUploadError,
  onDismissSecurityAlert,
  onTestMaliciousDemo,
  onLoadFiles,
  onSelectBatchResult,
  onDownloadBatchResult,
  onClearBatch,
  onLoadSample,
  onLoadQualifyingSet,
  onChangeConstraints,
  onRunSolve,
  onRunDeepSolve,
  onCancelSolve,
  onReplaySimulation,
}) => {
  const t = DICT[lang];
  const L = pick(lang);
  const fileRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [focusedModeIdx, setFocusedModeIdx] = useState(0);
  const [qQuery, setQQuery] = useState('');
  const [qCluster, setQCluster] = useState<string>('all');

  useEffect(() => {
    if (!solving) return;
    setElapsed(0);
    const t0 = Date.now();
    const timer = window.setInterval(
      () => setElapsed(Math.min(300, Math.floor((Date.now() - t0) / 1000))),
      1000
    );
    return () => window.clearInterval(timer);
  }, [solving, dataset]);

  useEffect(() => {
    if (!modeMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setModeMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [modeMenuOpen]);

  const handleNumber = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
  };

  const modes: { id: DirectionMode; badge: string; title: string; desc: string }[] = [
    { id: 'one_way_all', badge: '0°', title: t.modeAll, desc: t.modeAllDesc },
    { id: 'one_way_per_set', badge: '0° / 180°', title: t.modeSet, desc: t.modeSetDesc },
    { id: 'free_180', badge: '180°', title: t.modeFree, desc: t.modeFreeDesc },
  ];

  const activeModeIdx = Math.max(0, modes.findIndex((m) => m.id === constraints.directionMode));
  const activeMode = modes[activeModeIdx] ?? modes[2];

  const selectMode = (id: DirectionMode) => {
    onChangeConstraints({ ...constraints, directionMode: id });
    setModeMenuOpen(false);
  };

  const handleDropdownKeyDown = (e: React.KeyboardEvent) => {
    if (!modeMenuOpen) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setFocusedModeIdx(activeModeIdx);
        setModeMenuOpen(true);
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setModeMenuOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setFocusedModeIdx((i) => (i + 1) % modes.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setFocusedModeIdx((i) => (i - 1 + modes.length) % modes.length);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setFocusedModeIdx(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setFocusedModeIdx(modes.length - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const target = modes[focusedModeIdx];
      if (target) selectMode(target.id);
    }
  };

  const setPieceOverride = (key: string, val: string) => {
    const next = { ...constraints.pieceRotOverrides };
    if (val === 'auto') {
      delete next[key];
    } else {
      next[key] = (Number(val) === 180 ? 180 : 0) as RotationDeg;
    }
    onChangeConstraints({ ...constraints, pieceRotOverrides: next });
  };

  return (
    <section className="card order-input-card">
      <div className="card-header">
        <h2 className="section-title">
          <IconUpload size={18} />
          {L('Tải hồ sơ rập & Thiết lập cắt', 'Upload Patterns & Cutting Setup')}
        </h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {dataset && (
            <span className="badge badge-navy">
              {datasetName} · W = {dataset.W} mm · {dataset.pieces.length} {lang === 'vi' ? 'chi tiết' : 'pieces'}
            </span>
          )}
          {dataset && onReplaySimulation && (
            <button type="button" className="btn btn-sm btn-emerald-soft" onClick={onReplaySimulation}>
              ▶ {lang === 'vi' ? 'Mô phỏng máy cắt' : 'Run Machine Sim'}
            </button>
          )}
        </div>
      </div>

      <div className="grid-2">
        {/* Clean Pattern Upload Column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileRef.current?.click(); } }}
            className={`dropzone dropzone-tall ${dragOver ? 'dragover' : ''}`}
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const list = Array.from(e.dataTransfer.files || []).filter((f) =>
                f.name.toLowerCase().endsWith('.json')
              );
              if (list.length > 0) onLoadFiles(list);
            }}
          >
            <input
              ref={fileRef}
              type="file"
              multiple
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const list = Array.from(e.target.files || []);
                if (list.length > 0) onLoadFiles(list);
                e.target.value = '';
              }}
            />
            <div style={{ fontWeight: 700, color: 'var(--navy)', marginBottom: 6 }}>
              {t.uploadDrop}
            </div>
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--ink-3)' }}>
              {L(
                'Hỗ trợ chọn 1 hoặc nhiều tệp JSON cùng lúc (tự xếp hàng chạy tuần tự 100% CPU, không giảm hiệu suất)',
                'Supports 1 or multiple JSON files at once (runs sequentially at 100% CPU with zero efficiency loss)'
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 'var(--fs-small)', color: 'var(--ink-2)', fontWeight: 600 }}>
              {L('Hoặc thử nhanh đơn mẫu:', 'Or try a sample order:')}
            </span>
            {OFFICIAL_SAMPLES.slice(0, 3).map((s) => (
              <button
                key={s.id}
                type="button"
                className="btn btn-sm"
                onClick={() => onLoadSample(s)}
              >
                {s.id}
              </button>
            ))}
            <button
              type="button"
              className="btn btn-sm"
              style={{ borderColor: 'rgba(220, 38, 38, 0.45)', color: 'var(--fail)' }}
              onClick={onTestMaliciousDemo}
              title={L('Chạy thử file JSON chứa mã độc giả lập để kiểm tra lá chắn bảo mật', 'Test security firewall with simulated malicious JSON file')}
            >
              {L('Thử tệp mã độc mẫu', 'Test Malicious JSON')}
            </button>
          </div>

          {/* Collapsible 1,011-Dataset Testing Library (11 Final + 1,000 Qualifying) */}
          <details style={{ border: '1px solid var(--line)', borderRadius: 12, padding: '8px 12px', background: 'var(--surface-2)' }}>
            <summary style={{ cursor: 'pointer', fontSize: 'var(--fs-small)', fontWeight: 700, color: 'var(--navy)' }}>
              {L(
                `Kho kiểm thử đầy đủ 1.011 bộ dữ liệu (11 Chung kết + ${qualifyingList.length || 1000} Vòng loại)`,
                `Full 1,011-Dataset Test Library (11 Final + ${qualifyingList.length || 1000} Qualifying)`
              )}
            </summary>
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-2)', marginBottom: 6 }}>
                  {L('11 bộ vòng chung kết (TesseraX Sparrow-NFP v8 · 89,75% chung):', '11 Final-Round Datasets (TesseraX Sparrow-NFP v8 · 89.75% global):')}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {OFFICIAL_SAMPLES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onLoadSample(s)}
                    >
                      {s.id} ({s.optimalEffPct}%)
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-2)' }}>
                    {L('1.000 bộ vòng loại (000–999):', '1,000 Qualifying Sets (000–999):')}
                  </span>
                  <input
                    type="text"
                    className="field-input"
                    style={{ width: 140, padding: '4px 8px', fontSize: 12 }}
                    placeholder={L('Tìm số (vd: 042)', 'Search ID (e.g. 042)')}
                    value={qQuery}
                    onChange={(e) => setQQuery(e.target.value)}
                  />
                  {(['all', '000-250', '251-500', '501-750', '751-999'] as const).map((cl) => (
                    <button
                      key={cl}
                      type="button"
                      className={`btn btn-sm ${qCluster === cl ? 'btn-navy' : ''}`}
                      onClick={() => setQCluster(cl)}
                    >
                      {cl === 'all' ? L('Tất cả', 'All') : cl}
                    </button>
                  ))}
                </div>
                <div style={{ maxHeight: 165, overflowY: 'auto', display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {qualifyingList
                    .filter((r) => (qCluster === 'all' ? true : r.cluster === qCluster))
                    .filter((r) => !qQuery.trim() || String(r.id).includes(qQuery.trim()) || r.file.includes(qQuery.trim()))
                    .slice(0, 60)
                    .map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        disabled={qualifyingLoading}
                        className="btn btn-sm"
                        style={{ fontSize: 11.5, padding: '3px 8px' }}
                        onClick={() => onLoadQualifyingSet(r.id)}
                      >
                        #{String(r.id).padStart(3, '0')} · {r.util}%
                      </button>
                    ))}
                </div>
              </div>
            </div>
          </details>

          {/* Sequential Multi-File Batch Queue */}
          {batchQueue.length > 0 && (
            <div style={{ border: '1px solid var(--line)', borderRadius: 12, padding: '10px 12px', background: 'var(--surface-2)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong style={{ fontSize: 'var(--fs-small)', color: 'var(--navy)' }}>
                  {L(`Hàng đợi chạy tuần tự (${batchQueue.filter((b) => b.status === 'done').length}/${batchQueue.length} tệp)`, `Sequential Batch Queue (${batchQueue.filter((b) => b.status === 'done').length}/${batchQueue.length})`)}
                </strong>
                <button type="button" className="btn btn-sm" onClick={onClearBatch}>
                  {L('Đóng hàng đợi', 'Clear queue')}
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 170, overflowY: 'auto' }}>
                {batchQueue.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 12,
                      padding: '5px 8px',
                      borderRadius: 8,
                      background: 'var(--card-solid)',
                      border: '1px solid var(--line)',
                    }}
                  >
                    <span style={{ fontWeight: 600 }}>{item.fileName}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {item.status === 'queued' && <span style={{ color: 'var(--ink-3)' }}>{L('Đang chờ…', 'Queued…')}</span>}
                      {item.status === 'running' && <span style={{ color: 'var(--navy)', fontWeight: 700 }}>{L('Đang chạy 100% CPU…', 'Running 100% CPU…')}</span>}
                      {item.status === 'done' && (
                        <>
                          <span style={{ color: 'var(--pass)', fontWeight: 700 }}>
                            ✓ {num(lang, item.efficiencyPct ?? 0, 2)}%
                          </span>
                          <button type="button" className="btn btn-sm" onClick={() => onSelectBatchResult(item.id)}>
                            {L('Xem', 'View')}
                          </button>
                          <button type="button" className="btn btn-sm" onClick={() => onDownloadBatchResult(item.id)}>
                            JSON
                          </button>
                        </>
                      )}
                      {(item.status === 'refused' || item.status === 'error') && (
                        <span style={{ color: 'var(--fail)', fontWeight: 600 }} title={item.reason}>
                          ✗ {item.reason || L('Không khả thi', 'Infeasible')}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {securityAlert && !securityAlert.safe && (
            <div
              role="alert"
              style={{
                padding: '12px 14px',
                borderRadius: 12,
                background: 'rgba(185, 28, 28, 0.12)',
                border: '1.5px solid #dc2626',
                color: 'var(--ink)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong style={{ color: '#dc2626', fontSize: 'var(--fs-ui)' }}>
                  {L(
                    `PHÁT HIỆN MÃ ĐỘC · ${securityAlert.fileName} (${securityAlert.threats.length} mối đe dọa)`,
                    `MALICIOUS PAYLOAD DETECTED · ${securityAlert.fileName} (${securityAlert.threats.length} threats)`
                  )}
                </strong>
                <button type="button" className="btn btn-sm" onClick={onDismissSecurityAlert}>
                  {L('Đóng', 'Dismiss')}
                </button>
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-2)' }}>
                {L(
                  `Quét xong trong ${num(lang, securityAlert.scanMs, 1)} ms · Đã cách ly tuyệt đối, không nạp vào CAD và không gửi xuống lõi C++.`,
                  `Scanned in ${num(lang, securityAlert.scanMs, 1)} ms · Quarantined before CAD rendering and C++ solver execution.`
                )}
              </div>
              <ul style={{ margin: '0 0 0 18px', padding: 0, fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 4 }}>
                {securityAlert.threats.map((th, i) => (
                  <li key={`${th.code}-${i}`}>
                    <strong style={{ color: '#dc2626' }}>[{th.severity} · {th.code}]</strong>{' '}
                    {say(lang, th.title)}{' '}
                    <code style={{ fontSize: 11.5, opacity: 0.85 }}>({th.path}: {th.evidence})</code>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {uploadError && (
            <div className="upload-error-help" role="alert">
              <span>{uploadError}</span>
              <button type="button" className="btn btn-sm" onClick={onAskUploadError}>
                {lang === 'vi' ? 'Hỏi Tessy cách sửa JSON' : 'Ask Tessy about JSON'}
              </button>
            </div>
          )}

          {refusalError && (
            <div className="upload-error-help" role="alert" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
              <strong>
                {refusalError.status === 'TIMEOUT_300S' || refusalError.status === 'TIMEOUT'
                  ? L(
                      'Đã tự động ngắt ở giới hạn tối đa 300s — Lý do chưa xếp được:',
                      'Stopped at hard 300s limit — Reasons why nesting did not finish:'
                    )
                  : L(
                      `Chưa thể xếp sơ đồ (${refusalError.status}) — Lý do chi tiết:`,
                      `Could not nest marker (${refusalError.status}) — Detailed reasons:`
                    )}
              </strong>
              <ul style={{ margin: '2px 0 0 18px', padding: 0, fontSize: 12.5, lineHeight: 1.45 }}>
                {refusalError.reasons.map((r, i) => (
                  <li key={i}>{typeof r === 'string' ? r : say(lang, r)}</li>
                ))}
              </ul>
            </div>
          )}

          {solveSource === 'local' && !refusalError && (
            <div
              role="status"
              style={{
                padding: '8px 12px',
                borderRadius: 10,
                background: 'rgba(245, 158, 11, 0.14)',
                border: '1px solid rgba(245, 158, 11, 0.45)',
                color: 'var(--ink)',
                fontSize: 12.5,
              }}
            >
              {L(
                'Đang tính bằng bộ giải dự phòng trên trình duyệt (máy chủ TesseraX Sparrow-NFP v2 chưa kết nối) nên hiệu suất sẽ thấp hơn bản backend.',
                'Using browser fallback solver (TesseraX Sparrow-NFP v2 backend offline), so efficiency is lower than the backend.'
              )}
            </div>
          )}
        </div>

        {/* Constraints Column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontSize: 'var(--fs-ui)', fontWeight: 700, color: 'var(--navy)' }}>
            {lang === 'vi' ? 'Giới hạn · Trống để tự đề xuất' : 'Limits · Blank for auto'}
          </div>

          <div className="grid-3">
            <div className="field-group">
              <label className="field-label">
                <span>{t.maxLayers}</span>
                <span style={{ color: 'var(--ink-3)' }}>{t.autoHint}</span>
              </label>
              <input
                type="number"
                min={1}
                placeholder={L('Tự động', 'Auto')}
                className="field-input"
                value={constraints.maxLayers ?? ''}
                onChange={(e) =>
                  onChangeConstraints({ ...constraints, maxLayers: handleNumber(e.target.value) })
                }
              />
            </div>

            <div className="field-group">
              <label className="field-label">
                <span>{t.maxSets}</span>
                <span style={{ color: 'var(--ink-3)' }}>{t.autoHint}</span>
              </label>
              <input
                type="number"
                min={1}
                placeholder={L('Tự động', 'Auto')}
                className="field-input"
                value={constraints.maxSetsPerMarker ?? ''}
                onChange={(e) =>
                  onChangeConstraints({
                    ...constraints,
                    maxSetsPerMarker: handleNumber(e.target.value),
                  })
                }
              />
            </div>

            <div className="field-group">
              <label className="field-label">
                <span>{t.maxLength}</span>
                <span style={{ color: 'var(--ink-3)' }}>{t.autoHint}</span>
              </label>
              <input
                type="number"
                min={500}
                step={100}
                placeholder={L('Tự động', 'Auto')}
                className="field-input"
                value={constraints.maxMarkerLengthMm ?? ''}
                onChange={(e) =>
                  onChangeConstraints({
                    ...constraints,
                    maxMarkerLengthMm: handleNumber(e.target.value),
                  })
                }
              />
            </div>
          </div>

          <div style={{ fontSize: 'var(--fs-ui)', fontWeight: 700, color: 'var(--navy)', marginTop: 4 }}>
            {lang === 'vi' ? 'Chiều giác · 0° / 180°' : 'Orientation · 0° / 180°'}
          </div>

          <div
            ref={dropdownRef}
            className={`direction-dropdown ${modeMenuOpen ? 'is-open' : ''}`}
            onKeyDown={handleDropdownKeyDown}
          >
            <button
              type="button"
              className="direction-dropdown-trigger"
              aria-haspopup="listbox"
              aria-expanded={modeMenuOpen}
              aria-label={L('Chọn chiều giác 0° / 180°', 'Choose grain orientation 0° / 180°')}
              onClick={() => {
                setFocusedModeIdx(activeModeIdx);
                setModeMenuOpen((o) => !o);
              }}
            >
              <span className="direction-dropdown-badge">{activeMode.badge}</span>
              <span className="direction-dropdown-copy">
                <strong className="direction-dropdown-title">{activeMode.title}</strong>
                <span className="direction-dropdown-desc">{activeMode.desc}</span>
              </span>
              <svg
                className="direction-dropdown-chevron"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M6 9l6 6 6-6" />
              </svg>
            </button>

            {modeMenuOpen && (
              <div
                className="direction-dropdown-menu"
                role="listbox"
                aria-label={L('Danh sách chế độ chiều giác', 'Orientation modes')}
              >
                {modes.map((m, idx) => {
                  const isSelected = constraints.directionMode === m.id;
                  const isFocused = focusedModeIdx === idx;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      className={`direction-dropdown-option ${isSelected ? 'selected' : ''} ${isFocused ? 'focused' : ''}`}
                      onMouseEnter={() => setFocusedModeIdx(idx)}
                      onClick={() => selectMode(m.id)}
                    >
                      <span className="direction-dropdown-badge">{m.badge}</span>
                      <span className="direction-dropdown-copy">
                        <strong className="direction-dropdown-title">{m.title}</strong>
                        <span className="direction-dropdown-desc">{m.desc}</span>
                      </span>
                      <span className="direction-dropdown-check" aria-hidden="true">
                        {isSelected ? '✓' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {constraints.directionMode === 'free_180' && dataset && (
            <details style={{ marginTop: 4 }}>
              <summary style={{ cursor: 'pointer', fontSize: 'var(--fs-small)', fontWeight: 600, color: 'var(--navy)' }}>
                {lang === 'vi' ? 'Tùy chỉnh góc xoay 0° / 180° riêng cho từng chi tiết' : 'Per-piece rotation'} ({dataset.pieces.length}{lang === 'vi' ? ' mục' : ' items'})
              </summary>
              <div className="table-wrap" style={{ maxHeight: 190, overflowY: 'auto', marginTop: 8 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{lang === 'vi' ? 'Cỡ' : 'Size'}</th>
                      <th>{lang === 'vi' ? 'Chi tiết' : 'Piece'}</th>
                      <th>{lang === 'vi' ? 'SL/bộ' : 'Qty/set'}</th>
                      <th>{lang === 'vi' ? 'Góc xoay quy định' : 'Rotation'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dataset.pieces.map((p) => {
                      const key = `${p.size}::${p.id}`;
                      const cur = constraints.pieceRotOverrides[key];
                      return (
                        <tr key={key}>
                          <td><strong>{p.size}</strong></td>
                          <td>{p.id}</td>
                          <td>{p.quantity}</td>
                          <td>
                            <select
                              className="field-input"
                              style={{ padding: '4px 8px', width: 'auto' }}
                              value={cur === undefined ? 'auto' : String(cur)}
                              onChange={(e) => setPieceOverride(key, e.target.value)}
                            >
                              <option value="auto">{lang === 'vi' ? 'Tự động (0° hoặc 180°)' : 'Auto (0° or 180°)'}</option>
                              <option value="0">{lang === 'vi' ? 'Cố định' : 'Fixed'} 0°</option>
                              <option value="180">{lang === 'vi' ? 'Cố định' : 'Fixed'} 180°</option>
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </details>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
            {solving && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span role="status" style={{ fontSize: 'var(--fs-small)', color: 'var(--navy)', fontWeight: 600 }}>
                    {deepProgress
                      ? L(
                          `Tối ưu sâu ≤ 300s (${deepProgress.status}) · ${Math.min(300, Math.round(deepProgress.elapsedSec))}s / ${Math.min(300, Math.round(deepProgress.limitSec))}s`,
                          `Deep ≤ 300s optimization (${deepProgress.status}) · ${Math.min(300, Math.round(deepProgress.elapsedSec))}s / ${Math.min(300, Math.round(deepProgress.limitSec))}s`
                        )
                      : elapsed < 2
                        ? (lang === 'vi' ? 'Đang phối cỡ & tách bàn trải…' : 'Generating size ratios…')
                        : (lang === 'vi' ? 'Đang giác sơ đồ & kiểm định 0,01 mm (giới hạn ≤ 300s)…' : 'Nesting & verifying 0.01 mm (limit ≤ 300s)…')} {!deepProgress && `· ${Math.min(300, elapsed)}s`}
                  </span>
                  <button type="button" className="btn btn-sm" onClick={onCancelSolve}>
                    {lang === 'vi' ? 'Dừng' : 'Cancel'}
                  </button>
                </div>
                <div className="solve-progress-strip">
                  <div
                    className="solve-progress-bar"
                    style={
                      deepProgress
                        ? {
                            animation: 'none',
                            width: `${Math.min(100, Math.max(4, (deepProgress.elapsedSec / Math.max(1, deepProgress.limitSec)) * 100))}%`,
                            transition: 'width 0.5s ease',
                          }
                        : undefined
                    }
                  />
                </div>
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1, minWidth: 160 }}
                disabled={!dataset || solving}
                onClick={onRunSolve}
              >
                {solving && !deepProgress ? t.runningBtn : t.runBtn}
              </button>
              {backendConnected && (
                <button
                  type="button"
                  className="btn btn-navy"
                  disabled={!dataset || solving}
                  onClick={onRunDeepSolve}
                  title={L('Chạy nền tối đa 300 giây để đạt hiệu suất vải cao nhất', 'Background 300s optimization for peak fabric efficiency')}
                >
                  {deepProgress
                    ? L('Đang tối ưu sâu…', 'Deep solving…')
                    : L('Tối ưu sâu 5 phút (300s)', 'Deep 5-min Solve (300s)')}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
