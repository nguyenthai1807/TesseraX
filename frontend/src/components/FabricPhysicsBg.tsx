import React, { useEffect, useRef } from 'react';

interface Swatch {
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseVx: number;
  baseVy: number;
  w: number;
  h: number;
  angle: number;
  vAngle: number;
  color: string;
  stitch: string;
  alpha: number;
  shape: 'rect' | 'trapezoid' | 'collar';
}

const PALETTE: { color: string; stitch: string }[] = [
  { color: '#2b4f7e', stitch: 'rgba(255,255,255,0.45)' }, // classic jean blue
  { color: '#4673a8', stitch: 'rgba(255,255,255,0.45)' }, // washed denim
  { color: '#1b365d', stitch: 'rgba(243,210,140,0.55)' }, // raw indigo + gold stitch
  { color: '#9eb6d4', stitch: 'rgba(255,255,255,0.6)' },  // light chambray
  { color: '#c0392b', stitch: 'rgba(255,255,255,0.5)' },  // PPJ crimson accent
  { color: '#e2e8f0', stitch: 'rgba(7,29,60,0.22)' },     // crisp linen
];

/**
 * Full-viewport 60fps interactive floating fabric swatches background.
 * Swatches drift gently in an infinite loop and get smoothly pushed along
 * the cursor's movement direction with fluid velocity damping.
 */
export const FabricPhysicsBg: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let vw = document.documentElement.clientWidth;
    let vh = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      vw = document.documentElement.clientWidth;
      vh = window.innerHeight;
      canvas.width = Math.floor(vw * dpr);
      canvas.height = Math.floor(vh * dpr);
      canvas.style.width = `${vw}px`;
      canvas.style.height = `${vh}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const count = vw < 640 ? 14 : 24;
    const shapes: Swatch['shape'][] = ['rect', 'trapezoid', 'collar'];
    const swatches: Swatch[] = Array.from({ length: count }, (_, i) => {
      const pal = PALETTE[i % PALETTE.length];
      const baseVx = (Math.random() - 0.5) * 0.34;
      const baseVy = (Math.random() - 0.5) * 0.28;
      return {
        x: Math.random() * vw,
        y: Math.random() * vh,
        vx: baseVx,
        vy: baseVy,
        baseVx: Math.abs(baseVx) < 0.08 ? (i % 2 === 0 ? 0.14 : -0.14) : baseVx,
        baseVy: Math.abs(baseVy) < 0.08 ? (i % 3 === 0 ? 0.11 : -0.11) : baseVy,
        w: 30 + Math.random() * 40,
        h: 24 + Math.random() * 34,
        angle: Math.random() * Math.PI * 2,
        vAngle: (Math.random() - 0.5) * 0.0045,
        color: pal.color,
        stitch: pal.stitch,
        alpha: 0.11 + Math.random() * 0.11,
        shape: shapes[i % shapes.length],
      };
    });

    const mouse = { x: -9999, y: -9999, vx: 0, vy: 0, active: false };
    const onMove = (e: PointerEvent) => {
      if (mouse.active) {
        mouse.vx = (e.clientX - mouse.x) * 0.45;
        mouse.vy = (e.clientY - mouse.y) * 0.45;
      }
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      mouse.active = true;
    };
    const onLeave = () => {
      mouse.active = false;
      mouse.vx = 0;
      mouse.vy = 0;
    };

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerleave', onLeave, { passive: true });

    let rafId = 0;
    const drawSwatch = (s: Swatch) => {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.globalAlpha = s.alpha;

      const hw = s.w * 0.5;
      const hh = s.h * 0.5;

      ctx.beginPath();
      if (s.shape === 'rect') {
        const r = 6;
        ctx.roundRect(-hw, -hh, s.w, s.h, r);
      } else if (s.shape === 'trapezoid') {
        ctx.moveTo(-hw * 0.78, -hh);
        ctx.lineTo(hw * 0.78, -hh);
        ctx.lineTo(hw, hh);
        ctx.lineTo(-hw, hh);
        ctx.closePath();
      } else {
        // curved garment collar / sleeve swatch
        ctx.moveTo(-hw, -hh * 0.4);
        ctx.quadraticCurveTo(0, -hh * 1.25, hw, -hh * 0.4);
        ctx.lineTo(hw * 0.86, hh);
        ctx.quadraticCurveTo(0, hh * 0.55, -hw * 0.86, hh);
        ctx.closePath();
      }

      ctx.fillStyle = s.color;
      ctx.fill();

      // Delicate inner tailoring stitch border
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = s.stitch;
      ctx.stroke();

      ctx.restore();
    };

    const tick = () => {
      ctx.clearRect(0, 0, vw, vh);

      // Decay mouse velocity smoothly
      mouse.vx *= 0.88;
      mouse.vy *= 0.88;

      const radius = 185;
      for (const s of swatches) {
        if (mouse.active) {
          const dx = s.x - mouse.x;
          const dy = s.y - mouse.y;
          const dist = Math.hypot(dx, dy);
          if (dist < radius && dist > 1) {
            const strength = (1 - dist / radius) ** 2;
            // Push along mouse movement direction + gentle radial drift away
            s.vx += mouse.vx * strength * 0.24 + (dx / dist) * strength * 0.48;
            s.vy += mouse.vy * strength * 0.24 + (dy / dist) * strength * 0.48;
            s.vAngle += (mouse.vx - mouse.vy) * strength * 0.00055;
          }
        }

        // Smooth fluid return toward calm ambient velocity
        s.vx += (s.baseVx - s.vx) * 0.025;
        s.vy += (s.baseVy - s.vy) * 0.025;
        s.vAngle *= 0.985;
        if (Math.abs(s.vAngle) < 0.0018) {
          s.vAngle += s.baseVx >= 0 ? 0.00008 : -0.00008;
        }

        s.x += s.vx;
        s.y += s.vy;
        s.angle += s.vAngle;

        // Seamless wrap-around across viewport edges
        const pad = 60;
        if (s.x < -pad) s.x = vw + pad;
        if (s.x > vw + pad) s.x = -pad;
        if (s.y < -pad) s.y = vh + pad;
        if (s.y > vh + pad) s.y = -pad;

        drawSwatch(s);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncAnimation = () => {
      window.cancelAnimationFrame(rafId);
      if (motion.matches || document.hidden) {
        ctx.clearRect(0, 0, vw, vh);
        swatches.forEach(drawSwatch);
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    syncAnimation();
    motion.addEventListener('change', syncAnimation);
    document.addEventListener('visibilitychange', syncAnimation);

    return () => {
      window.cancelAnimationFrame(rafId);
      motion.removeEventListener('change', syncAnimation);
      document.removeEventListener('visibilitychange', syncAnimation);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  return <canvas ref={canvasRef} className="fabric-physics-bg" aria-hidden="true" />;
};
