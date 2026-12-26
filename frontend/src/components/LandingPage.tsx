import React, { useEffect, useRef, useState } from 'react';
import type { ActiveTab, Lang, ThemeMode } from '../types/cutting';
import { DICT } from '../i18n/translations';
import { num, pick } from '../i18n/text';
import { FabricCutHero } from './FabricCutHero';

interface LandingPageProps {
  lang: Lang;
  theme: ThemeMode;
  bestEfficiencyPct: number | null;
  onStartStudio: (tab?: ActiveTab) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  lang,
  theme,
  bestEfficiencyPct,
  onStartStudio,
}) => {
  const t = DICT[lang];
  const L = pick(lang);
  const rootRef = useRef<HTMLDivElement>(null);
  const [orderVolume, setOrderVolume] = useState(10000);

  const manualFabricM = Math.round(orderVolume * 1.48);
  const tesseraxFabricM = Math.round(orderVolume * 1.32);
  const savedFabricM = manualFabricM - tesseraxFabricM;
  const savedCo2Kg = Math.round(savedFabricM * 2.4);

  // Gentle scroll-reveal observer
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
      {/* ===== SECTION 1: HERO — ANIMATED FABRIC CUTTING INTO "TesseraX" ===== */}
      <section className="hero-showcase">
        {/* Gentle slow floating garment pattern cut lines */}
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
          <g className="pattern-float-1">
            <path
              className="stroke-draw"
              d="M120 640 C340 580, 520 715, 740 655 C960 595, 1140 725, 1340 635"
              stroke="#071d3c"
              strokeOpacity="0.12"
              strokeWidth="1.5"
            />
          </g>
        </svg>

        <div className="hero-content">
          <span className="hero-eyebrow">{t.heroEyebrow}</span>

          {/* Real-Time Random Diagonal Polygon-Slicing & "BÙM!" Re-Assembly Hero */}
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
              ▶ {lang === 'vi' ? 'Xem demo cắt vải (1 phút)' : 'Watch the cutting demo (1 min)'}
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

      {/* ===== SECTION 2: ENTERPRISE PARTNERS & ORGANIZATIONS (IMAGES 3, 4, 5) ===== */}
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
              aria-label={L('Facebook Trường Đại học Quốc tế - ĐHQG TP.HCM (IU)', 'International University, VNU-HCM (IU) on Facebook')}
            >
              <img src="/logos/partner-iu.png" alt={L('Trường Đại học Quốc tế - ĐHQG TP.HCM', 'Ho Chi Minh City International University')} />
            </a>
            <a
              className="partner-logo-card"
              href="https://www.facebook.com/UIT.Fanpage"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={L('Facebook Trường Đại học Công nghệ Thông tin - ĐHQG TP.HCM (UIT)', 'University of Information Technology, VNU-HCM (UIT) on Facebook')}
            >
              <img src="/logos/partner-1.png" alt={L('Trường Đại học Công nghệ Thông tin (UIT)', 'University of Information Technology (UIT)')} />
            </a>
          </div>
        </div>
      </section>

      {/* ===== SECTION 3: ILLUSTRATED VISUAL STORYTELLING (2 EDITORIAL IMAGES) ===== */}
      <section className="landing-section" style={{ paddingTop: 20 }}>
        <div className="story-grid">
          <article className="story-card reveal-block">
            <div className="story-img-wrap">
              <img
                src="/illustrations/cutting-room.jpg"
                alt={L('Xưởng cắt vải thông minh với bàn cắt tự động và tia laser giác sơ đồ', 'Smart cutting room with an automatic cutting table and laser-projected marker')}
              />
            </div>
            <div className="story-body">
              <span className="badge badge-navy">{L('Số hóa phòng cắt công nghiệp', 'Digital industrial cutting room')}</span>
              <h3>{L('Tối ưu từng bàn trải ngay trước khi hạ dao cắt', 'Optimise every spread before the blade comes down')}</h3>
              <p>
                {L('Tự động phân bổ số lớp, số bàn trải và chiều dài bàn cắt phù hợp hạ tầng thực tế tại xưởng may. Giảm thao tác thủ công và kiểm soát định mức vải minh bạch theo từng mã hàng.', 'Automatically sets layers, spreads and table length to match your actual factory setup. Less manual work and transparent fabric consumption for every style.')}
              </p>
            </div>
          </article>

          <article className="story-card reveal-block" style={{ transitionDelay: '160ms' }}>
            <div className="story-img-wrap">
              <img
                src="/illustrations/cad-nesting.jpg"
                alt={L('Minh họa giác sơ đồ 2D đa cỡ sắc nét trên khổ vải denim', 'Illustration of a multi-size 2D marker on denim')}
              />
            </div>
            <div className="story-body">
              <span className="badge badge-pass">{L('Chính xác 0,01 mm · Không lật gương', '0.01 mm precision · No mirroring')}</span>
              <h3>{L('Lồng ghép chi tiết đa cỡ S · M · L · XL sắc nét', 'Precise nesting across S · M · L · XL')}</h3>
              <p>
                {L('Tận dụng khoảng trống tự nhiên giữa các chi tiết lớn và nhỏ ở góc 0° hoặc 180°, giữ đúng thứ tự đỉnh, đánh dấu đỉnh đầu tiên bằng chấm đỏ trực quan và cho phép kỹ sư khóa từng mảnh khi cần.', 'Uses the natural gaps between large and small pieces at 0° or 180°, keeps the vertex order, marks the first vertex with a red dot and lets engineers lock any piece.')}
              </p>
            </div>
          </article>
        </div>
      </section>

      {/* ===== SECTION 4: STRENGTHS FOR TEXTILE ENTERPRISES ===== */}
      <section id="strengths" className="landing-section">
        <div className="reveal-block">
          <div className="section-kicker">{t.strengthsKicker}</div>
          <h2 className="section-heading">{t.strengthsTitle}</h2>
          <p style={{ color: 'var(--ink-2)', maxWidth: 740, fontSize: 'var(--fs-body)' }}>{t.strengthsSub}</p>
        </div>

        <div className="bento-grid">
          <article className="bento-card reveal-block">
            <span className="bento-num">01</span>
            <h3 className="bento-title">{L('Phối nhiều cỡ & Đề xuất ≥ 03 phương án', 'Size mixing & at least 3 suggested plans')}</h3>
            <p className="bento-desc">
              {L(<>Tự động phân rã đơn hàng S, M, L, XL thành nhiều phương án cắt khả thi (hiệu suất cao nhất, ít sơ đồ nhất, cân bằng bàn cắt ngắn) — đảm bảo <strong>đúng 100% số lượng</strong>, không thừa không thiếu.</>, <>Automatically splits S, M, L, XL orders into several feasible cutting plans (highest efficiency, fewest markers, balanced short tables), with <strong>quantities 100% exact</strong>, nothing over or short.</>)}
            </p>
            <div className="bento-metric">{L('Tiết kiệm mét vải · Chuẩn sản xuất xanh ESG', 'Less fabric · ESG-ready green production')}</div>
          </article>

          <article className="bento-card reveal-block" style={{ transitionDelay: '120ms' }}>
            <span className="bento-num">02</span>
            <h3 className="bento-title">{L('Kiểm định hình học chính xác 0,01 mm', 'Geometric verification to 0.01 mm')}</h3>
            <p className="bento-desc">
              {L(<>Hỗ trợ đủ 3 chế độ chiều hướng (Tất cả 1 chiều, Mỗi bộ 1 chiều, Tự do xoay 180°), chống lật gương tuyệt đối, đo chiều dài chuẩn từ <code>x = 0</code> và đánh dấu <code>vertices[0]</code>.</>, <>Supports all 3 direction modes (All One-Way, One-Way per Set, Free 180°), never mirrors a piece, measures length from <code>x = 0</code> and marks <code>vertices[0]</code>.</>)}
            </p>
            <div className="bento-metric">{L('0 lỗi chồng lấn · 0 lỗi lật · Đủ mọi chi tiết', '0 overlaps · 0 mirrored pieces · Every piece present')}</div>
          </article>

          <article className="bento-card reveal-block" style={{ transitionDelay: '240ms' }}>
            <span className="bento-num">03</span>
            <h3 className="bento-title">{L('Chỉnh tay CAD, khóa chi tiết & giác lại', 'Manual CAD editing, locking & re-nesting')}</h3>
            <p className="bento-desc">
              {L(<>Kỹ sư rập luôn làm chủ sơ đồ: kéo di chuyển từng chi tiết trực tiếp trên bản vẽ, xoay 0°/180°, khóa những mảnh quan trọng rồi bấm <strong>Giác lại phần còn lại</strong> chỉ với một chạm.</>, <>Pattern engineers stay in control: drag any piece on the drawing, rotate it 0°/180°, lock the important ones, then click <strong>Re-nest Remaining</strong> once.</>)}
            </p>
            <div className="bento-metric">{L('Kết hợp thuật toán & kinh nghiệm thực chiến', 'Algorithms combined with hands-on experience')}</div>
          </article>

          <article className="bento-card reveal-block" style={{ transitionDelay: '300ms' }}>
            <span className="bento-num">04</span>
            <h3 className="bento-title">{L('Đa nền tảng Rust/Tauri & Bảo mật doanh nghiệp', 'Cross-platform Rust/Tauri & enterprise security')}</h3>
            <p className="bento-desc">
              {L('Hoạt động mượt trên web (máy tính & điện thoại), sẵn sàng đóng gói thành ứng dụng bằng Tauri v2 (Rust) tối ưu CPU/RAM. Dữ liệu rập cô lập tuyệt đối cùng trợ lý AI Tessy an toàn.', 'Runs smoothly on the web (desktop & mobile) and can be packaged as a desktop or mobile app with Tauri v2 (Rust) for low CPU and RAM use. Pattern data stays isolated, with Tessy as a safe AI assistant.')}
            </p>
            <div className="bento-metric">{L('Sẵn sàng mở rộng đa nhà máy · Minh bạch AI', 'Ready for multiple factories · Transparent AI')}</div>
          </article>

          {/* Wide 2-column Illustrated Feature Card filling the space beside Card 04 */}
          <article className="bento-card bento-visual-wide reveal-block" style={{ transitionDelay: '380ms' }}>
            <div className="bento-visual-media">
              <img
                src="/illustrations/bento-ecosystem.jpg"
                alt={L('Hệ sinh thái giác sơ đồ đa nền tảng cho doanh nghiệp dệt may', 'Cross-platform nesting ecosystem for garment companies')}
              />
            </div>
            <div className="bento-visual-caption">
              <div>
                <span className="badge badge-navy" style={{ marginBottom: 8 }}>{L('Web · Máy tính · Điện thoại · Phòng cắt', 'Web · Desktop · Mobile · Cutting room')}</span>
                <h3 className="bento-title" style={{ marginBottom: 6 }}>
                  {L('Đồng bộ mượt từ phòng kỹ thuật rập đến bàn trải vải', 'In sync from the pattern room to the spreading table')}
                </h3>
                <p className="bento-desc">
                  {L('Kỹ sư rập thiết lập trên máy tính, quản đốc xưởng kiểm tra sơ đồ trên máy tính bảng hoặc điện thoại với cùng một file JSON chuẩn — tiết kiệm thời gian chuyển giao giữa các chuyền may.', 'Pattern engineers set up on a computer, and floor managers check the marker on a tablet or phone with the same standard JSON file, which saves handover time between sewing lines.')}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-navy btn-sm"
                style={{ alignSelf: 'flex-start', marginTop: 10 }}
                onClick={() => onStartStudio('cad')}
              >
                {L('Xem trực tiếp trên CAD →', 'View in CAD →')}
              </button>
            </div>
          </article>
        </div>
      </section>

      {/* ===== SECTION 4.5: INTERACTIVE IMPACT SIMULATOR (MOVAGO / INNATE STYLE) ===== */}
      <section className="landing-section" style={{ paddingTop: 0, paddingBottom: 24 }}>
        <div className="impact-glass-card reveal-block">
          <div className="impact-head">
            <div>
              <div className="section-kicker">{L('MÔ PHỎNG MINH HỌA · KHÔNG PHẢI KẾT QUẢ ĐO THỰC TẾ', 'ILLUSTRATIVE SIMULATION · NOT MEASURED RESULTS')}</div>
              <h2 className="section-heading" style={{ fontSize: 'clamp(22px, 2.8vw, 32px)', marginBottom: 6 }}>
                {L('Kéo thanh quy mô đơn hàng để thấy lượng vải tiết kiệm.', 'Drag the order size slider to see the fabric saved.')}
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
              <strong>{num(lang, manualFabricM)} {L('m vải', 'm of fabric')}</strong>
              <div className="impact-bar"><div className="impact-bar-fill muted" style={{ width: '100%' }} /></div>
            </div>
            <div className="impact-stat">
              <span>{L('TesseraX đa cỡ (~84%+)', 'TesseraX multi-size (~84%+)')}</span>
              <strong style={{ color: 'var(--navy)' }}>{num(lang, tesseraxFabricM)} {L('m vải', 'm of fabric')}</strong>
              <div className="impact-bar"><div className="impact-bar-fill navy" style={{ width: '88%' }} /></div>
            </div>
            <div className="impact-stat highlight">
              <span>{L('Tiết kiệm trực tiếp & ESG', 'Direct savings & ESG')}</span>
              <strong style={{ color: 'var(--pass)' }}>+{num(lang, savedFabricM)} {L('m vải', 'm of fabric')}</strong>
              <small style={{ color: 'var(--ink-2)', fontSize: 'var(--fs-small)' }}>{L('Giảm ước tính', 'Estimated')} ~{num(lang, savedCo2Kg)} {L('kg CO₂ phế liệu dệt', 'kg less CO₂ from textile waste')}</small>
            </div>
          </div>
          <p className="impact-assumptions">
            {L('Giả định minh họa: giác thủ công 1,48 m/sp; TesseraX 1,32 m/sp; quy đổi 2,4 kg CO₂ cho mỗi mét vải tiết kiệm. Các hệ số cố định này không lấy từ bộ dữ liệu đang chọn. Để xem kết quả tính toán thực tế, hãy chạy giải và xem bảng 8 chỉ tiêu.', 'Illustrative assumptions: manual nesting 1.48 m/pc; TesseraX 1.32 m/pc; 2.4 kg CO₂ per metre of fabric saved. These fixed factors do not come from the selected dataset. For actual results, generate a plan and see the 8 metrics.')}
          </p>
        </div>
      </section>

      {/* ===== SECTION 5: 3-STEP WORKFLOW ===== */}
      <section id="workflow" className="landing-section" style={{ paddingTop: 12 }}>
        <div className="card reveal-block" style={{ padding: '32px 28px' }}>
          <div className="section-kicker">{t.workflowKicker}</div>
          <h2 className="section-heading" style={{ marginBottom: 22 }}>{t.workflowTitle}</h2>
          <div className="grid-3">
            <div className="metric-tile" style={{ padding: 18 }}>
              <div style={{ fontWeight: 800, color: 'var(--red)', fontSize: 'var(--fs-small)', marginBottom: 6 }}>{L('BƯỚC 1', 'STEP 1')}</div>
              <div style={{ fontFamily: 'var(--display)', fontWeight: 700, fontSize: 'var(--fs-lead)', color: 'var(--navy)', marginBottom: 6 }}>
                {L('Tải file JSON đơn hàng & rập', 'Upload the order & pattern JSON file')}
              </div>
              <p style={{ fontSize: 'var(--fs-ui)', color: 'var(--ink-2)' }}>
                {L('Khổ vải W cố định tự động nhận diện. Nhập giới hạn bàn cắt/số lớp nếu cần hoặc để trống để phần mềm tự đề xuất tối ưu.', 'The fixed fabric width W is detected automatically. Enter table and layer limits if needed, or leave them blank for suggested values.')}
              </p>
            </div>
            <div className="metric-tile" style={{ padding: 18 }}>
              <div style={{ fontWeight: 800, color: 'var(--red)', fontSize: 'var(--fs-small)', marginBottom: 6 }}>{L('BƯỚC 2', 'STEP 2')}</div>
              <div style={{ fontFamily: 'var(--display)', fontWeight: 700, fontSize: 'var(--fs-lead)', color: 'var(--navy)', marginBottom: 6 }}>
                {L('So sánh ≥ 03 phương án & 8 chỉ tiêu', 'Compare at least 3 plans & 8 metrics')}
              </div>
              <p style={{ fontSize: 'var(--fs-ui)', color: 'var(--ink-2)' }}>
                {L('Đối chiếu hiệu suất %, tổng mét vải, định mức từng cỡ, vải thừa và kiểm định hợp lệ tức thời trước khi cắt.', 'Compare efficiency %, total fabric, consumption per size, waste and instant validation before cutting.')}
              </p>
            </div>
            <div className="metric-tile" style={{ padding: 18 }}>
              <div style={{ fontWeight: 800, color: 'var(--red)', fontSize: 'var(--fs-small)', marginBottom: 6 }}>{L('BƯỚC 3', 'STEP 3')}</div>
              <div style={{ fontFamily: 'var(--display)', fontWeight: 700, fontSize: 'var(--fs-lead)', color: 'var(--navy)', marginBottom: 6 }}>
                {L('Chỉnh tay CAD & Xuất JSON chuẩn', 'Edit in CAD & export standard JSON')}
              </div>
              <p style={{ fontSize: 'var(--fs-ui)', color: 'var(--ink-2)' }}>
                {L(<>Tinh chỉnh trực tiếp trên bản vẽ SVG, xuất file JSON <code>{'{ markers, placements }'}</code>, SVG và in báo cáo cho xưởng cắt.</>, <>Fine-tune directly on the SVG drawing, export JSON <code>{'{ markers, placements }'}</code> and SVG, and print the report for the cutting room.</>)}
              </p>
            </div>
          </div>

          <div style={{ marginTop: 24, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <button type="button" className="btn btn-primary btn-lg" onClick={() => onStartStudio('plan')}>
              {t.ctaStart} →
            </button>
            <button type="button" className="btn btn-lg" onClick={() => onStartStudio('ratio')}>
              {t.navRatio}
            </button>
          </div>
        </div>
      </section>

      {/* ===== SECTION 6: APPLE-STYLE PRIVACY POLICY, TERMS & RESPONSIBLE AI FOOTER ===== */}
      <footer id="privacy" className="apple-footer">
        <div className="apple-footer-inner">
          <div className="footer-cols">
            <div className="footer-col">
              <h4>{L('Chính sách quyền riêng tư', 'Privacy policy')}</h4>
              <p>
                {L('Mọi file rập JSON, thông số đơn hàng và sơ đồ cắt tải lên TesseraX đều được xử lý cô lập trong phiên làm việc của từng doanh nghiệp. Hệ thống không bán, không chia sẻ chéo dữ liệu rập và tự động giải phóng dữ liệu phiên tạm sau khi kết thúc.', 'All JSON pattern files, order details and markers uploaded to TesseraX are processed in isolation within each company session. The system does not sell or cross-share pattern data, and temporary session data is released automatically when the session ends.')}
              </p>
            </div>

            <div className="footer-col">
              <h4>{L('AI có trách nhiệm & An toàn', 'Responsible AI & safety')}</h4>
              <ul>
                <li>{L(<>• <strong>Minh bạch kết quả:</strong> mọi sơ đồ được tính toán trực tiếp từ dữ liệu đầu vào.</>, <>• <strong>Transparent results:</strong> every marker is computed directly from the input data.</>)}</li>
                <li>{L(<>• <strong>Trợ lý AI Tessy có ranh giới:</strong> chỉ giải đáp hướng dẫn sản phẩm, không truy cập dữ liệu rập mật của khách hàng khác.</>, <>• <strong>Tessy has clear limits:</strong> it only answers product questions and cannot access confidential patterns of other customers.</>)}</li>
                <li>{L(<>• <strong>Kiểm định độc lập:</strong> mọi file xuất đều qua bộ kiểm tra hình học dung sai 0,01 mm.</>, <>• <strong>Independent verification:</strong> every exported file passes a geometry check with a 0.01 mm tolerance.</>)}</li>
              </ul>
            </div>

            <div className="footer-col">
              <h4>{L('Điều khoản & Giấy phép bên thứ ba', 'Terms & third-party licenses')}</h4>
              <ul>
                <li>{L(<>• Mã nguồn TesseraX phát hành theo <strong>giấy phép MIT</strong>.</>, <>• TesseraX source code is released under the <strong>MIT License</strong>.</>)}</li>
                <li>{L(<>• Phông chữ: Raleway (SIL Open Font License) & Roboto (Apache 2.0).</>, <>• Fonts: Raleway (SIL Open Font License) & Roboto (Apache 2.0).</>)}</li>
                <li>{L(<>• Xây dựng bằng React 19, Vite, Tauri v2, các mẫu Open UI & Fragma UI.</>, <>• Built with React 19, Vite, Tauri v2, Open UI & Fragma UI patterns.</>)}</li>
                <li>{L(<>• Chi tiết đầy đủ ghi nhận tại <code>THIRD_PARTY_NOTICES.md</code>.</>, <>• Full details are in <code>THIRD_PARTY_NOTICES.md</code>.</>)}</li>
              </ul>
            </div>

            <div className="footer-col">
              <h4>{L('Thông tin sản phẩm & Liên kết', 'Product information & links')}</h4>
              <ul>
                <li>{L(<>• <strong>Sản phẩm:</strong> TesseraX Cutting Plan</>, <>• <strong>Product:</strong> TesseraX Cutting Plan</>)}</li>
                <li>{L(<>• <strong>Lĩnh vực:</strong> Dệt may chế tạo · Chuỗi cung ứng xuất khẩu</>, <>• <strong>Industry:</strong> Garment manufacturing · Export supply chain</>)}</li>
                <li>{L(<>• <strong>Đa nền tảng:</strong> Web · Máy tính · Điện thoại (Rust / Tauri v2)</>, <>• <strong>Platforms:</strong> Web · Desktop · Mobile (Rust / Tauri v2)</>)}</li>
              </ul>
              <div className="footer-social-links">
                <a
                  href="https://github.com/nguyenthai1807/TesseraX"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="social-pill"
                  aria-label={L('GitHub TesseraX', 'TesseraX on GitHub')}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M12 0.3C5.37 0.3 0 5.67 0 12.3c0 5.3 3.44 9.8 8.21 11.39.6.11.82-.26.82-.58v-2.04c-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.33-1.76-1.33-1.76-1.09-.74.08-.73.08-.73 1.2.08 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.49 1 .11-.78.42-1.3.76-1.6-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.12-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6.01 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.66.24 2.88.12 3.18.77.84 1.24 1.91 1.24 3.22 0 4.61-2.81 5.62-5.49 5.92.43.37.82 1.1.82 2.22v3.29c0 .32.22.7.83.58C20.57 22.1 24 17.6 24 12.3 24 5.67 18.63 0.3 12 0.3z" />
                  </svg>
                  <span>GitHub</span>
                </a>
                <a
                  href="https://www.facebook.com/photo/?fbid=1653381776833680&set=a.557123889792813"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="social-pill"
                  aria-label={L('Facebook TesseraX', 'TesseraX on Facebook')}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.41c0-3.025 1.792-4.697 4.533-4.697 1.312 0 2.686.236 2.686.236v2.97h-1.514c-1.491 0-1.956.93-1.956 1.886v2.268h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073z" />
                  </svg>
                  <span>Facebook</span>
                </a>
              </div>
            </div>
          </div>

          <div className="footer-bottom">
            <span>{L('© 2026 TesseraX Technologies. Bảo lưu mọi quyền.', '© 2026 TesseraX Technologies. All rights reserved.')}</span>
            <span>{L('Quyền riêng tư · Điều khoản sử dụng · Minh bạch AI · Tuân thủ giấy phép', 'Privacy · Terms of use · AI transparency · License compliance')}</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
