/**
 * The valley as a still image, drawn in SVG. It sits beneath the live scene: visible while the
 * 3D assets load, and the permanent backdrop when WebGL is unavailable.
 */
export function StaticValley() {
  return (
    <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="sv-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#050d17" />
          <stop offset="0.55" stopColor="#0c1c2f" />
          <stop offset="1" stopColor="#12263c" />
        </linearGradient>
        <radialGradient id="sv-sun" cx="0.6" cy="0.545" r="0.3" gradientTransform="scale(1 0.42) translate(0 0.75)">
          <stop offset="0" stopColor="#ff8a3c" stopOpacity="0.85" />
          <stop offset="0.45" stopColor="#c8502c" stopOpacity="0.3" />
          <stop offset="1" stopColor="#c8502c" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="sv-river" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#49ff35" />
          <stop offset="1" stopColor="#49ff35" stopOpacity="0.65" />
        </linearGradient>
        <filter id="sv-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="22" /></filter>
        <filter id="sv-soft"><feGaussianBlur stdDeviation="3" /></filter>
      </defs>
      <rect width="1600" height="900" fill="url(#sv-sky)" />
      <rect width="1600" height="900" fill="url(#sv-sun)" />
      <path d="M560 500 L700 430 L770 462 L850 400 L930 452 L1010 410 L1100 470 L1180 380 L1260 300 L1330 250 L1400 190 L1470 150 L1530 120 L1600 150 L1600 560 L560 560Z" fill="#101d2e" />
      <path d="M1330 250 L1400 190 L1470 150 L1530 120 L1600 150 L1600 200 L1540 170 L1490 205 L1440 215 L1395 262Z" fill="#7f8ea6" opacity="0.5" />
      <path d="M0 440 L120 380 L260 440 L420 470 L560 500 L700 520 L700 620 L0 620Z" fill="#0b1727" />
      <path d="M0 560 L300 520 L620 540 L860 520 L1100 545 L1600 500 L1600 900 L0 900Z" fill="#081421" />
      <g filter="url(#sv-glow)" opacity="0.75">
        <path d="M900 520 C860 545 1010 560 960 590 C900 630 1240 640 1250 690 C1260 760 960 770 1010 900" stroke="#49ff35" strokeWidth="70" fill="none" strokeLinecap="round" />
      </g>
      <path d="M902 520 C862 545 1012 560 962 590 C902 628 1150 640 1210 676 C1330 740 850 760 780 900 L1260 900 C1150 800 1500 740 1300 672 C1230 640 990 626 1000 592 C1030 560 880 545 906 520Z" fill="url(#sv-river)" />
      <path d="M0 640 C140 610 300 650 430 720 C520 770 640 800 760 900 L0 900Z" fill="#050c14" />
      <g fill="#060f19" filter="url(#sv-soft)">
        <path d="M40 650 l14 -70 l14 70z M90 640 l12 -58 l12 58z M10 660 l10 -44 l10 44z" />
      </g>
    </svg>
  );
}
