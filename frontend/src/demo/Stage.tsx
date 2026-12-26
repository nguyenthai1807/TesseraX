import React, { useId } from 'react';
import type { DirectionMode, Lang } from '../types/cutting';
import { num, pick } from '../i18n/text';
import {
  bodySize, FABRIC_W, LAYERS, MARKERS, pattern, shoulder, SLEEVE, TOTAL_SHIRTS,
  type DemoPiece, type DemoSize, type PieceId, type Pt,
} from './garment';

/**
 * The picture is a pure function of (scene, t): pausing, stepping back and reduced motion
 * (which shows the last frame of each step) all come from choosing t.
 */
export type SceneId = 'order' | 'fabric' | 'rule' | 'nest' | 'cut' | 'shirts';
export const SCENES: { id: SceneId; ms: number }[] = [
  { id: 'order', ms: 9000 },
  { id: 'fabric', ms: 8000 },
  { id: 'rule', ms: 10500 },
  { id: 'nest', ms: 10500 },
  { id: 'cut', ms: 14500 },
  { id: 'shirts', ms: 9500 },
];

const VW = 860;
const VH = 600;
/** Fabric corner on the stage and stage units per mm. */
const X0 = 58;
const Y0 = 56;
const K = 0.3;
const ROLL_X = X0 + 2200 * K;
const NECK_TO_SLEEVE = 69.5;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** 0 → 1 between a and b seconds, eased. */
const seg = (t: number, a: number, b: number) => {
  const p = clamp((t - a) / (b - a));
  return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
};
const lin = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const mix = (a: number, b: number, p: number) => a + (b - a) * p;

interface Pose { x: number; y: number; a: number; k: number }
const between = (a: Pose, b: Pose, p: number): Pose => ({ x: mix(a.x, b.x, p), y: mix(a.y, b.y, p), a: mix(a.a, b.a, p), k: mix(a.k, b.k, p) });
const place = (q: Pose) => `translate(${q.x} ${q.y}) rotate(${q.a}) scale(${q.k})`;
const project = (q: Pose, [u, v]: Pt): Pt => {
  const r = (q.a * Math.PI) / 180;
  return [q.x + q.k * (u * Math.cos(r) - v * Math.sin(r)), q.y + q.k * (u * Math.sin(r) + v * Math.cos(r))];
};

/* ---------- Pattern pieces, drawn upright (neck up) around their own centre ---------- */
interface Shape { pts: Pt[]; d: string; halves: [string, string]; cum: number[]; w: number; h: number }
const toPath = (pts: Pt[]) => `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}Z`;
const makeShape = (size: DemoSize, id: PieceId): Shape => {
  const raw = pattern(size, id);
  const len = Math.max(...raw.map((p) => p[0]));
  const wide = Math.max(...raw.map((p) => p[1]));
  const pts = raw.map(([x, y]) => [y - wide / 2, x - len / 2] as Pt);
  const half = (side: 1 | -1) => {
    const own = pts.filter((p) => p[0] * side >= 0);
    // The centre line closes each half; angles keep the outline in order
    const cy = 0;
    const cx = (side * wide) / 4;
    const all: Pt[] = [...own, [0, len / 2]];
    return toPath(all.sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx)));
  };
  const cum = [0];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    cum.push(cum[i] + Math.hypot(q[0] - p[0], q[1] - p[1]));
  });
  return { pts, d: toPath(pts), halves: [half(-1), half(1)], cum, w: wide, h: len };
};
const SHAPES = Object.fromEntries(
  (['S', 'M'] as DemoSize[]).flatMap((s) => (['FRONT', 'BACK', 'SLEEVE'] as PieceId[]).map((id) => [s + id, makeShape(s, id)]))
) as Record<string, Shape>;

const along = (shape: Shape, p: number): { at: Pt; angle: number } => {
  const want = p * shape.cum[shape.cum.length - 1];
  let i = 0;
  while (i < shape.pts.length - 1 && shape.cum[i + 1] < want) i++;
  const a = shape.pts[i];
  const b = shape.pts[(i + 1) % shape.pts.length];
  const f = clamp((want - shape.cum[i]) / Math.max(1e-6, shape.cum[i + 1] - shape.cum[i]));
  return { at: [mix(a[0], b[0], f), mix(a[1], b[1], f)], angle: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI };
};

/** Where a piece sits on the fabric: the neck points left, or right when turned 180°. */
const onFabric = (p: DemoPiece): Pose => ({ x: X0 + p.cx * K, y: Y0 + (FABRIC_W - p.cy) * K, a: p.rotation ? 90 : -90, k: K });
/** Where a piece sits in a finished shirt centred on (cx, cy). */
const worn = (size: DemoSize, id: PieceId, copy: number, cx: number, cy: number, k: number): Pose => {
  if (id !== 'SLEEVE') return { x: cx, y: cy, a: 0, k };
  const side = copy === 0 ? 1 : -1;
  const a = -side * NECK_TO_SLEEVE;
  const r = (a * Math.PI) / 180;
  // Tucked 45 mm under the body, as the seam would hold it
  const c = SLEEVE[size].len / 2 - 45;
  const tip = shoulder(size).tip;
  return { x: cx + side * tip[0] * k - c * Math.sin(r) * k, y: cy + (tip[1] - bodySize(size).len / 2) * k + c * Math.cos(r) * k, a, k };
};
const LAYER_ORDER: Record<PieceId, number> = { BACK: 0, SLEEVE: 1, FRONT: 2 };
const SET_COLOR = ['var(--size-S)', 'var(--size-M)', 'var(--size-L)'];

/* ---------- Fabrics: a print with a top, a nap with a direction, a plain weave ---------- */
const FABRIC_EDGE: Record<DirectionMode, string> = { one_way_all: '#c9a86a', one_way_per_set: '#4b0f1b', free_180: '#1d4168' };
/** Tiles are in mm, upright. */
const FabricTile: React.FC<{ id: string; mode: DirectionMode }> = ({ id, mode }) =>
  mode === 'one_way_all' ? (
    <pattern id={id} width="150" height="170" patternUnits="userSpaceOnUse">
      <rect width="150" height="170" fill="#f6ead2" />
      {[[38, 14], [113, 99]].map(([x, y]) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <rect x="-5" y="44" width="10" height="16" fill="#7a4a22" />
          <path d="M0 -8L22 24H-22Z" fill="#17704a" />
          <path d="M0 10L29 47H-29Z" fill="#17704a" />
          <circle cy="-8" r="6" fill="#da241c" />
        </g>
      ))}
    </pattern>
  ) : mode === 'one_way_per_set' ? (
    <pattern id={id} width="44" height="88" patternUnits="userSpaceOnUse">
      <rect width="44" height="88" fill="#8c2438" />
      <rect width="13" height="88" fill="#741a2c" />
      <path d="M22 26L29 12L36 26M22 70L29 56L36 70" fill="none" stroke="#b9566a" strokeWidth="4" strokeLinecap="round" />
    </pattern>
  ) : (
    <pattern id={id} width="36" height="36" patternUnits="userSpaceOnUse">
      <rect width="36" height="36" fill="#3f73a6" />
      <path d="M0 0H18V18H0ZM18 18H36V36H18Z" fill="#477cb0" />
    </pattern>
  );

/* ---------- One piece: paper pattern on top, fabric underneath ---------- */
interface PieceProps {
  uid: string;
  name: string;
  shape: Shape;
  pose: Pose;
  /** Transform of the cloth the piece is cut from; omitted = cloth already upright on the piece */
  cloth?: { pose: Pose; base: string };
  mode: DirectionMode;
  /** Velvet: how strongly the opposite nap shows */
  sheen?: number;
  paper?: number;
  fabric?: number;
  color?: string;
  label?: string;
  flipped?: boolean;
  lift?: number;
  /** Sleeve fold 0..1 and which sleeve */
  fold?: number;
  copy?: number;
  /** Inside of the back, seen through the neck opening */
  dim?: number;
  opacity?: number;
}
const PieceArt: React.FC<PieceProps> = ({ uid, name, shape, pose, cloth, mode, sheen = 0, paper = 0, fabric = 1, color = 'var(--navy)', label, flipped, lift = 0, fold = 0, copy = 0, dim = 0, opacity = 1 }) => {
  if (opacity <= 0) return null;
  const fill = cloth ? `${uid}-${name}` : `${uid}-tile`;
  const edge = FABRIC_EDGE[mode];
  const skin = (d: string, dark = 0) => (
    <>
      <path d={d} fill={`url(#${fill})`} stroke={edge} strokeWidth={1.3 / pose.k} strokeLinejoin="round" />
      {sheen > 0 && <path d={d} fill="#ffd9d0" fillOpacity={0.34 * sheen} />}
      {dark > 0 && <path d={d} fill="#000" fillOpacity={dark} />}
    </>
  );
  const back = copy === 0 ? 1 : 0;
  return (
    <g opacity={opacity}>
      {cloth && (
        <defs>
          <pattern
            id={fill}
            href={`#${uid}-tile`}
            patternTransform={`scale(${1 / cloth.pose.k}) rotate(${-cloth.pose.a}) translate(${-cloth.pose.x} ${-cloth.pose.y}) ${cloth.base}`}
          />
        </defs>
      )}
      {lift > 0 && fold < 0.05 && <path d={shape.d} transform={`translate(${4 * lift} ${7 * lift}) ${place(pose)}`} fill="#071d3c" fillOpacity={0.16} />}
      <g transform={place(pose)}>
        {fabric > 0 && (
          <g opacity={fabric}>
            {fold > 0 ? (
              <>
                <g transform={`scale(${Math.cos(Math.PI * fold)} 1)`}>{skin(shape.halves[back], 0.22 * fold)}</g>
                {skin(shape.halves[1 - back])}
              </>
            ) : (
              skin(shape.d, dim)
            )}
          </g>
        )}
        {paper > 0 && (
          <g opacity={paper}>
            <path d={shape.d} fill="#fff" fillOpacity="0.93" stroke={color} strokeWidth={2 / pose.k} strokeLinejoin="round" />
            {/* The arrow always points to the top of the garment */}
            <path
              d="M0 78V-62M-34 -30L0 -72L34 -30"
              transform={`translate(${label ? -34 : 0} ${shape.h < 300 ? 14 : 20}) scale(${shape.h < 300 ? 0.86 : 1.5})`}
              fill="none"
              stroke={flipped ? 'var(--red-bright)' : 'var(--navy)'}
              strokeWidth="15"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {label && (
              <text
                transform={`translate(${shape.h < 300 ? 58 : 88} ${shape.h < 300 ? 20 : 30}) rotate(${-pose.a})`}
                textAnchor="middle"
                dominantBaseline="central"
                fontFamily="var(--sans)"
                fontWeight="700"
                fontSize={shape.h < 300 ? 92 : 130}
                fill={color}
              >
                {label}
              </text>
            )}
          </g>
        )}
      </g>
    </g>
  );
};

/* ---------- Labels are HTML so they stay readable when the drawing shrinks on a phone ---------- */
interface TagProps { x: number; y: number; show?: number; tone?: 'plain' | 'good' | 'bad' | 'dark'; children: React.ReactNode }
const Tag: React.FC<TagProps> = ({ x, y, show = 1, tone = 'plain', children }) =>
  show <= 0 ? null : (
    <span className={`cd-tag ${tone}`} style={{ left: `${(x / VW) * 100}%`, top: `${(y / VH) * 100}%`, opacity: show, transform: `translate(-50%, -50%) scale(${mix(0.85, 1, show)})` }}>
      {children}
    </span>
  );

const Roll: React.FC<{ x: number; turn: number; mode: DirectionMode; uid: string }> = ({ x, turn, mode, uid }) => (
  <g transform={`translate(${x} ${Y0 - 12})`}>
    <rect x="8" y="8" width="52" height={FABRIC_W * K + 24} rx="12" fill="#071d3c" fillOpacity="0.14" />
    <rect x="18" y="-12" width="16" height={FABRIC_W * K + 48} rx="6" fill="#b98d5a" />
    <rect width="52" height={FABRIC_W * K + 24} rx="12" fill={`url(#${uid}-roll)`} stroke={FABRIC_EDGE[mode]} />
    <rect width="52" height={FABRIC_W * K + 24} rx="12" fill={`url(#${uid}-round)`} />
    <line x1={52 * (1 - turn)} x2={52 * (1 - turn)} y1="6" y2={FABRIC_W * K + 18} stroke="#fff" strokeOpacity={0.5 * Math.sin(Math.PI * turn)} strokeWidth="3" />
  </g>
);

/* ---------- Who wears what in the "why direction matters" step ---------- */
interface RuleCase { front: boolean; sleeves: boolean; ok: boolean }
export const RULES: Record<DirectionMode, [RuleCase, RuleCase]> = {
  one_way_all: [{ front: false, sleeves: false, ok: true }, { front: true, sleeves: false, ok: false }],
  one_way_per_set: [{ front: true, sleeves: true, ok: true }, { front: false, sleeves: true, ok: false }],
  free_180: [{ front: false, sleeves: true, ok: true }, { front: true, sleeves: false, ok: true }],
};

/** Cutting order: column by column, so the knife travels a short way between pieces. */
const cutOrder = (list: DemoPiece[]) =>
  [...list].sort((a, b) => {
    const col = (p: DemoPiece) => Math.floor(p.cx / 460);
    return col(a) - col(b) || (col(a) % 2 ? a.cy - b.cy : b.cy - a.cy);
  });
const CUT_FROM = 4.9;
const CUT_EACH = 0.62;
export const cutCount = (t: number, total: number) => Math.min(total, Math.max(0, Math.floor((t - CUT_FROM) / CUT_EACH + 0.12)));
export const layerCount = (t: number) => Math.min(LAYERS, Math.max(1, Math.floor(lin(t, 0.4, 3.9) * (LAYERS - 1) + 1.001)));
const NEST_FROM = 0.8;
const NEST_EACH = 0.62;
export const nestCount = (t: number, total: number) => Math.min(total, Math.max(0, Math.floor((t - NEST_FROM) / NEST_EACH)));
export const shirtCount = (t: number) => Math.round(mix(0, TOTAL_SHIRTS, lin(t, 3.6, 5.2)));

interface StageProps { mode: DirectionMode; scene: SceneId; t: number; lang: Lang; label: string }

export const Stage: React.FC<StageProps> = ({ mode, scene, t: ms, lang, label }) => {
  const L = pick(lang);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const t = ms / 1000;
  const { pieces, marker, metrics } = MARKERS[mode];
  const fabricBase = `translate(${X0} ${Y0}) scale(${K}) rotate(-90)`;
  const markerX = X0 + marker.lengthMm * K;
  const metres = (mm: number, digits = 2) => `${num(lang, mm / 1000, digits)} m`;
  const velvet = mode === 'one_way_per_set';
  const tags: React.ReactNode[] = [];
  let art: React.ReactNode = null;

  const cloth = (from: number, to: number, y = Y0) => (
    <rect x={from} y={y} width={Math.max(0, to - from)} height={FABRIC_W * K} fill={`url(#${uid}-cloth)`} stroke={FABRIC_EDGE[mode]} strokeWidth="1" />
  );
  const ruler = (x: number, show: number) => (
    <g opacity={show} stroke="var(--navy)" strokeWidth="2">
      <line x1={X0} x2={x} y1={Y0 + FABRIC_W * K + 18} y2={Y0 + FABRIC_W * K + 18} />
      <line x1={X0} x2={X0} y1={Y0 + FABRIC_W * K + 10} y2={Y0 + FABRIC_W * K + 26} />
      <line x1={x} x2={x} y1={Y0 - 8} y2={Y0 + FABRIC_W * K + 26} strokeDasharray="7 6" stroke="var(--red-bright)" />
    </g>
  );

  if (scene === 'order') {
    const open = seg(t, 2.6, 4.2);
    const pop = seg(t, 0, 0.8);
    const list: { id: PieceId; copy: number; to: Pose; tag: [number, number]; name: string }[] = [
      { id: 'BACK', copy: 0, to: { x: 436, y: 280, a: 0, k: 0.46 }, tag: [436, 480], name: L('Thân sau', 'Back') },
      { id: 'SLEEVE', copy: 0, to: { x: 700, y: 185, a: 0, k: 0.46 }, tag: [700, 270], name: L('Tay áo 1', 'Sleeve 1') },
      { id: 'SLEEVE', copy: 1, to: { x: 700, y: 385, a: 0, k: 0.46 }, tag: [700, 470], name: L('Tay áo 2', 'Sleeve 2') },
      { id: 'FRONT', copy: 0, to: { x: 165, y: 280, a: 0, k: 0.46 }, tag: [165, 480], name: L('Thân trước', 'Front') },
    ];
    art = list.map((p) => (
      <PieceArt
        key={p.id + p.copy} uid={uid} name={p.id + p.copy} mode={mode} shape={SHAPES['M' + p.id]} copy={p.copy}
        pose={between(worn('M', p.id, p.copy, 430, 290, mix(0.44, 0.52, pop)), p.to, open)}
        fold={p.id === 'SLEEVE' ? 1 - open : 0} dim={p.id === 'BACK' ? 0.28 * (1 - open) : 0} lift={open} opacity={pop}
      />
    ));
    list.forEach((p, i) => tags.push(<Tag key={p.name} x={p.tag[0]} y={p.tag[1]} show={seg(t, 4.2 + i * 0.35, 4.6 + i * 0.35)}>{p.name}</Tag>));
    tags.push(<Tag key="one" x={430} y={530} show={pop * (1 - seg(t, 2.4, 2.8))} tone="dark">{L('Một chiếc áo thun', 'One T-shirt')}</Tag>);
    tags.push(<Tag key="set" x={430} y={552} show={seg(t, 6, 6.5)} tone="dark">{L('4 mảnh vải = 1 bộ = 1 áo', '4 fabric pieces = 1 set = 1 shirt')}</Tag>);
  }

  if (scene === 'fabric') {
    const out = seg(t, 0.2, 3.2);
    const edge = mix(X0 + 20, ROLL_X, out);
    const arrow = seg(t, 4, 4.8);
    const sweep = lin(t, 5, 7.2);
    art = (
      <>
        {cloth(X0, edge)}
        {velvet && sweep > 0 && sweep < 1 && (
          <rect x={mix(edge - 150, X0, sweep)} y={Y0} width="150" height={FABRIC_W * K} fill={`url(#${uid}-shine)`} />
        )}
        <Roll x={edge} turn={(out * 5) % 1} mode={mode} uid={uid} />
        <g opacity={seg(t, 3.2, 3.8)} stroke="var(--navy)" strokeWidth="2">
          <line x1="34" x2="34" y1={Y0} y2={Y0 + FABRIC_W * K} />
          <line x1="26" x2="42" y1={Y0} y2={Y0} />
          <line x1="26" x2="42" y1={Y0 + FABRIC_W * K} y2={Y0 + FABRIC_W * K} />
        </g>
        <g opacity={arrow} transform="translate(385 296)">
          <rect x="-190" y="-44" width="380" height="88" rx="44" fill="#fff" fillOpacity="0.94" />
          <path
            d={mode === 'free_180' ? 'M-120 0H120M-92 -24L-122 0L-92 24M92 -24L122 0L92 24' : 'M130 0H-122M-94 -24L-124 0L-94 24'}
            fill="none" stroke={mode === 'free_180' ? 'var(--pass)' : 'var(--red-bright)'} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round"
          />
        </g>
      </>
    );
    tags.push(<Tag key="w" x={200} y={Y0 + 26} show={seg(t, 3.3, 3.8)}>{L('Khổ vải', 'Fabric width')} {metres(FABRIC_W, 1)}</Tag>);
    tags.push(
      <Tag key="dir" x={385} y={372} show={arrow} tone="dark">
        {mode === 'one_way_all' ? L('Ngọn cây luôn quay về phía này', 'The treetops always point this way')
          : velvet ? L('Sợi lông vải nằm theo chiều này', 'The fibres lie in this direction')
          : L('Vải trơn, chiều nào cũng như nhau', 'Plain fabric, the same either way')}
      </Tag>
    );
  }

  if (scene === 'rule') {
    const turn = seg(t, 1.6, 3);
    const cut = seg(t, 3.8, 4.4);
    const join = seg(t, 4.6, 6.4);
    const verdict = seg(t, 6.8, 7.4);
    const names: [string, string] = {
      one_way_all: [L('Giữ nguyên chiều', 'Kept as is'), L('Xoay ngược thân áo', 'Body turned upside down')],
      one_way_per_set: [L('Xoay cả bộ', 'The whole set turned'), L('Chỉ xoay hai tay áo', 'Only the sleeves turned')],
      free_180: [L('Xoay hai tay áo', 'Sleeves turned'), L('Xoay thân áo', 'Body turned')],
    }[mode] as [string, string];
    const results: [string, string] = {
      one_way_all: [L('Cây mọc thẳng', 'Trees stand upright'), L('Cây lộn ngược', 'Trees are upside down')],
      one_way_per_set: [L('Cả áo cùng một màu', 'One even colour'), L('Tay và thân lệch màu', 'Sleeves do not match')],
      free_180: [L('Áo đẹp bình thường', 'Looks fine'), L('Áo cũng y như vậy', 'Looks just the same')],
    }[mode] as [string, string];
    art = RULES[mode].map((rule, side) => {
      const cx = side ? 640 : 220;
      const k = 0.29;
      const base = `translate(${cx} 290) scale(${k})`;
      const parts: { id: PieceId; copy: number; at: Pose; turned: boolean }[] = [
        { id: 'SLEEVE', copy: 0, at: { x: cx + 138, y: 210, a: 0, k }, turned: rule.sleeves },
        { id: 'SLEEVE', copy: 1, at: { x: cx - 138, y: 210, a: 0, k }, turned: rule.sleeves },
        { id: 'FRONT', copy: 0, at: { x: cx, y: 290, a: 0, k }, turned: rule.front },
      ];
      return (
        <g key={side}>
          <defs>
            <pattern id={`${uid}-swatch${side}`} href={`#${uid}-tile`} patternTransform={base} />
          </defs>
          <rect x={cx - 205} y="130" width="410" height="320" rx="6" fill={`url(#${uid}-swatch${side})`} stroke={FABRIC_EDGE[mode]} opacity={1 - cut} />
          {/* The back joins last, only to close the neck and armholes */}
          <PieceArt
            uid={uid} name="tile" mode={mode} shape={SHAPES.MBACK} pose={worn('M', 'BACK', 0, cx, 290, 0.42)}
            sheen={velvet && rule.front ? 1 : 0} dim={0.28} opacity={seg(t, 5.9, 6.4)}
          />
          {parts.map((p) => {
            const start: Pose = { ...p.at, a: p.turned ? 180 * turn : 0 };
            const end = worn('M', p.id, p.copy, cx, 290, 0.42);
            // Take the short way round from 180° to the sleeve angle
            const to = p.turned && end.a < 0 ? { ...end, a: end.a + 360 } : end;
            return (
              <PieceArt
                key={p.id + p.copy} uid={uid} name={`r${side}${p.id}${p.copy}`} mode={mode} shape={SHAPES['M' + p.id]} copy={p.copy}
                pose={between(start, to, join)}
                cloth={{ pose: { ...p.at, a: p.turned ? 180 : 0 }, base }}
                sheen={velvet && p.turned ? join : 0}
                paper={1 - cut} fabric={cut > 0 ? 1 : 0} lift={cut * (1 - join)}
                fold={p.id === 'SLEEVE' ? join : 0} flipped={p.turned && turn > 0.5}
              />
            );
          })}
        </g>
      );
    });
    names.forEach((n, side) => tags.push(<Tag key={n} x={side ? 640 : 220} y={88} tone="dark">{n}</Tag>));
    results.forEach((r, side) => {
      const ok = RULES[mode][side].ok;
      tags.push(<Tag key={r + side} x={side ? 640 : 220} y={508} show={verdict} tone={ok ? 'good' : 'bad'}>{ok ? '✓' : '✕'} {r}</Tag>);
    });
  }

  if (scene === 'nest') {
    const order = [...pieces].sort((a, b) => a.maxX - b.maxX);
    const placedTo = order.reduce((m, p, i) => mix(m, Math.max(m, p.maxX), seg(t, NEST_FROM + i * NEST_EACH + 0.2, NEST_FROM + (i + 1) * NEST_EACH + 0.15)), 0);
    const line = X0 + placedTo * K;
    art = (
      <>
        {cloth(X0, ROLL_X)}
        <Roll x={ROLL_X} turn={0} mode={mode} uid={uid} />
        {ruler(line, seg(t, 0.8, 1.2))}
        {order.map((p, i) => {
          const from = NEST_FROM + i * NEST_EACH;
          const go = seg(t, from, from + 0.85);
          const end = onFabric(p);
          return (
            <PieceArt
              key={p.key} uid={uid} name={p.key} mode={mode} shape={SHAPES[p.size + p.id]}
              pose={between({ x: 800, y: -60, a: -90, k: K * 0.8 }, end, go)}
              fabric={0} paper={go > 0 ? 1 : 0} lift={go < 1 ? 1 : 0} color={SET_COLOR[p.set - 1]} label={String(p.set)}
              flipped={!!p.rotation && go > 0.5} opacity={go > 0 ? 1 : 0}
            />
          );
        })}
      </>
    );
    tags.push(<Tag key="len" x={(X0 + line) / 2} y={Y0 + FABRIC_W * K + 34} show={seg(t, 1.2, 1.6)} tone="dark">{L('Dài', 'Length')} {metres(placedTo)}</Tag>);
  }

  if (scene === 'cut') {
    const order = cutOrder(pieces);
    const done = seg(t, 13.1, 13.9);
    const endCut = lin(t, CUT_FROM + order.length * CUT_EACH, CUT_FROM + order.length * CUT_EACH + 0.55);
    const layers = layerCount(t);
    const spreading = t > 0.4 && t < 3.9;
    const pass = lin(t, 0.4, 3.9) * (LAYERS - 1);
    const carriage = pass % 2 < 1 ? mix(ROLL_X, X0, pass % 1) : mix(X0, ROLL_X, pass % 1);
    const paperIn = seg(t, 4, 4.6);
    const now = Math.min(order.length - 1, Math.floor(Math.max(0, t - CUT_FROM) / CUT_EACH));
    let knife: { at: Pt; angle: number } | null = null;
    if (t >= CUT_FROM - 0.4 && endCut < 1) {
      if (endCut > 0) knife = { at: [markerX + 3, mix(Y0, Y0 + FABRIC_W * K, endCut)], angle: 90 };
      else {
        const p = clamp((t - CUT_FROM - now * CUT_EACH) / (CUT_EACH - 0.06));
        const pose = onFabric(order[now]);
        const hit = along(SHAPES[order[now].size + order[now].id], p);
        knife = { at: project(pose, hit.at), angle: hit.angle + pose.a };
      }
    }
    art = (
      <>
        {Array.from({ length: layers - 1 }, (_, i) => layers - 1 - i).map((i) => (
          <rect key={i} x={X0 - i * 0.6} y={Y0 + i * 2.6} width={ROLL_X - X0} height={FABRIC_W * K} fill={`url(#${uid}-cloth)`} stroke={FABRIC_EDGE[mode]} strokeWidth="1.2" />
        ))}
        {cloth(X0, endCut >= 1 ? markerX : ROLL_X)}
        {endCut >= 1 && <g transform={`translate(${26 * done} 0)`}>{cloth(markerX + 6, ROLL_X)}</g>}
        <g transform={`translate(${26 * done} 0)`}><Roll x={ROLL_X} turn={spreading ? (pass * 2) % 1 : 0} mode={mode} uid={uid} /></g>
        {/* Fade the scrap so the cut pieces stand out */}
        {done > 0 && <rect x={X0} y={Y0} width={markerX - X0} height={FABRIC_W * K} fill="#fff" fillOpacity={0.66 * done} />}
        {spreading && (
          <g>
            <rect x={carriage - 13} y={Y0 - 14} width="26" height={FABRIC_W * K + 28} rx="8" fill="var(--navy)" />
            <rect x={carriage - 5} y={Y0 - 4} width="4" height={FABRIC_W * K + 8} rx="2" fill="#fff" fillOpacity="0.4" />
          </g>
        )}
        {order.map((p, i) => {
          const shape = SHAPES[p.size + p.id];
          const pose = onFabric(p);
          const cut = clamp((t - CUT_FROM - i * CUT_EACH) / (CUT_EACH - 0.06));
          const freed = seg(t, CUT_FROM + (i + 1) * CUT_EACH, CUT_FROM + (i + 1) * CUT_EACH + 0.4);
          const total = shape.cum[shape.cum.length - 1];
          return (
            <g key={p.key}>
              {freed > 0 && <path d={shape.d} transform={place(pose)} fill="#0b1f3d" fillOpacity={0.75 * freed} />}
              <PieceArt
                uid={uid} name={p.key} mode={mode} shape={shape}
                pose={{ ...pose, k: K * mix(1, 0.965, freed), y: pose.y - 3 * done }}
                cloth={{ pose, base: fabricBase }}
                paper={paperIn * (1 - freed)} fabric={freed > 0 ? 1 : 0} lift={0.4 * done}
                color={SET_COLOR[p.set - 1]} label={String(p.set)} flipped={!!p.rotation}
              />
              {cut > 0 && freed < 1 && (
                <path d={shape.d} transform={place(pose)} fill="none" stroke="var(--red-bright)" strokeWidth={4 / K} strokeLinecap="round" strokeDasharray={`${total * cut} ${total}`} />
              )}
            </g>
          );
        })}
        {knife && (
          <g transform={`translate(${knife.at[0]} ${knife.at[1]}) rotate(${knife.angle}) scale(1.25)`} opacity={seg(t, CUT_FROM - 0.4, CUT_FROM)}>
            {t > CUT_FROM && [0, 1, 2, 3, 4].map((i) => {
              const life = (t * 2.6 + i * 0.2) % 1;
              return <circle key={i} cx={-10 - life * 26} cy={(i - 2) * 9 * life} r={2.6 * (1 - life) + 0.6} fill={FABRIC_EDGE[mode]} opacity={1 - life} />;
            })}
            <ellipse cx="-24" cy="12" rx="34" ry="9" fill="#071d3c" fillOpacity="0.2" />
            <path d="M5 0L-12 -8H-42V8H-12Z" fill="#e8edf5" stroke="#071d3c" strokeWidth="2" strokeLinejoin="round" />
            <path d="M5 0L-12 8H-42" fill="none" stroke="#fff" strokeWidth="2" />
            <rect x="-88" y="-11" width="50" height="22" rx="9" fill="var(--red)" stroke="#071d3c" strokeWidth="2" />
          </g>
        )}
      </>
    );
    tags.push(<Tag key="lay" x={ROLL_X - 100} y={Y0 + 28} show={seg(t, 0.4, 0.8)} tone="dark">{L(`${layers} lớp vải`, layers > 1 ? `${layers} layers` : '1 layer')}</Tag>);
    tags.push(<Tag key="scrap" x={X0 + (marker.lengthMm * K) / 2} y={Y0 + FABRIC_W * K + 26} show={done}>{L('Phần nhạt màu là vải vụn', 'The faded part is scrap')}</Tag>);
  }

  if (scene === 'shirts') {
    const gone = seg(t, 0.1, 1);
    const pile = seg(t, 3.5, 4.4);
    const at = [150, 430, 710];
    const eff = marker.efficiencyPct / 100;
    const bar = seg(t, 5.4, 6.8);
    const barW = 640;
    const list = [...pieces].sort((a, b) => a.set - b.set || LAYER_ORDER[a.id] - LAYER_ORDER[b.id]);
    art = (
      <>
        <g opacity={1 - gone}>{cloth(X0, markerX)}</g>
        {pile > 0 && [5, 4, 3, 2, 1].map((i) =>
          list.filter((p) => p.id !== 'BACK').map((p) => (
            <path
              key={p.key + i} d={p.id === 'SLEEVE' ? SHAPES[p.size + p.id].halves[p.copy === 0 ? 0 : 1] : SHAPES[p.size + p.id].d}
              transform={`translate(0 ${i * 4.5 * pile}) ${place(worn(p.size, p.id, p.copy, at[p.set - 1], 215, 0.32))}`}
              fill={i % 2 ? FABRIC_EDGE[mode] : '#fff'} stroke={FABRIC_EDGE[mode]} strokeWidth="4" opacity={pile}
            />
          ))
        )}
        {list.map((p) => {
          const wait = 0.7 + (p.set - 1) * 0.35 + LAYER_ORDER[p.id] * 0.22;
          const go = seg(t, wait, wait + 1.7);
          const from = onFabric(p);
          return (
            <PieceArt
              key={p.key} uid={uid} name={p.key} mode={mode} shape={SHAPES[p.size + p.id]} copy={p.copy}
              pose={between({ ...from, k: K * 0.965 }, worn(p.size, p.id, p.copy, at[p.set - 1], 215, 0.32), go)}
              cloth={{ pose: from, base: fabricBase }}
              sheen={velvet && p.rotation ? go : 0} lift={1 - go} fold={p.id === 'SLEEVE' ? go : 0} dim={p.id === 'BACK' ? 0.28 * go : 0}
            />
          );
        })}
        <g opacity={seg(t, 5, 5.4)}>
          <rect x={VW / 2 - barW / 2} y="480" width={barW} height="44" rx="8" fill={`url(#${uid}-waste)`} stroke="var(--ink-3)" />
          <svg x={VW / 2 - barW / 2} y="480" width={barW * eff * bar} height="44" overflow="hidden">
            <rect width={barW * eff} height="44" fill={`url(#${uid}-barcloth)`} />
          </svg>
          <line x1={VW / 2 - barW / 2 + barW * eff * bar} x2={VW / 2 - barW / 2 + barW * eff * bar} y1="472" y2="532" stroke="var(--navy)" strokeWidth="3" />
        </g>
      </>
    );
    [1, 2, 3].forEach((set, i) => {
      const size = pieces.find((p) => p.set === set)!.size;
      tags.push(<Tag key={set} x={at[i]} y={378} show={seg(t, 3.7 + i * 0.2, 4.2 + i * 0.2)} tone="dark">{L('Cỡ', 'Size')} {size} × {LAYERS}</Tag>);
    });
    tags.push(<Tag key="use" x={270} y={452} show={seg(t, 6.4, 6.9)} tone="good">{num(lang, metrics.overallEfficiencyPct, 1)}% {L('thành áo', 'becomes shirts')}</Tag>);
    tags.push(<Tag key="waste" x={690} y={556} show={seg(t, 6.8, 7.3)}>{num(lang, 100 - metrics.overallEfficiencyPct, 1)}% {L('vải vụn', 'scrap')}</Tag>);
  }

  return (
    <div className="cd-stage">
      <svg viewBox={`0 0 ${VW} ${VH}`} role="img" aria-label={label}>
        <defs>
          <FabricTile id={`${uid}-tile`} mode={mode} />
          <pattern id={`${uid}-cloth`} href={`#${uid}-tile`} patternTransform={fabricBase} />
          <pattern id={`${uid}-roll`} href={`#${uid}-tile`} patternTransform={`scale(${K}) rotate(-90)`} />
          <pattern id={`${uid}-barcloth`} href={`#${uid}-tile`} patternTransform="scale(0.2)" />
          <pattern id={`${uid}-waste`} width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="12" height="12" fill="#eef1f6" />
            <rect width="4" height="12" fill="#c5cedb" />
          </pattern>
          <linearGradient id={`${uid}-round`}>
            <stop offset="0" stopColor="#000" stopOpacity="0.34" />
            <stop offset="0.35" stopColor="#fff" stopOpacity="0.28" />
            <stop offset="1" stopColor="#000" stopOpacity="0.42" />
          </linearGradient>
          <linearGradient id={`${uid}-shine`}>
            <stop offset="0" stopColor="#ffd9d0" stopOpacity="0" />
            <stop offset="0.5" stopColor="#ffd9d0" stopOpacity="0.65" />
            <stop offset="1" stopColor="#ffd9d0" stopOpacity="0" />
          </linearGradient>
        </defs>
        {art}
      </svg>
      <div aria-hidden="true">{tags}</div>
    </div>
  );
};

/** Still picture of a marker, for the demo picker. */
export const MarkerThumb: React.FC<{ mode: DirectionMode }> = ({ mode }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const { pieces } = MARKERS[mode];
  return (
    <svg viewBox={`${X0 - 8} ${Y0 - 8} ${1838 * K + 60} ${FABRIC_W * K + 16}`} aria-hidden="true" className="cd-thumb">
      <defs>
        <FabricTile id={`${uid}-tile`} mode={mode} />
        <pattern id={`${uid}-cloth`} href={`#${uid}-tile`} patternTransform={`translate(${X0} ${Y0}) scale(${K}) rotate(-90)`} />
      </defs>
      <rect x={X0} y={Y0} width={1838 * K + 90} height={FABRIC_W * K} fill={`url(#${uid}-cloth)`} />
      {pieces.map((p) => (
        <PieceArt key={p.key} uid={uid} name={p.key} mode={mode} shape={SHAPES[p.size + p.id]} pose={onFabric(p)} fabric={0} paper={1} color={SET_COLOR[p.set - 1]} label={String(p.set)} flipped={!!p.rotation} />
      ))}
    </svg>
  );
};
