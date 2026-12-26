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
      title: L('Mẫu rập ở lại máy bạn', 'Patterns stay with you'),
      desc: L(
        'Tệp rập và số lượng đơn hàng chỉ xử lý trong phiên làm việc riêng của bạn rồi tự xóa khi đóng trang.',
        'Order counts and pattern files run inside your isolated session and clear when you close the page.'
      ),
    },
    {
      title: L('Tự kiểm tra từng milimét', 'Checked down to 0.01 mm'),
      desc: L(
        'Mỗi sơ đồ đều được đối chiếu mép vải, chiều canh sợi và đủ số mảnh trước khi xuất tệp cắt.',
        'Every marker is checked against fabric edges, grain direction, and exact piece counts before export.'
      ),
    },
    {
      title: L('Đề xuất, không khóa tay', 'Suggests, never locks you in'),
      desc: L(
        'TesseraX gợi ý sẵn các phương án tiết kiệm vải. Người làm rập vẫn tự kéo, khóa mảnh và chốt bản cuối.',
        'TesseraX suggests fabric-saving plans while your pattern maker drags, locks pieces, and approves the final cut.'
      ),
    },
    {
      title: L('Trợ lý AI nói rõ giới hạn', 'AI with clear limits'),
      desc: L(
        'Tessy được gắn nhãn AI, có thể mắc sai sót và không đọc được dữ liệu từ tài khoản khác.',
        'Tessy is labelled as an AI assistant, can make mistakes, and cannot read data from any other account.'
      ),
    },
  ];

  return (
    <section id="sec-trust" className="trust-band">
      <div className="trust-inner">
        <div className="trust-left">
          <div className="trust-eyebrow">
            <span className="trust-dot" aria-hidden="true" />
            <span>{L('06 · RIÊNG TƯ TỪ THIẾT KẾ', '06 · PRIVACY BY DESIGN')}</span>
          </div>
          <h2 className="trust-headline">
            {L(
              'Chúng tôi xếp sơ đồ, không bao giờ giữ mẫu rập của bạn.',
              'We nest your markers, never keep your patterns.'
            )}
          </h2>
          <p className="trust-lead">
            {L(
              'Phần mềm cho xưởng may phải giữ kín mẫu thiết kế của xưởng. Đây là nguyên tắc cố định của TesseraX.',
              'Software for garment factories must protect your designs. This is a fixed rule in TesseraX.'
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
