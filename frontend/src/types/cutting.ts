import type { LocalText } from '../i18n/text';

export type SizeKey = 'S' | 'M' | 'L' | 'XL' | string;

export type DirectionMode = 'one_way_all' | 'one_way_per_set' | 'free_180';

export type RotationDeg = 0 | 180;

export interface PieceDef {
  id: string;
  size: SizeKey;
  quantity: number;
  vertices: [number, number][];
}

export interface InputDataset {
  W: number;
  order: Record<string, number>;
  pieces: PieceDef[];
}

export interface PlanConstraints {
  maxLayers: number | null;
  maxSetsPerMarker: number | null;
  maxMarkerLengthMm: number | null;
  directionMode: DirectionMode;
  pieceRotOverrides: Record<string, RotationDeg>; // key: `${size}::${id}`
}

export interface ProposedConstraints {
  maxLayers: number;
  maxSetsPerMarker: number;
  maxMarkerLengthMm: number;
  userProvided: {
    maxLayers: boolean;
    maxSetsPerMarker: boolean;
    maxMarkerLengthMm: boolean;
  };
}

export interface OutputMarker {
  marker_id: number;
  spreads: number[];
}

export interface OutputPlacement {
  marker_id: number;
  set_id: number;
  size: string;
  piece_id: string;
  vertices: [number, number][];
}

export interface OutputJson {
  markers: OutputMarker[];
  placements: OutputPlacement[];
}

export interface UIPlacement extends OutputPlacement {
  uid: string;
  rotation: RotationDeg;
  tx: number;
  ty: number;
  locked: boolean;
  areaMm2: number;
  bbox: { minX: number; minY: number; maxX: number; maxY: number };
}

export interface MarkerSummary {
  marker_id: number;
  sizeRatio: Record<string, number>;
  spreads: number[];
  totalLayers: number;
  totalSetsOnMarker: number;
  lengthMm: number;
  lengthM: number;
  pieceAreaMm2: number;
  efficiencyPct: number;
  placements: UIPlacement[];
}

export interface EightMetrics {
  markerCount: number;
  spreadCount: number;
  markerLengthsM: { marker_id: number; lengthM: number; efficiencyPct: number }[];
  overallEfficiencyPct: number;
  totalFabricUsedM: number;
  avgConsumptionMPerPc: number;
  perSizeConsumptionMPerPc: Record<string, number>;
  totalWasteM: number;
  processingTimeMin: number;
  totalPiecesOrdered: number;
  totalPieceAreaAllLayersMm2: number;
}

export interface VerificationIssue {
  severity: 'error' | 'warning';
  code: string;
  marker_id?: number;
  message: LocalText | string;
}

export interface VerificationReport {
  valid: boolean;
  errors: VerificationIssue[];
  warnings: VerificationIssue[];
  orderCounts: Record<string, { expected: number; actual: number }>;
  missingSetDetails: LocalText[];
  overlapPairs: number;
  outOfBoundsCount: number;
  mirrorOrShapeErrors: number;
  directionErrors: number;
  constraintErrors: number;
}

export interface CuttingPlanOption {
  id: string;
  name: LocalText | string;
  strategyLabel: string;
  description: LocalText | string;
  isBest: boolean;
  proposedConstraints: ProposedConstraints;
  markers: MarkerSummary[];
  metrics: EightMetrics;
  verification: VerificationReport;
  outputJson: OutputJson;
}

export interface TeamMember {
  name: string;
  studentId: string;
  role: string;
}

export type ActiveTab = 'home' | 'demo' | 'download' | 'plan' | 'cad' | 'ratio' | 'export';

export type ThemeMode = 'light' | 'dark';

export type Lang = 'vi' | 'en' | 'ja' | 'ko' | 'zh' | 'fr';
