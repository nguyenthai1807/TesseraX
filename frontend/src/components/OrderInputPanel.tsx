import React, { useEffect, useRef, useState } from 'react';
import type { DirectionMode, InputDataset, Lang, PlanConstraints, RotationDeg } from '../types/cutting';
import type { QualifyingRecord } from '../services/apiClient';
import { DICT } from '../i18n/translations';
import { pick, type LocalText } from '../i18n/text';
import { IconUpload } from './Icons';

export interface SampleItem {
  id: string;
  label: string;
  file: string;
  meta: LocalText;
  optimalEffPct?: number;
}

export const OFFICIAL_SAMPLES: SampleItem[] = [
  { id: 'PPJ-QJM-002-100CT', label: 'PPJ-QJM-002-100CT.json', file: '/samples/PPJ-QJM-002-100CT.json', meta: { vi: 'Khổ 1500 mm · 965 áo (S–XL)', en: 'W=1500 mm · 965 pcs (S–XL)' }, optimalEffPct: 86.74 },
  { id: '228', label: '228.json', file: '/samples/228.json', meta: { vi: 'Khổ 1500 mm · 810 áo (S–XL)', en: 'W=1500 mm · 810 pcs (S–XL)' }, optimalEffPct: 86.48 },
  { id: '9968', label: '9968.json', file: '/samples/9968.json', meta: { vi: 'Khổ 1390 mm · 860 áo (S–XL)', en: 'W=1390 mm · 860 pcs (S–XL)' }, optimalEffPct: 83.58 },
  { id: 'dev3-105-pcs', label: 'dev3-105-pcs.json', file: '/samples/dev3-105-pcs.json', meta: { vi: 'Khổ 1500 mm · 105 áo', en: 'W=1500 mm · 105 pcs' }, optimalEffPct: 95.15 },
  { id: '282626', label: '282626.json', file: '/samples/282626.json', meta: { vi: 'Khổ 1500 mm · Đa cỡ S–XL', en: 'W=1500 mm · Multi-size' }, optimalEffPct: 90.34 },
  { id: 'Z80252', label: 'Z80252.json', file: '/samples/Z80252.json', meta: { vi: 'Khổ 1500 mm · Đa cỡ S–XL', en: 'W=1500 mm · Multi-size' }, optimalEffPct: 90.64 },
  { id: '44720', label: '44720.json', file: '/samples/44720.json', meta: { vi: 'Khổ 1500 mm · Đa cỡ S–XL', en: 'W=1500 mm · Multi-size' }, optimalEffPct: 89.58 },
  { id: 'IN51', label: 'IN51.json', file: '/samples/IN51.json', meta: { vi: 'Khổ 1500 mm · Đa cỡ S–XL', en: 'W=1500 mm · Multi-size' }, optimalEffPct: 89.12 },
  { id: '232161', label: '232161.json', file: '/samples/232161.json', meta: { vi: 'Khổ 1500 mm · Đa cỡ S–XL', en: 'W=1500 mm · Multi-size' }, optimalEffPct: 86.44 },
  { id: '54304', label: '54304.json', file: '/samples/54304.json', meta: { vi: 'Khổ 1500 mm · Đa cỡ S–XL', en: 'W=1500 mm · Multi-size' }, optimalEffPct: 87.77 },
  { id: 'V3207-BLUE', label: 'V3207-BLUE.json', file: '/samples/V3207-BLUE.json', meta: { vi: 'Khổ 1500 mm · Đa cỡ S–XL', en: 'W=1500 mm · Multi-size' }, optimalEffPct: 86.35 },
];

interface OrderInputPanelProps {
  lang: Lang;
  dataset: InputDataset | null;
  datasetName: string;
  constraints: PlanConstraints;
  solving: boolean;
  uploadError: string | null;
  qualifyingList: QualifyingRecord[];
  qualifyingLoading?: boolean;
  onAskUploadError: () => void;
  onLoadFile: (file: File) => void;
  onLoadSample: (sample: SampleItem) => void;
  onLoadQualifyingSet: (sid: number) => void;
  onChangeConstraints: (next: PlanConstraints) => void;
  onRunSolve: () => void;
  onCancelSolve: () => void;
  onReplaySimulation?: () => void;
}

export const OrderInputPanel: React.FC<OrderInputPanelProps> = ({
  lang,
  dataset,
  datasetName,
  constraints,
  solving,
  uploadError,
  onAskUploadError,
  onLoadFile,
  onLoadSample,
  onChangeConstraints,
  onRunSolve,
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

  useEffect(() => {
    if (!solving) return;
    setElapsed(0);
    const t0 = Date.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - t0) / 1000)), 1000);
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
              const f = e.dataTransfer.files?.[0];
              if (f) onLoadFile(f);
            }}
          >
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onLoadFile(f);
                e.target.value = '';
              }}
            />
            <div style={{ fontWeight: 700, color: 'var(--navy)', marginBottom: 6 }}>
              {t.uploadDrop}
            </div>
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--ink-3)' }}>
              {L(
                'Chọn tệp đơn hàng trên máy tính để bắt đầu xếp sơ đồ',
                'Choose an order file from your computer to start nesting'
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
          </div>

          {uploadError && (
            <div className="upload-error-help" role="alert">
              <span>{uploadError}</span>
              <button type="button" className="btn btn-sm" onClick={onAskUploadError}>
                {lang === 'vi' ? 'Hỏi Tessy cách sửa JSON' : 'Ask Tessy about JSON'}
              </button>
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
                    {elapsed < 2
                      ? (lang === 'vi' ? 'Đang phối cỡ & tách bàn trải…' : 'Generating size ratios…')
                      : (lang === 'vi' ? 'Đang giác sơ đồ & kiểm định 0,01 mm…' : 'Nesting & verifying 0.01 mm…')} · {elapsed}s
                  </span>
                  <button type="button" className="btn btn-sm" onClick={onCancelSolve}>
                    {lang === 'vi' ? 'Dừng' : 'Cancel'}
                  </button>
                </div>
                <div className="solve-progress-strip">
                  <div className="solve-progress-bar" />
                </div>
              </div>
            )}
            <button
              type="button"
              className="btn btn-primary"
              disabled={!dataset || solving}
              onClick={onRunSolve}
            >
              {solving ? t.runningBtn : t.runBtn}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
