import React, { useEffect, useRef, useState } from 'react';
import type { ActiveTab, DirectionMode, Lang, ThemeMode, VerificationReport } from '../types/cutting';
import { DICT } from '../i18n/translations';
import { pick, type LocalText } from '../i18n/text';
import { DenimBotOrbAvatar } from './BrandLogo';
// FE-2 official Web Component (<tx-chat>)
import { createMockAdapter, type Mode, type Screen, type TxChat } from '../chatbot/index.js';

type BotPose = 'walking' | 'greeting' | 'running' | 'idle' | 'thinking' | 'eureka';

interface ChatSlotProps {
  lang: Lang;
  theme?: ThemeMode;
  activeTab: ActiveTab;
  directionMode: DirectionMode;
  verification: VerificationReport | null;
  hasResults: boolean;
  uploadError?: LocalText | string | null;
  helpRequest?: { id: number; code?: 'BAD_FILE' | 'MISSING_PIECE' | 'OVERLAP' | 'OUT_OF_FABRIC'; question?: string } | null;
  onNavigate?: (tab: ActiveTab) => void;
}

/**
 * Fully Articulated Denim-Blue Tessy Rig:
 * Every joint (head, left arm, right arm, legs) and prop (thinking bubble •••,
 * glowing Eureka lightbulb) stays permanently mounted in the DOM so transitions
 * between walking ↔ greeting ↔ thinking (Image 1) ↔ eureka (Image 2) ↔ idle
 * morph continuously with fluid velocity and zero snapping.
 */
const DenimMascotFigure: React.FC<{
  pose: BotPose;
  facingLeft: boolean;
  theme: ThemeMode;
  legLRef: React.RefObject<SVGGElement | null>;
  legRRef: React.RefObject<SVGGElement | null>;
}> = ({ pose, facingLeft, theme, legLRef, legRRef }) => {
  const isThinking = pose === 'thinking';
  const isEureka = pose === 'eureka';
  const isDark = theme === 'dark';
  const flipped = facingLeft && (pose === 'walking' || pose === 'running');
  const bodyFill = isDark ? 'url(#whiteBodyGrad)' : 'url(#jeanBodyGrad)';
  const bodyStroke = isDark ? '#94a3b8' : '#183152';
  const pocketStroke = isDark ? '#3b82f6' : '#f3d28c';
  const eyeColor = isDark ? '#0f2342' : '#ffffff';

  return (
    <div className={`mascot-rig pose-${pose}`}>
      {/* Always-mounted Glowing Lightbulb (Image 2) — blooms & fades smoothly */}
      <div className={`mascot-prop-bulb ${isEureka ? 'show' : ''}`} aria-hidden="true">
        <svg width="36" height="40" viewBox="0 0 36 40" fill="none">
          <g className="bulb-rays">
            <path d="M18 4V1" stroke="#f59e0b" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M6.5 9.5L4 7" stroke="#f59e0b" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M29.5 9.5L32 7" stroke="#f59e0b" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M3.5 19H0.5" stroke="#f59e0b" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M35.5 19H32.5" stroke="#f59e0b" strokeWidth="2.4" strokeLinecap="round" />
          </g>
          <path
            d="M11 19C11 14.58 14.13 11 18 11C21.87 11 25 14.58 25 19C25 21.8 23.4 23.7 22 25.5C21.4 26.3 21 27.2 21 28H15C15 27.2 14.6 26.3 14 25.5C12.6 23.7 11 21.8 11 19Z"
            fill="#fef08a"
            stroke="#d97706"
            strokeWidth="2"
          />
          <rect x="14.5" y="29" width="7" height="4" rx="1.5" fill="#94a3b8" />
        </svg>
      </div>

      {/* Always-mounted Thinking Speech Bubble • • • (Image 1) — blooms & fades smoothly */}
      <div className={`mascot-prop-think ${isThinking ? 'show' : ''}`} aria-hidden="true">
        <span />
        <span />
        <span />
      </div>

      {/* Smoothly turning body wrapper (no abrupt horizontal flip) */}
      <div className={`mascot-flip ${flipped ? 'is-left' : ''}`}>
        <svg width="74" height="88" viewBox="-8 0 100 104" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="jeanBodyGrad" x1="12" y1="8" x2="72" y2="92" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#608ec2" />
              <stop offset="52%" stopColor="#355f8f" />
              <stop offset="100%" stopColor="#1f3d63" />
            </linearGradient>
            <linearGradient id="whiteBodyGrad" x1="12" y1="8" x2="72" y2="92" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="55%" stopColor="#eef4fc" />
              <stop offset="100%" stopColor="#cfdcee" />
            </linearGradient>
          </defs>

          {/* Soft ground shadow */}
          <ellipse className="rig-shadow" cx="42" cy="96" rx="22" ry="4.2" fill={isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(7, 29, 60, 0.16)'} />

          {/* Articulated Left Leg (driven directly by 60fps velocity stride) */}
          <g ref={legLRef} className="rig-leg-l">
            <path
              d="M28 72 L26 88 C26 92.5 36 92.5 37 88 L39 74 Z"
              fill={bodyFill}
              stroke={bodyStroke}
              strokeWidth="2"
            />
          </g>

          {/* Articulated Right Leg (driven directly by 60fps velocity stride) */}
          <g ref={legRRef} className="rig-leg-r">
            <path
              d="M45 74 L47 88 C48 92.5 58 92.5 58 88 L56 72 Z"
              fill={bodyFill}
              stroke={bodyStroke}
              strokeWidth="2"
            />
          </g>

          {/* Articulated Left Arm (shoulder pivot: 23, 55) */}
          <g className="rig-arm-l">
            <rect
              x="6"
              y="50"
              width="22"
              height="13"
              rx="6.5"
              fill={bodyFill}
              stroke={bodyStroke}
              strokeWidth="2"
            />
          </g>

          {/* Torso + Stitched Jean Pocket */}
          <g className="rig-torso">
            <rect
              x="21"
              y="46"
              width="42"
              height="32"
              rx="16"
              fill={bodyFill}
              stroke={bodyStroke}
              strokeWidth="2"
            />
            <path
              d="M34 59 H50 V66 C50 69 46 71 42 71 C38 71 34 69 34 66 Z"
              fill={isDark ? 'rgba(59, 130, 246, 0.1)' : 'rgba(255,255,255,0.1)'}
              stroke={pocketStroke}
              strokeWidth="1.35"
              strokeDasharray="2.5 2"
            />
          </g>

          {/* Articulated Head (neck pivot: 42, 46) */}
          <g className="rig-head">
            <rect
              x="18"
              y="10"
              width="48"
              height="40"
              rx="19"
              fill={bodyFill}
              stroke={bodyStroke}
              strokeWidth="2"
            />
            <path
              d="M24 17 Q42 12 60 17"
              stroke={isDark ? 'rgba(15, 35, 66, 0.22)' : 'rgba(255,255,255,0.28)'}
              strokeWidth="1.3"
              strokeDasharray="3 3"
              strokeLinecap="round"
            />
            {/* Signature × T × Face */}
            <g className="rig-face" transform="rotate(-4 42 30)">
              <path d="M27 23 Q42 20 57 23" stroke="#0d1e36" strokeWidth="2.8" strokeLinecap="round" />
              <path d="M42 22 L42 38" stroke="#0d1e36" strokeWidth="2.7" strokeLinecap="round" />
              <path d="M29 29 L35 35 M35 29 L29 35" stroke={eyeColor} strokeWidth="2.4" strokeLinecap="round" />
              <path d="M49 29 L55 35 M55 29 L49 35" stroke={eyeColor} strokeWidth="2.4" strokeLinecap="round" />
            </g>
          </g>

          {/* Articulated Right Arm */}
          <g className="rig-arm-r">
            <rect
              x="56"
              y="50"
              width="24"
              height="13.5"
              rx="6.75"
              fill={bodyFill}
              stroke={bodyStroke}
              strokeWidth="2"
            />
          </g>
        </svg>
      </div>
    </div>
  );
};

function mapTabToScreen(tab: ActiveTab, hasResults = false): Screen {
  if (tab === 'cad') return 'so-do';
  if (tab === 'export' || (tab === 'plan' && hasResults)) return 'ke-hoach';
  return 'nhap-don';
}

function mapDirectionToMode(dir: DirectionMode): Mode {
  if (dir === 'one_way_all') return 'ALL_ONE_WAY';
  if (dir === 'free_180') return 'FREE_180';
  return 'SET_ONE_WAY';
}

export const ChatSlot: React.FC<ChatSlotProps> = ({
  lang,
  theme = 'light',
  activeTab,
  directionMode,
  verification,
  hasResults,
  uploadError,
  helpRequest,
  onNavigate,
}) => {
  const t = DICT[lang];
  const L = pick(lang);
  const [open, setOpen] = useState(false);
  const [showWelcome, setShowWelcome] = useState(false);
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);
  const [pose, setPose] = useState<BotPose>('walking');
  const [facingLeft, setFacingLeft] = useState(false);

  const txHostRef = useRef<HTMLDivElement>(null);
  const chatElRef = useRef<TxChat | null>(null);
  const walkerRef = useRef<HTMLDivElement>(null);
  const legLRef = useRef<SVGGElement>(null);
  const legRRef = useRef<SVGGElement>(null);

  const physicsRef = useRef({
    x: 110,
    vx: 42,
    dir: 1,
    phase: 0,
    strideAmp: 1,
    lastTs: 0,
  });
  const modeRef = useRef({ open: false, showWelcome: false });

  useEffect(() => {
    modeRef.current = { open, showWelcome };
  }, [open, showWelcome]);

  useEffect(() => {
    chatElRef.current?.setAttribute('data-theme', theme);
  }, [theme]);

  // Mount FE-2's official <tx-chat> web component and bridge its lifecycle to Tessy's articulated poses!
  useEffect(() => {
    const host = txHostRef.current;
    if (!host) return;

    const el = document.createElement('tx-chat') as TxChat;
    el.lang = lang;
    el.setAttribute('data-theme', theme);
    el.screen = mapTabToScreen(activeTab, hasResults);

    const baseAdapter = createMockAdapter();
    el.adapter = {
      isMock: baseAdapter.isMock,
      feedback: (v) => baseAdapter.feedback(v),
      async *send(req) {
        // Smoothly glide into Thinking Pose (Image 1)
        setPose('thinking');
        const startedAt = performance.now();
        try {
          for await (const ev of baseAdapter.send(req)) {
            if (ev.type === 'done') {
              // Ensure Tessy holds Thinking pose gracefully for at least 750ms before sweeping into Eureka (Image 2)
              const elapsed = performance.now() - startedAt;
              const wait = Math.max(0, 750 - elapsed);
              window.setTimeout(() => {
                setPose('eureka');
                window.setTimeout(() => setPose('idle'), 3600);
              }, wait);
            }
            yield ev;
          }
        } catch (err) {
          setPose('idle');
          throw err;
        }
      },
    };

    el.navigate = (scr: Screen) => {
      if (scr === 'so-do') onNavigate?.('cad');
      else if (scr === 'ke-hoach') onNavigate?.('export');
      else onNavigate?.('plan');
    };

    if (el.shadowRoot) {
      const style = document.createElement('style');
      style.textContent = `.fab { display: none !important; }`;
      el.shadowRoot.appendChild(style);
    }

    const onOpenEv = () => {
      setShowWelcome(false);
      setWelcomeDismissed(true);
      setOpen(true);
      setPose('running');
      window.setTimeout(() => setPose('idle'), 950);
    };
    const onCloseEv = () => {
      setOpen(false);
      setPose('walking');
    };

    el.addEventListener('tx-chat-open', onOpenEv);
    el.addEventListener('tx-chat-close', onCloseEv);
    host.appendChild(el);
    chatElRef.current = el;

    return () => {
      el.removeEventListener('tx-chat-open', onOpenEv);
      el.removeEventListener('tx-chat-close', onCloseEv);
      el.remove();
      chatElRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The chat keeps one conversation per language
  useEffect(() => {
    if (chatElRef.current) chatElRef.current.lang = lang;
  }, [lang]);

  // Sync current screen, direction mode & live error codes into FE-2 <tx-chat>
  useEffect(() => {
    const el = chatElRef.current;
    if (!el) return;
    el.screen = mapTabToScreen(activeTab, hasResults && !uploadError);
    const errorCodes: string[] = [];
    if (uploadError) errorCodes.push('BAD_FILE');
    if (verification) {
      if (verification.missingSetDetails.length > 0) errorCodes.push('MISSING_PIECE');
      if (verification.overlapPairs > 0) errorCodes.push('OVERLAP');
      if (verification.outOfBoundsCount > 0) errorCodes.push('OUT_OF_FABRIC');
    }
    el.context = {
      mode: mapDirectionToMode(directionMode),
      errorCodes,
    };
  }, [activeTab, hasResults, directionMode, verification, uploadError]);

  useEffect(() => {
    const el = chatElRef.current;
    if (!el || !helpRequest) return;
    setShowWelcome(false);
    setWelcomeDismissed(true);
    el.screen = mapTabToScreen(activeTab, hasResults && !uploadError);
    if (helpRequest.code) void el.explainError(helpRequest.code);
    else if (helpRequest.question) void el.ask(helpRequest.question);
    else el.open();
  }, [helpRequest]);

  // Welcome greeting shortly after page load + auto-dismiss gracefully
  useEffect(() => {
    const showTimer = window.setTimeout(() => {
      if (!open && !welcomeDismissed) {
        setShowWelcome(true);
        setPose('greeting');
      }
    }, 1800);
    return () => window.clearTimeout(showTimer);
  }, [open, welcomeDismissed]);

  useEffect(() => {
    if (!showWelcome || open) return;
    const autoCloseTimer = window.setTimeout(() => {
      setShowWelcome(false);
      setWelcomeDismissed(true);
      setPose('walking');
    }, 8500);
    const onScrollDismiss = () => {
      if (window.scrollY > 260) {
        setShowWelcome(false);
        setWelcomeDismissed(true);
        setPose('walking');
      }
    };
    window.addEventListener('scroll', onScrollDismiss, { passive: true });
    return () => {
      window.clearTimeout(autoCloseTimer);
      window.removeEventListener('scroll', onScrollDismiss);
    };
  }, [showWelcome, open]);

  // Continuous 60fps physics loop driving position, smooth body tilt, AND smooth leg stride amplitude!
  useEffect(() => {
    let rafId = 0;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const resume = () => {
      window.cancelAnimationFrame(rafId);
      physicsRef.current.lastTs = 0;
      if (motion.matches || document.hidden) {
        walkerRef.current?.style.setProperty('transform', 'translate3d(24px, 0, 0)');
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const tick = (ts: number) => {
      const p = physicsRef.current;
      if (!p.lastTs) p.lastTs = ts;
      const dt = Math.min(0.05, (ts - p.lastTs) / 1000);
      p.lastTs = ts;

      const vw = window.innerWidth;
      const minX = 28;
      const maxX = Math.max(120, vw - 170);
      // Leave generous clearance from <tx-chat> drawer (width ~420px + 20px right + Tessy 74px + 42px margin)
      const insetPx = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tx-chat-inset')) || 440;
      const dockX = vw > 640 ? Math.max(20, vw - insetPx - 118) : Math.max(16, vw - 168);

      const { open: isOpen, showWelcome: isGreeting } = modeRef.current;

      if (isOpen || isGreeting) {
        const targetX = isOpen
          ? dockX
          : vw > 560
          ? Math.max(24, vw - 420)
          : Math.max(16, vw - 165);
        const diff = targetX - p.x;
        const targetVx = diff * 3.6;
        p.vx += (targetVx - p.vx) * Math.min(1, dt * 6.5);
        p.x += p.vx * dt;
        const speedNorm = Math.min(1.4, Math.abs(p.vx) / 48);
        p.strideAmp += (speedNorm - p.strideAmp) * Math.min(1, dt * 7);
        p.phase += dt * (2.2 + speedNorm * 6.5);
        if (Math.abs(diff) > 16) {
          setFacingLeft(diff < 0);
        }
      } else {
        const edgeBuffer = 120;
        let speedScale = 1;
        if (p.dir === 1 && p.x > maxX - edgeBuffer) {
          speedScale = Math.max(0.25, (maxX - p.x) / edgeBuffer);
        } else if (p.dir === -1 && p.x < minX + edgeBuffer) {
          speedScale = Math.max(0.25, (p.x - minX) / edgeBuffer);
        }

        const desiredVx = p.dir * 42 * speedScale;
        p.vx += (desiredVx - p.vx) * Math.min(1, dt * 4.2);
        p.x += p.vx * dt;
        const speedNorm = Math.min(1, Math.abs(p.vx) / 42);
        p.strideAmp += (speedNorm - p.strideAmp) * Math.min(1, dt * 6);
        p.phase += dt * (1.8 + speedNorm * 4.4);

        if (p.x >= maxX) {
          p.x = maxX;
          p.dir = -1;
          setFacingLeft(true);
        } else if (p.x <= minX) {
          p.x = minX;
          p.dir = 1;
          setFacingLeft(false);
        }
      }

      const el = walkerRef.current;
      if (el) {
        const bobY =
          p.strideAmp > 0.12
            ? -Math.abs(Math.sin(p.phase)) * (4.2 * p.strideAmp)
            : Math.sin(p.phase) * 2.0;
        const tiltDeg = Math.max(-4.5, Math.min(4.5, p.vx * 0.036));
        el.style.transform = `translate3d(${p.x.toFixed(2)}px, ${bobY.toFixed(2)}px, 0) rotate(${tiltDeg.toFixed(2)}deg)`;
      }

      // Smoothly drive leg swing from actual velocity (eases smoothly to 0° on stop!)
      const legAngle = Math.sin(p.phase) * 13 * p.strideAmp;
      if (legLRef.current) {
        legLRef.current.style.transform = `rotate(${legAngle.toFixed(2)}deg)`;
      }
      if (legRRef.current) {
        legRRef.current.style.transform = `rotate(${(-legAngle).toFixed(2)}deg)`;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    resume();
    document.addEventListener('visibilitychange', resume);
    motion.addEventListener('change', resume);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', resume);
      motion.removeEventListener('change', resume);
    };
  }, []);

  const toggleChat = () => {
    const el = chatElRef.current;
    setShowWelcome(false);
    setWelcomeDismissed(true);
    if (!el) return;
    if (el.isOpen) {
      el.close();
    } else {
      el.open();
    }
  };

  return (
    <>
      <div ref={txHostRef} />

      <div
        ref={walkerRef}
        className="mascot-walker-gpu"
        // On work screens Tessy must not cover the drawing or swallow clicks meant for buttons
        style={{
          display: (activeTab === 'cad' || activeTab === 'demo') && !open ? 'none' : undefined,
          pointerEvents: activeTab === 'home' ? undefined : 'none',
        }}
        onClick={toggleChat}
        role="button"
        tabIndex={0}
        aria-label={L('Trợ lý Tessy', 'Tessy assistant')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') toggleChat();
        }}
      >
        <DenimMascotFigure
          pose={pose}
          facingLeft={facingLeft}
          theme={theme}
          legLRef={legLRef}
          legRRef={legRRef}
        />
      </div>

      {showWelcome && !open && activeTab !== 'demo' && (
        <div className="mascot-welcome-floating" role="dialog" aria-label={L('Lời chào từ Tessy', 'Welcome from Tessy')}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="live-pulse-dot" style={{ background: '#3b6998' }} />
              <strong style={{ fontSize: 'var(--fs-ui)', color: 'var(--navy)', fontFamily: 'var(--display)' }}>
                {L('Tessy · Trợ lý TesseraX', 'Tessy · TesseraX assistant')}
              </strong>
            </div>
            <button
              type="button"
              className="bubble-close"
              onClick={() => {
                setShowWelcome(false);
                setWelcomeDismissed(true);
                setPose('walking');
              }}
              aria-label={L('Ẩn lời chào', 'Hide welcome message')}
            >
              ×
            </button>
          </div>
          <p style={{ fontSize: 'var(--fs-ui)', color: 'var(--ink-2)', marginTop: 6, lineHeight: 1.55 }}>{t.botWelcome}</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            <button
              type="button"
              className="btn btn-sm btn-navy"
              onClick={() => {
                setShowWelcome(false);
                setWelcomeDismissed(true);
                onNavigate?.('plan');
              }}
            >
              {L('Lập kế hoạch cắt', 'Create a cutting plan')}
            </button>
            <button type="button" className="btn btn-sm" onClick={toggleChat}>
              {L('Trò chuyện với Tessy', 'Chat with Tessy')}
            </button>
          </div>
        </div>
      )}

      {!open && (
        <button
          type="button"
          className="chat-orb-fab"
          onClick={toggleChat}
          aria-expanded={open}
          aria-label={L('Mở trợ lý Tessy', 'Open Tessy assistant')}
          title={L('Trò chuyện cùng Tessy', 'Chat with Tessy')}
        >
          <DenimBotOrbAvatar size={62} theme={theme} />
        </button>
      )}
    </>
  );
};
