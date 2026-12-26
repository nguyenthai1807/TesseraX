import React, { useEffect, useRef, useState } from 'react';
import type { ActiveTab, DirectionMode, Lang, VerificationReport } from '../types/cutting';
import { DICT } from '../i18n/translations';
import { DenimBotOrbAvatar } from './BrandLogo';
// FE-2 official Web Component (<tx-chat>)
import { createMockAdapter, type Mode, type Screen, type TxChat } from '../chatbot/index.js';

type BotPose = 'walking' | 'greeting' | 'running' | 'idle' | 'thinking' | 'eureka';

interface ChatSlotProps {
  lang: Lang;
  activeTab: ActiveTab;
  directionMode: DirectionMode;
  verification: VerificationReport | null;
  onNavigate?: (tab: ActiveTab) => void;
}

const DenimMascotFigure: React.FC<{ pose: BotPose; facingLeft: boolean }> = ({
  pose,
  facingLeft,
}) => {
  const isThinking = pose === 'thinking';
  const isEureka = pose === 'eureka';
  const isMoving = pose === 'walking' || pose === 'running';

  return (
    <div
      className={`mascot-figure pose-${pose}`}
      style={{
        transform: facingLeft && (pose === 'walking' || pose === 'running') ? 'scaleX(-1)' : 'scaleX(1)',
      }}
    >
      {isEureka && (
        <svg className="mascot-lightbulb" width="32" height="36" viewBox="0 0 36 40" fill="none">
          <path d="M18 4V1M6 9L3.5 6.5M30 9L32.5 6.5M3 19H0M36 19H33" stroke="#f59e0b" strokeWidth="2.4" strokeLinecap="round" />
          <path
            d="M11 19C11 14.58 14.13 11 18 11C21.87 11 25 14.58 25 19C25 21.8 23.4 23.7 22 25.5C21.4 26.3 21 27.2 21 28H15C15 27.2 14.6 26.3 14 25.5C12.6 23.7 11 21.8 11 19Z"
            fill="#fef08a"
            stroke="#d97706"
            strokeWidth="2"
          />
          <rect x="14.5" y="29" width="7" height="4" rx="1.5" fill="#94a3b8" />
        </svg>
      )}

      {isThinking && (
        <div className="mascot-think-dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      )}

      <svg width="68" height="82" viewBox="0 0 84 100" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="jeanBodyGrad" x1="12" y1="8" x2="72" y2="92" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#5b88bc" />
            <stop offset="55%" stopColor="#355f8f" />
            <stop offset="100%" stopColor="#213f66" />
          </linearGradient>
        </defs>

        <ellipse cx="42" cy="95" rx="22" ry="4" fill="rgba(7, 29, 60, 0.16)" />

        <path
          className={isMoving ? 'mascot-leg-l' : ''}
          d="M28 72 L26 88 C26 92 36 92 37 88 L39 74 Z"
          fill="url(#jeanBodyGrad)"
          stroke="#193354"
          strokeWidth="2"
        />
        <path
          className={isMoving ? 'mascot-leg-r' : ''}
          d="M45 74 L47 88 C48 92 58 92 58 88 L56 72 Z"
          fill="url(#jeanBodyGrad)"
          stroke="#193354"
          strokeWidth="2"
        />

        <rect x="21" y="46" width="42" height="32" rx="16" fill="url(#jeanBodyGrad)" stroke="#193354" strokeWidth="2" />
        <path
          d="M34 59 H50 V66 C50 69 46 71 42 71 C38 71 34 69 34 66 Z"
          fill="rgba(255,255,255,0.1)"
          stroke="#f3d28c"
          strokeWidth="1.2"
          strokeDasharray="2.5 2"
        />

        <path
          className={pose === 'greeting' ? 'mascot-arm-wave' : ''}
          d="M22 52 C10 53 7 62 14 66 C19 69 24 64 25 59"
          fill="url(#jeanBodyGrad)"
          stroke="#193354"
          strokeWidth="2"
          strokeLinecap="round"
        />

        {isThinking ? (
          <path
            d="M61 54 C69 57 65 44 50 45 C44 46 43 52 50 56"
            fill="url(#jeanBodyGrad)"
            stroke="#193354"
            strokeWidth="2"
            strokeLinecap="round"
          />
        ) : isEureka ? (
          <path
            className="mascot-arm-eureka"
            d="M60 53 C72 45 77 32 71 27 C66 23 59 34 57 47"
            fill="url(#jeanBodyGrad)"
            stroke="#193354"
            strokeWidth="2"
            strokeLinecap="round"
          />
        ) : (
          <path
            d="M62 52 C74 53 77 62 70 66 C65 69 60 64 59 59"
            fill="url(#jeanBodyGrad)"
            stroke="#193354"
            strokeWidth="2"
            strokeLinecap="round"
          />
        )}

        <rect x="18" y="10" width="48" height="40" rx="19" fill="url(#jeanBodyGrad)" stroke="#193354" strokeWidth="2" />
        <path
          d="M24 17 Q42 12 60 17"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.3"
          strokeDasharray="3 3"
          strokeLinecap="round"
        />

        <g transform="rotate(-4 42 30)">
          <path d="M27 23 Q42 20 57 23" stroke="#0d1e36" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M42 22 L42 38" stroke="#0d1e36" strokeWidth="2.7" strokeLinecap="round" />
          <path d="M29 29 L35 35 M35 29 L29 35" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M49 29 L55 35 M55 29 L49 35" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" />
        </g>
      </svg>
    </div>
  );
};

function mapTabToScreen(tab: ActiveTab): Screen {
  if (tab === 'cad') return 'so-do';
  if (tab === 'export') return 'ke-hoach';
  return 'nhap-don';
}

function mapDirectionToMode(dir: DirectionMode): Mode {
  if (dir === 'one_way_all') return 'ALL_ONE_WAY';
  if (dir === 'free_180') return 'FREE_180';
  return 'SET_ONE_WAY';
}

export const ChatSlot: React.FC<ChatSlotProps> = ({
  lang,
  activeTab,
  directionMode,
  verification,
  onNavigate,
}) => {
  const t = DICT[lang];
  const [open, setOpen] = useState(false);
  const [showWelcome, setShowWelcome] = useState(false);
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);
  const [pose, setPose] = useState<BotPose>('walking');
  const [facingLeft, setFacingLeft] = useState(false);

  const txHostRef = useRef<HTMLDivElement>(null);
  const chatElRef = useRef<TxChat | null>(null);
  const walkerRef = useRef<HTMLDivElement>(null);
  const physicsRef = useRef({
    x: 110,
    vx: 44,
    dir: 1,
    phase: 0,
    lastTs: 0,
  });
  const modeRef = useRef({ open: false, showWelcome: false });

  useEffect(() => {
    modeRef.current = { open, showWelcome };
  }, [open, showWelcome]);

  // Mount FE-2's official <tx-chat> web component and bridge its lifecycle to Tessy's poses!
  useEffect(() => {
    const host = txHostRef.current;
    if (!host) return;

    const el = document.createElement('tx-chat') as TxChat;
    el.screen = mapTabToScreen(activeTab);

    // Wrap FE-2 adapter so Tessy reacts live with Thinking -> Eureka animations during real answers!
    const baseAdapter = createMockAdapter();
    el.adapter = {
      isMock: baseAdapter.isMock,
      feedback: (v) => baseAdapter.feedback(v),
      async *send(req) {
        setPose('thinking');
        try {
          for await (const ev of baseAdapter.send(req)) {
            if (ev.type === 'done') {
              setPose('eureka');
              window.setTimeout(() => setPose('idle'), 3000);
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

    // Hide internal default FAB of <tx-chat> so our Grok-style Denim Orb is the sole trigger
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
      window.setTimeout(() => setPose('idle'), 900);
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

  // Sync current screen, direction mode & live error codes into FE-2 <tx-chat>
  useEffect(() => {
    const el = chatElRef.current;
    if (!el) return;
    el.screen = mapTabToScreen(activeTab);
    const errorCodes: string[] = [];
    if (verification) {
      if (verification.missingSetDetails.length > 0) errorCodes.push('MISSING_PIECE');
      if (verification.overlapPairs > 0) errorCodes.push('OVERLAP');
      if (verification.outOfBoundsCount > 0) errorCodes.push('OUT_OF_FABRIC');
    }
    el.context = {
      mode: mapDirectionToMode(directionMode),
      errorCodes,
    };
  }, [activeTab, directionMode, verification]);

  // Welcome greeting shortly after page load + auto-dismiss gracefully if user doesn't interact or scrolls down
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

  // Continuous 60fps requestAnimationFrame physics loop for Tessy
  useEffect(() => {
    let rafId = 0;

    const tick = (ts: number) => {
      const p = physicsRef.current;
      if (!p.lastTs) p.lastTs = ts;
      const dt = Math.min(0.05, (ts - p.lastTs) / 1000);
      p.lastTs = ts;

      const vw = window.innerWidth;
      const minX = 28;
      const maxX = Math.max(120, vw - 170);
      const dockX = vw > 560 ? Math.max(24, vw - 490) : Math.max(20, vw - 165);

      const { open: isOpen, showWelcome: isGreeting } = modeRef.current;

      if (isOpen || isGreeting) {
        const targetX = isOpen
          ? dockX
          : vw > 560
          ? Math.max(24, vw - 420)
          : Math.max(16, vw - 165);
        const diff = targetX - p.x;
        const targetVx = diff * 4.2;
        p.vx += (targetVx - p.vx) * Math.min(1, dt * 8);
        p.x += p.vx * dt;
        if (Math.abs(diff) > 12) {
          setFacingLeft(diff < 0);
          p.phase += dt * 10;
        } else {
          p.phase += dt * 2.2;
        }
      } else {
        const edgeBuffer = 110;
        let speedScale = 1;
        if (p.dir === 1 && p.x > maxX - edgeBuffer) {
          speedScale = Math.max(0.28, (maxX - p.x) / edgeBuffer);
        } else if (p.dir === -1 && p.x < minX + edgeBuffer) {
          speedScale = Math.max(0.28, (p.x - minX) / edgeBuffer);
        }

        const desiredVx = p.dir * 46 * speedScale;
        p.vx += (desiredVx - p.vx) * Math.min(1, dt * 4.5);
        p.x += p.vx * dt;
        p.phase += dt * (4.2 * speedScale + 1.4);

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
          isOpen || isGreeting
            ? Math.sin(p.phase) * 2.2
            : -Math.abs(Math.sin(p.phase)) * 4.5;
        const tiltDeg = Math.max(-5, Math.min(5, p.vx * 0.04));
        el.style.transform = `translate3d(${p.x.toFixed(2)}px, ${bobY.toFixed(2)}px, 0) rotate(${tiltDeg.toFixed(2)}deg)`;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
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
      {/* FE-2 Official <tx-chat> Web Component Mount */}
      <div ref={txHostRef} />

      {/* 60fps GPU-composited Roaming Denim Mascot */}
      <div
        ref={walkerRef}
        className="mascot-walker-gpu"
        onClick={toggleChat}
        role="button"
        tabIndex={0}
        aria-label="Trợ lý Tessy"
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') toggleChat();
        }}
      >
        <DenimMascotFigure pose={pose} facingLeft={facingLeft} />
      </div>

      {/* Prominent Bottom-Right Welcome Bubble anchored cleanly above the Denim Orb */}
      {showWelcome && !open && (
        <div className="mascot-welcome-floating" role="dialog" aria-label="Lời chào từ Tessy">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="live-pulse-dot" style={{ background: '#3b6998' }} />
              <strong style={{ fontSize: 13.5, color: 'var(--navy)', fontFamily: 'var(--display)' }}>
                Tessy · Trợ lý TesseraX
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
              aria-label="Ẩn lời chào"
            >
              ×
            </button>
          </div>
          <p style={{ fontSize: 13, color: 'var(--ink-2)', marginTop: 6, lineHeight: 1.55 }}>{t.botWelcome}</p>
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
              Lập kế hoạch cắt
            </button>
            <button type="button" className="btn btn-sm" onClick={toggleChat}>
              Trò chuyện với Tessy
            </button>
          </div>
        </div>
      )}

      {/* Large Grok-style Glossy Denim Orb Chatbot Button (triggers FE-2 <tx-chat>) */}
      {!open && (
        <button
          type="button"
          className="chat-orb-fab"
          onClick={toggleChat}
          aria-expanded={open}
          aria-label="Mở trợ lý Tessy"
          title="Trò chuyện cùng Tessy"
        >
          <DenimBotOrbAvatar size={62} />
        </button>
      )}
    </>
  );
};
