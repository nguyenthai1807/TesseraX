import React, { useEffect, useRef, useState } from 'react';
import type { ActiveTab, Lang, ThemeMode } from '../types/cutting';
import type { BackendHealth } from '../services/apiClient';
import { DICT } from '../i18n/translations';
import { num, pick } from '../i18n/text';
import { FabricCutHero } from './FabricCutHero';
import { SiteFooter } from './SiteFooter';

interface LandingPageProps {
  lang: Lang;
  theme: ThemeMode;
  backend: BackendHealth;
  useRemoteApi: boolean;
  onToggleRemoteApi: () => void;
  bestEfficiencyPct: number | null;
  onStartStudio: (tab?: ActiveTab) => void;
  onAskTessy?: (question: string) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  lang,
  theme,
  backend,
  useRemoteApi,
  onToggleRemoteApi,
  onStartStudio,
  onAskTessy,
}) => {
  const t = DICT[lang];
  const L = pick(lang);
  const rootRef = useRef<HTMLDivElement>(null);
  const [orderVolume, setOrderVolume] = useState(10000);

  const manualFabricM = Math.round(orderVolume * 1.48);
  const tesseraxFabricM = Math.round(orderVolume * 1.32);
  const savedFabricM = manualFabricM - tesseraxFabricM;
  const savedCo2Kg = Math.round(savedFabricM * 2.4);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const blocks = Array.from(el.querySelectorAll('.reveal-block'));
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
          }
        });
      },
      { threshold: 0.12 }
    );
    blocks.forEach((b) => io.observe(b));
    return () => io.disconnect();
  }, []);

  return (
    <div ref={rootRef} className="landing-wrap">
      {/* ===== SECTION 1: HERO ===== */}
      <section className="hero-showcase">
        <svg className="hero-bg-svg" viewBox="0 0 1440 820" fill="none" aria-hidden="true">
          <g className="pattern-float-1">
            <path
              className="stroke-draw"
              d="M64 150 L250 120 L292 255 L235 395 L92 360 Z"
              stroke="#1d406b"
              strokeOpacity="0.18"
              strokeWidth="1.6"
              strokeDasharray="6 6"
            />
            <circle cx="64" cy="150" r="4.5" fill="#da241c" fillOpacity="0.6" />
          </g>
          <g className="pattern-float-2">
            <path
              className="stroke-draw"
              d="M1155 125 L1355 160 L1330 345 L1180 380 L1130 245 Z"
              stroke="#ad0303"
              strokeOpacity="0.18"
              strokeWidth="1.6"
              strokeDasharray="6 6"
            />
            <circle cx="1155" cy="125" r="4.5" fill="#da241c" fillOpacity="0.6" />
          </g>
        </svg>

        <div className="hero-content">
          <span className="hero-eyebrow">{t.heroEyebrow}</span>
          <FabricCutHero lang={lang} theme={theme} />
          <h1 className="hero-headline">
            <span className="thin">{t.heroThin}</span>
            {t.heroBold}
          </h1>
          <p className="hero-lead">{t.heroLead}</p>

          <div className="hero-cta-row">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={() => onStartStudio('plan')}
            >
              {t.ctaStart} →
            </button>
            <button
              type="button"
              className="btn btn-emerald btn-lg"
              onClick={() => onStartStudio('demo')}
            >
              ▶ {L('Xem thử cắt vải (1 phút)', 'Watch cutting demo (1 min)')}
            </button>
            <button
              type="button"
              className="btn btn-lg"
              onClick={() => onStartStudio('cad')}
            >
              {t.ctaCad}
            </button>
          </div>
        </div>
      </section>

      {/* ===== SECTION 2: ENTERPRISE PARTNERS ===== */}
      <section id="partners" className="landing-section" style={{ paddingTop: 24, paddingBottom: 32 }}>
        <div className="partner-band reveal-block">
          <div style={{ textAlign: 'center', marginBottom: 24 }}>
            <div className="section-kicker">{t.partnersKicker}</div>
            <h2 className="section-heading" style={{ fontSize: 'clamp(20px, 2.4vw, 28px)', marginBottom: 0 }}>
              {t.partnersTitle}
            </h2>
          </div>

          <div className="partner-logo-grid">
            <a
              className="partner-logo-card"
              href="https://ppj-group.com.vn/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={L('Website PPJ Group', 'PPJ Group website')}
            >
              <img src="/logos/partner-ppj.png" alt="PPJ Group — Boundless solutions" />
            </a>
            <a
              className="partner-logo-card"
              href="https://www.facebook.com/IUVNUHCMC/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={L('Facebook Trường Đại học Quốc tế - ĐHQG TP.HCM (IU)', 'International University (IU) on Facebook')}
            >
              <img src="/logos/partner-iu.png" alt={L('Trường Đại học Quốc tế - ĐHQG TP.HCM', 'Ho Chi Minh City International University')} />
            </a>
            <a
              className="partner-logo-card"
              href="https://www.facebook.com/UIT.Fanpage"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={L('Facebook Trường Đại học Công nghệ Thông tin - ĐHQG TP.HCM (UIT)', 'University of Information Technology (UIT) on Facebook')}
            >
              <img src="/logos/partner-1.png" alt={L('Trường Đại học Công nghệ Thông tin (UIT)', 'University of Information Technology (UIT)')} />
            </a>
          </div>
        </div>
      </section>

      {/* ===== SECTION 3: CONCISE VISUAL STORYTELLING ===== */}
      <section className="landing-section" style={{ paddingTop: 20 }}>
        <div className="story-grid">
          <article className="story-card reveal-block">
            <div className="story-img-wrap">
              <img
                src="/illustrations/cutting-room.jpg"
                alt={L('Xưởng cắt vải thông minh với bàn cắt tự động', 'Smart cutting room with an automated cutting table')}
              />
            </div>
            <div className="story-body">
              <span className="badge badge-navy">{L('Số hóa phòng cắt', 'Digital Cutting Room')}</span>
              <h3>{L('Tính gọn từng bàn trải trước khi hạ dao', 'Plan every spread before cutting')}</h3>
              <p>
                {L(
                  'Tự động chia số lớp và chiều dài bàn cắt phù hợp thực tế xưởng may, kiểm soát định mức vải minh bạch theo từng mã hàng.',
                  'Automatically balances layer counts and table lengths to fit your cutting floor with transparent fabric yield.'
                )}
              </p>
            </div>
          </article>

          <article className="story-card reveal-block" style={{ transitionDelay: '140ms' }}>
            <div className="story-img-wrap">
              <img
                src="/illustrations/cad-nesting.jpg"
                alt={L('Sơ đồ giác rập đa cỡ S, M, L, XL trên khổ vải denim', 'Multi-size marker layout on denim fabric')}
              />
            </div>
            <div className="story-body">
              <span className="badge badge-pass">{L('Chính xác 0,01 mm · Đúng canh sợi', '0.01 mm Precision · Grain-Safe')}</span>
              <h3>{L('Xếp khít đa cỡ S · M · L · XL, giảm tối đa vải thừa', 'Tight S · M · L · XL nesting with minimal scrap')}</h3>
              <p>
                {L(
                  'Lồng ghép thông minh các chi tiết lớn và nhỏ đúng chiều vải, không lật ngược mặt vải và cho phép khóa cố định mảnh khi cần.',
                  'Intelligently nests large and small garment pieces along the grain, with zero flipping and one-click locking.'
                )}
              </p>
            </div>
          </article>
        </div>
      </section>

      {/* ===== SECTION 4: CONCISE SCANNABLE KEY STRENGTHS (Image 4 simplified!) ===== */}
      <section id="strengths" className="landing-section">
        <div className="reveal-block">
          <div className="section-kicker">{t.strengthsKicker}</div>
          <h2 className="section-heading">{t.strengthsTitle}</h2>
          <p style={{ color: 'var(--ink-2)', maxWidth: 680, fontSize: 'var(--fs-body)' }}>{t.strengthsSub}</p>
        </div>

        <div className="bento-grid">
          <article className="bento-card reveal-block">
            <span className="bento-num">01</span>
            <h3 className="bento-title">{L('Phối nhiều cỡ & Đề xuất đa phương án', 'Multi-size mixing & smart plans')}</h3>
            <p className="bento-desc">
              {L(
                'Tự động chia đơn hàng S, M, L, XL thành nhiều phương án cắt — bảo đảm đủ 100% số lượng, tiết kiệm mét vải tối đa.',
                'Splits S, M, L, XL orders into multiple fabric-saving plans with 100% exact quantities.'
              )}
            </p>
            <div className="bento-metric">{L('Tiết kiệm vải · Hướng tới sản xuất xanh', 'Lower fabric cost · Green production')}</div>
          </article>

          <article className="bento-card reveal-block" style={{ transitionDelay: '100ms' }}>
            <span className="bento-num">02</span>
            <h3 className="bento-title">{L('Chuẩn xác 0,01 mm · Đúng chiều vải', '0.01 mm precision & grain control')}</h3>
            <p className="bento-desc">
              {L(
                'Hỗ trợ đầy đủ vải trơn, vải nhung ánh tuyết và vải in 1 chiều; tự động kiểm tra để không chồng lấn hay lật mặt vải.',
                'Handles plain, napped velvet, and one-way prints with zero overlap or accidental flipping.'
              )}
            </p>
            <div className="bento-metric">{L('0 chồng lấn · 0 lật ngược · Đủ mọi chi tiết', '0 overlaps · 0 flips · 100% complete')}</div>
          </article>

          <article className="bento-card reveal-block" style={{ transitionDelay: '200ms' }}>
            <span className="bento-num">03</span>
            <h3 className="bento-title">{L('Chỉnh tay trực tiếp & Khóa chi tiết', 'Manual editing & piece locking')}</h3>
            <p className="bento-desc">
              {L(
                'Kỹ thuật viên tự kéo chỉnh, giữ cố định mảnh quan trọng rồi bấm một chạm để phần mềm xếp gọn phần còn lại.',
                'Technicians drag and lock key pieces, then let TesseraX automatically re-nest the rest.'
              )}
            </p>
            <div className="bento-metric">{L('Kết hợp tự động hóa & kinh nghiệm xưởng', 'Automation + technician control')}</div>
          </article>

          <article className="bento-card reveal-block" style={{ transitionDelay: '260ms' }}>
            <span className="bento-num">04</span>
            <h3 className="bento-title">{L('Mượt trên mọi thiết bị & Bảo mật rập', 'Any device & private pattern data')}</h3>
            <p className="bento-desc">
              {L(
                'Vận hành nhẹ nhàng trên máy tính, máy tính bảng và điện thoại; dữ liệu rập của mỗi doanh nghiệp luôn được tách biệt an toàn.',
                'Runs smoothly on desktop, tablet, and phone while keeping every factory’s patterns strictly isolated.'
              )}
            </p>
            <div className="bento-metric">{L('Sẵn sàng mở rộng đa nhà máy', 'Built for multi-factory teams')}</div>
          </article>

          {/* Wide Illustrated Card */}
          <article className="bento-card bento-visual-wide reveal-block" style={{ transitionDelay: '320ms' }}>
            <div className="bento-visual-media">
              <img
                src="/illustrations/bento-ecosystem.jpg"
                alt={L('Đồng bộ quy trình từ phòng kỹ thuật rập đến bàn trải vải', 'Synced workflow from pattern room to cutting table')}
              />
            </div>
            <div className="bento-visual-caption">
              <div>
                <span className="badge badge-navy" style={{ marginBottom: 8 }}>{L('Phòng kỹ thuật · Bàn trải vải · Chuyền may', 'Pattern Room · Cutting Table · Sewing Line')}</span>
                <h3 className="bento-title" style={{ marginBottom: 6 }}>
                  {L('Đồng bộ nhanh từ phòng rập xuống bàn cắt', 'Seamless handover to the cutting floor')}
                </h3>
                <p className="bento-desc">
                  {L(
                    'Phòng kỹ thuật lập kế hoạch trên máy tính, quản đốc kiểm tra sơ đồ và in phiếu cắt ngay tại xưởng chỉ với một hồ sơ thống nhất.',
                    'Engineers plan on desktop while floor supervisors inspect layouts and print cutting sheets on any screen.'
                  )}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-navy btn-sm"
                style={{ alignSelf: 'flex-start', marginTop: 10 }}
                onClick={() => onStartStudio('cad')}
              >
                {L('Xem bản vẽ sơ đồ →', 'Open marker layout →')}
              </button>
            </div>
          </article>
        </div>
      </section>

      {/* ===== SECTION 4.5: INTERACTIVE FABRIC SAVINGS ESTIMATOR ===== */}
      <section className="landing-section" style={{ paddingTop: 0, paddingBottom: 24 }}>
        <div className="impact-glass-card reveal-block">
          <div className="impact-head">
            <div>
              <div className="section-kicker">{L('ƯỚC TÍNH MINH HỌA LƯỢNG VẢI TIẾT KIỆM', 'ILLUSTRATIVE FABRIC SAVINGS ESTIMATOR')}</div>
              <h2 className="section-heading" style={{ fontSize: 'clamp(22px, 2.8vw, 30px)', marginBottom: 6 }}>
                {L('Kéo thanh quy mô đơn hàng để ước tính lượng vải tiết kiệm.', 'Slide your order volume to estimate potential fabric savings.')}
              </h2>
            </div>
            <div className="impact-volume-pill">
              {num(lang, orderVolume)} {L('sản phẩm', 'garments')}
            </div>
          </div>

          <input
            type="range"
            min={1000}
            max={50000}
            step={1000}
            value={orderVolume}
            onChange={(e) => setOrderVolume(Number(e.target.value))}
            className="impact-slider"
            aria-label={L('Quy mô đơn hàng sản phẩm', 'Order size in garments')}
          />

          <div className="grid-3" style={{ marginTop: 18 }}>
            <div className="impact-stat">
              <span>{L('Giác thủ công (~74%)', 'Manual nesting (~74%)')}</span>
              <strong>{num(lang, manualFabricM)} {L('m vải', 'm fabric')}</strong>
              <div className="impact-bar"><div className="impact-bar-fill muted" style={{ width: '100%' }} /></div>
            </div>
            <div className="impact-stat">
              <span>{L('TesseraX đa cỡ (~84%+)', 'TesseraX multi-size (~84%+)')}</span>
              <strong style={{ color: 'var(--navy)' }}>{num(lang, tesseraxFabricM)} {L('m vải', 'm fabric')}</strong>
              <div className="impact-bar"><div className="impact-bar-fill navy" style={{ width: '88%' }} /></div>
            </div>
            <div className="impact-stat highlight">
              <span>{L('Tiết kiệm trực tiếp & ESG', 'Direct savings & ESG')}</span>
              <strong style={{ color: 'var(--pass)' }}>+{num(lang, savedFabricM)} {L('m vải', 'm fabric')}</strong>
              <small style={{ color: 'var(--ink-2)', fontSize: 'var(--fs-small)' }}>{L('Giảm ước tính', 'Est.')} ~{num(lang, savedCo2Kg)} {L('kg CO₂ vải thừa', 'kg CO₂ textile waste')}</small>
            </div>
          </div>
          <p className="impact-assumptions">
            {L(
              'Ước tính tham khảo dựa trên định mức trung bình (1,48 m/sp thủ công so với 1,32 m/sp khi tối ưu). Hãy mở mục Tính vải & Kế hoạch để xem số liệu đo thực tế cho đơn hàng của bạn.',
              'Illustrative estimate based on average consumption (1.48 m/pc manual vs. 1.32 m/pc optimised). Open Cutting Plan for exact figures on your order.'
            )}
          </p>
        </div>
      </section>

      {/* ===== SECTION 5: 3-STEP TEXTILE-FRIENDLY WORKFLOW (Image 3 fixed — zero JSON/IT jargon!) ===== */}
      <section id="workflow" className="landing-section" style={{ paddingTop: 12 }}>
        <div className="card reveal-block" style={{ padding: '30px 28px' }}>
          <div className="section-kicker">{t.workflowKicker}</div>
          <h2 className="section-heading" style={{ marginBottom: 20 }}>{t.workflowTitle}</h2>
          <div className="grid-3">
            <div className="metric-tile" style={{ padding: 18 }}>
              <div style={{ fontWeight: 800, color: 'var(--red)', fontSize: 'var(--fs-small)', marginBottom: 6 }}>{L('BƯỚC 1', 'STEP 1')}</div>
              <div style={{ fontFamily: 'var(--display)', fontWeight: 700, fontSize: 'var(--fs-lead)', color: 'var(--navy)', marginBottom: 6 }}>
                {L('Đưa đơn hàng & mẫu rập vào hệ thống', 'Load your order & garment patterns')}
              </div>
              <p style={{ fontSize: 'var(--fs-ui)', color: 'var(--ink-2)' }}>
                {L(
                  'Tự động nhận khổ vải và số lượng các cỡ S, M, L, XL — hoặc chọn nhanh đơn hàng mẫu có sẵn.',
                  'Automatically reads fabric width and S, M, L, XL quantities — or pick a sample order.'
                )}
              </p>
            </div>
            <div className="metric-tile" style={{ padding: 18 }}>
              <div style={{ fontWeight: 800, color: 'var(--red)', fontSize: 'var(--fs-small)', marginBottom: 6 }}>{L('BƯỚC 2', 'STEP 2')}</div>
              <div style={{ fontFamily: 'var(--display)', fontWeight: 700, fontSize: 'var(--fs-lead)', color: 'var(--navy)', marginBottom: 6 }}>
                {L('So sánh phương án tiết kiệm vải nhất', 'Compare fabric-saving plans')}
              </div>
              <p style={{ fontSize: 'var(--fs-ui)', color: 'var(--ink-2)' }}>
                {L(
                  'Xem rõ tổng mét vải, hiệu suất từng sơ đồ và định mức cho từng cỡ áo chỉ trong vài giây.',
                  'Review total fabric length, marker efficiency, and per-size consumption in seconds.'
                )}
              </p>
            </div>
            <div className="metric-tile" style={{ padding: 18 }}>
              <div style={{ fontWeight: 800, color: 'var(--red)', fontSize: 'var(--fs-small)', marginBottom: 6 }}>{L('BƯỚC 3', 'STEP 3')}</div>
              <div style={{ fontFamily: 'var(--display)', fontWeight: 700, fontSize: 'var(--fs-lead)', color: 'var(--navy)', marginBottom: 6 }}>
                {L('Chỉnh tay sơ đồ & in phiếu cắt xuống xưởng', 'Fine-tune & print cutting sheets')}
              </div>
              <p style={{ fontSize: 'var(--fs-ui)', color: 'var(--ink-2)' }}>
                {L(
                  'Tinh chỉnh trực tiếp trên bản vẽ sơ đồ, tải tệp cho máy cắt và in phiếu bàn trải cho tổ cắt.',
                  'Adjust pieces visually, download the cutting file, and print clear sheets for the cutting room.'
                )}
              </p>
            </div>
          </div>

          <div style={{ marginTop: 22, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <button type="button" className="btn btn-primary btn-lg" onClick={() => onStartStudio('plan')}>
              {t.ctaStart} →
            </button>
            <button type="button" className="btn btn-lg" onClick={() => onStartStudio('ratio')}>
              {t.navRatio}
            </button>
          </div>
        </div>
      </section>

      {/* ===== SECTION 6: APPLE-STYLE CLEAN 5-COLUMN FOOTER (Image 6!) ===== */}
      <SiteFooter
        lang={lang}
        backend={backend}
        useRemoteApi={useRemoteApi}
        onToggleRemoteApi={onToggleRemoteApi}
        onNavigate={(tab) => onStartStudio(tab)}
        onAskTessy={onAskTessy}
      />
    </div>
  );
};
