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
  c: number;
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

/** Exact Sutherland-Hodgman polygon split along line nx*x + ny*y = c. */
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
      const inter = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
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

function generateRandomCutPlan(W: number, H: number): { lines: CutLine[]; shards: Shard[] } {
  const cutCount = 5 + Math.floor(Math.random() * 2);
  const lines: CutLine[] = [];

  for (let i = 0; i < cutCount; i++) {
    const sign = i % 2 === 0 ? 1 : -1;
    const deg = sign * (18 + Math.random() * 52);
    const rad = (deg * Math.PI) / 180;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    const nx = -dy;
    const ny = dx;

    const ax = W * (0.14 + (i / cutCount) * 0.72 + (Math.random() - 0.5) * 0.14);
    const ay = H * (0.24 + Math.random() * 0.52);
    const c = nx * ax + ny * ay;

    const span = Math.hypot(W, H);
    lines.push({
      x1: ax - dx * span * 0.65,
      y1: ay - dy * span * 0.65,
      x2: ax + dx * span * 0.65,
      y2: ay + dy * span * 0.65,
      nx,
      ny,
      c,
    });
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

    const normX = Math.abs(cx - centerX) / (W * 0.44);
    const normY = Math.abs(cy - centerY) / (H * 0.28);
    const isCenter = normX < 1.0 && normY < 1.0;

    const mag = isCenter ? 14 + Math.random() * 14 : 44 + Math.random() * 48;
    const jitterAngle = (Math.random() - 0.5) * 0.32;
    const cosJ = Math.cos(jitterAngle);
    const sinJ = Math.sin(jitterAngle);

    return {
      poly,
      cx,
      cy,
      burstX: (ux * cosJ - uy * sinJ) * mag,
      burstY: (ux * sinJ + uy * cosJ) * mag,
      burstRot: isCenter ? (Math.random() - 0.5) * 0.05 : (Math.random() - 0.5) * 0.22,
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

/**
 * Renders the crisp brand-matched "TesseraX" wordmark onto an offscreen canvas
 * using the exact top-left brand typography (Raleway 800, tight -0.025em tracking)
 * textured with woven denim twill, tailoring stitch dashes, and signature crimson X accent.
 */
function buildBrandWordmarkSource(W: number, H: number, dark: boolean): HTMLCanvasElement {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const off = document.createElement('canvas');
  off.width = Math.floor(W * dpr);
  off.height = Math.floor(H * dpr);
  const octx = off.getContext('2d');
  if (!octx) return off;
  octx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Create diagonal woven denim twill pattern
  const patCanvas = document.createElement('canvas');
  patCanvas.width = 16;
  patCanvas.height = 16;
  const pctx = patCanvas.getContext('2d');
  if (pctx) {
    pctx.fillStyle = dark ? '#e8f1ff' : '#0b2447';
    pctx.fillRect(0, 0, 16, 16);
    pctx.strokeStyle = dark ? 'rgba(30, 58, 107, 0.16)' : 'rgba(147, 197, 253, 0.22)';
    pctx.lineWidth = 2;
    for (let k = -16; k < 32; k += 6) {
      pctx.beginPath();
      pctx.moveTo(k, 16);
      pctx.lineTo(k + 16, 0);
      pctx.stroke();
    }
    pctx.strokeStyle = dark ? 'rgba(255, 255, 255, 0.45)' : 'rgba(255, 255, 255, 0.08)';
    pctx.lineWidth = 1;
    for (let k = -16; k < 32; k += 8) {
      pctx.beginPath();
      pctx.moveTo(k, 0);
      pctx.lineTo(k + 16, 16);
      pctx.stroke();
    }
  }
  const weavePattern = octx.createPattern(patCanvas, 'repeat');

  // Subtle decorative tailoring pattern guide arcs & fabric swatches in background
  octx.save();
  octx.strokeStyle = dark ? 'rgba(147, 197, 253, 0.18)' : 'rgba(7, 29, 60, 0.14)';
  octx.lineWidth = 1.6;
  octx.setLineDash([6, 6]);
  octx.beginPath();
  octx.roundRect(70, 88, W - 140, H - 176, 36);
  octx.stroke();
  octx.setLineDash([]);
  // Signature red grain-origin dot on top-left corner of tailoring frame
  octx.beginPath();
  octx.arc(106, 88, 6, 0, Math.PI * 2);
  octx.fillStyle = dark ? '#ff5b5b' : '#da241c';
  octx.fill();

  // Subtle floating fabric swatch corners
  const swatches = [
    { x: 168, y: 66, w: 46, h: 34, rot: -0.22, color: dark ? '#3b6998' : '#254a78' },
    { x: W - 210, y: 68, w: 44, h: 32, rot: 0.2, color: dark ? '#ff5b5b' : '#b91c1c' },
    { x: 220, y: H - 86, w: 42, h: 30, rot: 0.16, color: dark ? '#64748b' : '#94a3b8' },
    { x: W - 245, y: H - 84, w: 48, h: 32, rot: -0.18, color: dark ? '#2563eb' : '#1d406b' },
  ];
  for (const sw of swatches) {
    octx.save();
    octx.translate(sw.x, sw.y);
    octx.rotate(sw.rot);
    octx.fillStyle = sw.color;
    octx.globalAlpha = dark ? 0.42 : 0.24;
    octx.beginPath();
    octx.roundRect(-sw.w / 2, -sw.h / 2, sw.w, sw.h, 6);
    octx.fill();
    octx.restore();
  }
  octx.restore();

  // Exact Top-Left Brand Font ("Raleway" 800, crisp tight tracking)
  const fontSize = 182;
  const fontSpec = `800 ${fontSize}px "Raleway", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  octx.font = fontSpec;
  octx.textBaseline = 'middle';
  octx.textAlign = 'left';

  const word = 'TesseraX';
  const tracking = -4.5; // matches -0.025em on top-left .apple-brand
  const chars = word.split('');
  const widths = chars.map((ch) => octx.measureText(ch).width);
  const totalWidth = widths.reduce((a, b) => a + b, 0) + tracking * (chars.length - 1);
  let curX = (W - totalWidth) / 2;
  const baseY = H * 0.51;

  // Soft 3D elevation drop shadow beneath woven letters
  octx.save();
  octx.shadowColor = dark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(7, 29, 60, 0.22)';
  octx.shadowBlur = 22;
  octx.shadowOffsetY = 10;

  // Fill each letter with denim weave + subtle vertical lighting sheen; highlight final "X" with crimson accent gradient!
  chars.forEach((ch, idx) => {
    const isX = idx === chars.length - 1;
    octx.save();
    if (isX) {
      const xGrad = octx.createLinearGradient(curX, baseY - 82, curX + widths[idx], baseY + 82);
      if (dark) {
        xGrad.addColorStop(0, '#ff7b7b');
        xGrad.addColorStop(0.55, '#ef4444');
        xGrad.addColorStop(1, '#b91c1c');
      } else {
        xGrad.addColorStop(0, '#dc2626');
        xGrad.addColorStop(0.55, '#ad0303');
        xGrad.addColorStop(1, '#7f1d1d');
      }
      octx.fillStyle = xGrad;
    } else if (weavePattern) {
      octx.fillStyle = weavePattern;
    } else {
      octx.fillStyle = dark ? '#f1f5f9' : '#071d3c';
    }
    octx.fillText(ch, curX, baseY);

    // Subtle fabric gradient overlay on non-X letters for tactile dimension
    if (!isX) {
      octx.shadowColor = 'transparent';
      const sheen = octx.createLinearGradient(curX, baseY - 82, curX, baseY + 82);
      if (dark) {
        sheen.addColorStop(0, 'rgba(255, 255, 255, 0.52)');
        sheen.addColorStop(0.55, 'rgba(219, 234, 254, 0.14)');
        sheen.addColorStop(1, 'rgba(147, 197, 253, 0.28)');
      } else {
        sheen.addColorStop(0, 'rgba(59, 130, 246, 0.18)');
        sheen.addColorStop(0.5, 'rgba(7, 29, 60, 0.0)');
        sheen.addColorStop(1, 'rgba(7, 29, 60, 0.35)');
      }
      octx.fillStyle = sheen;
      octx.fillText(ch, curX, baseY);
    }

    // Crisp tailoring stitch outline along every letter edge
    octx.shadowColor = 'transparent';
    octx.lineWidth = 1.6;
    octx.setLineDash([5, 4]);
    octx.strokeStyle = isX
      ? 'rgba(255, 255, 255, 0.45)'
      : dark
        ? 'rgba(15, 35, 66, 0.35)'
        : 'rgba(255, 255, 255, 0.34)';
    octx.strokeText(ch, curX, baseY);
    octx.setLineDash([]);
    octx.restore();

    curX += widths[idx] + tracking;
  });
  octx.restore();

  return off;
}

export const FabricCutHero: React.FC<{ lang: Lang; theme: ThemeMode }> = ({ lang, theme }) => {
  const L = pick(lang);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dark = theme === 'dark';
    const W = 1040;
    const H = 430;
    const PAD = 72;
    const CW = W + PAD * 2;
    const CH = H + PAD * 2;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.floor(CW * dpr);
    canvas.height = Math.floor(CH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let sourceCanvas = buildBrandWordmarkSource(W, H, dark);
    // Re-render offscreen source once Raleway webfont finishes loading
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        sourceCanvas = buildBrandWordmarkSource(W, H, dark);
      });
    }

    let plan = generateRandomCutPlan(W, H);
    let cycleStart = performance.now();
    const CYCLE_MS = 9000;
    let rafId = 0;
    let inView = true;

    const render = (now: number) => {
      const elapsed = now - cycleStart;
      if (elapsed >= CYCLE_MS) {
        cycleStart = now;
        plan = generateRandomCutPlan(W, H);
      }
      const t = Math.min(CYCLE_MS, now - cycleStart);

      ctx.clearRect(0, 0, CW, CH);

      let spread = 0;
      let flashAlpha = 0;
      let seamAlpha = 0;

      if (t < 2100) {
        spread = 0;
        seamAlpha = Math.min(1, t / 400);
      } else if (t < 3150) {
        const p = (t - 2100) / 1050;
        spread = easeOutBack(p);
        flashAlpha = Math.max(0, 1 - (t - 2100) / 420);
        seamAlpha = Math.max(0.28, 1 - p * 0.55);
      } else if (t < 5650) {
        spread = 1;
        seamAlpha = 0.24;
      } else if (t < 7650) {
        const p = (t - 5650) / 2000;
        spread = 1 - easeInOutQuart(p);
        seamAlpha = 0.24 * (1 - p);
      } else {
        spread = 0;
        seamAlpha = 0;
      }

      const hoverTime = now * 0.0022;
      const ordered = [...plan.shards].sort((a, b) => Number(a.isCenter) - Number(b.isCenter));

      for (const sh of ordered) {
        const floatFactor = spread > 0.15 ? Math.min(1, spread) : 0;
        const bobX = Math.cos(hoverTime + sh.floatPhase) * (sh.isCenter ? 2.0 : 4.2) * floatFactor;
        const bobY = Math.sin(hoverTime * 1.15 + sh.floatPhase) * (sh.isCenter ? 2.4 : 5.2) * floatFactor;

        const ox = sh.burstX * spread + bobX;
        const oy = sh.burstY * spread + bobY;
        const rot = sh.burstRot * spread;

        ctx.save();
        ctx.translate(PAD + sh.cx + ox, PAD + sh.cy + oy);
        ctx.rotate(rot);
        ctx.translate(-sh.cx, -sh.cy);

        ctx.beginPath();
        ctx.moveTo(sh.poly[0].x, sh.poly[0].y);
        for (let i = 1; i < sh.poly.length; i++) {
          ctx.lineTo(sh.poly[i].x, sh.poly[i].y);
        }
        ctx.closePath();

        if (spread > 0.03) {
          ctx.shadowColor = dark ? 'rgba(0, 0, 0, 0.45)' : 'rgba(7, 29, 60, 0.16)';
          ctx.shadowBlur = 14 * Math.min(1, spread);
          ctx.shadowOffsetY = 6 * Math.min(1, spread);
        }

        ctx.save();
        ctx.clip();
        ctx.drawImage(sourceCanvas, 0, 0, W, H);
        ctx.restore();

        if (seamAlpha > 0.02 && spread > 0.02) {
          ctx.shadowColor = 'transparent';
          ctx.strokeStyle = `rgba(218, 36, 28, ${(0.5 * seamAlpha).toFixed(3)})`;
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Draw animated random diagonal cut slashes during Phase 1
      if (t < 2350) {
        const nLines = plan.lines.length;
        const sliceSlot = 1950 / nLines;
        for (let i = 0; i < nLines; i++) {
          const ln = plan.lines[i];
          const startAt = i * sliceSlot * 0.85;
          const localP = Math.max(0, Math.min(1, (t - startAt) / 360));
          if (localP <= 0) continue;

          const curX = ln.x1 + (ln.x2 - ln.x1) * localP;
          const curY = ln.y1 + (ln.y2 - ln.y1) * localP;
          const fadeOut = t > 2050 ? Math.max(0, 1 - (t - 2050) / 300) : 1;

          ctx.save();
          ctx.translate(PAD, PAD);
          ctx.beginPath();
          ctx.moveTo(ln.x1, ln.y1);
          ctx.lineTo(curX, curY);
          ctx.strokeStyle = `rgba(218, 36, 28, ${(0.78 * fadeOut).toFixed(3)})`;
          ctx.lineWidth = 2.0;
          ctx.setLineDash([10, 7]);
          ctx.stroke();

          if (localP < 0.99 && fadeOut > 0.1) {
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.arc(curX, curY, 4.5, 0, Math.PI * 2);
            ctx.fillStyle = '#da241c';
            ctx.fill();
            ctx.beginPath();
            ctx.arc(curX, curY, 10, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(218, 36, 28, 0.25)';
            ctx.fill();
          }
          ctx.restore();
        }
      }

      if (flashAlpha > 0.01) {
        const radius = 50 + (1 - flashAlpha) * 280;
        ctx.save();
        ctx.beginPath();
        ctx.arc(CW / 2, CH / 2, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(218, 36, 28, ${(0.34 * flashAlpha).toFixed(3)})`;
        ctx.lineWidth = 2.6;
        ctx.stroke();
        ctx.restore();
      }

      if (inView && !document.hidden) {
        rafId = window.requestAnimationFrame(render);
      } else {
        rafId = 0;
      }
    };

    const resume = () => {
      if (!inView || document.hidden || rafId) return;
      rafId = window.requestAnimationFrame(render);
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        inView = entry.isIntersecting;
        resume();
      },
      { threshold: 0.01 }
    );
    io.observe(canvas);
    document.addEventListener('visibilitychange', resume);
    resume();

    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', resume);
      window.cancelAnimationFrame(rafId);
    };
  }, [theme]);

  return (
    <div
      className="fabric-cut-hero-wrap"
      role="img"
      aria-label={L(
        'Chữ TesseraX phong cách vải dệt cắt thành các lát chéo ngẫu nhiên, bung mảnh và ghép lại liên tục',
        'Woven fabric TesseraX wordmark sliced along random diagonal cuts, bursting into shards and reassembling continuously'
      )}
    >
      <canvas ref={canvasRef} className="fabric-cut-hero-canvas" />
    </div>
  );
};
