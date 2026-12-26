import React, { useState } from 'react';
import type { ActiveTab, Lang } from '../types/cutting';
import type { BackendHealth } from '../services/apiClient';
import { pick } from '../i18n/text';
import { TesseraXLogo } from './BrandLogo';

type PolicyDocKey = 'privacy' | 'ai' | 'terms' | null;

interface SiteFooterProps {
  lang: Lang;
  backend: BackendHealth;
  useRemoteApi: boolean;
  onToggleRemoteApi: () => void;
  onNavigate: (tab: ActiveTab) => void;
  onAskTessy?: (question: string) => void;
}

export const SiteFooter: React.FC<SiteFooterProps> = ({
  lang,
  backend,
  useRemoteApi,
  onToggleRemoteApi,
  onNavigate,
  onAskTessy,
}) => {
  const L = pick(lang);
  const [policyModal, setPolicyModal] = useState<PolicyDocKey>(null);

  const policyContent: Record<Exclude<PolicyDocKey, null>, { title: string; items: string[] }> = {
    privacy: {
      title: L('Chính sách quyền riêng tư', 'Privacy Policy'),
      items: [
        L(
          'Mọi hồ sơ rập, thông số đơn hàng và sơ đồ cắt tải lên TesseraX đều được xử lý cô lập trong phiên làm việc riêng của từng doanh nghiệp.',
          'All pattern files, order counts, and cutting layouts uploaded to TesseraX are processed strictly within each company’s isolated session.'
        ),
        L(
          'Hệ thống không bán, không chia sẻ chéo mẫu thiết kế giữa các xưởng may và tự động giải phóng dữ liệu tạm sau khi kết thúc phiên.',
          'We never sell or share garment designs across factories, and temporary session files are automatically cleared when your session ends.'
        ),
        L(
          'Doanh nghiệp có thể vận hành hoàn toàn trên máy nội bộ mà không cần gửi mẫu rập ra ngoài mạng xưởng.',
          'Factories can also run calculations directly on local devices without transmitting pattern files off-site.'
        ),
      ],
    },
    ai: {
      title: L('AI an toàn, minh bạch & có trách nhiệm', 'Responsible, Transparent & Safe AI'),
      items: [
        L(
          'Gắn nhãn & Lưu ý sai sót: Trợ lý Tessy được gắn nhãn AI rõ ràng trong mọi hội thoại. Tessy là AI và có thể mắc sai sót — kỹ sư rập luôn kiểm tra lại số liệu và sơ đồ cắt trước khi đưa vào sản xuất (Human-in-the-loop).',
          'AI Labelling & Mistake Notice: Tessy is clearly labelled as an AI assistant across every conversation. Tessy can make mistakes — cutting engineers always review figures and layouts before production (Human-in-the-loop).'
        ),
        L(
          'Bảo vệ dữ liệu cá nhân: Hệ thống tự động che thông tin nhạy cảm (email, số điện thoại, khóa truy cập) ngay trên thiết bị trước khi xử lý; tệp rập được kiểm tra cục bộ và cô lập theo phiên.',
          'Personal Data Protection: Sensitive fields (emails, phone numbers, access keys) are automatically masked on-device before processing; pattern files are validated locally within an isolated session.'
        ),
        L(
          'An toàn & Ranh giới rõ ràng: Tessy chỉ hỗ trợ hướng dẫn sử dụng và giải thích kết quả, tự động từ chối yêu cầu truy cập dữ liệu tài khoản khác hoặc cấu hình bảo mật.',
          'Safety & Strict Boundaries: Tessy only explains usage and results, automatically refusing requests for other accounts’ data or system security settings.'
        ),
        L(
          'Không thiên lệch & Minh bạch thuật toán: Bộ giải giác sơ đồ thuần toán học hình học (Exact-NFP), không thiên vị theo cỡ S/M/L/XL hay khách hàng; luôn đề xuất nhiều phương án để kỹ sư tự chọn và kiểm định độc lập sai số 0,01 mm.',
          'Fairness & Non-Bias: Our marker engine relies purely on exact geometry (Exact-NFP) without bias toward any garment size or client, always presenting multiple transparent plans verified independently to 0.01 mm.'
        ),
      ],
    },
    terms: {
      title: L('Điều khoản sử dụng & Giấy phép nguồn mở', 'Terms of Use & Open-Source Licenses'),
      items: [
        L(
          'Mã nguồn TesseraX phát hành theo giấy phép MIT License (tệp LICENSE ở thư mục gốc).',
          'TesseraX source code is released under the MIT License (see LICENSE in repository root).'
        ),
        L(
          'Thư viện mã nguồn mở tương thích: React 19 & Vite 6 (MIT), Clipper2 (BSL-1.0), nlohmann/json (MIT), FastAPI (MIT), Uvicorn & NumPy (BSD-3-Clause), PyWebView (BSD-3-Clause), mẫu giao diện Open UI & Fragma UI (MIT).',
          'Compatible open-source libraries: React 19 & Vite 6 (MIT), Clipper2 (BSL-1.0), nlohmann/json (MIT), FastAPI (MIT), Uvicorn & NumPy (BSD-3-Clause), PyWebView (BSD-3-Clause), Open UI & Fragma UI patterns (MIT).'
        ),
        L(
          'Phông chữ: Raleway (SIL Open Font License 1.1) và Roboto (Apache License 2.0).',
          'Typography: Raleway (SIL Open Font License 1.1) and Roboto (Apache License 2.0).'
        ),
        L(
          'Chi tiết đầy đủ bản quyền bên thứ ba được ghi nhận tại THIRD_PARTY_NOTICES.md.',
          'Full third-party license attributions are documented in THIRD_PARTY_NOTICES.md.'
        ),
      ],
    },
  };

  const activeDoc = policyModal ? policyContent[policyModal] : null;

  return (
    <footer id="privacy" className="apple-dir-footer">
      <div className="apple-dir-inner">
        {/* Apple-style breadcrumb header */}
        <div className="apple-dir-crumb">
          <TesseraXLogo size={20} />
          <span className="crumb-sep" aria-hidden="true">›</span>
          <span>{L('Nền tảng giác sơ đồ & tối ưu mét vải cho xưởng may', 'Smart Marker Nesting & Fabric Optimisation')}</span>
        </div>

        {/* Clean 5-Column Apple Directory Grid */}
        <div className="apple-dir-grid">
          <div className="apple-dir-col">
            <h4>{L('Khám phá & Tính năng', 'Explore & Features')}</h4>
            <ul>
              <li><button type="button" onClick={() => onNavigate('home')}>{L('Trang chủ', 'Home')}</button></li>
              <li><button type="button" onClick={() => onNavigate('plan')}>{L('Tính vải & Kế hoạch', 'Cutting Plan')}</button></li>
              <li><button type="button" onClick={() => onNavigate('cad')}>{L('Bản vẽ sơ đồ', 'Marker Layout')}</button></li>
              <li><button type="button" onClick={() => onNavigate('ratio')}>{L('Phối cỡ S–XL', 'Size Mix')}</button></li>
              <li><button type="button" onClick={() => onNavigate('export')}>{L('Phiếu cắt & Xuất', 'Reports & Export')}</button></li>
              <li><button type="button" onClick={() => onNavigate('demo')}>{L('Xem thử cắt vải', 'Interactive Demo')}</button></li>
            </ul>
          </div>

          <div className="apple-dir-col">
            <h4>{L('Dành cho xưởng may', 'For Garment Factories')}</h4>
            <ul>
              <li><button type="button" onClick={() => onNavigate('plan')}>{L('Tối ưu mét vải đa cỡ', 'Multi-Size Fabric Savings')}</button></li>
              <li><button type="button" onClick={() => onNavigate('demo')}>{L('Vải in & kẻ sọc 1 chiều', 'One-Way & Striped Fabrics')}</button></li>
              <li><button type="button" onClick={() => onNavigate('cad')}>{L('Chỉnh tay & khóa chi tiết', 'Manual Editing & Locking')}</button></li>
              <li><button type="button" onClick={() => onNavigate('plan')}>{L('Kho 1.011 đơn hàng mẫu', '1,011 Sample Orders')}</button></li>
            </ul>
          </div>

          <div className="apple-dir-col">
            <h4>{L('Hỗ trợ & Cộng đồng', 'Support & Community')}</h4>
            <ul>
              <li>
                <button
                  type="button"
                  onClick={() => onAskTessy?.(L('Hướng dẫn bắt đầu sử dụng TesseraX', 'How to get started with TesseraX'))}
                >
                  {L('Hướng dẫn sử dụng nhanh', 'Quick Start Guide')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onAskTessy?.(L('Cách tối ưu mét vải cho đơn hàng nhiều cỡ', 'How to maximise fabric savings'))}
                >
                  {L('Hỏi trợ lý Tessy', 'Ask Tessy Assistant')}
                </button>
              </li>
              <li>
                <a href="https://github.com/nguyenthai1807/TesseraX" target="_blank" rel="noopener noreferrer">
                  GitHub TesseraX
                </a>
              </li>
              <li>
                <a
                  href="https://www.facebook.com/photo/?fbid=1653381776833680&set=a.557123889792813"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Facebook TesseraX
                </a>
              </li>
            </ul>
          </div>

          <div className="apple-dir-col">
            <h4>{L('Quyền riêng tư & An toàn', 'Privacy & Safety')}</h4>
            <ul>
              <li><button type="button" onClick={() => setPolicyModal('privacy')}>{L('Chính sách quyền riêng tư', 'Privacy Policy')}</button></li>
              <li><button type="button" onClick={() => setPolicyModal('privacy')}>{L('Bảo mật hồ sơ rập', 'Pattern Data Isolation')}</button></li>
              <li><button type="button" onClick={() => setPolicyModal('ai')}>{L('AI an toàn có trách nhiệm', 'Responsible AI')}</button></li>
              <li><button type="button" onClick={() => setPolicyModal('terms')}>{L('Điều khoản & Giấy phép', 'Terms & Licenses')}</button></li>
            </ul>
          </div>

          <div className="apple-dir-col">
            <h4>{L('Hệ thống & Phiên bản', 'System & Version')}</h4>
            <ul>
              <li>
                <button type="button" className="footer-engine-toggle" onClick={onToggleRemoteApi}>
                  <span className={`status-dot ${backend.connected && useRemoteApi ? '' : 'local'}`} />
                  <span>
                    {backend.connected && useRemoteApi
                      ? L('Động cơ: BE v10.1 (Đang kết nối)', 'Engine: BE v10.1 (Connected)')
                      : L('Động cơ: BE v10.1 (Chạy trên máy)', 'Engine: BE v10.1 (Local)')}
                  </span>
                </button>
              </li>
              <li><span className="footer-meta-item">{L('Độ chính xác kiểm định: 0,01 mm', 'Verification precision: 0.01 mm')}</span></li>
              <li><span className="footer-meta-item">{L('Thiết bị: Web · Máy tính · Điện thoại', 'Devices: Web · Desktop · Mobile')}</span></li>
            </ul>
          </div>
        </div>

        {/* Clean Apple-style bottom legal bar */}
        <div className="apple-dir-bottom">
          <div className="apple-dir-legal-row">
            <span>{L('Bản quyền © 2026 TesseraX Technologies. Bảo lưu mọi quyền.', 'Copyright © 2026 TesseraX Technologies. All rights reserved.')}</span>
            <div className="apple-dir-legal-links">
              <button type="button" onClick={() => setPolicyModal('privacy')}>{L('Chính sách quyền riêng tư', 'Privacy Policy')}</button>
              <span aria-hidden="true">|</span>
              <button type="button" onClick={() => setPolicyModal('terms')}>{L('Điều khoản sử dụng', 'Terms of Use')}</button>
              <span aria-hidden="true">|</span>
              <button type="button" onClick={() => setPolicyModal('ai')}>{L('An toàn AI', 'AI Safety')}</button>
              <span aria-hidden="true">|</span>
              <button type="button" onClick={onToggleRemoteApi}>
                {backend.connected && useRemoteApi ? 'BE v10.1 · Online' : 'BE v10.1 · Local'}
              </button>
            </div>
          </div>
          <span className="apple-dir-region">{L('Việt Nam', 'Vietnam')}</span>
        </div>
      </div>

      {/* Sleek Apple-style Frosted Modal Sheet for Policy Details */}
      {activeDoc && (
        <div
          className="policy-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={activeDoc.title}
          onClick={() => setPolicyModal(null)}
        >
          <div className="policy-modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="policy-modal-head">
              <h3>{activeDoc.title}</h3>
              <button
                type="button"
                className="demo-close-circle"
                onClick={() => setPolicyModal(null)}
                aria-label={L('Đóng', 'Close')}
              >
                ×
              </button>
            </div>
            <ul className="policy-modal-list">
              {activeDoc.items.map((line, idx) => (
                <li key={idx}>{line}</li>
              ))}
            </ul>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
              <button type="button" className="btn btn-navy btn-sm" onClick={() => setPolicyModal(null)}>
                {L('Đã hiểu', 'Done')}
              </button>
            </div>
          </div>
        </div>
      )}
    </footer>
  );
};
