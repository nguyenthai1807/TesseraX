import React, { useMemo, useState } from 'react';
import type { ActiveTab, Lang } from '../types/cutting';
import { pick } from '../i18n/text';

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

const RELEASES_URL = 'https://github.com/nguyenthai1807/TesseraX/releases';
const WIN_ASSET_PATH = '/downloads/TesseraX-2.0.0-win-x64.exe';
const WIN_SAVE_NAME = 'TesseraX-win-x64.exe';
const WIN_RELEASE_URL = 'https://github.com/nguyenthai1807/TesseraX/releases/download/v2.0.0/TesseraX-2.0.0-win-x64.exe';

async function resolveWindowsDownloadUrl(): Promise<string> {
  try {
    const res = await fetch(WIN_ASSET_PATH, { method: 'HEAD', cache: 'no-store' });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && !contentType.includes('text/html')) {
      return WIN_ASSET_PATH;
    }
  } catch {
    // Fall back to GitHub Releases when local /downloads/ is unavailable
  }
  return WIN_RELEASE_URL;
}

export const DownloadPage: React.FC<DownloadPageProps> = ({ lang, onNavigate }) => {
  const L = pick(lang);
  const detected = useMemo(() => detectPlatform(), []);
  const [selected, setSelected] = useState<PlatformKey>('windows');
  const [notice, setNotice] = useState<string | null>(null);

  const platforms: {
    key: PlatformKey;
    name: string;
    arch: string;
    size: string;
    req: string;
    ready: boolean;
    icon: React.ReactNode;
  }[] = [
    {
      key: 'windows',
      name: L('Windows', 'Windows'),
      arch: L('Windows 10 / 11 (64-bit) · Mở chạy ngay', 'Windows 10 / 11 (64-bit) · Ready to run'),
      size: L('14,5 MB', '14.5 MB'),
      req: L('Windows 10 / 11 trở lên', 'Windows 10 / 11 or later'),
      ready: true,
      icon: (
        <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M3 5.55 10.35 4.5v7.1H3V5.55Zm0 12.9 7.35 1.05v-7.05H3v6Zm8.25 1.18L21 21v-8.55h-9.75v7.18Zm0-15.26v7.23H21V3l-9.75 1.37Z" />
        </svg>
      ),
    },
    {
      key: 'macos',
      name: L('macOS', 'macOS'),
      arch: L('Chip Apple M & Intel', 'Apple M-series & Intel'),
      size: L('Đang phát triển', 'In development'),
      req: L('macOS 13 trở lên', 'macOS 13 or later'),
      ready: false,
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
      size: L('Đang phát triển', 'In development'),
      req: L('Ubuntu 22.04 LTS trở lên', 'Ubuntu 22.04 LTS or later'),
      ready: false,
      icon: (
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="14" rx="2.5" />
          <path d="M8 20h8M12 18v2M7.5 9.5l2.5 2-2.5 2M12.5 13.5h4" />
        </svg>
      ),
    },
  ];

  const windowsPlatform = platforms[0];

  const handleDownloadWindows = async () => {
    setSelected('windows');
    const targetUrl = await resolveWindowsDownloadUrl();
    const a = document.createElement('a');
    a.href = targetUrl;
    a.download = WIN_SAVE_NAME;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setNotice(
      L(
        `Đang tải ${WIN_SAVE_NAME} (${windowsPlatform.size}). Tải xong bạn nhấp đúp để mở ngay TesseraX.`,
        `Downloading ${WIN_SAVE_NAME} (${windowsPlatform.size}). Double-click the file when finished to open TesseraX.`
      )
    );
  };

  return (
    <div className="download-page">
      <section className="download-hero">
        <span className="flow-eyebrow">{L('06 · TẢI VỀ MÁY TÍNH', '06 · DESKTOP APP')}</span>

        <h2 className="download-title">
          {L('Tải TesseraX cho ', 'Download TesseraX for ')}
          <span className="download-title-accent">{L('máy tính phòng cắt.', 'your computer.')}</span>
        </h2>

        <p className="download-lead">
          {L(
            'Dùng trực tiếp trên máy tính tại xưởng ngay cả khi không có mạng Internet.',
            'Run TesseraX directly on your cutting-room computer, even without an Internet connection.'
          )}
        </p>

        <div className="download-hero-actions">
          <button
            type="button"
            className="btn btn-primary download-primary-cta"
            onClick={handleDownloadWindows}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v12m0 0-4.5-4.5M12 15l4.5-4.5M4 19h16" />
            </svg>
            <span>{L('Tải xuống cho Windows', 'Download for Windows')}</span>
          </button>

          <button
            type="button"
            className="btn download-secondary-cta"
            onClick={() => onNavigate('plan')}
          >
            {L('Dùng ngay trên web', 'Use on the web')}
          </button>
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
                {L('Mở GitHub Releases', 'Open GitHub Releases')}
              </a>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setNotice(null)}
              >
                {L('Đóng', 'Close')}
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="download-platforms" aria-label={L('Chọn hệ điều hành', 'Choose operating system')}>
        {platforms.map((plat) => {
          const isRecommended = plat.ready && detected === 'windows';
          const isSelected = plat.key === selected;
          return (
            <article
              key={plat.key}
              className={`download-card ${isSelected && plat.ready ? 'selected' : ''} ${!plat.ready ? 'is-dev' : ''}`}
              onClick={() => plat.ready && setSelected(plat.key)}
            >
              <div className="download-card-top">
                <div className="download-card-icon">{plat.icon}</div>
                {isRecommended && (
                  <span className="download-rec-badge">
                    {L('Sẵn sàng tải ngay', 'Ready now')}
                  </span>
                )}
              </div>

              <h3 className="download-card-name">{plat.name}</h3>
              <p className="download-card-arch">{plat.arch}</p>

              <dl className="download-card-specs">
                <div>
                  <dt>{L('Trạng thái / Dung lượng', 'Status / Size')}</dt>
                  <dd>{plat.size}</dd>
                </div>
                <div>
                  <dt>{L('Hệ điều hành', 'System')}</dt>
                  <dd>{plat.req}</dd>
                </div>
              </dl>

              {plat.ready ? (
                <button
                  type="button"
                  className="btn download-card-btn btn-navy"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDownloadWindows();
                  }}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 3v12m0 0-4.5-4.5M12 15l4.5-4.5M4 19h16" />
                  </svg>
                  <span>{L('Tải bản Windows', 'Download Windows')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="btn download-card-btn"
                  disabled
                >
                  <span>{L('Đang phát triển', 'In development')}</span>
                </button>
              )}
            </article>
          );
        })}
      </section>
    </div>
  );
};
