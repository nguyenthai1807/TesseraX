import React, { useEffect, useRef, useState } from 'react';
import type { ActiveTab, Lang, ThemeMode } from '../types/cutting';
import { pick, say, type LocalText } from '../i18n/text';
import { DenimBotOrbAvatar } from './BrandLogo';

export type TessyStatusKind = 'info' | 'loading' | 'success' | 'warning' | 'error';

export interface TessyStatusEvent {
  id: number;
  kind: TessyStatusKind;
  title: LocalText;
  detail?: LocalText;
  timestamp: string;
  actionLabel?: LocalText;
  onAction?: () => void;
}

type BotPose = 'walking' | 'greeting' | 'running' | 'idle' | 'thinking' | 'eureka';

interface ChatSlotProps {
  lang: Lang;
  theme?: ThemeMode;
  activeTab: ActiveTab;
  statusEvents: TessyStatusEvent[];
  latestEvent: TessyStatusEvent | null;
  onClearHistory?: () => void;
}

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
      {/* Glowing Lightbulb for Eureka / Success */}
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

      {/* Thinking Speech Bubble • • • for Loading / Nesting */}
      <div className={`mascot-prop-think ${isThinking ? 'show' : ''}`} aria-hidden="true">
        <span />
        <span />
        <span />
      </div>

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

          <ellipse className="rig-shadow" cx="42" cy="96" rx="22" ry="4.2" fill={isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(7, 29, 60, 0.16)'} />

          <g ref={legLRef} className="rig-leg-l">
            <path d="M28 72 L26 88 C26 92.5 36 92.5 37 88 L39 74 Z" fill={bodyFill} stroke={bodyStroke} strokeWidth="2" />
          </g>

          <g ref={legRRef} className="rig-leg-r">
            <path d="M45 74 L47 88 C48 92.5 58 92.5 58 88 L56 72 Z" fill={bodyFill} stroke={bodyStroke} strokeWidth="2" />
          </g>

          <g className="rig-arm-l">
            <rect x="6" y="50" width="22" height="13" rx="6.5" fill={bodyFill} stroke={bodyStroke} strokeWidth="2" />
          </g>

          <g className="rig-torso">
            <rect x="21" y="46" width="42" height="32" rx="16" fill={bodyFill} stroke={bodyStroke} strokeWidth="2" />
            <path
              d="M34 59 H50 V66 C50 69 46 71 42 71 C38 71 34 69 34 66 Z"
              fill={isDark ? 'rgba(59, 130, 246, 0.1)' : 'rgba(255,255,255,0.1)'}
              stroke={pocketStroke}
              strokeWidth="1.35"
              strokeDasharray="2.5 2"
            />
          </g>

          <g className="rig-head">
            <rect x="18" y="10" width="48" height="40" rx="19" fill={bodyFill} stroke={bodyStroke} strokeWidth="2" />
            <path
              d="M24 17 Q42 12 60 17"
              stroke={isDark ? 'rgba(15, 35, 66, 0.22)' : 'rgba(255,255,255,0.28)'}
              strokeWidth="1.3"
              strokeDasharray="3 3"
              strokeLinecap="round"
            />
            <g className="rig-face" transform="rotate(-4 42 30)">
              <path d="M27 23 Q42 20 57 23" stroke="#0d1e36" strokeWidth="2.8" strokeLinecap="round" />
              <path d="M42 22 L42 38" stroke="#0d1e36" strokeWidth="2.7" strokeLinecap="round" />
              <path d="M29 29 L35 35 M35 29 L29 35" stroke={eyeColor} strokeWidth="2.4" strokeLinecap="round" />
              <path d="M49 29 L55 35 M55 29 L49 35" stroke={eyeColor} strokeWidth="2.4" strokeLinecap="round" />
            </g>
          </g>

          <g className="rig-arm-r">
            <rect x="56" y="50" width="24" height="13.5" rx="6.75" fill={bodyFill} stroke={bodyStroke} strokeWidth="2" />
          </g>
        </svg>
      </div>
    </div>
  );
};

export const ChatSlot: React.FC<ChatSlotProps> = ({
  lang,
  theme = 'light',
  activeTab,
  statusEvents,
  latestEvent,
  onClearHistory,
}) => {
  const L = pick(lang);
  const [visible, setVisible] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [pose, setPose] = useState<BotPose>('walking');
  const [facingLeft, setFacingLeft] = useState(false);

  const lastSeenId = useRef<number>(0);
  const poseTimerRef = useRef<number | null>(null);
  const walkerRef = useRef<HTMLDivElement>(null);
  const legLRef = useRef<SVGGElement>(null);
  const legRRef = useRef<SVGGElement>(null);
  const visibleRef = useRef(false);
  const physicsRef = useRef({
    x: 110,
    vx: 42,
    dir: 1,
    phase: 0,
    strideAmp: 1,
    lastTs: 0,
  });

  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  // Automatically pop up Tessy & play Thinking (• • •) -> Eureka (💡) solution animation when a JSON order is processed
  useEffect(() => {
    if (!latestEvent || latestEvent.id === lastSeenId.current) return;
    lastSeenId.current = latestEvent.id;
    setShowHistory(false);
    setVisible(true);
    if (poseTimerRef.current) {
      window.clearTimeout(poseTimerRef.current);
      poseTimerRef.current = null;
    }
    if (latestEvent.kind === 'loading') {
      setPose('thinking');
    } else if (latestEvent.kind === 'success') {
      setPose('thinking');
      poseTimerRef.current = window.setTimeout(() => {
        setPose('eureka');
        poseTimerRef.current = null;
      }, 1250);
    } else {
      setPose('greeting');
    }
  }, [latestEvent]);

  useEffect(() => {
    return () => {
      if (poseTimerRef.current) window.clearTimeout(poseTimerRef.current);
    };
  }, []);

  // Return mascot to walking when status popup closes
  useEffect(() => {
    if (!visible) setPose('walking');
  }, [visible]);

  // Auto-dismiss info/success toasts after 5.5s (unless user is hovering or inspecting history)
  useEffect(() => {
    if (!visible || !latestEvent || hovered || showHistory) return;
    if (latestEvent.kind !== 'success' && latestEvent.kind !== 'info') return;
    const timer = window.setTimeout(() => {
      setVisible(false);
    }, 5500);
    return () => window.clearTimeout(timer);
  }, [visible, latestEvent, hovered, showHistory]);

  // Close pop-up on Escape key
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setVisible(false);
        setShowHistory(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible]);

  // Continuous 60fps physics loop driving the walking denim mascot along the bottom edge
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

      if (visibleRef.current) {
        const targetX = vw > 560 ? Math.max(24, vw - 480) : Math.max(16, vw - 165);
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

  const activeKind: TessyStatusKind = latestEvent?.kind ?? 'info';

  const statusGlyph = (kind: TessyStatusKind) => {
    if (kind === 'success') return '✓';
    if (kind === 'error') return '!';
    if (kind === 'warning') return '⚠';
    if (kind === 'loading') return '◌';
    return 'i';
  };

  const togglePopup = () => {
    if (visible) {
      setVisible(false);
      setShowHistory(false);
    } else {
      setVisible(true);
      if (latestEvent?.kind === 'loading') setPose('thinking');
      else if (latestEvent?.kind === 'success') setPose('eureka');
      else setPose('greeting');
    }
  };

  return (
    <>
      {/* Restored walking denim Tessy mascot */}
      <div
        ref={walkerRef}
        className="mascot-walker-gpu"
        style={{
          display: activeTab === 'demo' && !visible ? 'none' : undefined,
        }}
        onClick={togglePopup}
        role="button"
        tabIndex={0}
        aria-label={L('Mascot Tessy — bấm xem trạng thái thao tác', 'Tessy mascot — click to view operation status')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            togglePopup();
          }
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

      {/* Bottom-right Tessy status pop-up notifier + orb button */}
      <div className="tessy-notifier-root">
        {visible && (
          <div
            className={`tessy-status-popup kind-${showHistory ? 'info' : activeKind}`}
            role={activeKind === 'error' ? 'alert' : 'status'}
            aria-live={activeKind === 'error' ? 'assertive' : 'polite'}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
          >
            <div className="tessy-status-head">
              <div className="tessy-status-brand">
                <span className={`tessy-status-icon kind-${showHistory ? 'info' : activeKind}`} aria-hidden="true">
                  {showHistory ? 'i' : statusGlyph(activeKind)}
                </span>
                <strong>
                  {showHistory
                    ? L('Nhật ký thao tác', 'Activity log')
                    : latestEvent
                      ? say(lang, latestEvent.title)
                      : L('Tessy sẵn sàng', 'Tessy ready')}
                </strong>
                <span className="tessy-ai-tag">{'AI'}</span>
              </div>

              <div className="tessy-status-controls">
                {statusEvents.length > 0 && (
                  <button
                    type="button"
                    className="tessy-status-tab-btn"
                    onClick={() => setShowHistory((h) => !h)}
                  >
                    {showHistory ? L('Mới nhất', 'Latest') : L(`Lịch sử (${statusEvents.length})`, `History (${statusEvents.length})`)}
                  </button>
                )}
                <button
                  type="button"
                  className="tessy-status-close"
                  onClick={() => {
                    setVisible(false);
                    setShowHistory(false);
                  }}
                  aria-label={L('Đóng thông báo', 'Dismiss notification')}
                >
                  ×
                </button>
              </div>
            </div>

            {showHistory ? (
              <>
                <ul className="tessy-status-history">
                  {statusEvents.slice(0, 6).map((ev) => (
                    <li key={ev.id} className={`tessy-history-item kind-${ev.kind}`}>
                      <span className={`tessy-status-icon small kind-${ev.kind}`} aria-hidden="true">
                        {statusGlyph(ev.kind)}
                      </span>
                      <div className="tessy-history-copy">
                        <div className="tessy-history-row">
                          <strong>{say(lang, ev.title)}</strong>
                          <span className="tessy-history-time">{ev.timestamp}</span>
                        </div>
                        {ev.detail && <p>{say(lang, ev.detail)}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
                {onClearHistory && statusEvents.length > 0 && (
                  <div className="tessy-history-footer">
                    <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                      {L(`${statusEvents.length} thông báo gần đây`, `${statusEvents.length} recent events`)}
                    </span>
                    <button
                      type="button"
                      className="tessy-clear-btn"
                      onClick={() => {
                        onClearHistory();
                        setShowHistory(false);
                        lastSeenId.current = 0;
                      }}
                    >
                      {L('Xóa lịch sử', 'Clear history')}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="tessy-status-body">
                <p>
                  {latestEvent?.detail
                    ? say(lang, latestEvent.detail)
                    : L(
                        'Tessy sẽ tự động thông báo khi bạn thêm tệp rập, xếp rập xong, gặp lỗi hoặc xuất kết quả.',
                        'Tessy automatically notifies you when files load, nesting finishes, errors occur, or files export.'
                      )}
                </p>
                {latestEvent?.actionLabel && latestEvent.onAction && (
                  <button
                    type="button"
                    className="btn btn-sm btn-navy tessy-status-action"
                    onClick={() => {
                      latestEvent.onAction?.();
                      setVisible(false);
                    }}
                  >
                    {say(lang, latestEvent.actionLabel)}
                  </button>
                )}
                <p className="tessy-ai-note">
                  {L(
                    'Tessy là trợ lý AI và có thể mắc sai sót. Hãy kiểm tra lại sơ đồ trước khi cắt.',
                    'Tessy is an AI assistant and can make mistakes. Please verify layouts before cutting.'
                  )}
                </p>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          className={`chat-orb-fab tessy-status-orb kind-${activeKind} ${visible ? 'is-active' : ''}`}
          onClick={togglePopup}
          aria-expanded={visible}
          aria-label={L('Thông báo trạng thái Tessy', 'Tessy status notifications')}
          title={L('Xem thông báo trạng thái thao tác', 'View operation status notifications')}
        >
          <DenimBotOrbAvatar size={62} theme={theme} />
          {latestEvent && (
            <span
              className={`tessy-orb-dot kind-${activeKind} ${activeKind === 'loading' ? 'pulse' : ''}`}
              aria-hidden="true"
            />
          )}
        </button>
      </div>
    </>
  );
};
