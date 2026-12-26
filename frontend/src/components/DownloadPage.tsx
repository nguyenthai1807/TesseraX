import React, { useMemo, useState } from 'react';
import type { ActiveTab, Lang } from '../types/cutting';
import { pick } from '../i18n/text';
import { TesseraXLogo } from './BrandLogo';

interface DownloadPageProps {
  lang: Lang;
  onNavigate: (tab: ActiveTab) => void;
}

type PlatformKey = 'windows' | 'macos' | 'linux';

function detectPlatform(): PlatformKey {
  if (typeof navigator === 'undefined') return 'windows';
  const ua = `${navigator.userAgent} ${navigator.platform || ''}`.toLowerCase();
  if (ua.includes('mac')) return 'macos';
  if (ua.includes('linux')) return 'linux';
  return 'windows';
}

// shortcut: macOS (.dmg) and Linux (.AppImage) binaries require macOS/Linux build hosts; Windows .exe checks local /downloads/ first and falls back to GitHub Releases v2.0.0
const RELEASES_URL = 'https://github.com/nguyenthai1807/TesseraX/releases';
const WIN_FILE_NAME = 'TesseraX-2.0.0-win-x64.exe';
const WIN_LOCAL_URL = `/downloads/${WIN_FILE_NAME}`;
const WIN_RELEASE_URL = `https://github.com/nguyenthai1807/TesseraX/releases/download/v2.0.0/${WIN_FILE_NAME}`;

async function resolveWindowsDownloadUrl(): Promise<string> {
  try {
    const res = await fetch(WIN_LOCAL_URL, { method: 'HEAD', cache: 'no-store' });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && !contentType.includes('text/html')) {
      return WIN_LOCAL_URL;
    }
  } catch {
    // Fall back to GitHub Releases when local /downloads/ is unavailable
  }
  return WIN_RELEASE_URL;
}

export const DownloadPage: React.FC<DownloadPageProps> = ({ lang, onNavigate }) => {
  const L = pick(lang);
  const detected = useMemo(() => detectPlatform(), []);
  const [selected, setSelected] = useState<PlatformKey>(detected);
  const [notice, setNotice] = useState<string | null>(null);

  const platforms: {
    key: PlatformKey;
    name: string;
    arch: string;
    size: string;
    req: string;
    downloadUrl: string | null;
    fileName: string | null;
    icon: React.ReactNode;
  }[] = [
    {
      key: 'windows',
      name: L('Windows', 'Windows'),
      arch: L('Windows 10 / 11 (64-bit) · Chạy ngay', 'Windows 10 / 11 (64-bit) · Standalone'),
      size: L('14,5 MB', '14.5 MB'),
      req: L('Windows 10 / 11 trở lên', 'Windows 10 / 11 or later'),
      downloadUrl: WIN_LOCAL_URL,
      fileName: WIN_FILE_NAME,
      icon: (
        <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M3 5.55 10.35 4.5v7.1H3V5.55Zm0 12.9 7.35 1.05v-7.05H3v6Zm8.25 1.18L21 21v-8.55h-9.75v7.18Zm0-15.26v7.23H21V3l-9.75 1.37Z" />
        </svg>
      ),
    },
    {
      key: 'macos',
      name: L('macOS', 'macOS'),
      arch: L('macOS Sequoia · Sonoma · Ventura (Chip Apple M & Intel)', 'macOS Sequoia · Sonoma · Ventura (Apple M-series & Intel)'),
      size: L('Đang chuẩn bị', 'Coming soon'),
      req: L('macOS 13 Ventura trở lên', 'macOS 13 Ventura or later'),
      downloadUrl: null,
      fileName: null,
      icon: (
        <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M16.36 12.7c.02 2.25 1.98 3 2 3.01-.02.05-.31 1.07-1.03 2.12-.62.91-1.27 1.82-2.29 1.84-1 .02-1.32-.59-2.46-.59-1.15 0-1.5.57-2.45.61-.98.04-1.73-.98-2.36-1.88-1.28-1.85-2.26-5.23-.95-7.51.65-1.13 1.82-1.85 3.08-1.87.96-.02 1.87.65 2.46.65.58 0 1.69-.8 2.85-.68.49.02 1.85.2 2.72 1.48-.07.04-1.62.95-1.57 2.82ZM14.5 6.84c.52-.63.87-1.5.77-2.37-.75.03-1.66.5-2.2 1.13-.48.55-.9 1.44-.79 2.29.84.07 1.7-.42 2.22-1.05Z" />
        </svg>
      ),
    },
    {
      key: 'linux',
      name: L('Linux', 'Linux'),
      arch: L('Ubuntu · Debian · Fedora (64-bit)', 'Ubuntu · Debian · Fedora (64-bit)'),
      size: L('Đang chuẩn bị', 'Coming soon'),
      req: L('Ubuntu 22.04 / 24.04 LTS, Debian 12, Fedora 39+', 'Ubuntu 22.04 / 24.04 LTS, Debian 12, Fedora 39+'),
      downloadUrl: null,
      fileName: null,
      icon: (
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="14" rx="2.5" />
          <path d="M8 20h8M12 18v2M7.5 9.5l2.5 2-2.5 2M12.5 13.5h4" />
        </svg>
      ),
    },
  ];

  const activePlatform = platforms.find((p) => p.key === selected) ?? platforms[0];

  const handleDownloadClick = async (plat: (typeof platforms)[number]) => {
    setSelected(plat.key);
    if (plat.downloadUrl && plat.fileName) {
      const targetUrl = plat.key === 'windows' ? await resolveWindowsDownloadUrl() : plat.downloadUrl;
      const a = document.createElement('a');
      a.href = targetUrl;
      a.download = plat.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setNotice(
        L(
          `Đang tải xuống ${plat.fileName} (${plat.size}). Sau khi tải xong, bạn chỉ cần nhấp đúp để mở ứng dụng TesseraX.`,
          `Downloading ${plat.fileName} (${plat.size}). Once finished, double-click the file to launch TesseraX.`
        )
      );
      return;
    }
    setNotice(
      L(
        `Bản cài đặt cho ${plat.name} cần được đóng gói trực tiếp trên máy ${plat.name}. Hiện tại bản Windows đã sẵn sàng tải xuống ngay.`,
        `The ${plat.name} package must be built on a ${plat.name} host. The Windows build is ready to download now.`
      )
    );
  };

  const highlights = [
    {
      title: L('Chạy trực tiếp bộ giải C++17 trên máy', 'Native C++17 Engine Speed'),
      desc: L(
        'Tận dụng toàn bộ nhân CPU tại xưởng, không phụ thuộc mạng Internet và không độ trễ máy chủ.',
        'Uses all local CPU cores with zero network latency and full offline capability.'
      ),
    },
    {
      title: L('Bảo mật tuyệt đối mẫu rập doanh nghiệp', '100% Local Pattern Privacy'),
      desc: L(
        'Mọi hồ sơ rập và đơn hàng được xử lý khép kín trên máy tính xưởng may, không gửi ra ngoài.',
        'Every pattern file and order stays strictly on your factory workstation.'
      ),
    },
    {
      title: L('Xuất thẳng xuống bàn cắt CNC', 'Direct CNC Floor Export'),
      desc: L(
        'Lưu tệp sơ đồ JSON, bản vẽ SVG khổ lớn và in phiếu bàn trải chỉ với một cú nhấp chuột.',
        'Save cutting JSON, full-scale SVG markers, and print spread sheets in one click.'
      ),
    },
  ];

  return (
    <main className="download-page">
      <section className="download-hero">
        <div className="download-eyebrow">
          <TesseraXLogo size={20} />
          <span>{L('TESSERAX · PHIÊN BẢN 2.0', 'TESSERAX · VERSION 2.0')}</span>
        </div>

        <h1 className="download-title">
          {L('Tải TesseraX cho ', 'Download TesseraX for ')}
          <span className="download-title-accent">{L('máy tính xưởng may.', 'your computer.')}</span>
        </h1>

        <p className="download-lead">
          {L(
            'Ứng dụng nhẹ, hoạt động hoàn toàn ngoại tuyến với bộ giải giác sơ đồ chính xác 0,01 mm và giao diện đồng nhất trên Windows, macOS và Linux.',
            'A fast, offline-ready application powered by our 0.01 mm nesting engine across Windows, macOS, and Linux.'
          )}
        </p>

        <div className="download-hero-actions">
          <button
            type="button"
            className="btn btn-primary download-primary-cta"
            onClick={() => handleDownloadClick(activePlatform)}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v12m0 0-4.5-4.5M12 15l4.5-4.5M4 19h16" />
            </svg>
            <span>
              {L(`Tải xuống cho ${activePlatform.name}`, `Download for ${activePlatform.name}`)}
            </span>
          </button>

          <button
            type="button"
            className="btn download-secondary-cta"
            onClick={() => onNavigate('plan')}
          >
            {L('Dùng ngay trên trình duyệt', 'Use in Browser Now')}
          </button>
        </div>

        <div className="download-meta-line">
          <span>{activePlatform.size}</span>
          <span aria-hidden="true">·</span>
          <span>{activePlatform.req}</span>
        </div>

        {notice && (
          <div className="download-notice" role="status">
            <p>{notice}</p>
            <div className="download-notice-actions">
              <a
                href={RELEASES_URL}
                target="_blank"
                rel="noreferrer"
                className="btn btn-sm btn-navy"
              >
                {L('Xem trang GitHub Releases →', 'Open GitHub Releases →')}
              </a>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setNotice(null)}
              >
                {L('Đóng thông báo', 'Dismiss')}
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="download-platforms" aria-label={L('Chọn hệ điều hành', 'Choose operating system')}>
        {platforms.map((plat) => {
          const isRecommended = plat.key === detected;
          const isSelected = plat.key === selected;
          return (
            <article
              key={plat.key}
              className={`download-card ${isSelected ? 'selected' : ''}`}
              onClick={() => setSelected(plat.key)}
            >
              <div className="download-card-top">
                <div className="download-card-icon">{plat.icon}</div>
                {isRecommended && (
                  <span className="download-rec-badge">
                    {L('Khuyên dùng cho máy bạn', 'Recommended for you')}
                  </span>
                )}
              </div>

              <h2 className="download-card-name">{plat.name}</h2>
              <p className="download-card-arch">{plat.arch}</p>

              <dl className="download-card-specs">
                <div>
                  <dt>{L('Dung lượng', 'Size')}</dt>
                  <dd>{plat.size}</dd>
                </div>
                <div>
                  <dt>{L('Yêu cầu phiên bản', 'OS Requirement')}</dt>
                  <dd>{plat.req}</dd>
                </div>
              </dl>

              <button
                type="button"
                className={`btn download-card-btn ${isSelected ? 'btn-navy' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  handleDownloadClick(plat);
                }}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 3v12m0 0-4.5-4.5M12 15l4.5-4.5M4 19h16" />
                </svg>
                <span>{L(`Tải bản ${plat.name}`, `Download ${plat.name}`)}</span>
              </button>
            </article>
          );
        })}
      </section>

      <section className="download-highlights" aria-label={L('Ưu điểm ứng dụng cài máy', 'App highlights')}>
        {highlights.map((item, i) => (
          <div key={i} className="download-highlight-card">
            <h3>{item.title}</h3>
            <p>{item.desc}</p>
          </div>
        ))}
      </section>
    </main>
  );
};
