import React from 'react';

/**
 * Redesigned Top-Left TesseraX Brand Logo based on the user's hand-drawn Image 10:
 * Rounded soft square housing the signature stitched "× T ×" motif.
 */
export const TesseraXLogo: React.FC<{ size?: number }> = ({ size = 30 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
    className="tx-brand-svg"
  >
    <defs>
      <linearGradient id="txLogoGrad" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#1b3a63" />
        <stop offset="55%" stopColor="#071d3c" />
        <stop offset="100%" stopColor="#2c5385" />
      </linearGradient>
    </defs>
    {/* Soft rounded square (Image 10 outer frame) */}
    <rect x="3" y="3" width="58" height="58" rx="16" fill="url(#txLogoGrad)" />
    <rect
      x="6.5"
      y="6.5"
      width="51"
      height="51"
      rx="13"
      stroke="rgba(255,255,255,0.22)"
      strokeWidth="1.4"
      strokeDasharray="4 3"
    />
    {/* Iconic top bar + vertical stem of T */}
    <path d="M15 20 H49" stroke="#ffffff" strokeWidth="4.2" strokeLinecap="round" />
    <path d="M32 20 V49" stroke="#ffffff" strokeWidth="4.2" strokeLinecap="round" />
    {/* Left × stitch */}
    <path d="M16.5 31.5 L24.5 39.5 M24.5 31.5 L16.5 39.5" stroke="#e2ecf8" strokeWidth="3.2" strokeLinecap="round" />
    {/* Right × stitch with subtle crimson accent */}
    <path d="M39.5 31.5 L47.5 39.5 M47.5 31.5 L39.5 39.5" stroke="#f87171" strokeWidth="3.2" strokeLinecap="round" />
  </svg>
);

/**
 * Grok-style glossy 3D tilted denim-blue sphere button avatar (Image 1 + Image 2):
 * Features the brand's signature tilted "× T ×" face on a tactile jean-blue orb.
 */
export const DenimBotOrbAvatar: React.FC<{ size?: number }> = ({ size = 56 }) => (
  <svg width={size} height={size} viewBox="0 0 88 88" fill="none" aria-hidden="true">
    <defs>
      <radialGradient id="denimOrbGrad" cx="35%" cy="28%" r="72%">
        <stop offset="0%" stopColor="#7fa6d1" />
        <stop offset="42%" stopColor="#416b9c" />
        <stop offset="82%" stopColor="#234269" />
        <stop offset="100%" stopColor="#122742" />
      </radialGradient>
      <radialGradient id="orbHighlight" cx="30%" cy="22%" r="35%">
        <stop offset="0%" stopColor="rgba(255,255,255,0.55)" />
        <stop offset="100%" stopColor="rgba(255,255,255,0)" />
      </radialGradient>
    </defs>
    {/* Subtle denim outer rim */}
    <circle cx="44" cy="44" r="42" fill="url(#denimOrbGrad)" stroke="rgba(255,255,255,0.55)" strokeWidth="2" />
    {/* Glossy specular highlight like Grok sphere */}
    <circle cx="44" cy="44" r="41" fill="url(#orbHighlight)" />
    {/* Subtle jean stitch curve */}
    <circle cx="44" cy="44" r="37" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" strokeDasharray="4 4" />
    {/* Tilted signature × T × face (Image 2) */}
    <g transform="rotate(-12 44 44)">
      <path d="M23 33 Q44 27 65 33" stroke="#0c1b30" strokeWidth="4.4" strokeLinecap="round" />
      <path d="M44 31 Q46 44 44 57" stroke="#0c1b30" strokeWidth="4.2" strokeLinecap="round" />
      <path d="M26 42 L35 50 M35 42 L26 50" stroke="#0c1b30" strokeWidth="3.8" strokeLinecap="round" />
      <path d="M53 41 L62 49 M62 41 L53 49" stroke="#0c1b30" strokeWidth="3.8" strokeLinecap="round" />
    </g>
  </svg>
);
