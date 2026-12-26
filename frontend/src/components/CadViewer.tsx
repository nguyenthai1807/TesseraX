import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  InputDataset,
  Lang,
  MarkerSummary,
  PlanConstraints,
  RotationDeg,
  ThemeMode,
  UIPlacement,
  VerificationReport,
} from '../types/cutting';
import { DICT } from '../i18n/translations';
import { num, pick, say } from '../i18n/text';
import { computeBBox, polygonsOverlap, round3 } from '../engine/geometry';
import { soundEngine } from '../services/soundEngine';
import { IconAlert, IconCheck, IconDownload, IconLock, IconRotate, IconUnlock } from './Icons';

interface CadViewerProps {
  lang: Lang;
  theme?: ThemeMode;
  dataset: InputDataset;
  markers: MarkerSummary[];
  activeMarkerId: number;
  constraints: PlanConstraints;
  verification: VerificationReport | null;
  busy: boolean;
  onSelectMarker: (markerId: number) => void;
  onUpdatePlacements: (markerId: number, nextPlacements: UIPlacement[]) => void;
  onRelayoutRemaining: (markerId: number, lockedPlacements: UIPlacement[]) => void;
  onResetMarker: (markerId: number) => void;
  onDownloadSvg: (svgEl: SVGSVGElement | null, markerId: number) => void;
  onAskVerification: () => void;
  onReplaySimulation?: () => void;
}

export const SIZE_STROKE: Record<string, string> = {
  S: '#1d4ed8',
  M: '#0f766e',
  L: '#b45309',
  XL: '#9333ea',
};

export const SIZE_FILL: Record<string, string> = {
  S: 'rgba(29, 78, 216, 0.34)',
  M: 'rgba(15, 118, 110, 0.34)',
  L: 'rgba(180, 83, 9, 0.34)',
  XL: 'rgba(147, 51, 234, 0.34)',
};

export const CadViewer: React.FC<CadViewerProps> = ({
  lang,
  theme = 'light',
  dataset,
  markers,
  activeMarkerId,
  constraints,
  verification,
  busy,
  onSelectMarker,
  onUpdatePlacements,
  onRelayoutRemaining,
  onResetMarker,
  onDownloadSvg,
  onAskVerification,
  onReplaySimulation,
}) => {
  const t = DICT[lang];
  const L = pick(lang);
  const pan=useRef<number[]|null>(null);
  const [hand,setHand]=useState(false);
  const [darkBlueprint, setDarkBlueprint] = useState(theme === 'dark');

  useEffect(() => {
    setDarkBlueprint(theme === 'dark');
  }, [theme]);
  const [undoStack, setUndoStack] = useState<UIPlacement[][]>([]);
  const svgRef = useRef<SVGSVGElement>(null);
  const [zoom, setZoom] = useState(1);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [isolatedSetId, setIsolatedSetId] = useState<number | null>(null);
  const [dragState, setDragState] = useState<{
    uid: string;
    startClientX: number;
    startClientY: number;
    origTx: number;
    origTy: number;
  } | null>(null);
  // The piece under the pointer moves locally; the plan is re-checked once, on release
  const [dragged, setDragged] = useState<UIPlacement | null>(null);
  const [canvasEl, setCanvasEl] = useState<HTMLDivElement | null>(null);
  const [canvas, setCanvas] = useState({ w: 1000, h: 450 });

  useEffect(() => {
    setUndoStack([]);
  }, [activeMarkerId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && undoStack.length > 0 && !busy) {
        e.preventDefault();
        const prev = undoStack[undoStack.length - 1];
        setUndoStack((s) => s.slice(0, -1));
        onUpdatePlacements(activeMarkerId, prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undoStack, activeMarkerId, busy, onUpdatePlacements]);

  useEffect(() => {
    if (!canvasEl) return;
    const ro = new ResizeObserver(([entry]) =>
      setCanvas({ w: entry.contentRect.width, h: entry.contentRect.height })
    );
    ro.observe(canvasEl);
    return () => ro.disconnect();
  }, [canvasEl]);

  const marker = markers.find((m) => m.marker_id === activeMarkerId) ?? markers[0];

  const pieceDefMap = useMemo(() => {
    const map = new Map<string, [number, number][]>();
    for (const p of dataset.pieces) {
      map.set(`${p.size}::${p.id}`, p.vertices);
    }
    return map;
  }, [dataset.pieces]);

  const placements = useMemo(() => {
    if (!marker) return [];
    return dragged
      ? marker.placements.map((p) => (p.uid === dragged.uid ? dragged : p))
      : marker.placements;
  }, [marker, dragged]);

  // Real-time overlap highlight so overlapping pieces immediately appear in crimson
  const overlappingUids = useMemo(() => {
    const bad = new Set<string>();
    for (let i = 0; i < placements.length; i++) {
      const a = placements[i];
      for (let j = i + 1; j < placements.length; j++) {
        const b = placements[j];
        if (
          a.bbox.maxX <= b.bbox.minX + 0.01 ||
          b.bbox.maxX <= a.bbox.minX + 0.01 ||
          a.bbox.maxY <= b.bbox.minY + 0.01 ||
          b.bbox.maxY <= a.bbox.minY + 0.01
        ) {
          continue;
        }
        if (polygonsOverlap(a.vertices, a.bbox, b.vertices, b.bbox, 0.01)) {
          bad.add(a.uid);
          bad.add(b.uid);
        }
      }
    }
    return bad;
  }, [placements]);

  if (!marker) {
    return (
      <section className="card board">
        <h2 className="section-title">{t.cadTitle}</h2>
        <p style={{ color: 'var(--ink-2)', marginTop: 8 }}>{lang==='vi'?'Chưa có sơ đồ nào. Hãy lập kế hoạch ở mục Lập kế hoạch trước.':'Run a plan first.'}</p>
      </section>
    );
  }
  const selectedPiece = placements.find((p) => p.uid === selectedUid) ?? null;
  // One-way-per-set rotates the whole set, so a locked piece in the set blocks it
  const setHasLock =
    constraints.directionMode === 'one_way_per_set' &&
    !!selectedPiece &&
    marker.placements.some((p) => p.set_id === selectedPiece.set_id && p.locked);
  const canRotate =
    !busy && !!selectedPiece && !selectedPiece.locked && !setHasLock && constraints.directionMode !== 'one_way_all';
  const lockedCount = marker.placements.filter((p) => p.locked).length;

  const W = dataset.W;
  const viewLen = Math.max(marker.lengthMm + 300, constraints.maxMarkerLengthMm ?? 0, 2000);
  // Labels keep a constant size on screen: u = fabric millimetres per screen pixel
  const LABEL_PX = 13;
  const PAD_PX = { left: 48, right: 72, top: 28, bottom: 30 };
  const u = Math.max(
    viewLen / Math.max(80, canvas.w * zoom - PAD_PX.left - PAD_PX.right),
    W / Math.max(80, canvas.h * zoom - PAD_PX.top - PAD_PX.bottom)
  );
  const labelSize = LABEL_PX * u;
  const padLeft = PAD_PX.left * u;
  const padTop = PAD_PX.top * u;
  const padBottom = PAD_PX.bottom * u;
  const padRight = PAD_PX.right * u;
  // Map fabric coordinates (origin bottom-left: x right, y up) to SVG coordinates (y down)
  const toSvgX = (x: number) => padLeft + x;
  const toSvgY = (y: number) => padTop + (W - y);

  const handlePointerDown = (e: React.PointerEvent, pl: UIPlacement) => {
    if(hand || busy || e.button===1) return;
    e.stopPropagation();
    setSelectedUid(pl.uid);
    if (pl.locked) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setDragState({
      uid: pl.uid,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origTx: pl.tx,
      origTy: pl.ty,
    });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if(pan.current){
      const [x,y,left,top]=pan.current;
      const el=e.currentTarget as HTMLElement;
      el.scrollTo(left+x-e.clientX,top+y-e.clientY);
      return;
    }
    const scale=svgRef.current?.getScreenCTM()?.a;
    if (!dragState || !scale) return;
    const dxMm = (e.clientX - dragState.startClientX) / scale;
    const dyMm = -(e.clientY - dragState.startClientY) / scale; // y-axis points UP in fabric coords
    const pl = marker.placements.find((p) => p.uid === dragState.uid);
    if (!pl) return;

    // Translate directly from the piece's exact current vertices (zero flip/teleport bug!)
    const SNAP = 18;
    let effDx = dxMm;
    let effDy = dyMm;
    const testMinX = pl.bbox.minX + effDx;
    const testMinY = pl.bbox.minY + effDy;
    const testMaxY = pl.bbox.maxY + effDy;

    if (Math.abs(testMinX) < SNAP || testMinX < 0) {
      effDx = -pl.bbox.minX;
    }
    if (Math.abs(testMinY) < SNAP || testMinY < 0) {
      effDy = -pl.bbox.minY;
    } else if (Math.abs(W - testMaxY) < SNAP || testMaxY > W) {
      effDy = W - pl.bbox.maxY;
    }

    const verts: [number, number][] = pl.vertices.map(([vx, vy]) => [
      round3(vx + effDx),
      round3(vy + effDy),
    ]);
    const bbox = computeBBox(verts);
    setDragged({
      ...pl,
      tx: round3(dragState.origTx + effDx),
      ty: round3(dragState.origTy + effDy),
      vertices: verts,
      bbox,
    });
  };

  const handlePointerUp = () => {
    pan.current=null;
    if (dragState) setDragState(null);
    if (dragged) {
      setUndoStack((s) => [...s.slice(-14), marker.placements]);
      onUpdatePlacements(marker.marker_id, placements);
      setDragged(null);
    }
  };

  const handleUndo = () => {
    if (undoStack.length === 0 || busy) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    onUpdatePlacements(marker.marker_id, prev);
  };

  const toggleLock = () => {
    if (!selectedPiece) return;
    const next = marker.placements.map((pl) =>
      pl.uid === selectedPiece.uid ? { ...pl, locked: !pl.locked } : pl
    );
    onUpdatePlacements(marker.marker_id, next);
  };

  const toggleRotateSelected = () => {
    if (!selectedPiece || !canRotate) return;
    const nextRot: RotationDeg = selectedPiece.rotation === 0 ? 180 : 0;
    setUndoStack((s) => [...s.slice(-14), marker.placements]);
    soundEngine.playRotate();

    const next = marker.placements.map((pl) => {
      const shouldRotate =
        constraints.directionMode === 'one_way_per_set'
          ? pl.set_id === selectedPiece.set_id
          : pl.uid === selectedPiece.uid;
      if (!shouldRotate) return pl;
      const cx = (pl.bbox.minX + pl.bbox.maxX) * 0.5;
      const cy = (pl.bbox.minY + pl.bbox.maxY) * 0.5;
      const verts: [number, number][] = pl.vertices.map(([vx, vy]) => [
        round3(2 * cx - vx),
        round3(2 * cy - vy),
      ]);
      const bbox = computeBBox(verts);
      return {
        ...pl,
        rotation: nextRot,
        tx: round3(bbox.minX),
        ty: round3(bbox.minY),
        vertices: verts,
        bbox,
      };
    });
    onUpdatePlacements(marker.marker_id, next);
  };

  const xTicks: number[] = [];
  const stepX = [100, 250, 500, 1000, 2000, 5000].find((s) => s / u >= 64) ?? 10000;
  for (let x = 0; x <= viewLen; x += stepX) xTicks.push(x);

  const markerErrors = verification?.errors.filter(
    (e) => e.marker_id === undefined || e.marker_id === marker.marker_id
  ) ?? [];

  return (
    <section className="card board">
      <div className="card-header">
        <div>
          <h2 className="section-title">{lang==='vi'?'Sơ đồ':'Marker'} #{marker.marker_id}</h2>
          <div style={{ fontSize: 'var(--fs-small)', color: 'var(--ink-2)', marginTop: 2 }}>{t.cadHint}</div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <span className="badge badge-navy">
            x = 0 → {num(lang, marker.lengthM, 3)} m ({num(lang, marker.lengthMm, 1)} mm)
          </span>
          <span className="badge badge-pass">{lang==='vi'?'Hiệu suất':'Efficiency'} {num(lang, marker.efficiencyPct, 2)}%</span>
        </div>
      </div>

      <details className="cad-extra-stats">
        <summary>{lang === 'vi' ? 'Thông tin sơ đồ & bộ lọc' : 'Marker details & filters'}</summary>
        <span className="badge badge-navy">{lang==='vi'?'Đã khóa':'Locked'} {lockedCount}</span>
        <span className="badge badge-navy">W = {dataset.W} mm</span>
        <span className="badge badge-navy">{marker.placements.length} {lang === 'vi' ? 'chi tiết' : 'pieces'}</span>
      </details>

      {/* Marker Selector Strip */}
      <div className="cad-marker-bar">
        {markers.map((mk) => (
          <button
            key={mk.marker_id}
            type="button"
            className={`btn btn-sm ${mk.marker_id === marker.marker_id ? 'btn-navy' : ''}`}
            onClick={() => {
              onSelectMarker(mk.marker_id);
              setSelectedUid(null);
              setIsolatedSetId(null);
            }}
          >
            {lang === 'vi' ? 'Sơ đồ' : 'Marker'} #{mk.marker_id} · {num(lang, mk.efficiencyPct, 1)}%
          </button>
        ))}
      </div>

      {/* Live Verification Alert Banner */}
      {markerErrors.length > 0 ? (
        <div
          className="cad-verification"
          style={{
            marginBottom: 10,
            padding: '10px 12px',
            borderRadius: 'var(--radius)',
            background: 'var(--fail-soft)',
            border: '1px solid #f5c2c0',
            color: 'var(--fail)',
            fontSize: 'var(--fs-small)',
          }}
        >
          <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <IconAlert size={15} />
            {lang==='vi'?'Phát hiện ':'Found '}{markerErrors.length}{lang==='vi'?' lỗi kiểm định trên sơ đồ này':' validation errors'}:
          </strong>
          <ul style={{ marginLeft: 18, marginTop: 4 }}>
            {markerErrors.slice(0, 5).map((err, i) => (
              <li key={i}>{say(lang, err.message)}</li>
            ))}
          </ul>
          <button type="button" className="btn btn-sm" onClick={onAskVerification}>
            {lang === 'vi' ? 'Hỏi Tessy cách xử lý' : 'Ask Tessy for help'}
          </button>
        </div>
      ) : (
        <div
          className="cad-verification"
          style={{
            marginBottom: 10,
            padding: '8px 12px',
            borderRadius: 'var(--radius)',
            background: 'var(--pass-soft)',
            color: 'var(--pass)',
            fontSize: 'var(--fs-small)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
            <IconCheck size={15} />
            {!verification ? (lang==='vi'?'Chưa kiểm định':'Unchecked') : lang==='vi'?'Đủ bộ · Đúng chiều · Không chồng lấn > 0,01 mm':'Complete · Correct orientation · No overlap > 0.01 mm'}
          </span>
          <div style={{ display: 'flex', gap: 10, fontSize: 'var(--fs-small)' }}>
            {['S', 'M', 'L', 'XL'].map((sz) => (
              <span key={sz} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, background: SIZE_STROKE[sz], display: 'inline-block' }} />
                {sz}
              </span>
            ))}
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#dc2626', display: 'inline-block' }} />
              vertices[0]
            </span>
          </div>
        </div>
      )}

      {/* Selected piece inspector bar */}
      {selectedPiece && (
        <div
          className="cad-selection"
          style={{
            marginBottom: 10,
            padding: '8px 12px',
            borderRadius: 'var(--radius)',
            background: 'var(--surface-2)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            fontSize: 'var(--fs-small)',
          }}
        >
          <div>
            {lang==='vi'?'Đang chọn':'Selection'}: <strong>{selectedPiece.piece_id}</strong> · {lang==='vi'?'Cỡ ':'Size '}<strong>{selectedPiece.size}</strong> · {lang==='vi'?'Bộ ':'Set '}<strong>#{selectedPiece.set_id}</strong> · {lang==='vi'?'Góc ':'Angle '}<strong>{selectedPiece.rotation}°</strong> · {selectedPiece.locked ? (lang==='vi'?'Đã khóa':'Locked') : (lang==='vi'?'Kéo để chỉnh tay':'Drag to move')} · {lang==='vi'?'Vùng X':'Range X'}:[{num(lang, selectedPiece.bbox.minX, 1)}..{num(lang, selectedPiece.bbox.maxX, 1)}] Y:[{num(lang, selectedPiece.bbox.minY, 1)}..{num(lang, selectedPiece.bbox.maxY, 1)}] mm
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              setIsolatedSetId((cur) => (cur === selectedPiece.set_id ? null : selectedPiece.set_id))
            }
          >
            {isolatedSetId === selectedPiece.set_id ? (lang==='vi'?'Hiện tất cả các bộ':'Show all') : `${lang==='vi'?'Chỉ hiện bộ':'Isolate set'} #${selectedPiece.set_id}`}
          </button>
        </div>
      )}

      {/* Interactive SVG Fabric Sheet + Figma-style Floating Dock + Minimap */}
      <div className="cad-stage-wrap">
      <div
        ref={setCanvasEl}
        className={`cad-canvas-wrap ${hand ? 'hand' : ''} ${darkBlueprint ? 'blueprint-dark' : ''}`}
        onPointerDown={e=>{
          const el=e.currentTarget;
          el.setPointerCapture(e.pointerId);
          pan.current=[e.clientX,e.clientY,el.scrollLeft,el.scrollTop];
        }}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <svg
          ref={svgRef}
          className="cad-svg"
          width={zoom*100+'%'}
          height={zoom*100+'%'}
          viewBox={`0 0 ${viewLen + padLeft + padRight} ${W + padTop + padBottom}`}
          onClick={() => setSelectedUid(null)}
        >
          <defs><pattern id="fabric-grid" x={toSvgX(0)} y={toSvgY(0)} width="100" height="100" patternUnits="userSpaceOnUse"><path d="M100 0H0V100" stroke={darkBlueprint ? 'rgba(148,197,255,0.16)' : '#cedae8'} strokeWidth="1.6" fill="none"/></pattern></defs>
          {/* Fabric sheet background */}
          <rect
            x={toSvgX(0)}
            y={toSvgY(W)}
            width={viewLen}
            height={W}
            fill={darkBlueprint ? '#0d2240' : '#ffffff'}
            stroke={darkBlueprint ? '#60a5fa' : '#071d3c'}
            strokeWidth={3}
          />

          {/* Active marker length shaded area (from x=0 to marker.lengthMm) */}
          <rect
            x={toSvgX(0)}
            y={toSvgY(W)}
            width={marker.lengthMm}
            height={W}
            fill="url(#fabric-grid)"
          />

          {/* Grid & X-axis ruler from x = 0 */}
          {xTicks.map((x) => (
            <g key={`xt-${x}`}>
              <line
                x1={toSvgX(x)}
                y1={toSvgY(W)}
                x2={toSvgX(x)}
                y2={toSvgY(0)}
                stroke="#e2e8f0"
                strokeWidth={1.5}
              />
              <text
                x={toSvgX(x)}
                y={toSvgY(0) + 19 * u}
                fontSize={labelSize}
                fill="#474c57"
                textAnchor="middle"
                fontFamily="Roboto, sans-serif"
              >
                {num(lang, x / 1000, stepX < 500 ? 2 : 1)} m
              </text>
            </g>
          ))}

          {/* Y-axis labels (0 and W) */}
          <text x={padLeft - 6 * u} y={toSvgY(0)} fontSize={labelSize} fill="#071d3c" textAnchor="end" fontWeight="700">
            0
          </text>
          <text x={padLeft - 6 * u} y={toSvgY(W) + 10 * u} fontSize={labelSize} fill="#071d3c" textAnchor="end" fontWeight="700">
            {W}
          </text>
          <text x={toSvgX(0)} y={padTop - 9 * u} fontSize={labelSize} fill="#ad0303" fontWeight="700">
            x = 0
          </text>

          {/* Actual Marker End Line */}
          <line
            x1={toSvgX(marker.lengthMm)}
            y1={toSvgY(W) - 18}
            x2={toSvgX(marker.lengthMm)}
            y2={toSvgY(0) + 10}
            stroke="#ad0303"
            strokeWidth={4}
            strokeDasharray="14 8"
          />
          <text
            x={toSvgX(marker.lengthMm)}
            y={padTop - 9 * u}
            textAnchor="middle"
            fontSize={labelSize}
            fill="#ad0303"
            fontWeight="700"
          >
            L = {num(lang, marker.lengthM, 3)} m
          </text>

          {/* Max cutting table limit line if set */}
          {constraints.maxMarkerLengthMm != null && (
            <g>
              <line
                x1={toSvgX(constraints.maxMarkerLengthMm)}
                y1={toSvgY(W) - 16}
                x2={toSvgX(constraints.maxMarkerLengthMm)}
                y2={toSvgY(0) + 12}
                stroke="#071d3c"
                strokeWidth={4}
                strokeDasharray="6 6"
              />
              <text
                x={toSvgX(constraints.maxMarkerLengthMm) - 6 * u}
                y={toSvgY(0) - 8 * u}
                fontSize={labelSize}
                fill="#071d3c"
                textAnchor="end"
                fontWeight="700"
              >
                {L('Bàn cắt tối đa', 'Max table')}: {num(lang, constraints.maxMarkerLengthMm / 1000, 2)} m
              </text>
            </g>
          )}

          {/* Placed Polygons */}
          {placements.map((pl) => {
            const isSelected = pl.uid === selectedUid;
            const isOverlap = overlappingUids.has(pl.uid);
            const dimmed = isolatedSetId !== null && pl.set_id !== isolatedSetId;
            const stroke = isOverlap ? '#ef4444' : (SIZE_STROKE[pl.size] ?? '#071d3c');
            const fill = isOverlap ? 'rgba(239, 68, 68, 0.32)' : (SIZE_FILL[pl.size] ?? 'rgba(7, 29, 60, 0.2)');
            const points = pl.vertices.map(([x, y]) => `${toSvgX(x)},${toSvgY(y)}`).join(' ');
            const [v0x, v0y] = pl.vertices[0];
            const cx = (pl.bbox.minX + pl.bbox.maxX) * 0.5;
            const cy = (pl.bbox.minY + pl.bbox.maxY) * 0.5;
            // Longest label that fits inside the piece at the current zoom
            const roomX = (pl.bbox.maxX - pl.bbox.minX) / u - 8;
            const roomY = (pl.bbox.maxY - pl.bbox.minY) / u;
            const label =
              roomY >= LABEL_PX + 5
                ? [`${pl.size}#${pl.set_id} · ${pl.piece_id} · ${pl.rotation}°`, `${pl.size}#${pl.set_id} · ${pl.piece_id}`, `${pl.size}#${pl.set_id}`].find(
                    (s) => s.length * LABEL_PX * 0.58 <= roomX
                  )
                : undefined;

            return (
              <g
                key={pl.uid}
                opacity={dimmed ? 0.16 : 1}
                style={{ cursor: pl.locked ? 'not-allowed' : 'grab' }}
                onClick={(e) => {
                  if(hand) return;
                  e.stopPropagation();
                  setSelectedUid(pl.uid);
                }}
                onPointerDown={(e) => handlePointerDown(e, pl)}
              >
                <polygon
                  className={isSelected?'picked':pl.locked?'locked':''}
                  vectorEffect="non-scaling-stroke" points={points}
                  fill={isOverlap ? 'rgba(239, 68, 68, 0.36)' : isSelected ? 'rgba(218, 36, 28, 0.28)' : fill}
                  stroke={isOverlap ? '#ef4444' : isSelected ? '#ad0303' : pl.locked ? (darkBlueprint ? '#f8fafc' : '#071d3c') : stroke}
                  strokeWidth={isOverlap || isSelected ? 2 : pl.locked ? 1.6 : 0.85}
                  strokeDasharray={pl.locked ? '10 4' : undefined}
                />
                {/* Red dot at vertices[0] per Slide 17 */}
                <circle
                  cx={toSvgX(v0x)}
                  cy={toSvgY(v0y)}
                  r={2.6 * u}
                  fill="#dc2626"
                  stroke="#ffffff"
                  strokeWidth={0.7 * u}
                />
                {/* Label inside larger pieces */}
                {label && (
                  <text
                    x={toSvgX(cx)}
                    y={toSvgY(cy) + 4.5 * u}
                    fontSize={labelSize}
                    fill={darkBlueprint ? '#f8fafc' : '#071d3c'}
                    textAnchor="middle"
                    fontWeight="700"
                    pointerEvents="none"
                  >
                    {label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Live Minimap when zoomed in > 135% */}
      {zoom > 1.35 && (
        <div className="cad-minimap" aria-hidden="true">
          <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--navy)', marginBottom: 3 }}>
            {L('Thu nhỏ toàn sơ đồ', 'Minimap')} · {Math.round(zoom * 100)}%
          </div>
          <svg viewBox={`0 0 ${Math.max(400, marker.lengthMm + 60)} ${W}`} style={{ width: '100%', height: 42, display: 'block', background: darkBlueprint ? '#0d2240' : '#fff', borderRadius: 6 }}>
            {placements.map((pl) => (
              <polygon
                key={pl.uid}
                points={pl.vertices.map(([x, y]) => `${x},${W - y}`).join(' ')}
                fill={SIZE_FILL[pl.size] ?? 'rgba(7,29,60,0.3)'}
                stroke={SIZE_STROKE[pl.size] ?? '#071d3c'}
                strokeWidth={18}
              />
            ))}
          </svg>
        </div>
      )}

      {/* Figma-style Floating Liquid Glass Pill Dock */}
      <div className="cad-floating-dock" role="toolbar" aria-label={L('Công cụ CAD', 'CAD controls')}>
        <button className={'btn btn-sm ' + (hand ? 'btn-navy' : '')} aria-pressed={hand} onClick={() => setHand(!hand)}>
          ✥ {hand ? L('Di chuyển', 'Pan') : L('Chọn/Kéo', 'Select/Drag')}
        </button>
        <button aria-label={L('Thu nhỏ', 'Zoom out')} type="button" className="btn btn-sm" onClick={() => setZoom((z) => Math.max(0.4, +(z - 0.25).toFixed(2)))}>
          −
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setZoom(1)}>
          {Math.round(zoom * 100)}%
        </button>
        <button type="button" className="btn btn-sm" aria-label={L('Phóng to', 'Zoom in')} onClick={() => setZoom((z) => Math.min(12, +(z + 0.25).toFixed(2)))}>
          +
        </button>
        <span className="cad-dock-sep" aria-hidden="true" />
        <button
          type="button"
          className={'btn btn-sm ' + (darkBlueprint ? 'btn-navy' : '')}
          onClick={() => setDarkBlueprint((d) => !d)}
          title={L('Chuyển nền bàn cắt sáng / tối', 'Switch the table background: light / dark blueprint')}
        >
          {darkBlueprint ? L('☀ Nền sáng', '☀ Light') : L('◐ Nền tối', '◐ Blueprint')}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={undoStack.length === 0 || busy}
          onClick={handleUndo}
          title={L('Hoàn tác thao tác kéo gần nhất (Ctrl+Z)', 'Undo the last drag (Ctrl+Z)')}
        >
          ↶ {L('Hoàn tác', 'Undo')}{undoStack.length > 0 ? ` (${undoStack.length})` : ''}
        </button>
        <span className="cad-dock-sep" aria-hidden="true" />
        <button type="button" className="btn btn-sm" disabled={!selectedPiece || busy} onClick={toggleLock}>
          {selectedPiece?.locked ? <IconUnlock size={14} /> : <IconLock size={14} />}
          {selectedPiece?.locked ? t.unlockPiece : t.lockPiece}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={!canRotate}
          title={setHasLock ? (lang === 'vi' ? 'Bộ này có chi tiết đang khóa. Mở khóa để xoay cả bộ.' : 'This set has a locked piece. Unlock it to rotate the set.') : undefined}
          onClick={toggleRotateSelected}
        >
          <IconRotate size={14} />
          180°
        </button>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={busy}
          onClick={() =>
            onRelayoutRemaining(
              marker.marker_id,
              marker.placements.filter((p) => p.locked)
            )
          }
        >
          {busy ? (lang === 'vi' ? 'Đang giác…' : 'Nesting…') : t.relayoutBtn}
        </button>
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => onResetMarker(marker.marker_id)}>
          {t.resetMarker}
        </button>
        {onReplaySimulation && (
          <button
            type="button"
            className="btn btn-sm btn-emerald-soft"
            onClick={() => {
              soundEngine.unlock();
              soundEngine.playStep();
              onReplaySimulation();
            }}
          >
            ▶ {lang === 'vi' ? 'Mô phỏng' : 'Simulate'}
          </button>
        )}
        <button type="button" className="btn btn-sm btn-navy" onClick={() => onDownloadSvg(svgRef.current, marker.marker_id)}>
          <IconDownload size={14} />
          SVG
        </button>
      </div>
      </div>
    </section>
  );
};
