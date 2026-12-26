import React from 'react';
import type { Lang } from '../types/cutting';
import { pick } from '../i18n/text';
import { TesseraXLogo } from './BrandLogo';

interface TrustShowcaseProps {
  lang: Lang;
}

const NOTICES_URL = 'https://github.com/nguyenthai1807/TesseraX/blob/main/THIRD_PARTY_NOTICES.md';

export const TrustShowcase: React.FC<TrustShowcaseProps> = ({ lang }) => {
  const L = pick(lang);

  const pillars = [
    {
      title: L('Bảo vệ dữ liệu cá nhân & mẫu rập', 'Personal data & pattern privacy'),
      desc: L(
        'Tệp rập và số liệu đơn hàng chỉ xử lý trong phiên làm việc riêng của bạn hoặc ngay trên máy tính xưởng, tự xóa khi đóng phiên và không chia sẻ chéo.',
        'Order files and garment patterns run only inside your isolated session or locally on desktop, clear on close, and are never shared across accounts.'
      ),
    },
    {
      title: L('Minh bạch AI (gắn nhãn & thông báo)', 'Transparent AI (labelled & disclosed)'),
      desc: L(
        'Trợ lý Tessy luôn gắn nhãn AI rõ ràng kèm thông báo có thể mắc sai sót. Kỹ sư rập vẫn là người kiểm tra và chốt bản cắt cuối cùng.',
        'Tessy is always labelled as an AI assistant with a clear mistake notice. Pattern engineers review and approve every final cutting sheet.'
      ),
    },
    {
      title: L('An toàn & không thiên lệch', 'Safe & unbiased'),
      desc: L(
        'Thuật toán xếp vải chỉ dựa trên hình học thực tế, kiểm tra chồng lấn 0,01 mm và không thiên vị theo cỡ S, M, L, XL hay khách hàng. Trợ lý không đọc dữ liệu tài khoản khác.',
        'Nesting relies purely on exact 0.01 mm geometry with no bias toward any garment size or client, and the assistant never accesses other accounts.'
      ),
    },
    {
      title: L('Tuân thủ giấy phép bên thứ ba', 'Third-party license compliance'),
      desc: L(
        'Mã nguồn TesseraX phát hành theo giấy phép MIT. Toàn bộ thư viện nguồn mở và phông chữ (React, Vite, FastAPI, Clipper2, Raleway, Roboto) đều ghi rõ trong ',
        'TesseraX is released under the MIT License. All open-source libraries and fonts (React, Vite, FastAPI, Clipper2, Raleway, Roboto) are listed in '
      ),
      linkText: 'THIRD_PARTY_NOTICES.md',
    },
  ];

  return (
    <section id="sec-trust" className="trust-band">
      <div className="trust-inner">
        <div className="trust-left">
          <div className="trust-eyebrow">
            <span className="trust-dot" aria-hidden="true" />
            <span>{L('07 · AI CÓ TRÁCH NHIỆM & TUÂN THỦ', '07 · RESPONSIBLE AI & COMPLIANCE')}</span>
          </div>
          <h2 className="trust-headline">
            {L(
              'Chúng tôi xếp sơ đồ, không bao giờ giữ mẫu rập của bạn.',
              'We nest your markers, never keep your patterns.'
            )}
          </h2>
          <p className="trust-lead">
            {L(
              'Bảo vệ dữ liệu xưởng may, minh bạch giới hạn AI và tuân thủ đầy đủ giấy phép nguồn mở là nguyên tắc cố định của TesseraX.',
              'Protecting factory data, stating AI limits clearly, and honouring open-source licenses are fixed rules in TesseraX.'
            )}
          </p>
          <div className="trust-badge-mark" aria-hidden="true">
            <TesseraXLogo size={34} />
          </div>
        </div>

        <div className="trust-cards-grid">
          {pillars.map((item) => (
            <article key={item.title} className="trust-card">
              <div className="trust-card-icon" aria-hidden="true">
                <span />
              </div>
              <h3>{item.title}</h3>
              <p>
                {item.desc}
                {item.linkText && (
                  <a
                    href={NOTICES_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="trust-inline-link"
                  >
                    {item.linkText}
                  </a>
                )}
                {item.linkText ? '.' : ''}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
};
