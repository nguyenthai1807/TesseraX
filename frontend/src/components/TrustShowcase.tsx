import React from 'react';
import type { Lang } from '../types/cutting';
import { pick } from '../i18n/text';
import { TesseraXLogo } from './BrandLogo';

interface TrustShowcaseProps {
  lang: Lang;
}

export const TrustShowcase: React.FC<TrustShowcaseProps> = ({ lang }) => {
  const L = pick(lang);

  const pillars = [
    {
      title: L('Mẫu rập ở lại xưởng', 'Patterns stay on site'),
      desc: L(
        'Hồ sơ rập và đơn hàng xử lý cô lập trên máy hoặc phiên riêng, tự giải phóng khi kết thúc — không chia sẻ chéo.',
        'Orders and pattern geometry run in isolated sessions or locally on desktop — never shared across factories.'
      ),
    },
    {
      title: L('Kiểm định độc lập 0,01 mm', '0.01 mm verification'),
      desc: L(
        'Mọi sơ đồ tự động kiểm tra chống chồng lấn, mép vải, chiều canh sợi và đủ 100% chi tiết trước khi cắt.',
        'Every marker is checked for overlaps, fabric edges, grain rules, and 100% exact quantities before cutting.'
      ),
    },
    {
      title: L('Đề xuất, không ép buộc', 'Suggests, never locks you in'),
      desc: L(
        'TesseraX đề xuất nhiều phương án minh bạch. Kỹ sư rập tự kéo chỉnh, khóa chi tiết và giữ quyết định cuối cùng.',
        'TesseraX proposes multiple plans. Technicians drag, lock key pieces, and always keep final sign-off.'
      ),
    },
    {
      title: L('AI minh bạch & có giới hạn', 'Transparent, bounded AI'),
      desc: L(
        'Trợ lý Tessy gắn nhãn AI rõ ràng, có thể mắc sai sót và không truy cập dữ liệu của tài khoản khác.',
        'Tessy is clearly labelled as AI, may make mistakes, and never accesses other accounts’ confidential data.'
      ),
    },
  ];

  return (
    <section id="sec-trust" className="trust-band">
      <div className="trust-inner">
        <div className="trust-left">
          <div className="trust-eyebrow">
            <span className="trust-dot" aria-hidden="true" />
            <span>{L('RIÊNG TƯ & AN TOÀN TỪ THIẾT KẾ', 'PRIVACY & SAFETY BY DESIGN')}</span>
          </div>
          <h2 className="trust-headline">
            {L(
              'Chúng tôi tối ưu sơ đồ, không bao giờ giữ mẫu rập của bạn.',
              'We optimise your markers, never keep your patterns.'
            )}
          </h2>
          <p className="trust-lead">
            {L(
              'Công cụ cho xưởng may phải bảo vệ bí mật mẫu rập. Đây là nguyên tắc sản phẩm, không phải tùy chọn.',
              'Factory software must protect pattern IP. This is a product principle, not an add-on.'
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
              <p>{item.desc}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
};
