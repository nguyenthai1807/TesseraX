import React from 'react';
import type { Lang } from '../types/cutting';
import { pick } from '../i18n/text';
import { TesseraXLogo } from './BrandLogo';

interface SiteFooterProps {
  lang: Lang;
  onScrollTop?: () => void;
}

export const SiteFooter: React.FC<SiteFooterProps> = ({ lang, onScrollTop }) => {
  const L = pick(lang);

  return (
    <footer className="minimal-innate-footer">
      <div className="minimal-footer-inner">
        <button
          type="button"
          className="minimal-footer-brand"
          onClick={() => (onScrollTop ? onScrollTop() : window.scrollTo({ top: 0, behavior: 'smooth' }))}
          aria-label={L('Về đầu trang TesseraX', 'Back to top of TesseraX')}
        >
          <TesseraXLogo size={24} />
          <span>TesseraX</span>
        </button>

        <div className="minimal-footer-credit">
          <span>{L('Phát triển bởi', 'Built by')}</span>
          <a
            href="https://github.com/nguyenthai1807/TesseraX"
            target="_blank"
            rel="noopener noreferrer"
            className="minimal-credit-mark"
          >
            <TesseraXLogo size={18} />
            <strong>{'TESSERAX'}</strong>
          </a>
        </div>
      </div>
    </footer>
  );
};
