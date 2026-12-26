import React, { useEffect, useRef, useState } from 'react';
import type { Lang, ThemeMode } from '../types/cutting';
import { pick } from '../i18n/text';
import { TesseraXLogo } from './BrandLogo';

export type NavSectionId = 'home' | 'how' | 'algo' | 'plan' | 'ratio' | 'export' | 'download' | 'demo';

interface HeaderProps {
  activeSection: NavSectionId;
  onSelectSection: (sec: NavSectionId) => void;
  lang: Lang;
  onSelectLang: (lang: Lang) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeSection,
  onSelectSection,
  lang,
  onSelectLang,
  theme,
  onToggleTheme,
}) => {
  const L = pick(lang);
  const [isScrolled, setIsScrolled] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = drawerRef.current;
    if (!dialog) return;
    if (drawerOpen && !dialog.open) dialog.showModal();
    else if (!drawerOpen && dialog.open) dialog.close();
  }, [drawerOpen]);

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 44);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const navItems: { id: NavSectionId; label: string }[] = [
    { id: 'home', label: L('Trang chủ', 'Overview') },
    { id: 'how', label: L('Cơ chế', 'How it works') },
    { id: 'algo', label: L('Thuật toán', 'Algorithm') },
    { id: 'plan', label: L('Tính vải & Sơ đồ', 'Cutting Plan') },
    { id: 'ratio', label: L('Phối cỡ', 'Size Mix') },
    { id: 'export', label: L('Phiếu cắt', 'Export') },
    { id: 'download', label: L('Tải về', 'Download') },
  ];

  const handleSelect = (sec: NavSectionId) => {
    setDrawerOpen(false);
    onSelectSection(sec);
  };

  return (
    <div className={`apple-nav-wrap ${isScrolled ? 'is-scrolled' : ''}`}>
      <header className={`apple-nav clean-nav ${isScrolled ? 'scrolled-pill' : ''}`}>
        <button
          type="button"
          className="nav-circle-btn nav-menu-btn"
          onClick={() => setDrawerOpen(true)}
          aria-label={L('Mở menu', 'Open menu')}
          aria-expanded={drawerOpen}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>

        <button
          type="button"
          className="apple-brand"
          onClick={() => handleSelect('home')}
          aria-label={L('Trang chủ TesseraX', 'TesseraX home')}
        >
          <TesseraXLogo size={26} />
          <span>TesseraX</span>
        </button>

        {/* Clean single-row navigation with underline active indicator (no pill box) */}
        <nav className="clean-nav-items" aria-label={L('Thanh điều hướng chính', 'Main navigation')}>
          {navItems.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`clean-nav-link ${isActive ? 'active' : ''}`}
                aria-current={isActive ? 'location' : undefined}
                onClick={() => handleSelect(item.id)}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Uniform 36px Innate-style right controls: Language (VI|EN) · Mode · Demo */}
        <div className="clean-nav-right">
          {/* Segmented VI | EN Pill */}
          <div className="nav-lang-seg" role="group" aria-label={L('Chọn ngôn ngữ', 'Choose language')}>
            <button
              type="button"
              className={lang === 'vi' ? 'active' : ''}
              aria-pressed={lang === 'vi'}
              onClick={() => onSelectLang('vi')}
            >
              {'VI'}
            </button>
            <button
              type="button"
              className={lang === 'en' ? 'active' : ''}
              aria-pressed={lang === 'en'}
              onClick={() => onSelectLang('en')}
            >
              {'EN'}
            </button>
          </div>

          {/* Dark / Light Mode Icon (exact 36px circle) */}
          <button
            type="button"
            className="nav-mode-icon"
            onClick={onToggleTheme}
            title={theme === 'dark' ? L('Giao diện sáng', 'Light mode') : L('Giao diện tối', 'Dark mode')}
            aria-label={theme === 'dark' ? L('Chuyển giao diện sáng', 'Switch to light mode') : L('Chuyển giao diện tối', 'Switch to dark mode')}
          >
            {theme === 'dark' ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            )}
          </button>

          {/* Demo Action Pill (exact 36px height with play icon) */}
          <button
            type="button"
            className={`nav-demo-action ${activeSection === 'demo' ? 'active' : ''}`}
            onClick={() => handleSelect('demo')}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M7 5.2v13.6c0 .9 1 1.4 1.8.9l10.6-6.8c.7-.4.7-1.4 0-1.8L8.8 4.3C8 3.8 7 4.3 7 5.2z" />
            </svg>
            <span>{L('Demo', 'Demo')}</span>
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
              <TesseraXLogo size={26} />
              <span>TesseraX</span>
            </span>
            <button type="button" className="nav-mode-icon" onClick={() => drawerRef.current?.close()} aria-label={L('Đóng menu', 'Close menu')}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>

          <nav className="nav-drawer-links" aria-label={L('Các mục', 'Sections')}>
            {[...navItems, { id: 'demo' as NavSectionId, label: L('Xem thử (Demo)', 'Interactive Demo') }].map((item) => (
              <button
                key={item.id}
                type="button"
                className={activeSection === item.id ? 'active' : ''}
                onClick={() => handleSelect(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="nav-drawer-settings">
            <div className="nav-drawer-row">
              <span>{L('Ngôn ngữ', 'Language')}</span>
              <div className="nav-drawer-seg" role="group" aria-label={L('Chọn ngôn ngữ', 'Choose language')}>
                <button type="button" aria-pressed={lang === 'vi'} onClick={() => onSelectLang('vi')}>{'VI'}</button>
                <button type="button" aria-pressed={lang === 'en'} onClick={() => onSelectLang('en')}>{'EN'}</button>
              </div>
            </div>
            <button type="button" className="nav-drawer-row" role="switch" aria-checked={theme === 'dark'} onClick={onToggleTheme}>
              <span>{L('Giao diện tối', 'Dark mode')}</span>
              <span className="nav-drawer-switch" aria-hidden="true" />
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
};
