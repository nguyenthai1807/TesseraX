import React from 'react';
import type { Lang } from '../types/cutting';
import { pick } from '../i18n/text';
import { TesseraXLogo } from './BrandLogo';

interface SiteFooterProps {
  lang: Lang;
  onScrollTop?: () => void;
}

const TEAM_MEMBERS: ReadonlyArray<{ name: { vi: string; en: string }; mssv: string }> = [
  { name: { vi: 'Cao Nguyên Thái', en: 'Cao Nguyen Thai' }, mssv: '26521830' },
  { name: { vi: 'Nguyễn Hoàng Vượng', en: 'Nguyen Hoang Vuong' }, mssv: '26522290' },
  { name: { vi: 'Nguyễn Đức Tiến', en: 'Nguyen Duc Tien' }, mssv: '26522011' },
  { name: { vi: 'Nguyễn Anh Quân', en: 'Nguyen Anh Quan' }, mssv: '26521687' },
];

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
          <span>{'TesseraX'}</span>
        </button>

        <div className="minimal-footer-credit">
          <span>{L('Phát triển bởi', 'Built by')}</span>
          <a
            href="https://github.com/nguyenthai1807/TesseraX"
            target="_blank"
            rel="noopener noreferrer"
            className="minimal-credit-mark"
          >
            <strong>{'UIT.CodongCanTinIU'}</strong>
          </a>
        </div>
      </div>

      <div className="minimal-footer-team" aria-label={L('Thành viên đội thi', 'Team members')}>
        <span className="minimal-footer-team-label">
          {L('Thành viên:', 'Team:')}
        </span>
        <ul className="minimal-footer-team-list">
          {TEAM_MEMBERS.map((member) => (
            <li key={member.mssv} className="minimal-footer-member">
              <span className="minimal-footer-member-name">{L(member.name.vi, member.name.en)}</span>
              <span className="minimal-footer-member-id">
                {L('MSSV:', 'ID:')} {member.mssv}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
};
