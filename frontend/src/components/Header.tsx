import React, { useRef, useState } from 'react';
import type { ActiveTab, Lang, ThemeMode } from '../types/cutting';
import type { BackendHealth } from '../services/apiClient';
import { DICT, LANG_OPTIONS, type DictKey } from '../i18n/translations';
import { pick, say } from '../i18n/text';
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
  labelKey: DictKey;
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
  const L = pick(lang);
  const [hoveredKey, setHoveredKey] = useState<NavKey | null>(null);
  const [langOpen, setLangOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [scrollPct, setScrollPct] = useState(0);
  const closeTimer = useRef<number | null>(null);
  const drawerRef = useRef<HTMLDialogElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // The drawer only exists on narrow screens: close it when the window becomes wide (rotating a tablet)
  React.useEffect(() => {
    const wide = window.matchMedia('(min-width: 1024px)');
    const onWide = () => wide.matches && drawerRef.current?.close();
    wide.addEventListener('change', onWide);
    return () => wide.removeEventListener('change', onWide);
  }, []);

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
      primaryHeading: L('Khám phá TesseraX', 'Explore TesseraX'),
      primaryItems: [
        { label: L('Tổng quan sản phẩm', 'Product overview'), action: () => go(() => { onTabChange('home'); window.scrollTo({ top: 0, behavior: 'smooth' }); }) },
        { label: L('Doanh nghiệp & Đối tác', 'Enterprises & partners'), action: () => go(() => onScrollToSection('partners')) },
        { label: L('Điểm mạnh cho ngành dệt may', 'Strengths for the garment industry'), action: () => go(() => onScrollToSection('strengths')) },
        { label: L('Chính sách quyền riêng tư', 'Privacy policy'), action: () => go(() => onScrollToSection('privacy')) },
      ],
      secondaryHeading: L('Trải nghiệm ngay', 'Try it now'),
      secondaryItems: [
        { label: L('Mở không gian Lập kế hoạch cắt', 'Open the cutting planner'), action: () => go(() => onTabChange('plan')) },
        { label: L('Mở bản vẽ CAD trực tiếp', 'Open live CAD'), action: () => go(() => onTabChange('cad')) },
        { label: L('Giác sơ đồ theo tỷ lệ cỡ', 'Nest by size ratio'), action: () => go(() => onTabChange('ratio')) },
      ],
      tertiaryHeading: L('Nền tảng', 'Platform'),
      tertiaryItems: [
        { label: L('Web · Máy tính · Điện thoại (Tauri v2)', 'Web · Desktop · Mobile (Tauri v2)'), action: () => go(() => onScrollToSection('workflow')) },
        { label: L('AI có trách nhiệm & An toàn dữ liệu', 'Responsible AI & data security'), action: () => go(() => onScrollToSection('privacy')) },
      ],
    },
    {
      key: 'plan',
      labelKey: 'navPlan',
      targetTab: 'plan',
      primaryHeading: L('Lập kế hoạch cắt tự động', 'Automatic cutting plans'),
      primaryItems: [
        { label: L('Nhập đơn hàng S · M · L · XL', 'Enter S · M · L · XL orders'), action: () => go(() => onTabChange('plan')) },
        { label: L('So sánh ≥ 03 phương án khả thi', 'Compare at least 3 feasible plans'), action: () => go(() => onTabChange('plan')) },
        { label: L('Bảng 8 chỉ tiêu hiệu suất cắt', '8 cutting performance metrics'), action: () => go(() => onTabChange('plan')) },
      ],
      secondaryHeading: L('Bộ dữ liệu mẫu doanh nghiệp', 'Industrial sample datasets'),
      secondaryItems: OFFICIAL_SAMPLES.map((s) => ({
        label: `${s.label} (${say(lang, s.meta)})`,
        action: () => go(() => onLoadSampleAndOpen(s)),
      })),
      tertiaryHeading: L('Tiêu chuẩn kỹ thuật', 'Technical standards'),
      tertiaryItems: [
        { label: L('Khổ vải W cố định · 3 giới hạn tùy chọn', 'Fixed fabric width W · 3 optional limits'), action: () => go(() => onTabChange('plan')) },
        { label: L('3 chế độ hướng: 1 chiều / theo bộ / tự do 180°', '3 direction modes: one-way / per set / free 180°'), action: () => go(() => onTabChange('plan')) },
      ],
    },
    {
      key: 'cad',
      labelKey: 'navCad',
      targetTab: 'cad',
      primaryHeading: L('Không gian CAD tương tác', 'Interactive CAD workspace'),
      primaryItems: [
        { label: L('Xem & phóng to sơ đồ cắt vải', 'View & zoom cutting markers'), action: () => go(() => onTabChange('cad')) },
        { label: L('Chỉnh tay, khóa chi tiết & giác lại', 'Edit, lock pieces & re-nest'), action: () => go(() => onTabChange('cad')) },
        { label: L('Kiểm định đủ bộ & sai số 0,01 mm', 'Check complete sets & 0.01 mm tolerance'), action: () => go(() => onTabChange('cad')) },
      ],
      secondaryHeading: L('Trực quan hóa chính xác', 'Accurate visuals'),
      secondaryItems: [
        { label: L('Chấm đỏ đỉnh đầu tiên (vertices[0])', 'Red dot at the first vertex (vertices[0])'), action: () => go(() => onTabChange('cad')) },
        { label: L('Thước đo chuẩn từ x = 0', 'Ruler measured from x = 0'), action: () => go(() => onTabChange('cad')) },
        { label: L('Xuất file vector SVG', 'Export SVG vector files'), action: () => go(() => onTabChange('cad')) },
      ],
      tertiaryHeading: L('Thao tác nhanh', 'Quick actions'),
      tertiaryItems: [
        { label: L('Xoay 0° / 180° không lật gương', 'Rotate 0° / 180°, no mirroring'), action: () => go(() => onTabChange('cad')) },
        { label: L('Lọc xem riêng từng bộ rập', 'View one pattern set at a time'), action: () => go(() => onTabChange('cad')) },
      ],
    },
    {
      key: 'ratio',
      labelKey: 'navRatio',
      targetTab: 'ratio',
      primaryHeading: L('Giác sơ đồ theo tỷ lệ cỡ', 'Nest by size ratio'),
      primaryItems: [
        { label: L('Tự nhập số bộ S / M / L / XL', 'Enter S / M / L / XL set counts'), action: () => go(() => onTabChange('ratio')) },
        { label: L('Phần mềm tự gợi ý tỷ lệ tối ưu', 'Get a suggested optimal ratio'), action: () => go(() => onTabChange('ratio')) },
      ],
      secondaryHeading: L('Đo lường tức thì', 'Instant measurements'),
      secondaryItems: [
        { label: L('Tính chiều dài sơ đồ & hiệu suất %', 'Marker length & efficiency %'), action: () => go(() => onTabChange('ratio')) },
        { label: L('Chuyển thẳng sang bản vẽ CAD', 'Go straight to CAD'), action: () => go(() => onTabChange('cad')) },
      ],
      tertiaryHeading: L('Ứng dụng xưởng', 'On the factory floor'),
      tertiaryItems: [
        { label: L('Thử nghiệm nhanh tỷ lệ trước khi trải vải', 'Test a ratio before spreading fabric'), action: () => go(() => onTabChange('ratio')) },
      ],
    },
    {
      key: 'export',
      labelKey: 'navExport',
      targetTab: 'export',
      primaryHeading: L('Xuất kết quả & Báo cáo', 'Export & reports'),
      primaryItems: [
        { label: L('Tải file JSON chuẩn { markers, placements }', 'Download standard JSON { markers, placements }'), action: () => go(() => onTabChange('export')) },
        { label: L('In / Xuất báo cáo kế hoạch cắt', 'Print / export the cutting plan report'), action: () => go(() => onTabChange('export')) },
        { label: L('Kiểm định chất lượng 8 tiêu chuẩn', '8-standard quality check'), action: () => go(() => onTabChange('export')) },
      ],
      secondaryHeading: L('An toàn & Minh bạch', 'Security & transparency'),
      secondaryItems: [
        { label: L('AI có trách nhiệm & An toàn dữ liệu', 'Responsible AI & data security'), action: () => go(() => onTabChange('export')) },
        { label: L('Chính sách quyền riêng tư', 'Privacy policy'), action: () => go(() => onScrollToSection('privacy')) },
      ],
      tertiaryHeading: L('Giấy phép', 'Licenses'),
      tertiaryItems: [
        { label: L('Giấy phép mã nguồn mở (MIT / OFL)', 'Open-source licenses (MIT / OFL)'), action: () => go(() => onScrollToSection('privacy')) },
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
          className="nav-circle-btn nav-menu-btn"
          onClick={() => {
            setHoveredKey(null);
            setLangOpen(false);
            drawerRef.current?.showModal();
            setDrawerOpen(true);
          }}
          aria-label={L('Mở menu', 'Open menu')}
          aria-haspopup="dialog"
          aria-expanded={drawerOpen}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>

        <button
          type="button"
          className="apple-brand"
          onClick={() => go(() => onTabChange('home'))}
          aria-label={L('Trang chủ TesseraX', 'TesseraX home')}
        >
          <TesseraXLogo size={26} />
          <span>TesseraX</span>
        </button>

        <nav className="apple-nav-items" aria-label={L('Thanh điều hướng chính', 'Main navigation')}>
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
            title={backend.connected ? L('Đang kết nối BE v6.0 (InnerBit+SDF Sparrow)', 'Connected to BE v6.0 (InnerBit+SDF Sparrow)') : L('Chuyển giữa BE v6.0 API và bộ tính trên máy', 'Switch between BE v6.0 API and local engine')}
          >
            <span className={`status-dot ${backend.connected && useRemoteApi ? '' : 'local'}`} />
            <span>{backend.connected && useRemoteApi ? 'BE v6.0' : L('Trên máy', 'Local')}</span>
          </button>

          {/* Sound Toggle */}
          <button
            type="button"
            className="nav-circle-btn"
            onClick={onToggleSound}
            title={soundEnabled ? L('Tắt âm thanh mô phỏng', 'Turn simulation sound off') : L('Bật âm thanh mô phỏng', 'Turn simulation sound on')}
            aria-label={soundEnabled ? L('Tắt âm thanh', 'Turn sound off') : L('Bật âm thanh', 'Turn sound on')}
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
            title={theme === 'dark' ? L('Chuyển sang giao diện sáng', 'Switch to light mode') : L('Chuyển sang giao diện tối', 'Switch to dark mode')}
            aria-label={theme === 'dark' ? L('Chuyển sang giao diện sáng', 'Switch to light mode') : L('Chuyển sang giao diện tối', 'Switch to dark mode')}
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
              <div className="lang-dropdown" role="menu" aria-label={L('Chọn ngôn ngữ', 'Choose a language')}>
                {LANG_OPTIONS.map((opt) => (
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
            {L('Demo', 'Demo')}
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

      {/* Phones and narrow screens: everything in the bar moves into a drawer that slides in from the left */}
      <dialog
        ref={drawerRef}
        className="nav-drawer"
        aria-label={L('Menu chính', 'Main menu')}
        onClose={() => setDrawerOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div className="nav-drawer-body">
          <div className="nav-drawer-head">
            <span className="nav-drawer-brand">
              <TesseraXLogo size={28} />
              <span>TesseraX</span>
            </span>
            <button type="button" className="nav-circle-btn" onClick={() => drawerRef.current?.close()} aria-label={L('Đóng menu', 'Close menu')}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>

          <nav className="nav-drawer-links" aria-label={L('Các trang', 'Pages')}>
            {[...menus.map((m) => ({ tab: m.targetTab, label: t[m.labelKey] })), { tab: 'demo' as ActiveTab, label: L('Demo cắt vải', 'Fabric cutting demo') }].map((item) => (
              <button
                key={item.tab}
                type="button"
                className={activeTab === item.tab ? 'active' : ''}
                aria-current={activeTab === item.tab ? 'page' : undefined}
                onClick={() => {
                  drawerRef.current?.close();
                  go(() => onTabChange(item.tab));
                }}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="nav-drawer-settings">
            <div className="nav-drawer-row">
              <span>{L('Ngôn ngữ', 'Language')}</span>
              <div className="nav-drawer-seg" role="group" aria-label={L('Chọn ngôn ngữ', 'Choose a language')}>
                {LANG_OPTIONS.map((opt) => (
                  <button key={opt.code} type="button" aria-pressed={lang === opt.code} aria-label={opt.native} onClick={() => onSelectLang(opt.code)}>
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <button type="button" className="nav-drawer-row" role="switch" aria-checked={theme === 'dark'} onClick={onToggleTheme}>
              <span>{L('Giao diện tối', 'Dark mode')}</span>
              <span className="nav-drawer-switch" aria-hidden="true" />
            </button>
            <button type="button" className="nav-drawer-row" role="switch" aria-checked={soundEnabled} onClick={onToggleSound}>
              <span>{L('Âm thanh', 'Sound')}</span>
              <span className="nav-drawer-switch" aria-hidden="true" />
            </button>
            <button type="button" className="nav-drawer-row" onClick={onToggleRemoteApi}>
              <span>{L('Nơi tính toán', 'Calculation engine')}</span>
              <span className="nav-drawer-value">
                <span className={`status-dot ${backend.connected && useRemoteApi ? '' : 'local'}`} />
                {backend.connected && useRemoteApi ? 'BE v6.0' : L('Trên máy', 'Local')}
              </span>
            </button>
          </div>
        </div>
      </dialog>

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
