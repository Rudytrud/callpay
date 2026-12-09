/**
 * CallPay mark: a speech bubble with a signal rising from it.
 * Redrawn as vector from the approved artwork. If you have the original logo file, replace the
 * paths here and in LOGO_SVG below (the 3D rock reads the same source) to make it exact.
 */
export const LOGO_PATHS = {
  bubble:
    'M27 13.5c-9.4 0-17 6.2-17 14.2 0 3.6 1.6 6.9 4.2 9.4l-1.9 8.2 8.6-4.1c1.9.5 4 .8 6.1.8 9.4 0 17-6.2 17-14.3',
  arcs: ['M31 22.5a7 7 0 0 1 7 7', 'M31 15.5a14 14 0 0 1 14 14', 'M31 8.5a21 21 0 0 1 21 21'],
};

export function LogoMark({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 60 56" fill="none" className={className} aria-hidden="true">
      <path d={LOGO_PATHS.bubble} stroke="#F5F7FA" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" />
      {LOGO_PATHS.arcs.map((d) => (
        <path key={d} d={d} stroke="#49FF35" strokeWidth="4.4" strokeLinecap="round" />
      ))}
    </svg>
  );
}

export function Logo({ size = 34 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark size={size} />
      <span className="text-[1.45rem] font-semibold leading-none tracking-[-0.02em]">
        <span className="text-white">Call</span>
        <span className="text-green">Pay</span>
      </span>
    </span>
  );
}

export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -8 72 72" width="512" height="512" fill="none">
<path d="${LOGO_PATHS.bubble}" stroke="#F5F7FA" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
${LOGO_PATHS.arcs.map((d) => `<path d="${d}" stroke="#49FF35" stroke-width="4.8" stroke-linecap="round"/>`).join('')}
</svg>`;
