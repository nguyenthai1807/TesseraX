import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { DirectionMode, InputDataset, Lang, PlanConstraints, RotationDeg } from '../types/cutting';
import type { QualifyingRecord } from '../services/apiClient';
import { DICT } from '../i18n/translations';
import { num, pick, say, type LocalText } from '../i18n/text';
import { IconUpload } from './Icons';

export interface SampleItem {
  id: string;
  label: string;
  file: string;
  meta: LocalText;
  v6EffPct?: number;
}

export const OFFICIAL_SAMPLES: SampleItem[] = [
  { id: 'PPJ-QJM-002-100CT', label: 'PPJ-QJM-002-100CT.json', file: '/samples/PPJ-QJM-002-100CT.json', meta: { vi: 'W=1500 · 965 sp', en: 'W=1500 · 965 pcs' }, v6EffPct: 84.31 },
  { id: '228', label: '228.json', file: '/samples/228.json', meta: { vi: 'W=1500 · 810 sp', en: 'W=1500 · 810 pcs' }, v6EffPct: 81.56 },
  { id: '9968', label: '9968.json', file: '/samples/9968.json', meta: { vi: 'W=1390 · 860 sp', en: 'W=1390 · 860 pcs' }, v6EffPct: 80.23 },
  { id: 'dev3-105-pcs', label: 'dev3-105-pcs.json', file: '/samples/dev3-105-pcs.json', meta: { vi: 'W=1500 · 105 sp (M)', en: 'W=1500 · 105 pcs (M)' }, v6EffPct: 95.15 },
  { id: '282626', label: '282626.json', file: '/samples/282626.json', meta: { vi: 'W=1500 · BE v6.0', en: 'W=1500 · BE v6.0' }, v6EffPct: 88.20 },
  { id: 'Z80252', label: 'Z80252.json', file: '/samples/Z80252.json', meta: { vi: 'W=1500 · BE v6.0', en: 'W=1500 · BE v6.0' }, v6EffPct: 87.85 },
  { id: '44720', label: '44720.json', file: '/samples/44720.json', meta: { vi: 'W=1500 · BE v6.0', en: 'W=1500 · BE v6.0' }, v6EffPct: 86.59 },
  { id: 'IN51', label: 'IN51.json', file: '/samples/IN51.json', meta: { vi: 'W=1500 · BE v6.0', en: 'W=1500 · BE v6.0' }, v6EffPct: 85.65 },
  { id: '232161', label: '232161.json', file: '/samples/232161.json', meta: { vi: 'W=1500 · BE v6.0', en: 'W=1500 · BE v6.0' }, v6EffPct: 84.98 },
  { id: '54304', label: '54304.json', file: '/samples/54304.json', meta: { vi: 'W=1500 · BE v6.0', en: 'W=1500 · BE v6.0' }, v6EffPct: 84.78 },
  { id: 'V3207-BLUE', label: 'V3207-BLUE.json', file: '/samples/V3207-BLUE.json', meta: { vi: 'W=1500 · BE v6.0', en: 'W=1500 · BE v6.0' }, v6EffPct: 80.72 },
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
  qualifyingList,
  qualifyingLoading = false,
  onAskUploadError,
  onLoadFile,
  onLoadSample,
  onLoadQualifyingSet,
  onChangeConstraints,
  onRunSolve,
  onCancelSolve,
  onReplaySimulation,
}) => {
  const t = DICT[lang];
  const L = pick(lang);
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [libraryTab, setLibraryTab] = useState<'final' | 'qualifying'>('final');
  const [qSearch, setQSearch] = useState('');
  const [qCluster, setQCluster] = useState<string>('all');

  useEffect(() => {
    if (!solving) return;
    setElapsed(0);
    const t0 = Date.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [solving, dataset]);

  const filteredQualifying = useMemo(() => {
    const needle = qSearch.trim().toLowerCase();
    return qualifyingList.filter((r) => {
      if (qCluster !== 'all' && r.cluster !== qCluster) return false;
      if (!needle) return true;
      return String(r.id).includes(needle) || r.file.toLowerCase().includes(needle);
    });
  }, [qualifyingList, qSearch, qCluster]);

  const handleNumber = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
  };

  const modes: { id: DirectionMode; title: string; desc: string }[] = [
    { id: 'one_way_all', title: t.modeAll, desc: t.modeAllDesc },
    { id: 'one_way_per_set', title: t.modeSet, desc: t.modeSetDesc },
    { id: 'free_180', title: t.modeFree, desc: t.modeFreeDesc },
  ];

  const totalOrder = dataset
    ? Object.values(dataset.order).reduce((a, b) => a + b, 0)
    : 0;

  const setPieceOverride = (key: string, val: string) => {
    const next = { ...constraints.pieceRotOverrides };
    if (val === 'auto') {
      delete next[key];
    } else {
      next[key] = (Number(val) === 180 ? 180 : 0) as RotationDeg;
    }
    onChangeConstraints({ ...constraints, pieceRotOverrides: next });
  };

  const pickRandomQualifying = () => {
    const pool = filteredQualifying.length > 0 ? filteredQualifying : qualifyingList;
    if (pool.length === 0) return;
    const item = pool[Math.floor(Math.random() * pool.length)];
    onLoadQualifyingSet(item.id);
  };

  return (
    <section className="card">
      <div className="card-header">
        <h2 className="section-title">
          <IconUpload size={18} />
          {lang === 'vi' ? 'Đơn hàng & Kho 1.011 bộ dữ liệu' : 'Order & 1,011 Dataset Library'}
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
        {/* Upload & 11 Final + 1,000 Qualifying Library Column */}
        <div>
          <div
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter') fileRef.current?.click(); }}
            className={`dropzone ${dragOver ? 'dragover' : ''}`}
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
            <div style={{ fontWeight: 700, color: 'var(--navy)', marginBottom: 4 }}>
              {t.uploadDrop}
            </div>
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--ink-3)' }}>
              {lang === 'vi'
                ? 'Hỗ trợ cả định dạng Chung kết ({ W, order, pieces }) và Vòng loại ({ placements }) — tự động mô phỏng máy cắt khi nạp'
                : 'Supports both Final ({ W, order, pieces }) & Qualifying ({ placements }) JSON — launches live simulation automatically'}
            </div>
          </div>

          {uploadError && (
            <div className="upload-error-help" role="alert">
              <span>{uploadError}</span>
              <button type="button" className="btn btn-sm" onClick={onAskUploadError}>
                {lang === 'vi' ? 'Hỏi Tessy cách sửa JSON' : 'Ask Tessy about JSON'}
              </button>
            </div>
          )}

          {/* Switch between 11 Final Round datasets (BE v6.0 84.43%) and 1,000 Qualifying JSONs */}
          <div className="dataset-lib-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={libraryTab === 'final'}
              className={`dataset-lib-tab ${libraryTab === 'final' ? 'active' : ''}`}
              onClick={() => setLibraryTab('final')}
            >
              {lang === 'vi' ? '11 bộ Chung kết (BE v6.0 · 84,43%)' : '11 Final Sets (BE v6.0 · 84.43%)'}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={libraryTab === 'qualifying'}
              className={`dataset-lib-tab ${libraryTab === 'qualifying' ? 'active' : ''}`}
              onClick={() => setLibraryTab('qualifying')}
            >
              {lang === 'vi' ? `1.000 bộ Vòng loại (${qualifyingList.length || 1000})` : `1,000 Qualifying (${qualifyingList.length || 1000})`}
            </button>
          </div>

          {libraryTab === 'final' ? (
            <div className="sample-chips" style={{ marginTop: 10 }}>
              {OFFICIAL_SAMPLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`sample-chip ${datasetName === s.label ? 'active' : ''}`}
                  onClick={() => onLoadSample(s)}
                  title={`${s.label} · ${say(lang, s.meta)}${s.v6EffPct ? ` · BE v6.0: ${s.v6EffPct}%` : ''}`}
                >
                  <span>{s.id}</span>
                  {s.v6EffPct && <span className="sample-chip-eff">{num(lang, s.v6EffPct, 1)}%</span>}
                </button>
              ))}
            </div>
          ) : (
            <div className="qualifying-browser">
              <div className="qualifying-toolbar">
                <input
                  type="search"
                  className="field-input qualifying-search"
                  placeholder={lang === 'vi' ? 'Tìm số hiệu 0–999 (vd: 252, 00042)…' : 'Search set 0–999…'}
                  value={qSearch}
                  onChange={(e) => setQSearch(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-navy"
                  onClick={pickRandomQualifying}
                  disabled={qualifyingLoading || qualifyingList.length === 0}
                >
                  🎲 {lang === 'vi' ? 'Ngẫu nhiên' : 'Random'}
                </button>
              </div>
              <div className="qualifying-clusters">
                {['all', '000-250', '251-500', '501-750', '751-999'].map((cl) => (
                  <button
                    key={cl}
                    type="button"
                    className={`sample-chip ${qCluster === cl ? 'active' : ''}`}
                    onClick={() => setQCluster(cl)}
                  >
                    {cl === 'all' ? (lang === 'vi' ? 'Tất cả (1.000)' : 'All (1,000)') : cl}
                  </button>
                ))}
              </div>
              <div className="qualifying-grid">
                {filteredQualifying.slice(0, 60).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`qualifying-item ${datasetName === item.file ? 'active' : ''}`}
                    onClick={() => onLoadQualifyingSet(item.id)}
                    disabled={qualifyingLoading}
                  >
                    <span className="q-id">#{String(item.id).padStart(3, '0')}</span>
                    <span className="q-util">{num(lang, item.util, 1)}%</span>
                    <span className="q-meta">{item.n}/{item.n_upper} {L('bộ', 'sets')}</span>
                  </button>
                ))}
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 6 }}>
                {lang === 'vi'
                  ? `Hiển thị ${Math.min(60, filteredQualifying.length)} / ${filteredQualifying.length} bộ khớp (gõ số 0–999 để nhảy thẳng tới bất kỳ bộ nào).`
                  : `Showing ${Math.min(60, filteredQualifying.length)} / ${filteredQualifying.length} matching sets (type 0–999 to jump).`}
              </div>
            </div>
          )}

          {dataset && (
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 'var(--fs-small)', fontWeight: 600, color: 'var(--ink-2)' }}>
                  {t.fixedWidth}: <strong style={{ color: 'var(--navy)' }}>{dataset.W} mm</strong>
                </span>
                <span className="badge badge-navy">
                  {lang === 'vi' ? 'Tổng đơn' : 'Total'}: {totalOrder}
                </span>
              </div>
              <div className="size-pill-row" aria-label={t.orderSummary}>
                {Object.entries(dataset.order).map(([sz, qty]) => (
                  <span key={sz} className={`size-pill sz-${sz}`}>
                    <span>{sz}</span>
                    <span>{qty}</span>
                  </span>
                ))}
              </div>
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

          <div className="mode-grid">
            {modes.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`mode-card ${constraints.directionMode === m.id ? 'active' : ''}`}
                onClick={() => onChangeConstraints({ ...constraints, directionMode: m.id })}
              >
                <div title={m.desc} className="mode-card-title">{m.title}</div>
                <div className="mode-card-desc">{m.desc}</div>
              </button>
            ))}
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
