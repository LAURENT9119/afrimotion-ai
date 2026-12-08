/**
 * Logo AfriMotion : un « A » formé de deux traits de pinceau, dont la barre est une
 * pellicule de film ; motif de tissu wax dans le losange, soleil couchant derrière.
 */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Logo AfriMotion">
      <defs>
        <linearGradient id="am-sun" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fde047" />
          <stop offset="1" stopColor="#f97316" />
        </linearGradient>
        <linearGradient id="am-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7c2d12" />
          <stop offset="1" stopColor="#431407" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="14" fill="url(#am-bg)" />
      <circle cx="44" cy="20" r="10" fill="url(#am-sun)" />
      {/* jambes du A : traits de pinceau */}
      <path d="M12 54 L30 10 Q32 6 34 10 L52 54" fill="none" stroke="#fff7ed" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      {/* barre du A : pellicule */}
      <rect x="17" y="34" width="30" height="9" rx="1.5" fill="#f97316" stroke="#fff7ed" strokeWidth="1.5" />
      {[20, 25, 30, 35, 40].map((x) => (
        <rect key={x} x={x} y="36.2" width="2.6" height="1.6" rx="0.4" fill="#431407" />
      ))}
      {[20, 25, 30, 35, 40].map((x) => (
        <rect key={`b${x}`} x={x} y="39.4" width="2.6" height="1.6" rx="0.4" fill="#431407" />
      ))}
      {/* motif wax au sommet */}
      <path d="M32 17 l3 5 h-6 z" fill="#facc15" />
    </svg>
  );
}
