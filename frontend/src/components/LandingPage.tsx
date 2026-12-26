import React, { useEffect, useRef, useState } from 'react';
import type { ActiveTab, Lang } from '../types/cutting';
import { DICT } from '../i18n/translations';

interface LandingPageProps {
  lang: Lang;
  bestEfficiencyPct: number | null;
  onStartStudio: (tab?: ActiveTab) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  lang,
  bestEfficiencyPct,
  onStartStudio,
}) => {
  const t = DICT[lang];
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

          {/* Seamless Frameless 3D Fabric-Sculpted "TesseraX" Hero with Infinite Cut-Around & Restore Loop */}
          <div className="fabric-hero-seamless">
            <img
              src="/tesserax_fabric_hero.jpg"
              alt="TesseraX — chữ được tạo hình từ những tấm vải dệt may"
              className="fabric-hero-img-seamless"
            />

            {/* Infinite Cut-Out Overlay: 4 denim offcut panels frame TesseraX -> cutter traces perimeter -> offcuts peel away -> restore smoothly */}
            <div className="cutout-stage" aria-hidden="true">
              <div className="offcut-panel offcut-top" />
              <div className="offcut-panel offcut-bottom" />
              <div className="offcut-panel offcut-left" />
              <div className="offcut-panel offcut-right" />

              <svg className="cutout-path-svg" viewBox="0 0 1000 560" fill="none" preserveAspectRatio="none">
                {/* Dashed perimeter cut path framing TesseraX */}
                <rect
                  x="110"
                  y="148"
                  width="780"
                  height="264"
                  rx="28"
                  className="cutout-trace-guide"
                />
                <rect
                  x="110"
                  y="148"
                  width="780"
                  height="264"
                  rx="28"
                  className="cutout-trace-laser"
                />
                {/* Moving glowing precision cutter head following the perimeter */}
                <g className="cutter-head-dot">
                  <circle r="7" fill="#da241c" />
                  <circle r="15" fill="rgba(218, 36, 28, 0.24)" />
                  <circle r="3" fill="#ffffff" />
                </g>
              </svg>
            </div>
          </div>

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
              className="btn btn-lg"
              onClick={() => onStartStudio('cad')}
            >
              {t.ctaCad}
            </button>
            <a href="#strengths" className="btn btn-lg" style={{ textDecoration: 'none' }}>
              {t.ctaExplore} ↓
            </a>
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
              aria-label="Website PPJ Group"
            >
              <img src="/logos/partner-ppj.png" alt="PPJ Group — Boundless solutions" />
            </a>
            <a
              className="partner-logo-card"
              href="https://www.facebook.com/IUVNUHCMC/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Facebook Trường Đại học Quốc tế - ĐHQG TP.HCM (IU)"
            >
              <img src="/logos/partner-iu.png" alt="Ho Chi Minh City International University" />
            </a>
            <a
              className="partner-logo-card"
              href="https://www.facebook.com/UIT.Fanpage"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Facebook Trường Đại học Công nghệ Thông tin - ĐHQG TP.HCM (UIT)"
            >
              <img src="/logos/partner-1.png" alt="University of Information Technology (UIT)" />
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
                alt="Xưởng cắt vải thông minh với bàn cắt tự động và tia laser giác sơ đồ"
              />
            </div>
            <div className="story-body">
              <span className="badge badge-navy">Số hóa phòng cắt công nghiệp</span>
              <h3>Tối ưu từng bàn trải ngay trước khi hạ dao cắt</h3>
              <p>
                Tự động phân bổ số lớp, số bàn trải và chiều dài bàn cắt phù hợp hạ tầng thực tế tại xưởng may. Giảm thao tác thủ công và kiểm soát định mức vải minh bạch theo từng mã hàng.
              </p>
            </div>
          </article>

          <article className="story-card reveal-block" style={{ transitionDelay: '160ms' }}>
            <div className="story-img-wrap">
              <img
                src="/illustrations/cad-nesting.jpg"
                alt="Minh họa giác sơ đồ 2D đa cỡ sắc nét trên khổ vải denim"
              />
            </div>
            <div className="story-body">
              <span className="badge badge-pass">Chính xác 0,01 mm · Không lật gương</span>
              <h3>Lồng ghép chi tiết đa cỡ S · M · L · XL sắc nét</h3>
              <p>
                Tận dụng khoảng trống tự nhiên giữa các chi tiết lớn và nhỏ ở góc 0° hoặc 180°, giữ đúng thứ tự đỉnh, đánh dấu đỉnh đầu tiên bằng chấm đỏ trực quan và cho phép kỹ sư khóa từng mảnh khi cần.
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
            <h3 className="bento-title">Phối cỡ đa size & Đề xuất ≥ 03 phương án</h3>
            <p className="bento-desc">
              Tự động phân rã đơn hàng S, M, L, XL thành nhiều phương án cắt khả thi (hiệu suất cao nhất, ít sơ đồ nhất, cân bằng bàn cắt ngắn) — đảm bảo <strong>đúng 100% số lượng</strong>, không thừa không thiếu.
            </p>
            <div className="bento-metric">Tiết kiệm mét vải · Chuẩn sản xuất xanh ESG</div>
          </article>

          <article className="bento-card reveal-block" style={{ transitionDelay: '120ms' }}>
            <span className="bento-num">02</span>
            <h3 className="bento-title">Kiểm định hình học chính xác 0,01 mm</h3>
            <p className="bento-desc">
              Hỗ trợ đủ 3 chế độ chiều hướng (Tất cả 1 chiều, Mỗi bộ 1 chiều, Tự do xoay 180°), chống lật gương tuyệt đối, đo chiều dài chuẩn từ <code>x = 0</code> và đánh dấu <code>vertices[0]</code>.
            </p>
            <div className="bento-metric">0 lỗi chồng lấn · 0 lỗi lật · Đủ mọi chi tiết</div>
          </article>

          <article className="bento-card reveal-block" style={{ transitionDelay: '240ms' }}>
            <span className="bento-num">03</span>
            <h3 className="bento-title">Chỉnh tay CAD, khóa chi tiết & giác lại</h3>
            <p className="bento-desc">
              Kỹ sư rập luôn làm chủ sơ đồ: kéo di chuyển từng chi tiết trực tiếp trên bản vẽ, xoay 0°/180°, khóa (Lock) những mảnh quan trọng rồi bấm <strong>Giác lại phần còn lại</strong> chỉ với một chạm.
            </p>
            <div className="bento-metric">Kết hợp thuật toán & kinh nghiệm thực chiến</div>
          </article>

          <article className="bento-card reveal-block" style={{ transitionDelay: '300ms' }}>
            <span className="bento-num">04</span>
            <h3 className="bento-title">Đa nền tảng Rust/Tauri & Bảo mật doanh nghiệp</h3>
            <p className="bento-desc">
              Hoạt động mượt trên Web (Desktop & Mobile), sẵn sàng đóng gói ứng dụng Desktop/Mobile bằng Tauri v2 (Rust) tối ưu CPU/RAM. Dữ liệu rập cô lập tuyệt đối cùng trợ lý AI Tessy an toàn.
            </p>
            <div className="bento-metric">Sẵn sàng mở rộng đa nhà máy · Minh bạch AI</div>
          </article>

          {/* Wide 2-column Illustrated Feature Card filling the space beside Card 04 */}
          <article className="bento-card bento-visual-wide reveal-block" style={{ transitionDelay: '380ms' }}>
            <div className="bento-visual-media">
              <img
                src="/illustrations/bento-ecosystem.jpg"
                alt="Hệ sinh thái giác sơ đồ đa nền tảng cho doanh nghiệp dệt may"
              />
            </div>
            <div className="bento-visual-caption">
              <div>
                <span className="badge badge-navy" style={{ marginBottom: 8 }}>Web · Desktop · Mobile · Phòng cắt</span>
                <h3 className="bento-title" style={{ marginBottom: 6 }}>
                  Đồng bộ mượt từ phòng kỹ thuật rập đến bàn trải vải
                </h3>
                <p className="bento-desc">
                  Kỹ sư rập thiết lập trên máy tính, quản đốc xưởng kiểm tra sơ đồ trên máy tính bảng hoặc điện thoại với cùng một file JSON chuẩn — tiết kiệm thời gian chuyển giao giữa các chuyền may.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-navy btn-sm"
                style={{ alignSelf: 'flex-start', marginTop: 10 }}
                onClick={() => onStartStudio('cad')}
              >
                Xem trực tiếp trên CAD →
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
              <div className="section-kicker">MÔ PHỎNG HIỆU QUẢ THỰC TẾ</div>
              <h2 className="section-heading" style={{ fontSize: 'clamp(22px, 2.8vw, 32px)', marginBottom: 6 }}>
                Kéo thanh quy mô đơn hàng để thấy lượng vải tiết kiệm.
              </h2>
            </div>
            <div className="impact-volume-pill">
              {orderVolume.toLocaleString('vi-VN')} sản phẩm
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
            aria-label="Quy mô đơn hàng sản phẩm"
          />

          <div className="grid-3" style={{ marginTop: 18 }}>
            <div className="impact-stat">
              <span>Giác thủ công (~74%)</span>
              <strong>{manualFabricM.toLocaleString('vi-VN')} m vải</strong>
              <div className="impact-bar"><div className="impact-bar-fill muted" style={{ width: '100%' }} /></div>
            </div>
            <div className="impact-stat">
              <span>TesseraX đa cỡ (~84%+)</span>
              <strong style={{ color: 'var(--navy)' }}>{tesseraxFabricM.toLocaleString('vi-VN')} m vải</strong>
              <div className="impact-bar"><div className="impact-bar-fill navy" style={{ width: '88%' }} /></div>
            </div>
            <div className="impact-stat highlight">
              <span>Tiết kiệm trực tiếp & ESG</span>
              <strong style={{ color: 'var(--pass)' }}>+{savedFabricM.toLocaleString('vi-VN')} m vải</strong>
              <small style={{ color: 'var(--ink-2)', fontSize: 'var(--fs-small)' }}>Giảm ước tính ~{savedCo2Kg.toLocaleString('vi-VN')} kg CO₂ phế liệu dệt</small>
            </div>
          </div>
        </div>
      </section>

      {/* ===== SECTION 5: 3-STEP WORKFLOW ===== */}
      <section id="workflow" className="landing-section" style={{ paddingTop: 12 }}>
        <div className="card reveal-block" style={{ padding: '32px 28px' }}>
          <div className="section-kicker">{t.workflowKicker}</div>
          <h2 className="section-heading" style={{ marginBottom: 22 }}>{t.workflowTitle}</h2>
          <div className="grid-3">
            <div className="metric-tile" style={{ padding: 18 }}>
              <div style={{ fontWeight: 800, color: 'var(--red)', fontSize: 'var(--fs-small)', marginBottom: 6 }}>BƯỚC 1</div>
              <div style={{ fontFamily: 'var(--display)', fontWeight: 700, fontSize: 'var(--fs-lead)', color: 'var(--navy)', marginBottom: 6 }}>
                Tải file JSON đơn hàng & rập
              </div>
              <p style={{ fontSize: 'var(--fs-ui)', color: 'var(--ink-2)' }}>
                Khổ vải W cố định tự động nhận diện. Nhập giới hạn bàn cắt/số lớp nếu cần hoặc để trống để phần mềm tự đề xuất tối ưu.
              </p>
            </div>
            <div className="metric-tile" style={{ padding: 18 }}>
              <div style={{ fontWeight: 800, color: 'var(--red)', fontSize: 'var(--fs-small)', marginBottom: 6 }}>BƯỚC 2</div>
              <div style={{ fontFamily: 'var(--display)', fontWeight: 700, fontSize: 'var(--fs-lead)', color: 'var(--navy)', marginBottom: 6 }}>
                So sánh ≥ 03 phương án & 8 chỉ tiêu
              </div>
              <p style={{ fontSize: 'var(--fs-ui)', color: 'var(--ink-2)' }}>
                Đối chiếu hiệu suất %, tổng mét vải, định mức từng cỡ, vải thừa và kiểm định hợp lệ tức thời trước khi cắt.
              </p>
            </div>
            <div className="metric-tile" style={{ padding: 18 }}>
              <div style={{ fontWeight: 800, color: 'var(--red)', fontSize: 'var(--fs-small)', marginBottom: 6 }}>BƯỚC 3</div>
              <div style={{ fontFamily: 'var(--display)', fontWeight: 700, fontSize: 'var(--fs-lead)', color: 'var(--navy)', marginBottom: 6 }}>
                Chỉnh tay CAD & Xuất JSON chuẩn
              </div>
              <p style={{ fontSize: 'var(--fs-ui)', color: 'var(--ink-2)' }}>
                Tinh chỉnh trực tiếp trên bản vẽ SVG, xuất file JSON <code>{'{ markers, placements }'}</code>, SVG và in báo cáo cho xưởng cắt.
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
              <h4>Chính sách quyền riêng tư (Privacy Policy)</h4>
              <p>
                Mọi file rập JSON, thông số đơn hàng và sơ đồ cắt tải lên TesseraX đều được xử lý cô lập trong phiên làm việc của từng doanh nghiệp. Hệ thống không bán, không chia sẻ chéo dữ liệu rập và tự động giải phóng dữ liệu phiên tạm sau khi kết thúc.
              </p>
            </div>

            <div className="footer-col">
              <h4>AI có trách nhiệm & An toàn (Responsible AI)</h4>
              <ul>
                <li>• <strong>Minh bạch kết quả:</strong> mọi sơ đồ được tính toán trực tiếp từ dữ liệu đầu vào.</li>
                <li>• <strong>Trợ lý AI Tessy có ranh giới:</strong> chỉ giải đáp hướng dẫn sản phẩm, không truy cập dữ liệu rập mật của khách hàng khác.</li>
                <li>• <strong>Kiểm định độc lập:</strong> mọi file xuất đều qua bộ kiểm tra hình học dung sai 0,01 mm.</li>
              </ul>
            </div>

            <div className="footer-col">
              <h4>Điều khoản & Giấy phép bên thứ ba</h4>
              <ul>
                <li>• Mã nguồn TesseraX phát hành theo giấy phép <strong>MIT License</strong>.</li>
                <li>• Phông chữ: Raleway (SIL Open Font License) & Roboto (Apache 2.0).</li>
                <li>• Hệ sinh thái React 19, Vite, Tauri v2, Open UI & Fragma UI patterns.</li>
                <li>• Chi tiết đầy đủ ghi nhận tại <code>THIRD_PARTY_NOTICES.md</code>.</li>
              </ul>
            </div>

            <div className="footer-col">
              <h4>Thông tin sản phẩm & Liên kết</h4>
              <ul>
                <li>• <strong>Sản phẩm:</strong> TesseraX Cutting Plan</li>
                <li>• <strong>Lĩnh vực:</strong> Dệt may chế tạo · Chuỗi cung ứng xuất khẩu</li>
                <li>• <strong>Đa nền tảng:</strong> Web · Desktop · Mobile (Rust / Tauri v2)</li>
              </ul>
              <div className="footer-social-links">
                <a
                  href="https://github.com/nguyenthai1807/TesseraX"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="social-pill"
                  aria-label="GitHub TesseraX"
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
                  aria-label="Facebook TesseraX"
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
            <span>© 2026 TesseraX Technologies. All rights reserved.</span>
            <span>Quyền riêng tư · Điều khoản sử dụng · Minh bạch AI · Tuân thủ giấy phép</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
