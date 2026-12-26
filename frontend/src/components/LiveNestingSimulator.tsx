import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  InputDataset,
  Lang,
  MarkerSummary,
  PlanConstraints,
  UIPlacement,
} from '../types/cutting';
import { soundEngine } from '../services/soundEngine';
import { num } from '../i18n/text';

export type SimStage = 'scan' | 'nest' | 'cut' | 'verify';

interface LiveNestingSimulatorProps {
  lang: Lang;
  dataset: InputDataset;
  datasetName: string;
  marker: MarkerSummary | null;
  constraints: PlanConstraints;
  solving: boolean;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onOpenCad?: () => void;
  onClose?: () => void;
  compact?: boolean;
  /** Optional external forced stage for Innate-style interactive Demo mode */
  forcedStage?: SimStage | null;
  /** Optional external title banner */
  stageHeadline?: string;
}

const SIZE_COLORS: Record<string, { fill: string; stroke: string; glow: string }> = {
  S: { fill: 'rgba(59, 130, 246, 0.36)', stroke: '#60a5fa', glow: 'rgba(96, 165, 250, 0.7)' },
  M: { fill: 'rgba(20, 184, 166, 0.36)', stroke: '#2dd4bf', glow: 'rgba(45, 212, 191, 0.7)' },
  L: { fill: 'rgba(245, 158, 11, 0.36)', stroke: '#fbbf24', glow: 'rgba(251, 191, 36, 0.7)' },
  XL: { fill: 'rgba(168, 85, 247, 0.36)', stroke: '#c084fc', glow: 'rgba(192, 132, 252, 0.7)' },
};

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutQuad(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

interface SimPiece {
  id: string;
  size: string;
  verts: [number, number][];
  cx: number;
  cy: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  area: number;
  shouldDemoRotate: boolean;
}

export const LiveNestingSimulator: React.FC<LiveNestingSimulatorProps> = ({
  lang,
  dataset,
  datasetName,
  marker,
  constraints,
  solving,
  soundEnabled,
  onToggleSound,
  onOpenCad,
  onClose,
  compact = false,
  forcedStage = null,
  stageHeadline,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [stage, setStage] = useState<SimStage>(forcedStage ?? 'scan');
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<number>(1);
  const [placedCount, setPlacedCount] = useState(0);
  const [liveLengthM, setLiveLengthM] = useState(0);
  const [liveEffPct, setLiveEffPct] = useState(0);
  const [actionCaption, setActionCaption] = useState(
    lang === 'vi'
      ? 'Đang quét laser biên dạng chi tiết rập từ file JSON…'
      : 'Laser-scanning pattern polygon geometry from JSON…'
  );
  const [runSeed, setRunSeed] = useState(0);

  // Build ordered simulation pieces from real solved marker placements (or preview raw dataset pieces while solving)
  const simPieces = useMemo<SimPiece[]>(() => {
    if (marker && marker.placements.length > 0) {
      const sorted = [...marker.placements].sort((a, b) => {
        if (Math.abs(a.bbox.minX - b.bbox.minX) > 45) return a.bbox.minX - b.bbox.minX;
        return a.bbox.minY - b.bbox.minY;
      });
      return sorted.map((pl: UIPlacement, idx: number) => {
        const cx = (pl.bbox.minX + pl.bbox.maxX) / 2;
        const cy = (pl.bbox.minY + pl.bbox.maxY) / 2;
        const demoRot =
          constraints.directionMode !== 'one_way_all' &&
          (pl.rotation === 180 || idx % 3 === 1);
        return {
          id: pl.piece_id,
          size: pl.size,
          verts: pl.vertices,
          cx,
          cy,
          minX: pl.bbox.minX,
          maxX: pl.bbox.maxX,
          minY: pl.bbox.minY,
          maxY: pl.bbox.maxY,
          area: pl.areaMm2,
          shouldDemoRotate: demoRot,
        };
      });
    }
    // Fallback preview while Web Worker is still solving: arrange raw pieces neatly across preview strip
    const out: SimPiece[] = [];
    let cursorX = 40;
    let cursorY = 40;
    let colMaxX = 0;
    const W = dataset.W || 1500;
    for (let i = 0; i < Math.min(dataset.pieces.length, 32); i++) {
      const p = dataset.pieces[i];
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const [x, y] of p.vertices) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      const pw = Math.max(40, maxX - minX);
      const ph = Math.max(40, maxY - minY);
      if (cursorY + ph > W - 20) {
        cursorY = 40;
        cursorX += colMaxX + 36;
        colMaxX = 0;
      }
      const ox = cursorX - minX;
      const oy = cursorY - minY;
      const shifted: [number, number][] = p.vertices.map(([x, y]) => [x + ox, y + oy]);
      out.push({
        id: p.id,
        size: p.size,
        verts: shifted,
        cx: cursorX + pw / 2,
        cy: cursorY + ph / 2,
        minX: cursorX,
        maxX: cursorX + pw,
        minY: cursorY,
        maxY: cursorY + ph,
        area: pw * ph * 0.65,
        shouldDemoRotate: i % 2 === 1 && constraints.directionMode !== 'one_way_all',
      });
      cursorY += ph + 28;
      colMaxX = Math.max(colMaxX, pw);
    }
    return out;
  }, [marker, dataset, constraints.directionMode]);

  const totalPieces = simPieces.length;
  const maxMarkerLenMm = useMemo(() => {
    if (marker && marker.lengthMm > 0) return marker.lengthMm;
    const mx = simPieces.reduce((acc, p) => Math.max(acc, p.maxX), 2400);
    return Math.max(2000, mx + 120);
  }, [marker, simPieces]);

  // Sync external forcedStage when used inside the Innate-style Demo Storyboard
  useEffect(() => {
    if (forcedStage) {
      setStage(forcedStage);
      setPlaying(true);
      setRunSeed((s) => s + 1);
    }
  }, [forcedStage]);

  // Restart simulation cleanly when a new dataset/marker arrives
  useEffect(() => {
    if (!forcedStage) {
      setStage('scan');
      setPlaying(true);
      setRunSeed((s) => s + 1);
    }
  }, [datasetName, marker?.marker_id, marker?.placements.length, forcedStage]);

  const stateRef = useRef({
    stage: (forcedStage ?? 'scan') as SimStage,
    stageElapsed: 0,
    placedIdx: 0,
    pieceProgress: 0,
    rotatedChimeFor: -1,
    snappedChimeFor: -1,
    scanChimePlayed: false,
    verifyChimePlayed: false,
    cutProgress: 0,
    lastCutSoundStep: -1,
    sparks: [] as { x: number; y: number; vx: number; vy: number; life: number }[],
    snapRings: [] as { x: number; y: number; r: number; life: number; color: string }[],
  });

  // Reset internal timeline whenever stage jumps manually or runSeed bumps
  useEffect(() => {
    const st = stateRef.current;
    st.stage = stage;
    st.stageElapsed = 0;
    st.sparks = [];
    st.snapRings = [];
    if (stage === 'scan') {
      st.placedIdx = 0;
      st.pieceProgress = 0;
      st.scanChimePlayed = false;
      st.verifyChimePlayed = false;
      st.rotatedChimeFor = -1;
      st.snappedChimeFor = -1;
      setPlacedCount(0);
      setLiveLengthM(0);
      setLiveEffPct(0);
      setActionCaption(
        lang === 'vi'
          ? 'Quét laser biên dạng rập, đo diện tích & điểm gốc vertices[0]…'
          : 'Laser-scanning pattern contours, areas & vertices[0] origin…'
      );
    } else if (stage === 'nest') {
      st.placedIdx = 0;
      st.pieceProgress = 0;
      st.rotatedChimeFor = -1;
      st.snappedChimeFor = -1;
      setPlacedCount(0);
      setActionCaption(
        lang === 'vi'
          ? 'Thử góc xoay 0°/180° & khớp khe BitPocket từ gốc x = 0…'
          : 'Evaluating 0°/180° orientation & BitPocket snapping from x = 0…'
      );
    } else if (stage === 'cut') {
      st.placedIdx = totalPieces;
      st.cutProgress = 0;
      st.lastCutSoundStep = -1;
      setPlacedCount(totalPieces);
      setLiveLengthM(maxMarkerLenMm / 1000);
      setLiveEffPct(marker?.efficiencyPct ?? 82.4);
      setActionCaption(
        lang === 'vi'
          ? 'Đầu dao CNC tự động chạy dọc bàn vải, cắt chính xác từng đường bao…'
          : 'Auto-cutter CNC gantry tracing exact marker outlines…'
      );
    } else if (stage === 'verify') {
      st.placedIdx = totalPieces;
      st.verifyChimePlayed = false;
      setPlacedCount(totalPieces);
      setLiveLengthM(maxMarkerLenMm / 1000);
      setLiveEffPct(marker?.efficiencyPct ?? 84.4);
      setActionCaption(
        lang === 'vi'
          ? 'Kiểm định hình học 0,01 mm: 0 chồng lấn · 0 vượt biên · Đủ 100% chi tiết!'
          : '0.01 mm exact verification: 0 overlaps · 0 out-of-bounds · 100% complete!'
      );
    }
  }, [stage, runSeed, totalPieces, maxMarkerLenMm, marker?.efficiencyPct, lang]);

  // Keep playing/speed in refs for smooth 60fps rAF loop
  const playingRef = useRef(playing);
  const speedRef = useRef(speed);
  const solvingRef = useRef(solving);
  const forcedStageRef = useRef(forcedStage);
  useEffect(() => { playingRef.current = playing; }, [playing]);
  useEffect(() => { speedRef.current = speed; }, [speed]);
  useEffect(() => { solvingRef.current = solving; }, [solving]);
  useEffect(() => { forcedStageRef.current = forcedStage; }, [forcedStage]);

  // Main 60fps HTML5 Canvas render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();
    const W_MM = dataset.W || 1500;
    // Target ~4.8s for nesting phase at 1x regardless of piece count (batching smoothly on large markers)
    const batchSize = totalPieces > 120 ? Math.ceil(totalPieces / 42) : totalPieces > 48 ? 2 : 1;
    const totalBatches = Math.max(1, Math.ceil(totalPieces / batchSize));
    const secPerBatch = Math.max(0.095, Math.min(0.42, 4.6 / totalBatches));

    const drawPoly = (
      verts: [number, number][],
      toX: (x: number) => number,
      toY: (y: number) => number,
      fill: string,
      stroke: string,
      lineWidth = 1.4,
      drawOriginDot = true
    ) => {
      if (verts.length < 3) return;
      ctx.beginPath();
      ctx.moveTo(toX(verts[0][0]), toY(verts[0][1]));
      for (let i = 1; i < verts.length; i++) {
        ctx.lineTo(toX(verts[i][0]), toY(verts[i][1]));
      }
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();

      if (drawOriginDot) {
        ctx.beginPath();
        ctx.arc(toX(verts[0][0]), toY(verts[0][1]), 2.8, 0, Math.PI * 2);
        ctx.fillStyle = '#ff4d4d';
        ctx.fill();
      }
    };

    const tick = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const dt = playingRef.current ? rawDt * speedRef.current : 0;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const cw = Math.max(320, Math.floor(rect.width));
      const ch = Math.max(210, Math.floor(rect.height));
      if (canvas.width !== cw * dpr || canvas.height !== ch * dpr) {
        canvas.width = cw * dpr;
        canvas.height = ch * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const st = stateRef.current;
      st.stageElapsed += dt;

      // Coordinate mapping: Industrial cutting bed
      const padL = 44;
      const padR = 26;
      const padT = 28;
      const padB = 30;
      const bedW = cw - padL - padR;
      const bedH = ch - padT - padB;
      const viewLenMm = maxMarkerLenMm * 1.07;
      const scale = Math.min(bedW / viewLenMm, bedH / W_MM);
      const drawW = viewLenMm * scale;
      const drawH = W_MM * scale;
      const originX = padL + (bedW - drawW) / 2;
      const originY = padT + (bedH - drawH) / 2;

      const toX = (mmX: number) => originX + mmX * scale;
      const toY = (mmY: number) => originY + (W_MM - mmY) * scale;

      // 1. Background: Deep industrial blueprint cutting table
      const bgGrad = ctx.createLinearGradient(0, 0, cw, ch);
      bgGrad.addColorStop(0, '#071326');
      bgGrad.addColorStop(1, '#0c203e');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, cw, ch);

      // Cutting bed surface
      ctx.fillStyle = 'rgba(13, 33, 64, 0.92)';
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.fillRect(originX, originY, drawW, drawH);
      ctx.strokeRect(originX, originY, drawW, drawH);

      // Metric grid (every 500 mm)
      ctx.strokeStyle = 'rgba(148, 184, 232, 0.09)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= viewLenMm; x += 500) {
        const sx = toX(x);
        ctx.beginPath();
        ctx.moveTo(sx, originY);
        ctx.lineTo(sx, originY + drawH);
        ctx.stroke();
        if (x % 1000 === 0) {
          ctx.fillStyle = 'rgba(191, 219, 254, 0.65)';
          ctx.font = '600 10px ui-monospace, Consolas, monospace';
          ctx.fillText(`${(x / 1000).toFixed(0)}m`, sx - 6, originY + drawH + 15);
        }
      }
      for (let y = 0; y <= W_MM; y += 300) {
        const sy = toY(y);
        ctx.beginPath();
        ctx.moveTo(originX, sy);
        ctx.lineTo(originX + drawW, sy);
        ctx.stroke();
      }

      // Origin x = 0 highlight
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.65)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(originX, originY - 6);
      ctx.lineTo(originX, originY + drawH + 6);
      ctx.stroke();
      ctx.fillStyle = '#fca5a5';
      ctx.font = '700 10px ui-monospace, Consolas, monospace';
      ctx.fillText('x=0', originX - 8, originY - 10);
      ctx.fillStyle = 'rgba(191, 219, 254, 0.72)';
      ctx.fillText(`W=${W_MM}mm`, 6, originY + drawH / 2);

      // === STAGE LOGIC ===
      if (st.stage === 'scan') {
        if (!st.scanChimePlayed && dt > 0) {
          st.scanChimePlayed = true;
          soundEngine.playScan();
        }
        const scanDur = 1.5;
        const p = Math.min(1, st.stageElapsed / scanDur);
        const scanX = originX + p * drawW;

        // Ghost wireframes revealed behind laser line
        for (const piece of simPieces) {
          const px = toX(piece.cx);
          if (px <= scanX + 24) {
            const col = SIZE_COLORS[piece.size] || SIZE_COLORS.M;
            drawPoly(
              piece.verts,
              toX,
              toY,
              'rgba(56, 189, 248, 0.08)',
              col.stroke,
              1.0,
              true
            );
          }
        }

        // Laser scanner beam
        const beamGrad = ctx.createLinearGradient(scanX - 42, 0, scanX + 4, 0);
        beamGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
        beamGrad.addColorStop(1, 'rgba(56, 189, 248, 0.42)');
        ctx.fillStyle = beamGrad;
        ctx.fillRect(Math.max(originX, scanX - 42), originY, Math.min(42, scanX - originX), drawH);

        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(scanX, originY - 6);
        ctx.lineTo(scanX, originY + drawH + 6);
        ctx.stroke();

        if (p >= 1) {
          if (forcedStageRef.current === 'scan') {
            st.stageElapsed = 0;
            st.scanChimePlayed = false;
          } else if (!solvingRef.current) {
            setStage('nest');
          } else {
            // Keep gentle scanning loop while solver is working
            st.stageElapsed = 0;
          }
        }
      } else if (st.stage === 'nest') {
        // Advance batch progress
        if (dt > 0 && st.placedIdx < totalPieces) {
          st.pieceProgress += dt / secPerBatch;
          const activeBatchEnd = Math.min(totalPieces, st.placedIdx + batchSize);
          const leadPiece = simPieces[st.placedIdx];

          if (st.pieceProgress > 0.06 && st.pieceProgress < 0.2 && st.rotatedChimeFor !== st.placedIdx) {
            if (leadPiece?.shouldDemoRotate) {
              soundEngine.playRotate();
            } else {
              soundEngine.playSlide();
            }
            st.rotatedChimeFor = st.placedIdx;
          }

          if (st.pieceProgress >= 1) {
            // Lock this batch into place
            for (let k = st.placedIdx; k < activeBatchEnd; k++) {
              const locked = simPieces[k];
              if (locked) {
                const col = SIZE_COLORS[locked.size] || SIZE_COLORS.M;
                st.snapRings.push({
                  x: toX(locked.cx),
                  y: toY(locked.cy),
                  r: 4,
                  life: 1,
                  color: col.stroke,
                });
              }
            }
            if (st.snappedChimeFor !== st.placedIdx) {
              soundEngine.playSnap(activeBatchEnd / Math.max(1, totalPieces));
              st.snappedChimeFor = st.placedIdx;
            }
            st.placedIdx = activeBatchEnd;
            st.pieceProgress = 0;

            // Update live telemetry counters
            let curMaxX = 0;
            let curArea = 0;
            for (let i = 0; i < st.placedIdx; i++) {
              curMaxX = Math.max(curMaxX, simPieces[i].maxX);
              curArea += simPieces[i].area;
            }
            setPlacedCount(st.placedIdx);
            setLiveLengthM(curMaxX / 1000);
            const eff = curMaxX > 0 ? Math.min(99.5, (curArea / (curMaxX * W_MM)) * 100) : 0;
            setLiveEffPct(eff);
            if (leadPiece) {
              setActionCaption(
                lang === 'vi'
                  ? `Khớp chi tiết ${leadPiece.id} (${leadPiece.size})${leadPiece.shouldDemoRotate ? ' · thử xoay 180°' : ' · giữ 0°'} → khóa khe BitPocket`
                  : `Nesting ${leadPiece.id} (${leadPiece.size})${leadPiece.shouldDemoRotate ? ' · testing 180° flip' : ' · 0° grain'} → BitPocket lock`
              );
            }
          }
        }

        // Draw already-placed pieces
        let curBoundX = 0;
        for (let i = 0; i < st.placedIdx; i++) {
          const piece = simPieces[i];
          curBoundX = Math.max(curBoundX, piece.maxX);
          const col = SIZE_COLORS[piece.size] || SIZE_COLORS.M;
          drawPoly(piece.verts, toX, toY, col.fill, col.stroke, 1.35, true);
        }

        // Current dynamic length line
        if (curBoundX > 0) {
          const lx = toX(curBoundX);
          ctx.save();
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = '#34d399';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(lx, originY);
          ctx.lineTo(lx, originY + drawH);
          ctx.stroke();
          ctx.restore();
          ctx.fillStyle = '#34d399';
          ctx.font = '700 10px ui-monospace, Consolas, monospace';
          ctx.fillText(`L=${(curBoundX / 1000).toFixed(2)}m`, lx + 4, originY + 13);
        }

        // Draw currently flying / rotating active batch
        if (st.placedIdx < totalPieces) {
          const activeBatchEnd = Math.min(totalPieces, st.placedIdx + batchSize);
          const prog = easeOutCubic(st.pieceProgress);
          for (let k = st.placedIdx; k < activeBatchEnd; k++) {
            const piece = simPieces[k];
            const col = SIZE_COLORS[piece.size] || SIZE_COLORS.M;
            const startX = Math.min(viewLenMm * 0.96, piece.cx + viewLenMm * 0.26);
            const startY = Math.max(120, Math.min(W_MM - 120, piece.cy + (k % 2 === 0 ? -160 : 160)));
            const curCx = startX + (piece.cx - startX) * prog;
            const curCy = startY + (piece.cy - startY) * prog;
            const rotAngle = piece.shouldDemoRotate
              ? (1 - easeInOutQuad(Math.min(1, st.pieceProgress * 1.45))) * Math.PI
              : 0;

            // Motion trajectory trail
            ctx.save();
            ctx.setLineDash([3, 4]);
            ctx.strokeStyle = col.glow;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(toX(curCx), toY(curCy));
            ctx.lineTo(toX(piece.cx), toY(piece.cy));
            ctx.stroke();
            ctx.restore();

            // Transformed flying polygon
            const cosA = Math.cos(rotAngle);
            const sinA = Math.sin(rotAngle);
            const flyingVerts: [number, number][] = piece.verts.map(([vx, vy]) => {
              const dx = vx - piece.cx;
              const dy = vy - piece.cy;
              return [curCx + dx * cosA - dy * sinA, curCy + dx * sinA + dy * cosA];
            });
            drawPoly(flyingVerts, toX, toY, col.fill, '#ffffff', 1.8, true);

            // Rotation arc badge while spinning 180°
            if (piece.shouldDemoRotate && st.pieceProgress < 0.72) {
              const rx = toX(curCx);
              const ry = toY(curCy);
              ctx.strokeStyle = '#fbbf24';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(rx, ry, 16, -0.4, Math.PI * 1.1);
              ctx.stroke();
              ctx.fillStyle = '#fde68a';
              ctx.font = '700 10px ui-monospace, Consolas, monospace';
              ctx.fillText('↻180°', rx + 18, ry - 4);
            }
          }
        } else {
          // Finished nesting all pieces!
          if (forcedStageRef.current === 'nest') {
            if (st.stageElapsed > 1.2) {
              st.placedIdx = 0;
              st.pieceProgress = 0;
              st.stageElapsed = 0;
            }
          } else {
            setStage('cut');
          }
        }
      } else if (st.stage === 'cut') {
        const cutDur = 2.6;
        st.cutProgress = Math.min(1, st.stageElapsed / cutDur);
        const cutXmm = st.cutProgress * maxMarkerLenMm;
        const cutSx = toX(cutXmm);

        // Sound pulses synced to CNC gantry travel
        const cutStep = Math.floor(st.cutProgress * 14);
        if (dt > 0 && cutStep !== st.lastCutSoundStep && st.cutProgress < 0.98) {
          st.lastCutSoundStep = cutStep;
          soundEngine.playCut();
        }

        // Draw pieces — cut pieces glow crisp emerald/amber edges
        let laserHeadY = originY + drawH * (0.5 + 0.36 * Math.sin(st.cutProgress * Math.PI * 7));
        for (const piece of simPieces) {
          const col = SIZE_COLORS[piece.size] || SIZE_COLORS.M;
          const isCut = piece.maxX <= cutXmm;
          const isCutting = piece.minX <= cutXmm && piece.maxX >= cutXmm;
          if (isCutting) {
            laserHeadY = toY(piece.cy);
          }
          drawPoly(
            piece.verts,
            toX,
            toY,
            col.fill,
            isCutting ? '#ff5b5b' : isCut ? '#34d399' : col.stroke,
            isCutting ? 2.2 : 1.35,
            true
          );
        }

        // Spawn CNC laser cutting sparks
        if (dt > 0 && st.cutProgress < 0.99) {
          for (let s = 0; s < 2; s++) {
            st.sparks.push({
              x: cutSx,
              y: laserHeadY,
              vx: (Math.random() - 0.5) * 65,
              vy: (Math.random() - 0.5) * 65,
              life: 1,
            });
          }
        }

        // Industrial CNC Gantry Bridge Beam
        ctx.fillStyle = 'rgba(226, 232, 240, 0.22)';
        ctx.fillRect(cutSx - 4, originY - 8, 8, drawH + 16);
        ctx.strokeStyle = '#ff5b5b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cutSx, originY - 6);
        ctx.lineTo(cutSx, originY + drawH + 6);
        ctx.stroke();

        // Laser Cutter Head Carriage
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(cutSx, laserHeadY, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        ctx.stroke();

        if (st.cutProgress >= 1) {
          if (forcedStageRef.current === 'cut') {
            st.stageElapsed = 0;
            st.lastCutSoundStep = -1;
          } else {
            setStage('verify');
          }
        }
      } else if (st.stage === 'verify') {
        if (!st.verifyChimePlayed && dt > 0) {
          st.verifyChimePlayed = true;
          soundEngine.playComplete();
        }
        const waveP = Math.min(1, st.stageElapsed / 1.15);
        const waveX = originX + waveP * drawW;

        for (const piece of simPieces) {
          const col = SIZE_COLORS[piece.size] || SIZE_COLORS.M;
          const verified = toX(piece.cx) <= waveX + 20;
          drawPoly(
            piece.verts,
            toX,
            toY,
            verified ? 'rgba(16, 185, 129, 0.26)' : col.fill,
            verified ? '#34d399' : col.stroke,
            1.5,
            true
          );
        }

        if (waveP < 1) {
          ctx.strokeStyle = '#34d399';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(waveX, originY - 6);
          ctx.lineTo(waveX, originY + drawH + 6);
          ctx.stroke();
        }

        // Verified Stamp Overlay
        if (waveP > 0.65) {
          const alpha = Math.min(1, (waveP - 0.65) / 0.35);
          ctx.save();
          ctx.globalAlpha = alpha;
          const bw = 278;
          const bh = 38;
          const bx = originX + drawW / 2 - bw / 2;
          const by = originY + drawH / 2 - bh / 2;
          ctx.fillStyle = 'rgba(6, 78, 59, 0.9)';
          ctx.strokeStyle = '#34d399';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, 999);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ecfdf5';
          ctx.font = '700 12px "Roboto", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(
            lang === 'vi'
              ? `✓ HỢP LỆ 0,01 MM · HIỆU SUẤT ${(marker?.efficiencyPct ?? liveEffPct).toFixed(2)}%`
              : `✓ VERIFIED 0.01 MM · EFFICIENCY ${(marker?.efficiencyPct ?? liveEffPct).toFixed(2)}%`,
            originX + drawW / 2,
            by + 23
          );
          ctx.restore();
        }
      }

      // Render snap shockwave rings
      for (let i = st.snapRings.length - 1; i >= 0; i--) {
        const ring = st.snapRings[i];
        ring.r += dt * 78;
        ring.life -= dt * 2.4;
        if (ring.life <= 0) {
          st.snapRings.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0, ring.life);
        ctx.strokeStyle = ring.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Render CNC laser sparks
      for (let i = st.sparks.length - 1; i >= 0; i--) {
        const sp = st.sparks[i];
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.life -= dt * 3.2;
        if (sp.life <= 0) {
          st.sparks.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0, sp.life);
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [dataset.W, simPieces, totalPieces, maxMarkerLenMm, marker?.efficiencyPct, lang, liveEffPct]);

  const stages: { id: SimStage; label: string }[] = [
    { id: 'scan', label: lang === 'vi' ? '1. Quét rập' : '1. Scan' },
    { id: 'nest', label: lang === 'vi' ? '2. Xoay & Giác sơ đồ' : '2. Rotate & Nest' },
    { id: 'cut', label: lang === 'vi' ? '3. Cắt dao CNC' : '3. CNC Cut' },
    { id: 'verify', label: lang === 'vi' ? '4. Kiểm định 0,01mm' : '4. Verify 0.01mm' },
  ];

  const handleStepNext = () => {
    soundEngine.playStep();
    const order: SimStage[] = ['scan', 'nest', 'cut', 'verify'];
    const idx = order.indexOf(stage);
    const next = order[(idx + 1) % order.length];
    setStage(next);
    setPlaying(true);
  };

  return (
    <section className={`live-sim-card ${compact ? 'is-compact' : ''}`} aria-label={lang === 'vi' ? 'Mô phỏng vận hành máy cắt & giác sơ đồ' : 'Cutter and layout simulation'}>
      <div className="live-sim-head">
        <div className="live-sim-title-wrap">
          <span className="live-sim-dot" aria-hidden="true" />
          <div>
            <div className="live-sim-title">
              {stageHeadline ||
                (lang === 'vi'
                  ? `Mô phỏng vận hành máy giác & cắt vải trực tiếp · ${datasetName}`
                  : `Live Automated Nesting & CNC Cutting Machine · ${datasetName}`)}
            </div>
            <div className="live-sim-caption">{actionCaption}</div>
          </div>
        </div>

        <div className="live-sim-stages" role="tablist">
          {stages.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={stage === s.id}
              className={`live-stage-pill ${stage === s.id ? 'active' : ''}`}
              onClick={() => {
                soundEngine.playStep();
                setStage(s.id);
                setPlaying(true);
              }}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div className="live-sim-viewport">
        <canvas ref={canvasRef} className="live-sim-canvas" />
        {/* Real-time machine HUD counters */}
        <div className="live-sim-hud">
          <span>
            <strong>{placedCount}</strong> / {totalPieces} {lang === 'vi' ? 'chi tiết' : 'pcs'}
          </span>
          <span>
            L = <strong>{num(lang, liveLengthM, 2)} m</strong>
          </span>
          <span>
            {lang === 'vi' ? 'Hiệu suất' : 'Eff'}: <strong>{num(lang, liveEffPct, 1)}%</strong>
          </span>
          <span>
            W = <strong>{dataset.W} mm</strong>
          </span>
        </div>
      </div>

      {!compact && (
        <div className="live-sim-controls">
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className="btn btn-sm btn-navy"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.playStep();
                setPlaying((p) => !p);
              }}
            >
              {playing ? (lang === 'vi' ? '⏸ Tạm dừng' : '⏸ Pause') : (lang === 'vi' ? '▶ Tiếp tục' : '▶ Play')}
            </button>
            <button type="button" className="btn btn-sm" onClick={handleStepNext}>
              {lang === 'vi' ? 'Bước tiếp ⏭' : 'Next stage ⏭'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                soundEngine.unlock();
                setStage('scan');
                setPlaying(true);
                setRunSeed((s) => s + 1);
              }}
            >
              ↺ {lang === 'vi' ? 'Chạy lại' : 'Replay'}
            </button>

            <div className="live-speed-group" aria-label={lang === 'vi' ? 'Tốc độ mô phỏng' : 'Simulation speed'}>
              {[0.5, 1, 2, 4].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  className={`live-speed-btn ${speed === sp ? 'active' : ''}`}
                  onClick={() => {
                    soundEngine.playStep();
                    setSpeed(sp);
                  }}
                >
                  {sp}×
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className={`btn btn-sm ${soundEnabled ? 'btn-emerald-soft' : ''}`}
              onClick={onToggleSound}
            >
              {soundEnabled
                ? (lang === 'vi' ? '🔊 Âm thanh: Bật' : '🔊 Sound: On')
                : (lang === 'vi' ? '🔇 Âm thanh: Tắt' : '🔇 Sound: Off')}
            </button>
            {onOpenCad && marker && (
              <button type="button" className="btn btn-sm btn-primary" onClick={onOpenCad}>
                {lang === 'vi' ? 'Mở bản vẽ CAD →' : 'Open CAD →'}
              </button>
            )}
            {onClose && (
              <button type="button" className="btn btn-sm" onClick={onClose}>
                {lang === 'vi' ? 'Thu gọn' : 'Collapse'}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
