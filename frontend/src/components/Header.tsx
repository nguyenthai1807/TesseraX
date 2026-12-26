import React, { useRef, useState } from 'react';
import type { ActiveTab, Lang, ThemeMode } from '../types/cutting';
import type { BackendHealth } from '../services/apiClient';
import { DICT, LANG_OPTIONS } from '../i18n/translations';
import { OFFICIAL_SAMPLES, type SampleItem } from './OrderInputPanel';
import { TesseraXLogo } from './BrandLogo';

interface HeaderProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  onLoadSampleAndOpen: (sample: SampleItem) => void;
  onScrollToSection: (sectionId: string) => void;
  lang: Lang;
  onSelectLang: (lang: Lang) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  backend: BackendHealth;
  useRemoteApi: boolean;
  onToggleRemoteApi: () => void;
}

type NavKey = 'home' | 'plan' | 'cad' | 'ratio' | 'export';

interface MegaMenuConfig {
  key: NavKey;
  labelKey: string;
  targetTab: ActiveTab;
  primaryHeading: string;
  primaryItems: { label: string; action: () => void }[];
  secondaryHeading: string;
  secondaryItems: { label: string; action: () => void }[];
  tertiaryHeading: string;
  tertiaryItems: { label: string; action: () => void }[];
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onTabChange,
  onLoadSampleAndOpen,
  onScrollToSection,
  lang,
  onSelectLang,
  theme,
  onToggleTheme,
  soundEnabled,
  onToggleSound,
  backend,
  useRemoteApi,
  onToggleRemoteApi,
}) => {
  const t = DICT[lang];
  const [hoveredKey, setHoveredKey] = useState<NavKey | null>(null);
  const [langOpen, setLangOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [scrollPct, setScrollPct] = useState(0);
  const closeTimer = useRef<number | null>(null);

  React.useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setIsScrolled(y > 44);
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      setScrollPct(Math.min(100, Math.max(0, (y / maxScroll) * 100)));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [activeTab]);

  const openMenu = (key: NavKey) => {
    if (closeTimer.current) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    setLangOpen(false);
    setHoveredKey(key);
  };

  const scheduleClose = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setHoveredKey(null), 240);
  };

  const go = (fn: () => void) => {
    setHoveredKey(null);
    setLangOpen(false);
    fn();
  };

  const menus: MegaMenuConfig[] = [
    {
      key: 'home',
      labelKey: 'navHome',
      targetTab: 'home',
      primaryHeading: 'Khám phá TesseraX',
      primaryItems: [
        { label: 'Tổng quan sản phẩm', action: () => go(() => { onTabChange('home'); window.scrollTo({ top: 0, behavior: 'smooth' }); }) },
        { label: 'Doanh nghiệp & Đối tác', action: () => go(() => onScrollToSection('partners')) },
        { label: 'Điểm mạnh cho ngành dệt may', action: () => go(() => onScrollToSection('strengths')) },
        { label: 'Chính sách quyền riêng tư', action: () => go(() => onScrollToSection('privacy')) },
      ],
      secondaryHeading: 'Trải nghiệm ngay',
      secondaryItems: [
        { label: 'Mở không gian Lập kế hoạch cắt', action: () => go(() => onTabChange('plan')) },
        { label: 'Mở bản vẽ CAD trực tiếp', action: () => go(() => onTabChange('cad')) },
        { label: 'Giác sơ đồ theo tỷ lệ cỡ', action: () => go(() => onTabChange('ratio')) },
      ],
      tertiaryHeading: 'Nền tảng',
      tertiaryItems: [
        { label: 'Web · Desktop · Mobile (Tauri v2)', action: () => go(() => onScrollToSection('workflow')) },
        { label: 'AI có trách nhiệm & An toàn dữ liệu', action: () => go(() => onScrollToSection('privacy')) },
      ],
    },
    {
      key: 'plan',
      labelKey: 'navPlan',
      targetTab: 'plan',
      primaryHeading: 'Lập kế hoạch cắt tự động',
      primaryItems: [
        { label: 'Nhập đơn hàng S · M · L · XL', action: () => go(() => onTabChange('plan')) },
        { label: 'So sánh ≥ 03 phương án khả thi', action: () => go(() => onTabChange('plan')) },
        { label: 'Bảng 8 chỉ tiêu hiệu suất cắt', action: () => go(() => onTabChange('plan')) },
      ],
      secondaryHeading: 'Bộ dữ liệu mẫu doanh nghiệp',
      secondaryItems: OFFICIAL_SAMPLES.map((s) => ({
        label: `${s.label} (${s.meta})`,
        action: () => go(() => onLoadSampleAndOpen(s)),
      })),
      tertiaryHeading: 'Tiêu chuẩn kỹ thuật',
      tertiaryItems: [
        { label: 'Khổ vải W cố định · 3 giới hạn tùy chọn', action: () => go(() => onTabChange('plan')) },
        { label: '3 chế độ hướng: 1 chiều / theo bộ / tự do 180°', action: () => go(() => onTabChange('plan')) },
      ],
    },
    {
      key: 'cad',
      labelKey: 'navCad',
      targetTab: 'cad',
      primaryHeading: 'Không gian CAD tương tác',
      primaryItems: [
        { label: 'Xem & phóng to sơ đồ cắt vải', action: () => go(() => onTabChange('cad')) },
        { label: 'Chỉnh tay, khóa chi tiết & giác lại', action: () => go(() => onTabChange('cad')) },
        { label: 'Kiểm định đủ bộ & sai số 0,01 mm', action: () => go(() => onTabChange('cad')) },
      ],
      secondaryHeading: 'Trực quan hóa chính xác',
      secondaryItems: [
        { label: 'Chấm đỏ đỉnh đầu tiên (vertices[0])', action: () => go(() => onTabChange('cad')) },
        { label: 'Thước đo chuẩn từ x = 0', action: () => go(() => onTabChange('cad')) },
        { label: 'Xuất file vector SVG', action: () => go(() => onTabChange('cad')) },
      ],
      tertiaryHeading: 'Thao tác nhanh',
      tertiaryItems: [
        { label: 'Xoay 0° / 180° không lật gương', action: () => go(() => onTabChange('cad')) },
        { label: 'Lọc xem riêng từng bộ rập', action: () => go(() => onTabChange('cad')) },
      ],
    },
    {
      key: 'ratio',
      labelKey: 'navRatio',
      targetTab: 'ratio',
      primaryHeading: 'Giác sơ đồ theo tỷ lệ cỡ',
      primaryItems: [
        { label: 'Tự nhập số bộ S / M / L / XL', action: () => go(() => onTabChange('ratio')) },
        { label: 'Phần mềm tự gợi ý tỷ lệ tối ưu', action: () => go(() => onTabChange('ratio')) },
      ],
      secondaryHeading: 'Đo lường tức thì',
      secondaryItems: [
        { label: 'Tính chiều dài sơ đồ & hiệu suất %', action: () => go(() => onTabChange('ratio')) },
        { label: 'Chuyển thẳng sang CAD Viewer', action: () => go(() => onTabChange('cad')) },
      ],
      tertiaryHeading: 'Ứng dụng xưởng',
      tertiaryItems: [
        { label: 'Thử nghiệm nhanh tỷ lệ trước khi trải vải', action: () => go(() => onTabChange('ratio')) },
      ],
    },
    {
      key: 'export',
      labelKey: 'navExport',
      targetTab: 'export',
      primaryHeading: 'Xuất kết quả & Báo cáo',
      primaryItems: [
        { label: 'Tải file JSON chuẩn { markers, placements }', action: () => go(() => onTabChange('export')) },
        { label: 'In / Xuất báo cáo Cutting Plan', action: () => go(() => onTabChange('export')) },
        { label: 'Kiểm định chất lượng 8 tiêu chuẩn', action: () => go(() => onTabChange('export')) },
      ],
      secondaryHeading: 'An toàn & Minh bạch',
      secondaryItems: [
        { label: 'AI có trách nhiệm & An toàn dữ liệu', action: () => go(() => onTabChange('export')) },
        { label: 'Chính sách quyền riêng tư', action: () => go(() => onScrollToSection('privacy')) },
      ],
      tertiaryHeading: 'Giấy phép',
      tertiaryItems: [
        { label: 'Giấy phép mã nguồn mở (MIT / OFL)', action: () => go(() => onScrollToSection('privacy')) },
      ],
    },
  ];

  const activeMega = menus.find((m) => m.key === hoveredKey) ?? null;

  return (
    <div
      className={`apple-nav-wrap ${isScrolled ? 'is-scrolled' : ''}`}
      onMouseLeave={scheduleClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setHoveredKey(null);
          setLangOpen(false);
        }
      }}
    >
      {/* Subtle top scroll-progress hairline */}
      <div className="scroll-progress-bar" style={{ width: `${scrollPct}%` }} aria-hidden="true" />

      <header className={`apple-nav ${isScrolled ? 'scrolled-pill' : ''} ${activeMega ? 'mega-open' : ''}`}>
        <button
          type="button"
          className="apple-brand"
          onClick={() => go(() => onTabChange('home'))}
          aria-label="TesseraX Home"
        >
          <TesseraXLogo size={26} />
          <span>TesseraX</span>
        </button>

        <nav className="apple-nav-items" aria-label="Main navigation">
          {menus.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`apple-nav-link ${activeTab === item.targetTab ? 'active' : ''} ${
                hoveredKey === item.key ? 'hovered' : ''
              }`}
              onMouseEnter={() => openMenu(item.key)}
              onFocus={() => openMenu(item.key)}
              onClick={() => go(() => onTabChange(item.targetTab))}
            >
              {t[item.labelKey]}
            </button>
          ))}
        </nav>

        <div className="apple-nav-right">
          <button
            type="button"
            className="nav-icon-pill"
            onClick={onToggleRemoteApi}
            title={backend.connected ? 'Đang kết nối BE v6.0 (InnerBit+SDF Sparrow)' : 'Chuyển giữa BE v6.0 API và Client Exact Engine'}
          >
            <span className={`status-dot ${backend.connected && useRemoteApi ? '' : 'local'}`} />
            <span>{backend.connected && useRemoteApi ? 'BE v6.0' : 'Local'}</span>
          </button>

          {/* Sound Toggle */}
          <button
            type="button"
            className="nav-circle-btn"
            onClick={onToggleSound}
            title={soundEnabled ? 'Tắt âm thanh mô phỏng' : 'Bật âm thanh mô phỏng'}
            aria-label={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
          >
            {soundEnabled ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <line x1="23" y1="9" x2="17" y2="15" />
                <line x1="17" y1="9" x2="23" y2="15" />
              </svg>
            )}
          </button>

          {/* Dark / Light Mode Toggle (Innate-style circular button) */}
          <button
            type="button"
            className="nav-circle-btn"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Chuyển sang Giao diện Sáng (Light Mode)' : 'Chuyển sang Giao diện Tối (Dark Mode)'}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {theme === 'dark' ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            )}
          </button>

          {/* Language Picker */}
          <div className="lang-picker-wrap">
            <button
              type="button"
              className="nav-icon-pill"
              onClick={() => {
                setHoveredKey(null);
                setLangOpen((o) => !o);
              }}
              aria-expanded={langOpen}
            >
              <span>🌐 {lang.toUpperCase()}</span>
            </button>
            {langOpen && (
              <div className="lang-dropdown" role="menu">
                {LANG_OPTIONS.filter((opt) => opt.code === 'vi' || opt.code === 'en').map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    role="menuitem"
                    className={`lang-option ${lang === opt.code ? 'active' : ''}`}
                    onClick={() => {
                      onSelectLang(opt.code);
                      setLangOpen(false);
                    }}
                  >
                    <span>{opt.native}</span>
                    <span style={{ opacity: 0.55, fontSize: 'var(--fs-caption)' }}>{opt.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Prominent Innate-style Interactive Demo Pill */}
          <button
            type="button"
            className={`nav-demo-pill ${activeTab === 'demo' ? 'active' : ''}`}
            onClick={() => go(() => onTabChange('demo'))}
          >
            Demo
          </button>

          {/* DeepSeek-style crisp white CTA pill that smoothly glides in when scrolled */}
          <button
            type="button"
            className={`nav-scroll-cta ${isScrolled ? 'visible' : ''}`}
            onClick={() => go(() => onTabChange(activeTab === 'plan' ? 'cad' : 'plan'))}
          >
            {activeTab === 'plan' ? t.navCad : t.ctaStart}
          </button>
        </div>
      </header>

      {/* Smooth blurred backdrop */}
      <div
        className={`mega-backdrop ${activeMega ? 'open' : ''}`}
        onMouseEnter={scheduleClose}
        onClick={() => setHoveredKey(null)}
      />

      {/* Ultra-smooth Apple-style hover dropdown */}
      <div
        className={`mega-panel ${activeMega ? 'open' : ''}`}
        onMouseEnter={() => {
          if (closeTimer.current) window.clearTimeout(closeTimer.current);
        }}
        onMouseLeave={scheduleClose}
      >
        {activeMega && (
          <div key={activeMega.key} className="mega-inner mega-stagger">
            <div className="mega-col" style={{ animationDelay: '40ms' }}>
              <div className="mega-col-title">{activeMega.primaryHeading}</div>
              <ul className="mega-list">
                {activeMega.primaryItems.map((it, i) => (
                  <li key={i}>
                    <button type="button" className="mega-link-primary" onClick={it.action}>
                      {it.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mega-col" style={{ animationDelay: '110ms' }}>
              <div className="mega-col-title">{activeMega.secondaryHeading}</div>
              <ul className="mega-list">
                {activeMega.secondaryItems.map((it, i) => (
                  <li key={i}>
                    <button type="button" className="mega-link-secondary" onClick={it.action}>
                      {it.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mega-col" style={{ animationDelay: '180ms' }}>
              <div className="mega-col-title">{activeMega.tertiaryHeading}</div>
              <ul className="mega-list">
                {activeMega.tertiaryItems.map((it, i) => (
                  <li key={i}>
                    <button type="button" className="mega-link-secondary" onClick={it.action}>
                      {it.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
