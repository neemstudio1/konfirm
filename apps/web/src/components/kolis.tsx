// Kolis : la mascotte de l'assistant. Un colis Konfirm avec un casque de support client.
export function Kolis({ size = 56, talking = false }: { size?: number; talking?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      aria-hidden
      className="shrink-0 overflow-visible"
    >
      {/* ombre */}
      <ellipse cx="40" cy="74" rx="20" ry="3.5" fill="rgb(10 17 46 / .18)" />
      <g className={talking ? 'k-anim k-talk' : 'k-anim k-idle'}>
        {/* casque : arceau */}
        <path
          d="M14 38c0-17 12-28 26-28s26 11 26 28"
          stroke="#0A112E"
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
        />
        {/* le colis */}
        <rect x="16" y="22" width="48" height="46" rx="10" fill="#FFC21A" />
        <path d="M16 34h48" stroke="#E0A400" strokeWidth="2.5" />
        <rect x="16" y="22" width="48" height="12" rx="6" fill="#F0B000" />
        <rect x="34" y="22" width="12" height="12" fill="#2C6BED" />
        <path d="M36 34l4 4 4-4" fill="#2C6BED" />
        {/* visage */}
        <g className="k-anim k-eyes">
          <ellipse cx="28.5" cy="47" rx="4" ry="5" fill="#0A112E" />
          <circle cx="30" cy="45.4" r="1.4" fill="#fff" />
          <ellipse cx="51.5" cy="47" rx="4" ry="5" fill="#0A112E" />
          <circle cx="53" cy="45.4" r="1.4" fill="#fff" />
        </g>
        <circle cx="23" cy="55" r="3" fill="#FF8A6B" opacity=".55" />
        <circle cx="57" cy="55" r="3" fill="#FF8A6B" opacity=".55" />
        <path
          d="M33 56c3 4 11 4 14 0"
          stroke="#0A112E"
          strokeWidth="2.6"
          fill="none"
          strokeLinecap="round"
        />
        {/* écouteurs et micro */}
        <rect x="8" y="34" width="10" height="16" rx="4" fill="#0A112E" />
        <rect x="62" y="34" width="10" height="16" rx="4" fill="#0A112E" />
        <path
          d="M13 50c0 10 6 14 14 14"
          stroke="#0A112E"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
        />
        <circle cx="28" cy="64" r="3.2" fill="#2C6BED" />
        {/* étiquette K */}
        <rect x="47" y="58" width="12" height="7" rx="2" fill="#fff" opacity=".9" />
        <text x="53" y="63.6" fontSize="6" fontWeight="900" fill="#0A112E" textAnchor="middle">
          K
        </text>
      </g>
    </svg>
  )
}
