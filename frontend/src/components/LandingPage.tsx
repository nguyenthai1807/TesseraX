import React from 'react';
import type { Lang, ThemeMode } from '../types/cutting';
import { DICT } from '../i18n/translations';
import { pick } from '../i18n/text';
import { FabricCutHero } from './FabricCutHero';
import { ScrollCodeShowcase } from './ScrollCodeShowcase';

interface LandingPageProps {
  lang: Lang;
  theme: ThemeMode;
  onJumpToSection: (sectionId: 'plan' | 'demo') => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  lang,
  theme,
  onJumpToSection,
}) => {
  const t = DICT[lang];
  const L = pick(lang);

  return (
    <div className="landing-wrap">
      {/* ===== SECTION 1: HERO (Crisp & Minimal) ===== */}
      <section id="sec-home" className="hero-showcase hero-compact">
        <div className="hero-content">
          <span className="hero-eyebrow">{t.heroEyebrow}</span>
          <FabricCutHero lang={lang} theme={theme} />
          <h1 className="hero-headline">
            <span className="thin">{t.heroThin}</span>
            {t.heroBold}
          </h1>
          <div className="hero-cta-row">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={() => onJumpToSection('plan')}
            >
              {L('Bắt đầu tính vải', 'Start planning')} →
            </button>
            <button
              type="button"
              className="btn btn-lg"
              onClick={() => onJumpToSection('demo')}
            >
              {L('Xem thử tương tác', 'Interactive Demo')}
            </button>
          </div>
        </div>
      </section>

      {/* ===== PARTNERS STRIP (Clean Logos Only) ===== */}
      <section id="partners" className="landing-section" style={{ paddingTop: 8, paddingBottom: 16 }}>
        <div className="partner-band">
          <div className="partner-logo-grid">
            <a
              className="partner-logo-card"
              href="https://ppj-group.com.vn/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={L('Website PPJ Group', 'PPJ Group website')}
            >
              <img src="/logos/partner-ppj.png" alt="PPJ Group" />
            </a>
            <a
              className="partner-logo-card"
              href="https://www.facebook.com/IUVNUHCMC/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={L('Facebook Trường Đại học Quốc tế (IU)', 'International University (IU)')}
            >
              <img src="/logos/partner-iu.png" alt={L('Đại học Quốc tế (IU)', 'International University (IU)')} />
            </a>
            <a
              className="partner-logo-card"
              href="https://www.facebook.com/UIT.Fanpage"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={L('Facebook Trường Đại học Công nghệ Thông tin (UIT)', 'University of Information Technology (UIT)')}
            >
              <img src="/logos/partner-1.png" alt={L('Đại học Công nghệ Thông tin (UIT)', 'University of Information Technology (UIT)')} />
            </a>
          </div>
        </div>
      </section>

      {/* ===== SECTION 2: INNATE-STYLE STICKY SCROLL + CODE SHOWCASE ===== */}
      <ScrollCodeShowcase lang={lang} />
    </div>
  );
};
