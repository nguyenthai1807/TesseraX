import React, { useEffect, useRef } from 'react';
import type { Lang, ThemeMode } from '../types/cutting';
import { pick } from '../i18n/text';

interface Pt {
  x: number;
  y: number;
}

interface CutLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  nx: number;
  ny: number;
  c: number; // nx*x + ny*y = c
}

interface Shard {
  poly: Pt[];
  cx: number;
  cy: number;
  burstX: number;
  burstY: number;
  burstRot: number;
  floatPhase: number;
  isCenter: boolean;
}

/**
 * Exact Sutherland-Hodgman polygon split along line nx*x + ny*y = c.
 * Returns [positiveSidePoly, negativeSidePoly].
 */
function splitPolygon(poly: Pt[], nx: number, ny: number, c: number): [Pt[], Pt[]] {
  const pos: Pt[] = [];
  const neg: Pt[] = [];
  const n = poly.length;
  if (n < 3) return [pos, neg];

  const eps = 1e-6;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const da = nx * a.x + ny * a.y - c;
    const db = nx * b.x + ny * b.y - c;

    if (da >= -eps) pos.push(a);
    if (da <= eps) neg.push(a);

    if ((da > eps && db < -eps) || (da < -eps && db > eps)) {
      const t = da / (da - db);
      const ix = a.x + (b.x - a.x) * t;
      const iy = a.y + (b.y - a.y) * t;
      const inter = { x: ix, y: iy };
      pos.push(inter);
      neg.push(inter);
    }
  }
  return [pos.length >= 3 ? pos : [], neg.length >= 3 ? neg : []];
}

function polyArea(poly: Pt[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) * 0.5;
}

function polyCentroid(poly: Pt[]): { cx: number; cy: number } {
  let sx = 0;
  let sy = 0;
  for (const p of poly) {
    sx += p.x;
    sy += p.y;
  }
  return { cx: sx / poly.length, cy: sy / poly.length };
}

/**
 * Generates 5-6 truly randomized diagonal cut lines and slices the canvas rectangle
 * into organic irregular fabric shards. Outer shards burst wider; center shards
 * (carrying "TesseraX") separate cleanly while remaining 100% legible.
 */
function generateRandomCutPlan(W: number, H: number): { lines: CutLine[]; shards: Shard[] } {
  const cutCount = 5 + Math.floor(Math.random() * 2); // 5 or 6 slashes per cycle
  const lines: CutLine[] = [];

  for (let i = 0; i < cutCount; i++) {
    // Pick distinctly diagonal angles (avoid boring flat 0°/90° grid cuts)
    const sign = i % 2 === 0 ? 1 : -1;
    const deg = sign * (16 + Math.random() * 56); // ±16° to ±72°
    const rad = (deg * Math.PI) / 180;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    const nx = -dy;
    const ny = dx;

    // Anchor through randomized points distributed across the banner
    const ax = W * (0.14 + (i / cutCount) * 0.72 + (Math.random() - 0.5) * 0.16);
    const ay = H * (0.22 + Math.random() * 0.56);
    const c = nx * ax + ny * ay;

    // Extend endpoints outside canvas bounds for dramatic full-sweep slash
    const span = Math.hypot(W, H);
    const x1 = ax - dx * span * 0.65;
    const y1 = ay - dy * span * 0.65;
    const x2 = ax + dx * span * 0.65;
    const y2 = ay + dy * span * 0.65;

    lines.push({ x1, y1, x2, y2, nx, ny, c });
  }

  let polys: Pt[][] = [
    [
      { x: 0, y: 0 },
      { x: W, y: 0 },
      { x: W, y: H },
      { x: 0, y: H },
    ],
  ];

  for (const ln of lines) {
    const nextPolys: Pt[][] = [];
    for (const p of polys) {
      const [pPos, pNeg] = splitPolygon(p, ln.nx, ln.ny, ln.c);
      if (pPos.length >= 3 && polyArea(pPos) > 120) nextPolys.push(pPos);
      if (pNeg.length >= 3 && polyArea(pNeg) > 120) nextPolys.push(pNeg);
    }
    polys = nextPolys;
  }

  const centerX = W * 0.5;
  const centerY = H * 0.5;

  const shards: Shard[] = polys.map((poly) => {
    const { cx, cy } = polyCentroid(poly);
    const vx = cx - centerX;
    const vy = cy - centerY;
    const dist = Math.hypot(vx, vy) || 1;
    const ux = vx / dist;
    const uy = vy / dist;

    // Check if shard overlaps the central "TesseraX" wordmark band
    const normX = Math.abs(cx - centerX) / (W * 0.42);
    const normY = Math.abs(cy - centerY) / (H * 0.24);
    const isCenter = normX < 1.0 && normY < 1.0;

    // Center "TesseraX" shards crack apart crisply (14–28px) so word remains unmistakably readable;
    // outer background fabric offcuts burst farther (54–105px) for dramatic "BÙM!" impact!
    const mag = isCenter
      ? 14 + Math.random() * 14
      : 48 + Math.random() * 52;

    const jitterAngle = (Math.random() - 0.5) * 0.35;
    const cosJ = Math.cos(jitterAngle);
    const sinJ = Math.sin(jitterAngle);
    const dirX = ux * cosJ - uy * sinJ;
    const dirY = ux * sinJ + uy * cosJ;

    const burstRot = isCenter
      ? (Math.random() - 0.5) * 0.055 // ±1.6° subtle tilt keeping letters crisp
      : (Math.random() - 0.5) * 0.24; // ±7° playful spin on outer fabric pieces

    return {
      poly,
      cx,
      cy,
      burstX: dirX * mag,
      burstY: dirY * mag,
      burstRot,
      floatPhase: Math.random() * Math.PI * 2,
      isCenter,
    };
  });

  return { lines, shards };
}

function easeOutBack(t: number): number {
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function easeInOutQuart(t: number): number {
  return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
}

export const FabricCutHero: React.FC<{ lang: Lang; theme: ThemeMode }> = ({ lang, theme }) => {
  const L = pick(lang);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Use the cut-out transparent woven TesseraX WebP in both Light & Dark modes
    // so there is zero white rectangular studio box over the page gradient!
    const dark = theme === 'dark';
    const img = new Image();
    img.src = '/tesserax_fabric_hero_dark.webp';

    const W = 1040;
    const H = 585;
    const PAD = 75; // extra margin so bursting outer shards never clip harshly
    const CW = W + PAD * 2;
    const CH = H + PAD * 2;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.floor(CW * dpr);
    canvas.height = Math.floor(CH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let plan = generateRandomCutPlan(W, H);
    let cycleStart = performance.now();
    const CYCLE_MS = 9000;
    let rafId = 0;
    let inView = true;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const render = (now: number) => {
      const elapsed = now - cycleStart;
      if (elapsed >= CYCLE_MS) {
        cycleStart = now;
        plan = generateRandomCutPlan(W, H);
      }
      const t = Math.min(CYCLE_MS, now - cycleStart);

      ctx.clearRect(0, 0, CW, CH);
      if (!img.complete || img.naturalWidth === 0) {
        rafId = window.requestAnimationFrame(render);
        return;
      }

      // Timeline phases (total 9000ms, infinite random cycles):
      // 0..2100ms   : Diagonal laser/blade cuts draw one-by-one across intact fabric
      // 2100..3150ms: "BÙM!" dynamic outward burst into randomized polygonal shards
      // 3150..5650ms: Gentle floating suspension (TesseraX clearly readable in sliced fragments!)
      // 5650..7650ms: Smooth magnetic re-assembly ("hồi lại")
      // 7650..9000ms: Serene intact breath before generating brand-new random cuts!
      let spread = 0;
      let flashAlpha = 0;
      let seamAlpha = 0;

      if (t < 2100) {
        spread = 0;
        seamAlpha = Math.min(1, t / 400);
      } else if (t < 3150) {
        const p = (t - 2100) / 1050;
        spread = easeOutBack(p);
        // Subtle "BÙM!" flash ring right at t = 2100..2480
        flashAlpha = Math.max(0, 1 - (t - 2100) / 420);
        seamAlpha = Math.max(0.28, 1 - p * 0.55);
      } else if (t < 5650) {
        spread = 1;
        seamAlpha = 0.35;
      } else if (t < 7650) {
        const p = (t - 5650) / 2000;
        spread = 1 - easeInOutQuart(p);
        seamAlpha = 0.35 * (1 - p);
      } else {
        spread = 0;
        seamAlpha = 0;
      }

      const breathY = Math.sin(now * 0.0012) * 3.5;

      // Draw each sliced polygon shard carrying its clipped slice of the 3D fabric "TesseraX"
      for (const s of plan.shards) {
        const floatX = spread > 0.05 ? Math.cos(now * 0.0018 + s.floatPhase) * 3.2 * spread : 0;
        const floatY = spread > 0.05 ? Math.sin(now * 0.0021 + s.floatPhase) * 4.2 * spread : 0;
        const dx = s.burstX * spread + floatX;
        const dy = s.burstY * spread + floatY + breathY;
        const rot = s.burstRot * spread;

        ctx.save();
        ctx.translate(PAD + s.cx + dx, PAD + s.cy + dy);
        ctx.rotate(rot);
        ctx.translate(-s.cx, -s.cy);

        // Clip to this shard's exact random polygon
        ctx.beginPath();
        s.poly.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.closePath();

        // Subtle lift shadow when shards burst apart without painting an opaque white box
        if (spread > 0.01) {
          ctx.fillStyle = dark
            ? `rgba(148, 184, 232, ${(0.06 * Math.min(1, spread)).toFixed(3)})`
            : `rgba(29, 64, 107, ${(0.03 * Math.min(1, spread)).toFixed(3)})`;
          ctx.fill();
        }

        ctx.save();
        ctx.clip();
        ctx.drawImage(img, 0, 0, W, H);
        ctx.restore();

        // Crisp cut seam edge highlight ONLY along interior cut lines (never the outer W×H rectangle border)
        if (seamAlpha > 0.02) {
          const onOuter = (a: Pt, b: Pt) =>
            (Math.abs(a.x) < 1 && Math.abs(b.x) < 1) ||
            (Math.abs(a.x - W) < 1 && Math.abs(b.x - W) < 1) ||
            (Math.abs(a.y) < 1 && Math.abs(b.y) < 1) ||
            (Math.abs(a.y - H) < 1 && Math.abs(b.y - H) < 1);
          ctx.beginPath();
          for (let ei = 0; ei < s.poly.length; ei++) {
            const a = s.poly[ei];
            const b = s.poly[(ei + 1) % s.poly.length];
            if (onOuter(a, b)) continue;
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
          }
          ctx.strokeStyle = dark
            ? `rgba(148, 184, 232, ${(seamAlpha * 0.48).toFixed(3)})`
            : `rgba(173, 3, 3, ${(seamAlpha * 0.34).toFixed(3)})`;
          ctx.lineWidth = 1.25;
          ctx.setLineDash([5, 4]);
          ctx.stroke();
        }

        ctx.restore();
      }

      // Phase 1: Animated diagonal laser/blade slashes zipping across sequentially
      if (t < 2450) {
        const nLines = plan.lines.length;
        const slot = 1850 / nLines;
        for (let i = 0; i < nLines; i++) {
          const start = i * slot;
          const local = (t - start) / 420;
          if (local <= 0) continue;
          const progress = Math.min(1, easeInOutQuart(Math.min(1, local)));
          const ln = plan.lines[i];
          const curX = ln.x1 + (ln.x2 - ln.x1) * progress;
          const curY = ln.y1 + (ln.y2 - ln.y1) * progress;
          const lineFade = t > 2050 ? Math.max(0, 1 - (t - 2050) / 380) : 1;

          ctx.save();
          ctx.translate(PAD, PAD + breathY);
          // Dashed cut groove left behind
          ctx.beginPath();
          ctx.moveTo(ln.x1, ln.y1);
          ctx.lineTo(curX, curY);
          ctx.strokeStyle = `rgba(218, 36, 28, ${(0.72 * lineFade).toFixed(3)})`;
          ctx.lineWidth = 2.2;
          ctx.shadowColor = 'rgba(218, 36, 28, 0.7)';
          ctx.shadowBlur = 10;
          ctx.stroke();

          // Bright white-hot blade tip while actively cutting
          if (local < 1.05) {
            ctx.beginPath();
            ctx.arc(curX, curY, 5.5, 0, Math.PI * 2);
            ctx.fillStyle = '#ffffff';
            ctx.shadowColor = '#da241c';
            ctx.shadowBlur = 16;
            ctx.fill();
          }
          ctx.restore();
        }
      }

      // Moment of "BÙM!" shockwave pulse ring at center
      if (flashAlpha > 0.01) {
        const p = 1 - flashAlpha;
        ctx.save();
        ctx.beginPath();
        ctx.arc(CW * 0.5, CH * 0.5, 40 + p * 340, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(218, 36, 28, ${(flashAlpha * 0.35).toFixed(3)})`;
        ctx.lineWidth = 3 * flashAlpha;
        ctx.stroke();
        ctx.restore();
      }

      rafId = window.requestAnimationFrame(render);
    };

    const syncAnimation = () => {
      window.cancelAnimationFrame(rafId);
      if (motion.matches) {
        if (img.complete && img.naturalWidth > 0) {
          ctx.clearRect(0, 0, CW, CH);
          ctx.drawImage(img, PAD, PAD, W, H);
        }
        return;
      }
      if (document.hidden || !inView) return;
      cycleStart = performance.now();
      rafId = window.requestAnimationFrame(render);
    };
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      syncAnimation();
    });
    observer.observe(canvas);
    img.addEventListener('load', syncAnimation);
    motion.addEventListener('change', syncAnimation);
    document.addEventListener('visibilitychange', syncAnimation);
    syncAnimation();
    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
      img.removeEventListener('load', syncAnimation);
      motion.removeEventListener('change', syncAnimation);
      document.removeEventListener('visibilitychange', syncAnimation);
    };
  }, [theme]);

  return (
    <div className="fabric-cut-hero-wrap">
      <canvas
        ref={canvasRef}
        className="fabric-cut-hero-canvas"
        aria-label={L('TesseraX — hiệu ứng cắt lát vải ngẫu nhiên và tự hồi phục', 'TesseraX — fabric is sliced at random and joins back together')}
      />
    </div>
  );
};
