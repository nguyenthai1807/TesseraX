import type { DirectionMode, InputDataset, PieceDef, RotationDeg } from '../types/cutting';
import { computeEightMetrics, buildMarkerSummary, markersToOutputJson } from '../engine/cuttingPlan';
import { computeBBox, polygonArea, transformVertices, translationForOrigin, verifyOutput } from '../engine/geometry';

/**
 * The demo order: a T-shirt in two sizes, one marker of three shirts, ten layers.
 * The layouts below were searched offline, with the same effort for each direction mode, and are only
 * stored positions: lengths, efficiency and the validity badge are computed from them at run time by the
 * studio's own functions. If a pattern changes, search again; the badge disappears when a layout stops being valid.
 * Pattern axes follow the statement: x runs along the fabric, y across it, neck at x = 0.
 */
export type Pt = [number, number];

export const LAYERS = 10;
export const RATIO: Record<string, number> = { S: 1, M: 2 };
export const FABRIC_W = 1600;

const BASE = { S: { half: 250, len: 680 }, M: { half: 265, len: 705 } } as const;
export type DemoSize = keyof typeof BASE;

const bezier = (a: Pt, b: Pt, c: Pt, d: Pt, n: number): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / n;
    const s = 1 - t;
    const at = (k: 0 | 1) => s * s * s * a[k] + 3 * s * s * t * b[k] + 3 * s * t * t * c[k] + t * t * t * d[k];
    return [at(0), at(1)] as Pt;
  });
const tidy = (pts: Pt[]): Pt[] => pts.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);

/** Armhole ends in garment axes (u across from the centre, v down from the neck point). */
export const shoulder = (size: DemoSize) => ({ tip: [BASE[size].half - 48, 38] as Pt, under: [BASE[size].half, 235] as Pt });
export const bodySize = (size: DemoSize) => BASE[size];

function body(size: DemoSize, neckDepth: number): Pt[] {
  const { half, len } = BASE[size];
  const { tip, under } = shoulder(size);
  const right: Pt[] = [[92, 0], tip, ...bezier(tip, [tip[0] - 26, 120], [tip[0] - 14, 214], under, 7), [half, len]];
  const neck = bezier([-92, 0], [-78, neckDepth * 1.25], [78, neckDepth * 1.25], [92, 0], 10).slice(0, -1);
  const left = right.map(([u, v]) => [-u, v] as Pt).reverse();
  return tidy([...right, ...left, ...neck].map(([u, v]) => [v, u + half]));
}

export const SLEEVE = { S: { half: 188, cap: 128, len: 235, cuff: 158 }, M: { half: 196, cap: 132, len: 243, cuff: 165 } } as const;

function sleeve(size: DemoSize): Pt[] {
  const { half, cap, len, cuff } = SLEEVE[size];
  const rise = bezier([-half, cap], [-half * 0.52, cap * 0.86], [-half * 0.5, 0], [0, 0], 8);
  const fall = bezier([0, 0], [half * 0.5, 0], [half * 0.52, cap * 0.86], [half, cap], 8);
  return tidy([[-half, cap] as Pt, ...rise, ...fall, [cuff, len] as Pt, [-cuff, len] as Pt].map(([u, v]) => [v, u + half]));
}

export type PieceId = 'FRONT' | 'BACK' | 'SLEEVE';
const pieces: PieceDef[] = (['S', 'M'] as DemoSize[]).flatMap((size) => [
  { id: 'FRONT', size, quantity: 1, vertices: body(size, 88) },
  { id: 'BACK', size, quantity: 1, vertices: body(size, 26) },
  { id: 'SLEEVE', size, quantity: 2, vertices: sleeve(size) },
]);

export const DEMO_DATASET: InputDataset = {
  W: FABRIC_W,
  order: Object.fromEntries(Object.entries(RATIO).map(([s, n]) => [s, n * LAYERS])),
  pieces,
};
export const TOTAL_SHIRTS = Object.values(DEMO_DATASET.order).reduce((a, b) => a + b, 0);

export const pattern = (size: DemoSize, id: PieceId) => pieces.find((p) => p.size === size && p.id === id)!.vertices;

type Slot = [set: number, size: DemoSize, id: PieceId, rotation: RotationDeg, x: number, y: number];

/** Lower-left corner of every piece on the fabric, in mm. */
const LAYOUTS: Record<DirectionMode, Slot[]> = {
  one_way_all: [
    [3, 'M', 'BACK', 0, 0, 0],
    [2, 'M', 'SLEEVE', 0, 0, 502.5],
    [3, 'M', 'SLEEVE', 0, 0, 895],
    [2, 'M', 'SLEEVE', 0, 134.9, 1207.5],
    [1, 'S', 'BACK', 0, 243.01, 530],
    [2, 'M', 'BACK', 0, 377.91, 1030],
    [3, 'M', 'FRONT', 0, 705.01, 0],
    [1, 'S', 'FRONT', 0, 923.02, 530],
    [2, 'M', 'FRONT', 0, 1082.92, 1030],
    [1, 'S', 'SLEEVE', 0, 1410.02, 0],
    [3, 'M', 'SLEEVE', 0, 1573.83, 262.5],
    [1, 'S', 'SLEEVE', 0, 1603.03, 650],
  ],
  one_way_per_set: [
    [1, 'S', 'BACK', 0, 0, 0],
    [1, 'S', 'FRONT', 0, 0, 500],
    [2, 'M', 'FRONT', 0, 0, 1000],
    [3, 'M', 'FRONT', 180, 680.01, 0],
    [2, 'M', 'BACK', 0, 680.01, 530],
    [3, 'M', 'BACK', 180, 705.01, 1060],
    [3, 'M', 'SLEEVE', 180, 1385.02, 0],
    [3, 'M', 'SLEEVE', 180, 1385.02, 392.5],
    [1, 'S', 'SLEEVE', 0, 1375.58, 912.5],
    [2, 'M', 'SLEEVE', 0, 1503.87, 600],
    [2, 'M', 'SLEEVE', 0, 1504.22, 1207.5],
    [1, 'S', 'SLEEVE', 0, 1513.84, 205],
  ],
  free_180: [
    [2, 'M', 'FRONT', 0, 0, 0],
    [1, 'S', 'FRONT', 180, 0, 530],
    [1, 'S', 'BACK', 180, 0, 1030],
    [2, 'M', 'BACK', 180, 680.01, 530],
    [3, 'M', 'BACK', 0, 663.9, 1070],
    [3, 'M', 'FRONT', 0, 705.01, 0],
    [2, 'M', 'SLEEVE', 180, 1368.91, 910],
    [1, 'S', 'SLEEVE', 180, 1385.02, 507.5],
    [3, 'M', 'SLEEVE', 180, 1410.02, 0],
    [3, 'M', 'SLEEVE', 0, 1419.7, 1207.5],
    [2, 'M', 'SLEEVE', 0, 1486.41, 275],
    [1, 'S', 'SLEEVE', 0, 1491.74, 717.5],
  ],
};

export interface DemoPiece {
  key: string;
  set: number;
  size: DemoSize;
  id: PieceId;
  rotation: RotationDeg;
  /** 0 or 1: which of the two sleeves */
  copy: number;
  /** Centre on the fabric, mm */
  cx: number;
  cy: number;
  maxX: number;
  area: number;
}

const build = (mode: DirectionMode) => {
  const seen: Record<string, number> = {};
  const placements = LAYOUTS[mode].map(([set, size, id, rotation, x, y]) => {
    const def = pieces.find((p) => p.size === size && p.id === id)!;
    const { tx, ty } = translationForOrigin(def.vertices, rotation, x, y);
    const vertices = transformVertices(def.vertices, rotation, tx, ty);
    const copy = seen[`${set}${id}`] ?? 0;
    seen[`${set}${id}`] = copy + 1;
    return {
      uid: `${set}-${id}-${copy}`, marker_id: 1, set_id: set, size, piece_id: id, vertices, rotation, tx, ty,
      locked: false, areaMm2: polygonArea(def.vertices), bbox: computeBBox(vertices), copy,
    };
  });
  const marker = buildMarkerSummary(1, RATIO, [LAYERS], placements, FABRIC_W);
  const valid = verifyOutput(DEMO_DATASET, markersToOutputJson([marker]), {
    maxLayers: null, maxSetsPerMarker: null, maxMarkerLengthMm: null, directionMode: mode, pieceRotOverrides: {},
  }).valid;
  const metrics = computeEightMetrics(DEMO_DATASET, [marker], 0);
  const list: DemoPiece[] = placements.map((p) => ({
    key: p.uid, set: p.set_id, size: p.size, id: p.piece_id, rotation: p.rotation, copy: p.copy,
    cx: (p.bbox.minX + p.bbox.maxX) / 2, cy: (p.bbox.minY + p.bbox.maxY) / 2, maxX: p.bbox.maxX, area: p.areaMm2,
  }));
  return { mode, pieces: list, marker, metrics, valid };
};

export type DemoMarker = ReturnType<typeof build>;
export const MODES: DirectionMode[] = ['one_way_all', 'one_way_per_set', 'free_180'];
export const MARKERS = Object.fromEntries(MODES.map((m) => [m, build(m)])) as Record<DirectionMode, DemoMarker>;
