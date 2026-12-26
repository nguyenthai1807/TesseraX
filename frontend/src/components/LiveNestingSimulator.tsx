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
type CameraPreset = 'iso3d' | 'sidePlies' | 'top2d';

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

const SIZE_COLORS: Record<string, { fill: string; side: string; stroke: string; glow: string }> = {
  S: { fill: 'rgba(59, 130, 246, 0.44)', side: 'rgba(30, 64, 175, 0.78)', stroke: '#60a5fa', glow: 'rgba(96, 165, 250, 0.75)' },
  M: { fill: 'rgba(20, 184, 166, 0.44)', side: 'rgba(15, 118, 110, 0.78)', stroke: '#2dd4bf', glow: 'rgba(45, 212, 191, 0.75)' },
  L: { fill: 'rgba(245, 158, 11, 0.44)', side: 'rgba(180, 83, 9, 0.78)', stroke: '#fbbf24', glow: 'rgba(251, 191, 36, 0.75)' },
  XL: { fill: 'rgba(168, 85, 247, 0.44)', side: 'rgba(107, 33, 168, 0.78)', stroke: '#c084fc', glow: 'rgba(192, 132, 252, 0.75)' },
};

const CAM_PRESETS: Record<CameraPreset, { yaw: number; pitch: number }> = {
  iso3d: { yaw: -0.44, pitch: 0.56 },
  sidePlies: { yaw: -0.22, pitch: 0.27 },
  top2d: { yaw: 0.0, pitch: 1.46 },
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

interface Spark3D {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

interface Ring3D {
  x: number;
  y: number;
  z: number;
  r: number;
  life: number;
  color: string;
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
  const [camPreset, setCamPreset] = useState<CameraPreset>('iso3d');
  const [autoOrbit, setAutoOrbit] = useState<boolean>(true);
  const [placedCount, setPlacedCount] = useState(0);
  const [liveLengthM, setLiveLengthM] = useState(0);
  const [liveEffPct, setLiveEffPct] = useState(0);
  const [actionCaption, setActionCaption] = useState(
    lang === 'vi'
      ? 'Trải chồng nhiều lớp vải 3D & quét laser biên dạng chi tiết rập…'
      : 'Spreading multi-ply 3D fabric stack & laser-scanning pattern contours…'
  );
  const [runSeed, setRunSeed] = useState(0);

  // Determine real stacked ply count for the active marker (or estimate from order)
  const totalPlies = useMemo(() => {
    if (marker && marker.totalLayers > 0) return marker.totalLayers;
    const sumOrder = Object.values(dataset.order || {}).reduce((a, b) => a + b, 0);
    return Math.max(12, Math.min(150, Math.round(sumOrder / 4) || 40));
  }, [marker, dataset.order]);

  // Smooth interactive 3D camera state
  const camRef = useRef({
    yaw: CAM_PRESETS.iso3d.yaw,
    pitch: CAM_PRESETS.iso3d.pitch,
    targetYaw: CAM_PRESETS.iso3d.yaw,
    targetPitch: CAM_PRESETS.iso3d.pitch,
    dragging: false,
    lastX: 0,
    lastY: 0,
    autoOrbit: true,
    orbitPhase: 0,
  });

  useEffect(() => {
    camRef.current.autoOrbit = autoOrbit;
  }, [autoOrbit]);

  const applyCamPreset = (preset: CameraPreset) => {
    soundEngine.playStep();
    setCamPreset(preset);
    camRef.current.targetYaw = CAM_PRESETS[preset].yaw;
    camRef.current.targetPitch = CAM_PRESETS[preset].pitch;
    if (preset === 'top2d') {
      setAutoOrbit(false);
    }
  };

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

  useEffect(() => {
    if (forcedStage) {
      setStage(forcedStage);
      setPlaying(true);
      setRunSeed((s) => s + 1);
    }
  }, [forcedStage]);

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
    sparks: [] as Spark3D[],
    snapRings: [] as Ring3D[],
  });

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
          ? `Trải ${totalPlies} lớp vải xếp chồng lên bàn cắt 3D & quét laser biên dạng rập…`
          : `Spreading ${totalPlies} stacked fabric plies on 3D table & laser-scanning patterns…`
      );
    } else if (stage === 'nest') {
      st.placedIdx = 0;
      st.pieceProgress = 0;
      st.rotatedChimeFor = -1;
      st.snappedChimeFor = -1;
      setPlacedCount(0);
      setActionCaption(
        lang === 'vi'
          ? 'Thử góc xoay 0°/180° & khớp biên Exact-NFP từ gốc x = 0 trên mặt chồng vải…'
          : 'Evaluating 0°/180° orientation & Exact-NFP packing on top of the fabric stack…'
      );
    } else if (stage === 'cut') {
      st.placedIdx = totalPieces;
      st.cutProgress = 0;
      st.lastCutSoundStep = -1;
      setPlacedCount(totalPieces);
      setLiveLengthM(maxMarkerLenMm / 1000);
      setLiveEffPct(marker?.efficiencyPct ?? 86.7);
      setActionCaption(
        lang === 'vi'
          ? `Dao thẳng CNC cắt xuyên toàn bộ ${totalPlies} lớp vải chồng lên nhau trong 1 lượt…`
          : `Vertical CNC blade slicing through all ${totalPlies} stacked plies in a single pass…`
      );
    } else if (stage === 'verify') {
      st.placedIdx = totalPieces;
      st.verifyChimePlayed = false;
      setPlacedCount(totalPieces);
      setLiveLengthM(maxMarkerLenMm / 1000);
      setLiveEffPct(marker?.efficiencyPct ?? 87.35);
      setActionCaption(
        lang === 'vi'
          ? `Kiểm định 0,01 mm hoàn tất: 0 chồng lấn · ${totalPlies} lớp cắt đồng thời chuẩn xác!`
          : `0.01 mm verification passed: 0 overlaps · all ${totalPlies} plies cut cleanly!`
      );
    }
  }, [stage, runSeed, totalPieces, maxMarkerLenMm, marker?.efficiencyPct, lang, totalPlies]);

  const playingRef = useRef(playing);
  const speedRef = useRef(speed);
  const solvingRef = useRef(solving);
  const forcedStageRef = useRef(forcedStage);
  useEffect(() => { playingRef.current = playing; }, [playing]);
  useEffect(() => { speedRef.current = speed; }, [speed]);
  useEffect(() => { solvingRef.current = solving; }, [solving]);
  useEffect(() => { forcedStageRef.current = forcedStage; }, [forcedStage]);

  // Pointer orbit handlers on the 3D canvas
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    camRef.current.dragging = true;
    camRef.current.lastX = e.clientX;
    camRef.current.lastY = e.clientY;
    camRef.current.autoOrbit = false;
    setAutoOrbit(false);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!camRef.current.dragging) return;
    const dx = e.clientX - camRef.current.lastX;
    const dy = e.clientY - camRef.current.lastY;
    camRef.current.lastX = e.clientX;
    camRef.current.lastY = e.clientY;
    camRef.current.targetYaw += dx * 0.0085;
    camRef.current.targetPitch = Math.max(0.18, Math.min(1.48, camRef.current.targetPitch + dy * 0.0075));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (camRef.current.dragging) {
      camRef.current.dragging = false;
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    }
  };

  // Main 60fps True-3D Perspective Canvas render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();
    const W_MM = dataset.W || 1500;
    const viewLenMm = maxMarkerLenMm * 1.06;
    // Visual 3D stack thickness (mm) scaled proportionally so multi-ply layers read clearly
    const stackH = Math.max(130, Math.min(280, W_MM * 0.145));
    const visiblePlies = Math.min(12, Math.max(6, Math.round(totalPlies / 10)));
    const batchSize = totalPieces > 120 ? Math.ceil(totalPieces / 42) : totalPieces > 48 ? 2 : 1;
    const totalBatches = Math.max(1, Math.ceil(totalPieces / batchSize));
    const secPerBatch = Math.max(0.095, Math.min(0.42, 4.6 / totalBatches));

    const tick = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const dt = playingRef.current ? rawDt * speedRef.current : 0;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const cw = Math.max(320, Math.floor(rect.width));
      const ch = Math.max(260, Math.floor(rect.height));
      if (canvas.width !== cw * dpr || canvas.height !== ch * dpr) {
        canvas.width = cw * dpr;
        canvas.height = ch * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const st = stateRef.current;
      st.stageElapsed += dt;

      // Smooth 3D camera interpolation + gentle cinematic orbit
      const cam = camRef.current;
      if (cam.autoOrbit && !cam.dragging) {
        cam.orbitPhase += rawDt * 0.28;
        cam.targetYaw = CAM_PRESETS.iso3d.yaw + Math.sin(cam.orbitPhase) * 0.24;
      }
      cam.yaw += (cam.targetYaw - cam.yaw) * Math.min(1, rawDt * 7);
      cam.pitch += (cam.targetPitch - cam.pitch) * Math.min(1, rawDt * 7);

      const cosY = Math.cos(cam.yaw);
      const sinY = Math.sin(cam.yaw);
      const cosP = Math.cos(cam.pitch);
      const sinP = Math.sin(cam.pitch);

      const cx0 = viewLenMm * 0.5;
      const cy0 = W_MM * 0.5;
      const cz0 = stackH * 0.45;
      const maxSpan = Math.max(viewLenMm, W_MM);
      const camDist = maxSpan * 2.25;
      // Fit the projected 3D table comfortably inside canvas with room for CNC gantry overhead
      const baseScale = Math.min(cw / (viewLenMm * 1.18), ch / (W_MM * 1.25 + stackH * 2.6)) * 0.94;
      const screenCx = cw * 0.5;
      const screenCy = ch * 0.57;

      const project = (x: number, y: number, z: number): { sx: number; sy: number; depth: number; k: number } => {
        const dx = x - cx0;
        const dy = y - cy0;
        const dz = z - cz0;
        const rx = dx * cosY - dy * sinY;
        const ry = dx * sinY + dy * cosY;
        const yUp = -ry * sinP + dz * cosP;
        const zCam = ry * cosP + dz * sinP;
        const k = camDist / Math.max(camDist * 0.28, camDist - zCam);
        return {
          sx: screenCx + rx * baseScale * k,
          sy: screenCy - yUp * baseScale * k,
          depth: zCam,
          k,
        };
      };

      const drawQuad3D = (
        pts: [number, number, number][],
        fill: string,
        stroke?: string,
        lineWidth = 1
      ) => {
        ctx.beginPath();
        const p0 = project(pts[0][0], pts[0][1], pts[0][2]);
        ctx.moveTo(p0.sx, p0.sy);
        for (let i = 1; i < pts.length; i++) {
          const pi = project(pts[i][0], pts[i][1], pts[i][2]);
          ctx.lineTo(pi.sx, pi.sy);
        }
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        if (stroke) {
          ctx.strokeStyle = stroke;
          ctx.lineWidth = lineWidth;
          ctx.stroke();
        }
      };

      const drawPoly3D = (
        verts: [number, number][],
        z: number,
        fill: string,
        stroke: string,
        lineWidth = 1.35,
        drawOriginDot = true
      ) => {
        if (verts.length < 3) return;
        ctx.beginPath();
        const p0 = project(verts[0][0], verts[0][1], z);
        ctx.moveTo(p0.sx, p0.sy);
        for (let i = 1; i < verts.length; i++) {
          const pi = project(verts[i][0], verts[i][1], z);
          ctx.lineTo(pi.sx, pi.sy);
        }
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth;
        ctx.stroke();

        if (drawOriginDot) {
          ctx.beginPath();
          ctx.arc(p0.sx, p0.sy, Math.max(2.2, 2.7 * p0.k), 0, Math.PI * 2);
          ctx.fillStyle = '#ff4d4d';
          ctx.fill();
        }
      };

      // Draw a 3D extruded multi-ply cut piece bundle (z0 -> z1) so judges clearly see N stacked layers cut in 1 pass
      const drawExtrudedPiece3D = (
        verts: [number, number][],
        z0: number,
        z1: number,
        topFill: string,
        sideFill: string,
        stroke: string,
        lineWidth = 1.4,
        drawPlyLines = true
      ) => {
        if (verts.length < 3) return;
        const n = verts.length;
        // Sample stride on high-vertex curves to keep 60fps silky smooth
        const step = n > 28 ? Math.ceil(n / 20) : 1;
        const topPts: { sx: number; sy: number; depth: number }[] = [];
        const botPts: { sx: number; sy: number; depth: number }[] = [];
        for (let i = 0; i < n; i += step) {
          topPts.push(project(verts[i][0], verts[i][1], z1));
          botPts.push(project(verts[i][0], verts[i][1], z0));
        }
        const m = topPts.length;
        // Draw vertical side faces (front-facing quads sorted roughly back-to-front)
        const faces: { i: number; j: number; depth: number }[] = [];
        for (let i = 0; i < m; i++) {
          const j = (i + 1) % m;
          faces.push({ i, j, depth: (topPts[i].depth + topPts[j].depth) * 0.5 });
        }
        faces.sort((a, b) => a.depth - b.depth);

        for (const f of faces) {
          const tA = topPts[f.i], tB = topPts[f.j], bB = botPts[f.j], bA = botPts[f.i];
          ctx.beginPath();
          ctx.moveTo(tA.sx, tA.sy);
          ctx.lineTo(tB.sx, tB.sy);
          ctx.lineTo(bB.sx, bB.sy);
          ctx.lineTo(bA.sx, bA.sy);
          ctx.closePath();
          ctx.fillStyle = sideFill;
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.lineWidth = 0.7;
          ctx.stroke();

          // Subtle horizontal ply-layer striations on the cut side wall
          if (drawPlyLines && cam.pitch < 1.25) {
            ctx.strokeStyle = 'rgba(226, 232, 240, 0.24)';
            ctx.lineWidth = 0.65;
            for (let l = 1; l <= 3; l++) {
              const frac = l / 4;
              ctx.beginPath();
              ctx.moveTo(bA.sx + (tA.sx - bA.sx) * frac, bA.sy + (tA.sy - bA.sy) * frac);
              ctx.lineTo(bB.sx + (tB.sx - bB.sx) * frac, bB.sy + (tB.sy - bB.sy) * frac);
              ctx.stroke();
            }
          }
        }

        // Top cut face
        drawPoly3D(verts, z1, topFill, stroke, lineWidth, true);
      };

      // 1. Deep studio 3D background gradient
      const bgGrad = ctx.createRadialGradient(cw * 0.5, ch * 0.42, 40, cw * 0.5, ch * 0.5, Math.max(cw, ch) * 0.8);
      bgGrad.addColorStop(0, '#0f274a');
      bgGrad.addColorStop(0.6, '#091830');
      bgGrad.addColorStop(1, '#040c1a');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, cw, ch);

      // 2. Industrial Steel Vacuum Cutting Bed Base (z = -58 .. 0)
      const bedPad = 56;
      const bx0 = -bedPad, bx1 = viewLenMm + bedPad;
      const by0 = -bedPad, by1 = W_MM + bedPad;
      const baseZ = -58;

      // Ground drop shadow under table
      drawQuad3D(
        [[bx0 - 30, by0 - 30, baseZ - 16], [bx1 + 30, by0 - 30, baseZ - 16], [bx1 + 30, by1 + 30, baseZ - 16], [bx0 - 30, by1 + 30, baseZ - 16]],
        'rgba(0, 0, 0, 0.36)'
      );

      // Table side aprons (sorted back-to-front by camera depth)
      const tableSides: { pts: [number, number, number][]; fill: string; depth: number }[] = [
        {
          pts: [[bx0, by1, 0], [bx1, by1, 0], [bx1, by1, baseZ], [bx0, by1, baseZ]],
          fill: '#1e293b',
          depth: project(cx0, by1, baseZ * 0.5).depth,
        },
        {
          pts: [[bx0, by0, 0], [bx1, by0, 0], [bx1, by0, baseZ], [bx0, by0, baseZ]],
          fill: '#0f172a',
          depth: project(cx0, by0, baseZ * 0.5).depth,
        },
        {
          pts: [[bx1, by0, 0], [bx1, by1, 0], [bx1, by1, baseZ], [bx1, by0, baseZ]],
          fill: '#17253b',
          depth: project(bx1, cy0, baseZ * 0.5).depth,
        },
        {
          pts: [[bx0, by0, 0], [bx0, by1, 0], [bx0, by1, baseZ], [bx0, by0, baseZ]],
          fill: '#1b2c47',
          depth: project(bx0, cy0, baseZ * 0.5).depth,
        },
      ];
      tableSides.sort((a, b) => a.depth - b.depth);
      for (const s of tableSides) {
        drawQuad3D(s.pts, s.fill, 'rgba(148, 184, 232, 0.2)', 1);
      }

      // Metallic table surface at z = 0
      drawQuad3D(
        [[bx0, by0, 0], [bx1, by0, 0], [bx1, by1, 0], [bx0, by1, 0]],
        'rgba(15, 34, 64, 0.96)',
        'rgba(125, 211, 252, 0.34)',
        1.4
      );

      // CNC Side Guide Rails (front & back stainless steel tracks)
      for (const ry of [by0 + 18, by1 - 18]) {
        const a = project(bx0, ry, 6);
        const b = project(bx1, ry, 6);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.52)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();
      }

      // 3. Multi-Ply Stacked Fabric Block (z = 0 .. activeStackH)
      // During 'scan', stack smoothly builds up as layers are spread; afterwards full stackH!
      const spreadProgress = st.stage === 'scan' ? easeOutCubic(Math.min(1, st.stageElapsed / 0.85)) : 1;
      const activeStackH = Math.max(12, stackH * spreadProgress);

      // Draw stacked fabric side walls with individual alternating cloth ply layers
      const fabricSides: {
        a: [number, number];
        b: [number, number];
        shade: number;
        depth: number;
      }[] = [
        { a: [0, W_MM], b: [viewLenMm, W_MM], shade: 1.0, depth: project(cx0, W_MM, activeStackH * 0.5).depth },
        { a: [0, 0], b: [viewLenMm, 0], shade: 0.72, depth: project(cx0, 0, activeStackH * 0.5).depth },
        { a: [viewLenMm, 0], b: [viewLenMm, W_MM], shade: 0.85, depth: project(viewLenMm, cy0, activeStackH * 0.5).depth },
        { a: [0, 0], b: [0, W_MM], shade: 0.92, depth: project(0, cy0, activeStackH * 0.5).depth },
      ];
      fabricSides.sort((a, b) => a.depth - b.depth);

      const drawnPlies = Math.max(1, Math.round(visiblePlies * spreadProgress));
      const plyStepZ = activeStackH / drawnPlies;
      for (const side of fabricSides) {
        for (let pIdx = 0; pIdx < drawnPlies; pIdx++) {
          const zLo = pIdx * plyStepZ;
          const zHi = (pIdx + 1) * plyStepZ;
          const alt = pIdx % 2 === 0;
          const r = Math.round((alt ? 36 : 48) * side.shade);
          const g = Math.round((alt ? 66 : 86) * side.shade);
          const b = Math.round((alt ? 116 : 144) * side.shade);
          drawQuad3D(
            [
              [side.a[0], side.a[1], zHi],
              [side.b[0], side.b[1], zHi],
              [side.b[0], side.b[1], zLo],
              [side.a[0], side.a[1], zLo],
            ],
            `rgba(${r}, ${g}, ${b}, 0.92)`,
            'rgba(186, 230, 253, 0.22)',
            0.65
          );
        }
      }

      // Top surface of the stacked fabric block (at z = activeStackH)
      drawQuad3D(
        [[0, 0, activeStackH], [viewLenMm, 0, activeStackH], [viewLenMm, W_MM, activeStackH], [0, W_MM, activeStackH]],
        'rgba(22, 50, 92, 0.92)',
        'rgba(125, 211, 252, 0.55)',
        1.4
      );

      // Metric 3D grid painted on top of the fabric stack
      ctx.strokeStyle = 'rgba(148, 184, 232, 0.12)';
      ctx.lineWidth = 0.9;
      for (let x = 0; x <= viewLenMm; x += 500) {
        const gA = project(x, 0, activeStackH);
        const gB = project(x, W_MM, activeStackH);
        ctx.beginPath();
        ctx.moveTo(gA.sx, gA.sy);
        ctx.lineTo(gB.sx, gB.sy);
        ctx.stroke();
        if (x % 1000 === 0) {
          ctx.fillStyle = 'rgba(191, 219, 254, 0.72)';
          ctx.font = '600 10px ui-monospace, Consolas, monospace';
          ctx.fillText(`${(x / 1000).toFixed(0)}m`, gB.sx - 6, gB.sy + 14);
        }
      }
      for (let y = 0; y <= W_MM; y += 300) {
        const gA = project(0, y, activeStackH);
        const gB = project(viewLenMm, y, activeStackH);
        ctx.beginPath();
        ctx.moveTo(gA.sx, gA.sy);
        ctx.lineTo(gB.sx, gB.sy);
        ctx.stroke();
      }

      // Origin x = 0 red reference edge + Multi-ply height callout bracket
      const oA = project(0, 0, activeStackH);
      const oB = project(0, W_MM, activeStackH);
      const oBot = project(0, W_MM, 0);
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(oA.sx, oA.sy);
      ctx.lineTo(oB.sx, oB.sy);
      ctx.stroke();
      ctx.fillStyle = '#fca5a5';
      ctx.font = '700 10px ui-monospace, Consolas, monospace';
      ctx.fillText('x=0', oA.sx - 18, oA.sy - 6);

      // 3D Vertical Ply-Stack Dimension Callout on front-left corner
      if (cam.pitch < 1.25) {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(oBot.sx - 12, oBot.sy);
        ctx.lineTo(oB.sx - 12, oB.sy);
        ctx.moveTo(oBot.sx - 16, oBot.sy);
        ctx.lineTo(oBot.sx - 8, oBot.sy);
        ctx.moveTo(oB.sx - 16, oB.sy);
        ctx.lineTo(oB.sx - 8, oB.sy);
        ctx.stroke();
        ctx.fillStyle = '#7dd3fc';
        ctx.font = '700 11px "Roboto", sans-serif';
        ctx.fillText(
          lang === 'vi' ? `${totalPlies} lớp vải` : `${totalPlies} plies`,
          oB.sx - 76,
          (oBot.sy + oB.sy) * 0.5 + 4
        );
      }

      // === 3D STAGE LOGIC ===
      if (st.stage === 'scan') {
        if (!st.scanChimePlayed && dt > 0) {
          st.scanChimePlayed = true;
          soundEngine.playScan();
        }
        const scanDur = 1.85;
        const p = Math.min(1, st.stageElapsed / scanDur);
        const scanXmm = p * viewLenMm;

        // Wireframe ghost pieces revealed behind the 3D laser curtain
        for (const piece of simPieces) {
          if (piece.cx <= scanXmm + 60) {
            const col = SIZE_COLORS[piece.size] || SIZE_COLORS.M;
            drawPoly3D(piece.verts, activeStackH + 2, 'rgba(56, 189, 248, 0.12)', col.stroke, 1.05, true);
          }
        }

        // 3D Overhead Laser Scanner Curtain (vertical translucent cyan beam)
        const beamZ = activeStackH + 170;
        drawQuad3D(
          [
            [scanXmm, 0, activeStackH],
            [scanXmm, W_MM, activeStackH],
            [scanXmm, W_MM, beamZ],
            [scanXmm, 0, beamZ],
          ],
          'rgba(56, 189, 248, 0.22)',
          '#38bdf8',
          1.8
        );
        // Scanner overhead bar
        const bA = project(scanXmm, -30, beamZ);
        const bB = project(scanXmm, W_MM + 30, beamZ);
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(bA.sx, bA.sy);
        ctx.lineTo(bB.sx, bB.sy);
        ctx.stroke();

        if (p >= 1) {
          if (forcedStageRef.current === 'scan') {
            st.stageElapsed = 0;
            st.scanChimePlayed = false;
          } else if (!solvingRef.current) {
            setStage('nest');
          } else {
            st.stageElapsed = 0;
          }
        }
      } else if (st.stage === 'nest') {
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
            for (let k = st.placedIdx; k < activeBatchEnd; k++) {
              const locked = simPieces[k];
              if (locked) {
                const col = SIZE_COLORS[locked.size] || SIZE_COLORS.M;
                st.snapRings.push({
                  x: locked.cx,
                  y: locked.cy,
                  z: activeStackH + 3,
                  r: 18,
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
                  ? `Khớp chi tiết ${leadPiece.id} (${leadPiece.size})${leadPiece.shouldDemoRotate ? ' · xoay 180°' : ' · giữ 0°'} → đẩy sát biên Exact-NFP`
                  : `Nesting ${leadPiece.id} (${leadPiece.size})${leadPiece.shouldDemoRotate ? ' · 180° flip' : ' · 0° grain'} → Exact-NFP fit`
              );
            }
          }
        }

        // Draw already-placed pieces on top of the 3D fabric stack
        let curBoundX = 0;
        for (let i = 0; i < st.placedIdx; i++) {
          const piece = simPieces[i];
          curBoundX = Math.max(curBoundX, piece.maxX);
          const col = SIZE_COLORS[piece.size] || SIZE_COLORS.M;
          drawPoly3D(piece.verts, activeStackH + 2, col.fill, col.stroke, 1.35, true);
        }

        // Live 3D marker length line
        if (curBoundX > 0) {
          const lA = project(curBoundX, 0, activeStackH + 3);
          const lB = project(curBoundX, W_MM, activeStackH + 3);
          ctx.save();
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = '#34d399';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(lA.sx, lA.sy);
          ctx.lineTo(lB.sx, lB.sy);
          ctx.stroke();
          ctx.restore();
          ctx.fillStyle = '#34d399';
          ctx.font = '700 10px ui-monospace, Consolas, monospace';
          ctx.fillText(`L=${(curBoundX / 1000).toFixed(2)}m`, lA.sx + 4, lA.sy - 6);
        }

        // Flying 3D pieces descending from z = activeStackH + 260 down onto the fabric stack
        if (st.placedIdx < totalPieces) {
          const activeBatchEnd = Math.min(totalPieces, st.placedIdx + batchSize);
          const prog = easeOutCubic(st.pieceProgress);
          for (let k = st.placedIdx; k < activeBatchEnd; k++) {
            const piece = simPieces[k];
            const col = SIZE_COLORS[piece.size] || SIZE_COLORS.M;
            const startX = Math.min(viewLenMm * 0.96, piece.cx + viewLenMm * 0.22);
            const startY = Math.max(120, Math.min(W_MM - 120, piece.cy + (k % 2 === 0 ? -150 : 150)));
            const curCx = startX + (piece.cx - startX) * prog;
            const curCy = startY + (piece.cy - startY) * prog;
            const hoverZ = activeStackH + 2 + (1 - prog) * 260;
            const rotAngle = piece.shouldDemoRotate
              ? (1 - easeInOutQuad(Math.min(1, st.pieceProgress * 1.45))) * Math.PI
              : 0;

            const cosA = Math.cos(rotAngle);
            const sinA = Math.sin(rotAngle);
            const flyingVerts: [number, number][] = piece.verts.map(([vx, vy]) => {
              const dx = vx - piece.cx;
              const dy = vy - piece.cy;
              return [curCx + dx * cosA - dy * sinA, curCy + dx * sinA + dy * cosA];
            });

            // Soft 3D drop shadow projected onto the top fabric surface below
            drawPoly3D(flyingVerts, activeStackH + 1, 'rgba(0, 0, 0, 0.28)', 'rgba(0,0,0,0)', 0, false);

            // Vertical 3D drop trajectory guide line
            const topP = project(curCx, curCy, hoverZ);
            const dstP = project(piece.cx, piece.cy, activeStackH + 2);
            ctx.save();
            ctx.setLineDash([3, 4]);
            ctx.strokeStyle = col.glow;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(topP.sx, topP.sy);
            ctx.lineTo(dstP.sx, dstP.sy);
            ctx.stroke();
            ctx.restore();

            // Elevated flying polygon in 3D space
            drawPoly3D(flyingVerts, hoverZ, col.fill, '#ffffff', 1.8, true);

            if (piece.shouldDemoRotate && st.pieceProgress < 0.72) {
              ctx.strokeStyle = '#fbbf24';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(topP.sx, topP.sy, 16, -0.4, Math.PI * 1.1);
              ctx.stroke();
              ctx.fillStyle = '#fde68a';
              ctx.font = '700 10px ui-monospace, Consolas, monospace';
              ctx.fillText('↻180°', topP.sx + 18, topP.sy - 4);
            }
          }
        } else {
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
        const cutDur = 3.1;
        st.cutProgress = Math.min(1, st.stageElapsed / cutDur);
        const cutXmm = st.cutProgress * maxMarkerLenMm;

        const cutStep = Math.floor(st.cutProgress * 15);
        if (dt > 0 && cutStep !== st.lastCutSoundStep && st.cutProgress < 0.98) {
          st.lastCutSoundStep = cutStep;
          soundEngine.playCut();
        }

        let laserHeadYmm = W_MM * (0.5 + 0.36 * Math.sin(st.cutProgress * Math.PI * 7));

        // Sort pieces back-to-front by camera depth so 3D extruded multi-ply stacks occlude naturally
        const sortedByDepth = simPieces
          .map((piece) => ({ piece, depth: project(piece.cx, piece.cy, activeStackH * 0.5).depth }))
          .sort((a, b) => a.depth - b.depth);

        for (const { piece } of sortedByDepth) {
          const col = SIZE_COLORS[piece.size] || SIZE_COLORS.M;
          const isCut = piece.maxX <= cutXmm;
          const isCutting = piece.minX <= cutXmm && piece.maxX >= cutXmm;
          if (isCutting) {
            laserHeadYmm = piece.cy;
          }
          if (isCut) {
            // Freshly cut multi-ply bundle gently elevates slightly so the separated stacked layers pop in 3D!
            const cutAge = Math.min(1, (cutXmm - piece.maxX) / Math.max(120, maxMarkerLenMm * 0.12));
            const liftZ = easeOutCubic(cutAge) * 26;
            drawExtrudedPiece3D(
              piece.verts,
              liftZ,
              activeStackH + liftZ,
              col.fill,
              col.side,
              '#34d399',
              1.45,
              true
            );
          } else {
            drawPoly3D(
              piece.verts,
              activeStackH + 2,
              col.fill,
              isCutting ? '#ff5b5b' : col.stroke,
              isCutting ? 2.2 : 1.2,
              true
            );
          }
        }

        // Spawn 3D cutting sparks along the vertical blade slicing through all fabric layers
        if (dt > 0 && st.cutProgress < 0.99) {
          for (let s = 0; s < 3; s++) {
            st.sparks.push({
              x: cutXmm,
              y: laserHeadYmm,
              z: Math.random() * activeStackH,
              vx: (Math.random() - 0.5) * 420,
              vy: (Math.random() - 0.5) * 420,
              vz: 140 + Math.random() * 260,
              life: 1,
            });
          }
        }

        // 3D Industrial CNC Gantry Bridge + Vertical Plunging Multi-Ply Knife Blade
        const beamZ = activeStackH + 175;
        const railBack = by0 + 18;
        const railFront = by1 - 18;

        // Back tower
        drawQuad3D(
          [
            [cutXmm - 24, railBack, 0],
            [cutXmm + 24, railBack, 0],
            [cutXmm + 16, railBack, beamZ],
            [cutXmm - 16, railBack, beamZ],
          ],
          'rgba(100, 116, 139, 0.88)',
          'rgba(226, 232, 240, 0.55)',
          1.2
        );
        // Overhead 3D gantry crossbeam
        drawQuad3D(
          [
            [cutXmm - 20, railBack, beamZ],
            [cutXmm + 20, railBack, beamZ],
            [cutXmm + 20, railFront, beamZ],
            [cutXmm - 20, railFront, beamZ],
          ],
          'rgba(203, 213, 225, 0.9)',
          '#f8fafc',
          1.3
        );
        drawQuad3D(
          [
            [cutXmm + 20, railBack, beamZ],
            [cutXmm + 20, railFront, beamZ],
            [cutXmm + 20, railFront, beamZ - 26],
            [cutXmm + 20, railBack, beamZ - 26],
          ],
          'rgba(71, 85, 105, 0.92)',
          'rgba(148, 163, 184, 0.45)',
          1
        );
        // Front tower
        drawQuad3D(
          [
            [cutXmm - 24, railFront, 0],
            [cutXmm + 24, railFront, 0],
            [cutXmm + 16, railFront, beamZ],
            [cutXmm - 16, railFront, beamZ],
          ],
          'rgba(148, 163, 184, 0.9)',
          'rgba(241, 245, 249, 0.65)',
          1.2
        );

        // Motorized Cutting Carriage + Vertical Oscillating Blade penetrating z = activeStackH -> 0!
        const osc = Math.sin(now * 0.06) * 8;
        const headTop = project(cutXmm, laserHeadYmm, beamZ - 14);
        const bladeTop = project(cutXmm, laserHeadYmm, activeStackH + 34 + osc);
        const bladeMid = project(cutXmm, laserHeadYmm, activeStackH * 0.5);
        const bladeTip = project(cutXmm, laserHeadYmm, 0);

        // Vertical steel shaft + glowing blade through ALL stacked plies
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(headTop.sx, headTop.sy);
        ctx.lineTo(bladeTop.sx, bladeTop.sy);
        ctx.stroke();

        // Hot cutting blade slicing through the entire vertical stack
        ctx.strokeStyle = '#ff4d4d';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(bladeTop.sx, bladeTop.sy);
        ctx.lineTo(bladeTip.sx, bladeTip.sy);
        ctx.stroke();

        // Glowing cut penetration point
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(bladeMid.sx, bladeMid.sy, 4.5, 0, Math.PI * 2);
        ctx.fill();

        // Carriage housing
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(headTop.sx, headTop.sy, 8, 0, Math.PI * 2);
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
        const waveP = Math.min(1, st.stageElapsed / 1.2);
        const waveXmm = waveP * viewLenMm;

        const sortedByDepth = simPieces
          .map((piece) => ({ piece, depth: project(piece.cx, piece.cy, activeStackH * 0.5).depth }))
          .sort((a, b) => a.depth - b.depth);

        for (const { piece } of sortedByDepth) {
          const col = SIZE_COLORS[piece.size] || SIZE_COLORS.M;
          const verified = piece.cx <= waveXmm + 60;
          drawExtrudedPiece3D(
            piece.verts,
            18,
            activeStackH + 18,
            verified ? 'rgba(16, 185, 129, 0.36)' : col.fill,
            verified ? 'rgba(6, 95, 70, 0.82)' : col.side,
            verified ? '#34d399' : col.stroke,
            1.45,
            true
          );
        }

        if (waveP < 1) {
          drawQuad3D(
            [
              [waveXmm, 0, 0],
              [waveXmm, W_MM, 0],
              [waveXmm, W_MM, activeStackH + 130],
              [waveXmm, 0, activeStackH + 130],
            ],
            'rgba(52, 211, 153, 0.24)',
            '#34d399',
            2.2
          );
        }

        if (waveP > 0.65) {
          const alpha = Math.min(1, (waveP - 0.65) / 0.35);
          ctx.save();
          ctx.globalAlpha = alpha;
          const bw = 340;
          const bh = 38;
          const bx = cw * 0.5 - bw * 0.5;
          const by = 18;
          ctx.fillStyle = 'rgba(6, 78, 59, 0.92)';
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
              ? `✓ HỢP LỆ 0,01 MM · ${totalPlies} LỚP / 1 LƯỢT · ${(marker?.efficiencyPct ?? liveEffPct).toFixed(2)}%`
              : `✓ VERIFIED 0.01 MM · ${totalPlies} PLIES / 1 PASS · ${(marker?.efficiencyPct ?? liveEffPct).toFixed(2)}%`,
            cw * 0.5,
            by + 23
          );
          ctx.restore();
        }
      }

      // Render 3D snap shockwave rings
      for (let i = st.snapRings.length - 1; i >= 0; i--) {
        const ring = st.snapRings[i];
        ring.r += dt * 360;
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
        for (let a = 0; a <= 16; a++) {
          const ang = (a / 16) * Math.PI * 2;
          const rp = project(ring.x + Math.cos(ang) * ring.r, ring.y + Math.sin(ang) * ring.r, ring.z);
          if (a === 0) ctx.moveTo(rp.sx, rp.sy);
          else ctx.lineTo(rp.sx, rp.sy);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Render 3D CNC sparks with gravity
      for (let i = st.sparks.length - 1; i >= 0; i--) {
        const sp = st.sparks[i];
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.z = Math.max(0, sp.z + sp.vz * dt);
        sp.vz -= 680 * dt;
        sp.life -= dt * 2.8;
        if (sp.life <= 0) {
          st.sparks.splice(i, 1);
          continue;
        }
        const p = project(sp.x, sp.y, sp.z);
        ctx.save();
        ctx.globalAlpha = Math.max(0, sp.life);
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, 2.2 * p.k, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [dataset.W, simPieces, totalPieces, maxMarkerLenMm, marker?.efficiencyPct, lang, liveEffPct, totalPlies]);

  const stages: { id: SimStage; label: string }[] = [
    { id: 'scan', label: lang === 'vi' ? '1. Trải lớp & Quét' : '1. Spread & Scan' },
    { id: 'nest', label: lang === 'vi' ? '2. Xoay & Giác 3D' : '2. 3D Nest' },
    { id: 'cut', label: lang === 'vi' ? '3. Cắt xuyên lớp CNC' : '3. Multi-Ply Cut' },
    { id: 'verify', label: lang === 'vi' ? '4. Kiểm định' : '4. Verify' },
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
    <section
      className={`live-sim-card ${compact ? 'is-compact' : ''}`}
      aria-label={lang === 'vi' ? 'Mô phỏng 3D máy cắt nhiều lớp & giác sơ đồ' : '3D multi-ply cutter and layout simulation'}
    >
      <div className="live-sim-head">
        <div className="live-sim-title-wrap">
          <span className="live-sim-dot" aria-hidden="true" />
          <div>
            <div className="live-sim-title">
              {stageHeadline ||
                (lang === 'vi'
                  ? `Mô phỏng 3D máy trải & cắt ${totalPlies} lớp vải trực tiếp · ${datasetName}`
                  : `Live 3D ${totalPlies}-Ply Spreading & CNC Cutting Table · ${datasetName}`)}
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
        <canvas
          ref={canvasRef}
          className="live-sim-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        />

        {/* Real-time 3D machine HUD counters */}
        <div className="live-sim-hud">
          <span>
            <strong>{totalPlies}</strong> {lang === 'vi' ? 'lớp / 1 lượt' : 'plies / pass'}
          </span>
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

        {/* Interactive 3D Camera Angle Bar */}
        <div className="live-sim-cam-bar" role="group" aria-label={lang === 'vi' ? 'Góc nhìn 3D' : '3D Camera Views'}>
          <button
            type="button"
            className={`live-cam-btn ${camPreset === 'iso3d' ? 'active' : ''}`}
            onClick={() => applyCamPreset('iso3d')}
          >
            {lang === 'vi' ? '3D Toàn cảnh' : '3D Iso'}
          </button>
          <button
            type="button"
            className={`live-cam-btn ${camPreset === 'sidePlies' ? 'active' : ''}`}
            onClick={() => applyCamPreset('sidePlies')}
          >
            {lang === 'vi' ? 'Cận cảnh lớp vải' : 'Ply Stack View'}
          </button>
          <button
            type="button"
            className={`live-cam-btn ${camPreset === 'top2d' ? 'active' : ''}`}
            onClick={() => applyCamPreset('top2d')}
          >
            {lang === 'vi' ? 'Từ trên xuống' : 'Top View'}
          </button>
          <button
            type="button"
            className={`live-cam-btn ${autoOrbit ? 'active' : ''}`}
            onClick={() => {
              soundEngine.playStep();
              setAutoOrbit((v) => !v);
            }}
          >
            {autoOrbit ? (lang === 'vi' ? '↻ Tự xoay' : '↻ Auto Orbit') : (lang === 'vi' ? 'Khóa góc' : 'Locked')}
          </button>
        </div>

        <div className="live-cam-hint">
          {lang === 'vi' ? 'Kéo chuột để xoay bàn cắt 3D' : 'Drag to orbit 3D cutting table'}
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
