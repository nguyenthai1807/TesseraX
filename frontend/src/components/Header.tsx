import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ActiveTab, Lang, ThemeMode } from '../types/cutting';
import { DICT, LANG_OPTIONS, type DictKey } from '../i18n/translations';
import { pick } from '../i18n/text';
import { OFFICIAL_SAMPLES, type SampleItem } from './OrderInputPanel';
import { TesseraXLogo } from './BrandLogo';

interface HeaderProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  onLoadSampleAndOpen: (sample: SampleItem) => void;
  onScrollToSection: (sectionId: string) => void;
  onAskTessy?: (question: string) => void;
  lang: Lang;
  onSelectLang: (lang: Lang) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

type NavKey = 'home' | 'plan' | 'cad' | 'ratio' | 'export';

interface MegaItem {
  label: string;
  sub?: string;
  action: () => void;
}

interface MegaMenuConfig {
  key: NavKey;
  labelKey: DictKey;
  targetTab: ActiveTab;
  primaryHeading: string;
  primaryItems: MegaItem[];
  secondaryHeading: string;
  secondaryItems: MegaItem[];
  tertiaryHeading: string;
  tertiaryItems: MegaItem[];
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onTabChange,
  onLoadSampleAndOpen,
  onScrollToSection,
  onAskTessy,
  lang,
  onSelectLang,
  theme,
  onToggleTheme,
}) => {
  const t = DICT[lang];
  const L = pick(lang);
  const [hoveredKey, setHoveredKey] = useState<NavKey | null>(null);
  const [langOpen, setLangOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isScrolled, setIsScrolled] = useState(false);
  const [scrollPct, setScrollPct] = useState(0);
  const closeTimer = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const drawerRef = useRef<HTMLDialogElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Close mobile drawer when window widens
  useEffect(() => {
    const wide = window.matchMedia('(min-width: 1024px)');
    const onWide = () => wide.matches && drawerRef.current?.close();
    wide.addEventListener('change', onWide);
    return () => wide.removeEventListener('change', onWide);
  }, []);

  // Keyboard shortcut Ctrl+K / Cmd+K to open search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setHoveredKey(null);
        setLangOpen(false);
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (searchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 60);
    }
  }, [searchOpen]);

  useEffect(() => {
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
    setSearchOpen(false);
    setHoveredKey(key);
  };

  const scheduleClose = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setHoveredKey(null), 240);
  };

  const go = (fn: () => void) => {
    setHoveredKey(null);
    setLangOpen(false);
    setSearchOpen(false);
    fn();
  };

  // Curated plain-language sample presets (friendly for business owners, zero raw filenames!)
  const friendlySamples = useMemo(
    () => [
      {
        sample: OFFICIAL_SAMPLES[0],
        title: L('Đơn áo sơ mi xuất khẩu (965 sản phẩm)', 'Export Shirt Order (965 pcs)'),
        sub: L('Khổ vải 1,5 m · Đủ 4 cỡ S, M, L, XL', '1.5 m fabric · Sizes S, M, L, XL'),
      },
      {
        sample: OFFICIAL_SAMPLES[1],
        title: L('Đơn đồng phục đa cỡ (810 sản phẩm)', 'Multi-Size Uniform Order (810 pcs)'),
        sub: L('Khổ vải 1,5 m · Tối ưu bàn trải', '1.5 m fabric · Balanced spreads'),
      },
      {
        sample: OFFICIAL_SAMPLES[2],
        title: L('Đơn vải khổ hẹp (860 sản phẩm)', 'Narrow-Roll Order (860 pcs)'),
        sub: L('Khổ vải 1,39 m · Kiểm soát hao hụt', '1.39 m fabric · Low-waste plan'),
      },
      {
        sample: OFFICIAL_SAMPLES[3],
        title: L('Đơn mẫu chạy nhanh (105 sản phẩm)', 'Quick Trial Order (105 pcs)'),
        sub: L('Khổ vải 1,5 m · Xem mô phỏng ngay', '1.5 m fabric · Instant preview'),
      },
    ],
    [lang]
  );

  // Instant Search Index (plain-language features + garment presets + helpful Tessy prompts)
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const pages = [
      {
        group: L('Chức năng chính', 'Main Features'),
        title: L('Tính vải & Kế hoạch cắt', 'Cutting Plan & Fabric Estimate'),
        desc: L('Tải mẫu rập, so sánh nhiều phương án và tối ưu mét vải.', 'Upload patterns, compare plans, and save fabric.'),
        keywords: 'tinh vai ke hoach cat don hang so sanh plan order fabric',
        action: () => go(() => onTabChange('plan')),
      },
      {
        group: L('Chức năng chính', 'Main Features'),
        title: L('Bản vẽ sơ đồ cắt & Chỉnh tay', 'Interactive Marker Layout'),
        desc: L('Xem sơ đồ trực quan, kéo di chuyển, xoay 180° và khóa chi tiết.', 'Inspect layout, drag pieces, rotate 180°, and lock.'),
        keywords: 'ban ve so do cad chinh tay khoa xoay blueprint layout',
        action: () => go(() => onTabChange('cad')),
      },
      {
        group: L('Chức năng chính', 'Main Features'),
        title: L('Phối cỡ S · M · L · XL', 'Size Mix Simulator'),
        desc: L('Thử nhanh số bộ từng cỡ trên 1 sơ đồ trước khi trải vải.', 'Test S/M/L/XL combinations before spreading.'),
        keywords: 'phoi co ty le size s m l xl ratio mix',
        action: () => go(() => onTabChange('ratio')),
      },
      {
        group: L('Chức năng chính', 'Main Features'),
        title: L('Phiếu cắt & Xuất kết quả', 'Cutting Reports & Export'),
        desc: L('Kiểm định 8 tiêu chuẩn, in phiếu bàn trải và tải tệp xuống xưởng.', '8-point check, print cutting sheets, download files.'),
        keywords: 'phieu cat bao cao in xuat report export print',
        action: () => go(() => onTabChange('export')),
      },
      {
        group: L('Chức năng chính', 'Main Features'),
        title: L('Xem thử quy trình cắt vải (1 phút)', 'Watch 1-Minute Cutting Demo'),
        desc: L('Minh họa sinh động 3 loại vải: vải in 1 chiều, vải nhung và vải trơn.', 'Animated walkthrough of directional, velvet & plain cloth.'),
        keywords: 'xem thu demo mo phong vai nhung vai in 1 chieu',
        action: () => go(() => onTabChange('demo')),
      },
      {
        group: L('Chức năng chính', 'Main Features'),
        title: L('Tải ứng dụng TesseraX Desktop', 'Download TesseraX Desktop App'),
        desc: L('Cài đặt bản máy tính chạy ngoại tuyến cho Windows, macOS và Linux.', 'Install the offline desktop app for Windows, macOS, and Linux.'),
        keywords: 'tai ve download desktop app windows macos linux cai dat',
        action: () => go(() => onTabChange('download')),
      },
    ];

    const samples = friendlySamples.map((fs) => ({
      group: L('Đơn hàng mẫu doanh nghiệp', 'Ready-Made Factory Orders'),
      title: fs.title,
      desc: fs.sub,
      keywords: `${fs.title} ${fs.sub} ${fs.sample.id} ${fs.sample.label}`.toLowerCase(),
      action: () => go(() => onLoadSampleAndOpen(fs.sample)),
    }));

    const helpTopics = [
      {
        group: L('Hỏi nhanh trợ lý Tessy', 'Quick Help from Tessy'),
        title: L('Cách chọn chế độ vải 1 chiều cho vải kẻ sọc / nhung', 'How to pick one-way grain for striped or velvet cloth'),
        desc: L('Trợ lý Tessy giải thích trực quan ngay trên màn hình.', 'Tessy explains visually step-by-step.'),
        keywords: 'vai 1 chieu ke soc nhung canh vai xoay 180 direction',
        action: () => go(() => onAskTessy?.(L('Chế độ chiều vải nào phù hợp với vải nhung và vải in hình?', 'Which direction mode suits velvet or printed fabrics?'))),
      },
      {
        group: L('Hỏi nhanh trợ lý Tessy', 'Quick Help from Tessy'),
        title: L('Chính sách quyền riêng tư & Bảo mật mẫu rập', 'Privacy policy & pattern security'),
        desc: L('Xem cam kết cô lập dữ liệu rập của doanh nghiệp.', 'Read how your factory pattern data stays private.'),
        keywords: 'quyen rieng tu bao mat an toan du lieu privacy security',
        action: () => go(() => onScrollToSection('privacy')),
      },
    ];

    const all = [...pages, ...samples, ...helpTopics];
    if (!q) return all.slice(0, 8);
    return all.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.desc.toLowerCase().includes(q) ||
        item.keywords.includes(q)
    );
  }, [searchQuery, friendlySamples, lang]);

  // Everyday textile-friendly 3-column Mega-Menus (fixing Image 2!)
  const menus: MegaMenuConfig[] = [
    {
      key: 'home',
      labelKey: 'navHome',
      targetTab: 'home',
      primaryHeading: L('Khám phá TesseraX', 'Explore TesseraX'),
      primaryItems: [
        { label: L('Tổng quan giải pháp', 'Solution overview'), action: () => go(() => { onTabChange('home'); window.scrollTo({ top: 0, behavior: 'smooth' }); }) },
        { label: L('Đối tác & Doanh nghiệp đồng hành', 'Partners & industry leaders'), action: () => go(() => onScrollToSection('partners')) },
        { label: L('Lợi ích cho nhà máy may', 'Benefits for garment factories'), action: () => go(() => onScrollToSection('strengths')) },
      ],
      secondaryHeading: L('Bắt đầu ngay', 'Get Started'),
      secondaryItems: [
        { label: L('Xem thử cắt vải trong 1 phút', 'Watch 1-minute cutting demo'), sub: L('Dễ hiểu cho người mới', 'Beginner-friendly'), action: () => go(() => onTabChange('demo')) },
        { label: L('Tính mét vải cho đơn hàng mới', 'Estimate fabric for a new order'), sub: L('Đề xuất nhiều phương án', 'Compare cutting plans'), action: () => go(() => onTabChange('plan')) },
        { label: L('Mở bản vẽ sơ đồ cắt', 'Open interactive layout'), sub: L('Chỉnh tay & khóa chi tiết', 'Manual edit & lock'), action: () => go(() => onTabChange('cad')) },
      ],
      tertiaryHeading: L('Cam kết & An toàn', 'Trust & Safety'),
      tertiaryItems: [
        { label: L('Quy trình vận hành 3 bước', '3-step factory workflow'), action: () => go(() => onScrollToSection('workflow')) },
        { label: L('Quyền riêng tư & Bảo mật rập', 'Privacy & pattern security'), action: () => go(() => onScrollToSection('privacy')) },
      ],
    },
    {
      key: 'plan',
      labelKey: 'navPlan',
      targetTab: 'plan',
      primaryHeading: L('Tính vải & Lập kế hoạch', 'Fabric & Cutting Plans'),
      primaryItems: [
        { label: L('Tải hồ sơ rập & đơn hàng mới', 'Upload order & pattern file'), action: () => go(() => onTabChange('plan')) },
        { label: L('So sánh phương án tiết kiệm vải', 'Compare fabric-saving plans'), action: () => go(() => onTabChange('plan')) },
        { label: L('Xem bảng 8 chỉ tiêu định mức', 'View 8 factory metrics'), action: () => go(() => onTabChange('plan')) },
      ],
      secondaryHeading: L('Thử nhanh đơn hàng mẫu', 'Try Ready-Made Orders'),
      secondaryItems: friendlySamples.map((fs) => ({
        label: fs.title,
        sub: fs.sub,
        action: () => go(() => onLoadSampleAndOpen(fs.sample)),
      })),
      tertiaryHeading: L('Tùy chọn theo loại vải', 'Fabric Direction Rules'),
      tertiaryItems: [
        { label: L('Vải in / kẻ sọc (giữ 1 chiều)', 'Printed / striped (one-way)'), action: () => go(() => onTabChange('plan')) },
        { label: L('Vải nhung / ánh tuyết (theo bộ)', 'Velvet / napped (per garment)'), action: () => go(() => onTabChange('plan')) },
        { label: L('Vải trơn (xoay tối ưu 180°)', 'Plain cloth (flexible 180°)'), action: () => go(() => onTabChange('plan')) },
      ],
    },
    {
      key: 'cad',
      labelKey: 'navCad',
      targetTab: 'cad',
      primaryHeading: L('Bản vẽ sơ đồ trực quan', 'Visual Marker Layout'),
      primaryItems: [
        { label: L('Phóng to & kiểm tra từng chi tiết', 'Zoom & inspect every piece'), action: () => go(() => onTabChange('cad')) },
        { label: L('Kéo chỉnh vị trí & khóa mảnh ưu tiên', 'Drag pieces & lock key panels'), action: () => go(() => onTabChange('cad')) },
        { label: L('Tự động xếp lại phần còn lại', 'Auto-pack remaining pieces'), action: () => go(() => onTabChange('cad')) },
      ],
      secondaryHeading: L('Công cụ hỗ trợ kỹ thuật viên', 'Technician Tools'),
      secondaryItems: [
        { label: L('Chế độ nền xanh bản vẽ (Blueprint)', 'High-contrast Blueprint view'), action: () => go(() => onTabChange('cad')) },
        { label: L('Chấm đỏ đánh dấu đầu canh sợi', 'Red grain-origin indicator'), action: () => go(() => onTabChange('cad')) },
        { label: L('Chạy lại mô phỏng đường dao cắt', 'Replay cutting simulation'), action: () => go(() => onTabChange('cad')) },
      ],
      tertiaryHeading: L('Kiểm soát chất lượng', 'Quality Control'),
      tertiaryItems: [
        { label: L('Kiểm tra chồng lấn chuẩn 0,01 mm', '0.01 mm overlap verification'), action: () => go(() => onTabChange('cad')) },
        { label: L('Lọc xem riêng từng bộ áo', 'Inspect one garment set at a time'), action: () => go(() => onTabChange('cad')) },
      ],
    },
    {
      key: 'ratio',
      labelKey: 'navRatio',
      targetTab: 'ratio',
      primaryHeading: L('Phối cỡ S · M · L · XL', 'Multi-Size Mixing'),
      primaryItems: [
        { label: L('Tự chọn số bộ mỗi cỡ bằng nút + / −', 'Pick set counts with + / −'), action: () => go(() => onTabChange('ratio')) },
        { label: L('Nhờ phần mềm gợi ý tỷ lệ tối ưu', 'Auto-suggest the best mix'), action: () => go(() => onTabChange('ratio')) },
      ],
      secondaryHeading: L('Ước tính tức thì', 'Instant Preview'),
      secondaryItems: [
        { label: L('Xem trước bản vẽ & hiệu suất vải', 'Preview layout & fabric yield'), action: () => go(() => onTabChange('ratio')) },
        { label: L('Chuyển thẳng sang Bản vẽ sơ đồ', 'Inspect full layout view'), action: () => go(() => onTabChange('cad')) },
      ],
      tertiaryHeading: L('Ứng dụng tại xưởng', 'On the Cutting Floor'),
      tertiaryItems: [
        { label: L('Kiểm thử bàn trải trước khi xuất kho vải', 'Verify spreads before issuing fabric'), action: () => go(() => onTabChange('ratio')) },
      ],
    },
    {
      key: 'export',
      labelKey: 'navExport',
      targetTab: 'export',
      primaryHeading: L('Phiếu cắt & Bàn giao xưởng', 'Reports & Cutting Sheets'),
      primaryItems: [
        { label: L('Tải tệp sơ đồ cho máy cắt', 'Download cutting file'), action: () => go(() => onTabChange('export')) },
        { label: L('In phiếu kế hoạch cắt khổ A4', 'Print A4 cutting plan sheet'), action: () => go(() => onTabChange('export')) },
        { label: L('Xem biên bản kiểm định 8 tiêu chuẩn', 'Review 8-point quality check'), action: () => go(() => onTabChange('export')) },
      ],
      secondaryHeading: L('An toàn & Minh bạch', 'Safety & Privacy'),
      secondaryItems: [
        { label: L('Cam kết bảo mật dữ liệu rập', 'Pattern data privacy'), action: () => go(() => onScrollToSection('privacy')) },
        { label: L('AI an toàn có trách nhiệm', 'Responsible AI'), action: () => go(() => onScrollToSection('privacy')) },
      ],
      tertiaryHeading: L('Hỗ trợ nhanh', 'Quick Help'),
      tertiaryItems: [
        { label: L('Hỏi trợ lý Tessy cách đọc phiếu cắt', 'Ask Tessy how to read reports'), action: () => go(() => onAskTessy?.(L('Cách đọc bảng 8 chỉ tiêu và phiếu kế hoạch cắt?', 'How do I read the 8 metrics and cutting report?'))) },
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
          setSearchOpen(false);
        }
      }}
    >
      <div className="scroll-progress-bar" style={{ width: `${scrollPct}%` }} aria-hidden="true" />

      <header className={`apple-nav ${isScrolled ? 'scrolled-pill' : ''} ${activeMega ? 'mega-open' : ''} ${searchOpen ? 'is-search-open' : ''}`}>
        <button
          type="button"
          className="nav-menu-btn"
          onClick={() => {
            setDrawerOpen(true);
            drawerRef.current?.showModal();
          }}
          aria-label={L('Mở menu', 'Open menu')}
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

        {/* Clean, calm, business-ready right controls — with inline sliding Search Bar pushing nav left */}
        <div className="apple-nav-right">
          <div className={`nav-inline-search-wrap ${searchOpen ? 'open' : ''}`}>
            <div className="nav-inline-search">
              <button
                type="button"
                className="nav-inline-search-trigger"
                onClick={() => {
                  setHoveredKey(null);
                  setLangOpen(false);
                  if (!searchOpen) {
                    setSearchOpen(true);
                  } else {
                    searchInputRef.current?.focus();
                  }
                }}
                aria-expanded={searchOpen}
                aria-label={L('Tìm kiếm trên TesseraX', 'Search TesseraX')}
                title={L('Tìm tính năng, đơn hàng mẫu, hướng dẫn (Ctrl+K)', 'Search features, orders & help (Ctrl+K)')}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="7.5" />
                  <path d="M21 21l-4.35-4.35" />
                </svg>
                {!searchOpen && <span className="nav-search-label">{L('Tìm kiếm', 'Search')}</span>}
              </button>

              <input
                ref={searchInputRef}
                type="search"
                className="nav-inline-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={L('Tìm tính năng, đơn hàng mẫu…', 'Search features, orders…')}
                aria-label={L('Ô tìm kiếm nhanh', 'Quick search input')}
                tabIndex={searchOpen ? 0 : -1}
              />

              {searchOpen && (
                <button
                  type="button"
                  className="nav-inline-search-close"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchOpen(false);
                  }}
                  aria-label={L('Đóng tìm kiếm', 'Close search')}
                >
                  ×
                </button>
              )}
            </div>

            {/* Anchored Frosted Results Popover directly below the expanded inline search bar */}
            {searchOpen && (
              <div className="nav-search-popover" role="region" aria-label={L('Kết quả tìm kiếm', 'Search results')}>
                {searchResults.length === 0 ? (
                  <div className="nav-search-empty">
                    <p>{L(`Không tìm thấy mục nào khớp với “${searchQuery}”.`, `No matches found for “${searchQuery}”.`)}</p>
                    <button
                      type="button"
                      className="btn btn-sm btn-navy"
                      onClick={() => go(() => onAskTessy?.(searchQuery))}
                    >
                      {L('Hỏi trực tiếp trợ lý Tessy →', 'Ask Tessy directly →')}
                    </button>
                  </div>
                ) : (
                  searchResults.map((res, idx) => (
                    <button key={idx} type="button" className="nav-search-item" onClick={res.action}>
                      <span className="nav-search-badge">{res.group}</span>
                      <strong>{res.title}</strong>
                      <small>{res.desc}</small>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Dark / Light Mode Toggle */}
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
                setSearchOpen(false);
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

          {/* Clear "Xem thử" / "Demo" pill */}
          <button
            type="button"
            className={`nav-demo-pill ${activeTab === 'demo' ? 'active' : ''}`}
            onClick={() => go(() => onTabChange('demo'))}
          >
            {L('Xem thử', 'Demo')}
          </button>

          {/* Desktop App "Tải về" / "Download" pill */}
          <button
            type="button"
            className={`nav-download-pill ${activeTab === 'download' ? 'active' : ''}`}
            onClick={() => go(() => onTabChange('download'))}
            aria-current={activeTab === 'download' ? 'page' : undefined}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v12m0 0-4.5-4.5M12 15l4.5-4.5M4 19h16" />
            </svg>
            <span>{L('Tải về', 'Download')}</span>
          </button>

          {/* Scrolled CTA pill */}
          <button
            type="button"
            className={`nav-scroll-cta ${isScrolled ? 'visible' : ''}`}
            onClick={() => go(() => onTabChange(activeTab === 'plan' ? 'cad' : 'plan'))}
          >
            {activeTab === 'plan' ? t.navCad : t.ctaStart}
          </button>
        </div>
      </header>

      {/* Mobile slide-in drawer */}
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

          <button
            type="button"
            className="nav-drawer-search-trigger"
            onClick={() => {
              drawerRef.current?.close();
              setSearchOpen(true);
            }}
          >
            🔍 {L('Tìm tính năng, đơn hàng mẫu…', 'Search features, sample orders…')}
          </button>

          <nav className="nav-drawer-links" aria-label={L('Các trang', 'Pages')}>
            {[
              ...menus.map((m) => ({ tab: m.targetTab, label: t[m.labelKey] })),
              { tab: 'demo' as ActiveTab, label: L('Xem thử cắt vải', 'Interactive Demo') },
              { tab: 'download' as ActiveTab, label: L('Tải ứng dụng Desktop', 'Download Desktop') },
            ].map((item) => (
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
          </div>
        </div>
      </dialog>

      {/* Blurred backdrop for mega-menu or search */}
      <div
        className={`mega-backdrop ${activeMega || searchOpen ? 'open' : ''}`}
        onMouseEnter={() => { if (!searchOpen) scheduleClose(); }}
        onClick={() => {
          setHoveredKey(null);
          setSearchOpen(false);
        }}
      />

      {/* Friendly Apple-style 3-Column Hover Mega-Menu */}
      <div
        className={`mega-panel ${activeMega && !searchOpen ? 'open' : ''}`}
        onMouseEnter={() => {
          if (closeTimer.current) window.clearTimeout(closeTimer.current);
        }}
        onMouseLeave={scheduleClose}
      >
        {activeMega && !searchOpen && (
          <div key={activeMega.key} className="mega-inner mega-stagger">
            <div className="mega-col" style={{ animationDelay: '35ms' }}>
              <div className="mega-col-title">{activeMega.primaryHeading}</div>
              <ul className="mega-list">
                {activeMega.primaryItems.map((it, i) => (
                  <li key={i}>
                    <button type="button" className="mega-link-primary" onClick={it.action}>
                      <span>{it.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mega-col" style={{ animationDelay: '95ms' }}>
              <div className="mega-col-title">{activeMega.secondaryHeading}</div>
              <ul className="mega-list">
                {activeMega.secondaryItems.map((it, i) => (
                  <li key={i}>
                    <button type="button" className="mega-link-card" onClick={it.action}>
                      <span className="mega-card-title">{it.label}</span>
                      {it.sub && <span className="mega-card-sub">{it.sub}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mega-col" style={{ animationDelay: '150ms' }}>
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
