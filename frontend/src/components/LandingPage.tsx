import React from 'react';
import type { Lang, ThemeMode } from '../types/cutting';
import { DICT } from '../i18n/translations';
import { pick } from '../i18n/text';
import { FabricCutHero } from './FabricCutHero';
import { ScrollCodeShowcase } from './ScrollCodeShowcase';
import { AlgorithmExplainer } from './AlgorithmExplainer';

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
      {/* ===== HERO: Fits cleanly on first screen (woven TesseraX + headline + CTAs visible immediately) ===== */}
      <section id="sec-home" className="hero-showcase hero-first-fold">
        <div className="hero-content">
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
              {L('Bắt đầu tính vải', 'Start planning')}
            </button>
            <button
              type="button"
              className="btn btn-lg"
              onClick={() => onJumpToSection('demo')}
            >
              {L('Xem demo trang web', 'Watch web demo')}
            </button>
          </div>
        </div>
      </section>

      {/* ===== 01 · CÁCH HOẠT ĐỘNG (Innate-style Scroll + Code Showcase) ===== */}
      <ScrollCodeShowcase lang={lang} />

      {/* ===== 02 · THUẬT TOÁN XẾP VẢI (Visual Step-by-Step Example) ===== */}
      <AlgorithmExplainer lang={lang} />
    </div>
  );
};
