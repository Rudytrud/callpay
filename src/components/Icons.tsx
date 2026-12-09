/** One icon set: 24px grid, 1.6 stroke, round joins. */
type Props = { size?: number; className?: string };
const base = (size: number) => ({
  width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6,
  strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true,
});

export const ArrowRight = ({ size = 18, className }: Props) => (
  <svg {...base(size)} className={className}><path d="M4 12h15M13 6l6 6-6 6" /></svg>
);
export const Megaphone = ({ size = 26, className }: Props) => (
  <svg {...base(size)} className={className}><path d="M4 10v4a1 1 0 0 0 1 1h2l8 4V5L7 9H5a1 1 0 0 0-1 1Z" /><path d="M18.5 9a4 4 0 0 1 0 6" /><path d="M8 15.5 9 20" /></svg>
);
export const Sprout = ({ size = 26, className }: Props) => (
  <svg {...base(size)} className={className}><path d="M12 21v-9" /><path d="M12 12c0-4 2.5-7 7-7 0 4.5-2.5 7-7 7Z" /><path d="M12 15c0-3-2-5-6-5 0 3.5 2 5 6 5Z" /></svg>
);
export const Coins = ({ size = 26, className }: Props) => (
  <svg {...base(size)} className={className}><ellipse cx="12" cy="7" rx="7" ry="3" /><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7" /><path d="M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" /></svg>
);
export const Repeat = ({ size = 26, className }: Props) => (
  <svg {...base(size)} className={className}><path d="M17 3l3 3-3 3" /><path d="M4 11V9a3 3 0 0 1 3-3h13" /><path d="M7 21l-3-3 3-3" /><path d="M20 13v2a3 3 0 0 1-3 3H4" /></svg>
);
export const Wallet = ({ size = 26, className }: Props) => (
  <svg {...base(size)} className={className}><path d="M4 7a2 2 0 0 1 2-2h11v4" /><path d="M4 7v10a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H6a2 2 0 0 1-2-2Z" /><path d="M16.5 14h.01" /></svg>
);
export const Check = ({ size = 18, className }: Props) => (
  <svg {...base(size)} className={className}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);
export const Cross = ({ size = 18, className }: Props) => (
  <svg {...base(size)} className={className}><path d="M6 6l12 12M18 6 6 18" /></svg>
);
export const Dash = ({ size = 18, className }: Props) => (
  <svg {...base(size)} className={className}><path d="M6 12h12" /></svg>
);
export const External = ({ size = 15, className }: Props) => (
  <svg {...base(size)} className={className}><path d="M9 5H5v14h14v-4" /><path d="M13 5h6v6" /><path d="M19 5l-8 8" /></svg>
);
export const Menu = ({ size = 22, className }: Props) => (
  <svg {...base(size)} className={className}><path d="M4 8h16M4 16h16" /></svg>
);
