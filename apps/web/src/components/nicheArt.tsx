// Illustration dédiée à chacune des 27 niches (bleu nuit + jaune + couleur propre à la niche)
import { cx } from './ui'

const N = 'rgb(var(--navy))',
  G = 'rgb(var(--gold))',
  S = 'rgb(var(--surface))',
  R = 'rgb(var(--neg))'
export const NICHE_HUE: Record<string, number> = {
  'Auto et Moto': 215,
  'Santé et Bien-être': 350,
  'Beauté et Soins personnels': 330,
  'Mode et Accessoires': 280,
  'Technologie et Gadgets': 200,
  'Maison et Décoration': 25,
  'Cuisine et Alimentation': 12,
  'Entretien et Nettoyage': 185,
  'Salle de bain et Hygiène': 195,
  'Bébés et Petite enfance': 45,
  'Maternité et Grossesse': 340,
  'Parents et Famille': 260,
  'Sport et Fitness': 228,
  'Sommeil et Confort': 250,
  'Seniors et Mobilité': 160,
  'Voyage et Mobilité': 205,
  'Sécurité et Protection': 222,
  'Bricolage et Outillage': 35,
  'Création de Contenu': 300,
  'Jeux et Divertissement': 268,
  'Bureau et Business': 210,
  'Agriculture, Jardin et Élevage': 120,
  'Anti-nuisibles': 80,
  'Couple et Intimité': 345,
  'Animaux de compagnie': 28,
  'Éducation et Apprentissage': 240,
  'Énergie et Autonomie': 140,
}
export const nicheHue = (n: string) => NICHE_HUE[n] ?? 220
export const nicheColor = (n: string) => `hsl(${nicheHue(n)} 68% 48%)`
const HEART = 'M0 12C-16 2-18-8-12-13C-7-17-2-14 0-9C2-14 7-17 12-13C18-8 16 2 0 12Z'
const spark = (x: number, y: number, s = 1) => (
  <path
    d={`M${x} ${y - 6 * s}l${1.6 * s} ${4.4 * s} ${4.4 * s} ${1.6 * s}-${4.4 * s} ${1.6 * s}-${1.6 * s} ${4.4 * s}-${1.6 * s}-${4.4 * s}-${4.4 * s}-${1.6 * s} ${4.4 * s}-${1.6 * s}Z`}
    fill={G}
  />
)

function draw(n: string, A: string) {
  switch (n) {
    case 'Auto et Moto':
      return (
        <g>
          <path d="M10 52v-9l9-3 7-11h24l9 11 11 3v9Z" fill={N} />
          <path d="M29 31h8v9H23Z" fill={S} opacity=".85" />
          <path d="M40 31h8l6 9H40Z" fill={S} opacity=".85" />
          <circle cx="24" cy="53" r="7" fill={S} stroke={N} strokeWidth="4" />
          <circle cx="56" cy="53" r="7" fill={S} stroke={N} strokeWidth="4" />
          <circle cx="66" cy="45" r="2.5" fill={G} />
          <path
            d="M6 60h68"
            stroke={A}
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray="8 6"
          />
        </g>
      )
    case 'Santé et Bien-être':
      return (
        <g>
          <path
            d="M40 66C16 52 10 38 15 28c5-10 19-12 25-2 6-10 20-8 25 2 5 10-1 24-25 38Z"
            fill={A}
          />
          <path
            d="M10 42h14l5-10 7 18 5-13 4 5h25"
            stroke={N}
            strokeWidth="4.5"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {spark(64, 16)}
        </g>
      )
    case 'Beauté et Soins personnels':
      return (
        <g>
          <rect x="12" y="42" width="32" height="22" rx="6" fill={N} />
          <rect x="10" y="34" width="36" height="10" rx="4" fill={A} />
          <path d="M18 52h20" stroke={S} strokeWidth="3" strokeLinecap="round" opacity=".6" />
          <rect x="52" y="44" width="14" height="20" rx="3" fill={N} />
          <rect x="54" y="32" width="10" height="13" rx="2" fill={A} />
          <path d="M54 32l10-8v8Z" fill={A} />
          {spark(28, 18, 1.2)}
        </g>
      )
    case 'Mode et Accessoires':
      return (
        <g>
          <path d="M28 32c0-14 24-14 24 0" stroke={N} strokeWidth="4.5" fill="none" />
          <path d="M14 32h52l-5 34H19Z" fill={N} />
          <path d="M14 32h52l-3 10H17Z" fill={A} />
          <rect x="35" y="39" width="10" height="8" rx="2.5" fill={G} />
          {spark(66, 18)}
        </g>
      )
    case 'Technologie et Gadgets':
      return (
        <g>
          <rect x="18" y="12" width="28" height="52" rx="7" fill={N} />
          <rect x="22" y="19" width="20" height="36" rx="2.5" fill={A} opacity=".9" />
          <circle cx="32" cy="59" r="2" fill={S} />
          <path d="M27 30h10M27 37h7" stroke={S} strokeWidth="3" strokeLinecap="round" />
          <path
            d="M54 24a10 10 0 0 1 0 14M60 18a18 18 0 0 1 0 26"
            stroke={G}
            strokeWidth="4"
            fill="none"
            strokeLinecap="round"
          />
          <circle cx="60" cy="56" r="6" fill={S} stroke={N} strokeWidth="3" />
          <rect x="58" y="60" width="4" height="9" rx="2" fill={N} />
        </g>
      )
    case 'Maison et Décoration':
      return (
        <g>
          <rect x="50" y="18" width="6" height="14" fill={N} />
          <rect x="18" y="36" width="44" height="30" rx="2" fill={N} />
          <path
            d="M10 40 40 15l30 25"
            stroke={A}
            strokeWidth="6"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="34" y="47" width="12" height="19" rx="2" fill={G} />
          <rect x="22" y="43" width="8" height="8" rx="1.5" fill={S} />
          <rect x="50" y="43" width="8" height="8" rx="1.5" fill={S} />
        </g>
      )
    case 'Cuisine et Alimentation':
      return (
        <g>
          <path
            d="M30 28c-4-4 4-7 0-12M40 28c-4-4 4-7 0-12M50 28c-4-4 4-7 0-12"
            stroke={G}
            strokeWidth="3.5"
            fill="none"
            strokeLinecap="round"
          />
          <rect x="10" y="34" width="60" height="7" rx="3.5" fill={A} />
          <path d="M16 41h48v12a12 12 0 0 1-12 12H28a12 12 0 0 1-12-12Z" fill={N} />
          <rect x="6" y="44" width="10" height="5" rx="2.5" fill={N} />
          <rect x="64" y="44" width="10" height="5" rx="2.5" fill={N} />
        </g>
      )
    case 'Entretien et Nettoyage':
      return (
        <g>
          <path d="M26 22h22l8 7h-8v6H26Z" fill={A} />
          <rect x="30" y="35" width="14" height="5" fill={N} />
          <path d="M28 40h18l5 8v16a4 4 0 0 1-4 4H27a4 4 0 0 1-4-4V48Z" fill={N} />
          <rect x="28" y="50" width="18" height="10" rx="2" fill={G} />
          <circle cx="63" cy="30" r="6" fill={S} stroke={A} strokeWidth="2.5" />
          <circle cx="66" cy="16" r="4" fill={S} stroke={A} strokeWidth="2" />
          <circle cx="58" cy="44" r="3" fill={S} stroke={A} strokeWidth="2" />
        </g>
      )
    case 'Salle de bain et Hygiène':
      return (
        <g>
          <path
            d="M18 40V20a7 7 0 0 1 14 0v2"
            stroke={N}
            strokeWidth="4"
            fill="none"
            strokeLinecap="round"
          />
          <path d="M27 24h10" stroke={N} strokeWidth="4" strokeLinecap="round" />
          <path d="M30 30v4M35 30v6M25 30v5" stroke={A} strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="44" cy="36" r="6" fill={S} stroke={A} strokeWidth="2.5" />
          <circle cx="54" cy="33" r="7" fill={S} stroke={A} strokeWidth="2.5" />
          <circle cx="63" cy="37" r="5" fill={S} stroke={A} strokeWidth="2.5" />
          <path d="M10 40h60v6a16 16 0 0 1-16 16H26a16 16 0 0 1-16-16Z" fill={N} />
          <path d="M22 62l-3 6M58 62l3 6" stroke={N} strokeWidth="4" strokeLinecap="round" />
          <path d="M16 48h48" stroke={G} strokeWidth="3" strokeLinecap="round" />
        </g>
      )
    case 'Bébés et Petite enfance':
      return (
        <g>
          <path d="M34 21a6 6 0 0 1 12 0v4H34Z" fill={G} />
          <rect x="29" y="24" width="22" height="7" rx="2.5" fill={A} />
          <rect x="27" y="30" width="26" height="36" rx="8" fill={N} />
          <path
            d="M33 40h7M33 47h10M33 54h7"
            stroke={S}
            strokeWidth="2.5"
            strokeLinecap="round"
            opacity=".75"
          />
          <g transform="translate(62 22) scale(.55)">
            <path d={HEART} fill={A} />
          </g>
        </g>
      )
    case 'Maternité et Grossesse':
      return (
        <g>
          <circle cx="34" cy="17" r="7" fill={N} />
          <path
            d="M31 26c-5 2-7 6-7 14 0 8 1 14 3 18l1 12h9l1-10c8 0 16-6 15-14-1-8-7-12-13-13l-2-7Z"
            fill={N}
          />
          <g transform="translate(46 46) scale(.42)">
            <path d={HEART} fill={G} />
          </g>
          <path
            d="M58 22c4-3 8 0 6 4"
            stroke={A}
            strokeWidth="3"
            fill="none"
            strokeLinecap="round"
          />
          {spark(62, 40, 0.8)}
        </g>
      )
    case 'Parents et Famille':
      return (
        <g>
          <circle cx="24" cy="22" r="7" fill={N} />
          <rect x="16" y="31" width="16" height="33" rx="8" fill={N} />
          <circle cx="56" cy="22" r="7" fill={A} />
          <rect x="48" y="31" width="16" height="33" rx="8" fill={A} />
          <circle cx="40" cy="38" r="5.5" fill={G} />
          <rect x="34" y="45" width="12" height="19" rx="6" fill={G} />
          <g transform="translate(40 18) scale(.38)">
            <path d={HEART} fill={R} />
          </g>
        </g>
      )
    case 'Sport et Fitness':
      return (
        <g>
          <rect x="18" y="37" width="44" height="6" rx="3" fill={N} />
          <rect x="10" y="26" width="9" height="28" rx="3" fill={N} />
          <rect x="19" y="30" width="7" height="20" rx="2.5" fill={A} />
          <rect x="61" y="26" width="9" height="28" rx="3" fill={N} />
          <rect x="54" y="30" width="7" height="20" rx="2.5" fill={A} />
          <path
            d="M30 18l4-5M40 16v-6M50 18l-4-5"
            stroke={G}
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        </g>
      )
    case 'Sommeil et Confort':
      return (
        <g>
          <path d="M38 12a17 17 0 1 0 18 24 13 13 0 1 1-18-24Z" fill={G} />
          <text x="54" y="24" fontSize="14" fontWeight="800" fill={N}>
            z
          </text>
          <text x="62" y="14" fontSize="10" fontWeight="800" fill={N}>
            z
          </text>
          <rect x="10" y="46" width="60" height="20" rx="10" fill={A} />
          <path d="M18 56h44" stroke={S} strokeWidth="2.5" strokeLinecap="round" opacity=".6" />
        </g>
      )
    case 'Seniors et Mobilité':
      return (
        <g>
          <path
            d="M60 70V28a8 8 0 0 0-16 0"
            stroke={A}
            strokeWidth="5.5"
            fill="none"
            strokeLinecap="round"
          />
          <circle cx="20" cy="54" r="9" fill={S} stroke={N} strokeWidth="4" />
          <circle cx="42" cy="54" r="9" fill={S} stroke={N} strokeWidth="4" />
          <path
            d="M29 52c1.5-2 2.5-2 4 0M11 50l-3-4"
            stroke={N}
            strokeWidth="3.5"
            fill="none"
            strokeLinecap="round"
          />
          <path d="M15 50l4-4" stroke={A} strokeWidth="2" strokeLinecap="round" opacity=".7" />
          {spark(22, 24)}
        </g>
      )
    case 'Voyage et Mobilité':
      return (
        <g>
          <path d="M24 32v-7h16v7" stroke={N} strokeWidth="4" fill="none" />
          <rect x="14" y="31" width="36" height="32" rx="6" fill={N} />
          <rect x="22" y="31" width="5" height="32" fill={A} />
          <rect x="37" y="31" width="5" height="32" fill={A} />
          <circle cx="22" cy="66" r="3" fill={N} />
          <circle cx="42" cy="66" r="3" fill={N} />
          <g transform="translate(60 22) rotate(-25)">
            <rect x="-13" y="-2.5" width="26" height="5" rx="2.5" fill={G} />
            <path d="M-3-2 3-13h4L5-2ZM-3 2 3 13h4L5 2ZM-13-2l-3-6h4l4 6Z" fill={G} />
          </g>
        </g>
      )
    case 'Sécurité et Protection':
      return (
        <g>
          <path d="M40 10 63 19v18c0 15-10 26-23 32-13-6-23-17-23-32V19Z" fill={N} />
          <path d="M40 17 57 24v13c0 11-7 19-17 24Z" fill={A} opacity=".55" />
          <path
            d="m29 39 8 8 15-16"
            stroke={G}
            strokeWidth="5.5"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )
    case 'Bricolage et Outillage':
      return (
        <g>
          <g transform="rotate(45 40 42)">
            <rect x="37" y="24" width="7" height="42" rx="3.5" fill={A} />
            <rect x="27" y="14" width="27" height="12" rx="3" fill={N} />
          </g>
          <g transform="rotate(-45 40 42)">
            <rect x="37" y="28" width="7" height="38" rx="3.5" fill={N} />
            <circle cx="40.5" cy="22" r="10" fill={N} />
            <rect x="37" y="10" width="7" height="12" fill={S} />
          </g>
          {spark(66, 14)}
        </g>
      )
    case 'Création de Contenu':
      return (
        <g>
          <circle cx="40" cy="32" r="18" stroke={G} strokeWidth="7" fill="none" />
          <rect x="33" y="20" width="14" height="24" rx="3" fill={N} />
          <rect x="35.5" y="23" width="9" height="16" rx="1.5" fill={A} />
          <path
            d="M40 50v14M40 64l-10 6M40 64l10 6"
            stroke={N}
            strokeWidth="4"
            strokeLinecap="round"
          />
          <circle cx="64" cy="14" r="5" fill={R} />
        </g>
      )
    case 'Jeux et Divertissement':
      return (
        <g>
          <path
            d="M22 28h36c9 0 13 9 13 19 0 9-4 13-9 13-4 0-6-4-10-8H28c-4 4-6 8-10 8-5 0-9-4-9-13 0-10 4-19 13-19Z"
            fill={N}
          />
          <path d="M26 36v12M20 42h12" stroke={S} strokeWidth="4" strokeLinecap="round" />
          <circle cx="52" cy="38" r="3.5" fill={G} />
          <circle cx="59" cy="44" r="3.5" fill={A} />
          <circle cx="52" cy="50" r="3.5" fill={S} />
          <circle cx="45" cy="44" r="3.5" fill={S} opacity=".6" />
        </g>
      )
    case 'Bureau et Business':
      return (
        <g>
          <path d="M24 30v-6h16v6" stroke={N} strokeWidth="4" fill="none" />
          <rect x="12" y="29" width="40" height="32" rx="5" fill={N} />
          <rect x="12" y="42" width="40" height="4" fill={A} />
          <rect x="29" y="39" width="6" height="10" rx="2" fill={G} />
          <rect x="57" y="52" width="5" height="10" rx="1.5" fill={G} />
          <rect x="64" y="44" width="5" height="18" rx="1.5" fill={G} />
          <path
            d="M54 38l6-7 5 4 8-10"
            stroke={A}
            strokeWidth="3.5"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )
    case 'Agriculture, Jardin et Élevage':
      return (
        <g>
          <circle cx="62" cy="16" r="7" fill={G} />
          <path d="M40 64V34" stroke={N} strokeWidth="4.5" strokeLinecap="round" />
          <path d="M40 46c-14 0-19-9-19-17 11 0 19 5 19 17Z" fill={A} />
          <path d="M40 38c0-12 8-18 21-18 0 11-7 18-21 18Z" fill={A} />
          <path d="M12 66c8-10 48-10 56 0Z" fill={N} />
        </g>
      )
    case 'Anti-nuisibles':
      return (
        <g>
          <ellipse
            cx="31"
            cy="37"
            rx="9"
            ry="4.5"
            transform="rotate(-25 31 37)"
            fill={S}
            stroke={N}
            strokeWidth="1.8"
          />
          <ellipse
            cx="49"
            cy="37"
            rx="9"
            ry="4.5"
            transform="rotate(25 49 37)"
            fill={S}
            stroke={N}
            strokeWidth="1.8"
          />
          <ellipse cx="40" cy="46" rx="4.5" ry="12" fill={N} />
          <circle cx="40" cy="31" r="4.5" fill={N} />
          <path
            d="M40 27v-9M36 46l-9 8M44 46l9 8M36 52l-6 10M44 52l6 10"
            stroke={N}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="40" cy="40" r="27" stroke={R} strokeWidth="6" fill="none" />
          <path d="M21 21 59 59" stroke={R} strokeWidth="6" strokeLinecap="round" />
        </g>
      )
    case 'Couple et Intimité':
      return (
        <g>
          <g transform="translate(32 40) scale(1.15)">
            <path d={HEART} fill={N} />
          </g>
          <g transform="translate(49 46) scale(1)">
            <path d={HEART} fill={A} stroke={S} strokeWidth="2.5" />
          </g>
          {spark(64, 18)}
          {spark(16, 22, 0.7)}
        </g>
      )
    case 'Animaux de compagnie':
      return (
        <g>
          <ellipse cx="40" cy="52" rx="14" ry="12" fill={N} />
          <ellipse cx="24" cy="36" rx="5.5" ry="7" fill={N} />
          <ellipse cx="34" cy="26" rx="5.5" ry="7" fill={A} />
          <ellipse cx="46" cy="26" rx="5.5" ry="7" fill={A} />
          <ellipse cx="56" cy="36" rx="5.5" ry="7" fill={N} />
          <g transform="translate(62 14) rotate(-30)">
            <rect x="-7" y="-2" width="14" height="4" rx="2" fill={G} />
            <circle cx="-7" cy="-2.5" r="3" fill={G} />
            <circle cx="-7" cy="2.5" r="3" fill={G} />
            <circle cx="7" cy="-2.5" r="3" fill={G} />
            <circle cx="7" cy="2.5" r="3" fill={G} />
          </g>
        </g>
      )
    case 'Éducation et Apprentissage':
      return (
        <g>
          <path d="M12 52c8-4 19-4 28 2 9-6 20-6 28-2v14c-8-4-19-4-28 2-9-6-20-6-28-2Z" fill={A} />
          <path d="M40 54v14" stroke={S} strokeWidth="2.5" />
          <path d="M26 30v9c8 5 20 5 28 0v-9" fill={N} />
          <path d="M40 12 68 23 40 34 12 23Z" fill={N} />
          <path d="M40 23l18 5v10" stroke={G} strokeWidth="2.5" fill="none" />
          <circle cx="58" cy="40" r="3" fill={G} />
        </g>
      )
    case 'Énergie et Autonomie':
      return (
        <g>
          <rect x="12" y="24" width="46" height="32" rx="6" fill={S} stroke={N} strokeWidth="5" />
          <rect x="58" y="33" width="6" height="14" rx="2" fill={N} />
          <rect x="18" y="30" width="26" height="20" rx="2.5" fill={A} />
          <path
            d="M40 18 28 40h9l-4 20 15-24h-9l5-18Z"
            fill={G}
            stroke={N}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </g>
      )
    default:
      return (
        <g>
          <path d="M16 32l24-10 24 10v26L40 68 16 58Z" fill={N} />
          <path
            d="M16 32l24 10 24-10M40 42v26"
            stroke={S}
            strokeWidth="2"
            fill="none"
            opacity=".5"
          />
        </g>
      )
  }
}

export function NicheArt({
  n,
  size = 56,
  className,
  bg = true,
}: {
  n: string
  size?: number
  className?: string
  bg?: boolean
}) {
  const h = nicheHue(n),
    A = `hsl(${h} 68% 50%)`
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      aria-hidden
      className={cx('shrink-0', className)}
    >
      {bg && (
        <path
          d="M40 3c18 0 34 10 36 28 2 21-11 44-35 46C18 79 3 64 4 42 5 20 21 3 40 3Z"
          fill={`hsl(${h} 85% 58% / .17)`}
        />
      )}
      {draw(n, A)}
    </svg>
  )
}
// étiquette niche : illustration + nom
export function NicheTag({
  n,
  size = 22,
  className,
}: {
  n: string
  size?: number
  className?: string
}) {
  return (
    <span className={cx('inline-flex min-w-0 items-center gap-1.5', className)}>
      <NicheArt n={n} size={size} />
      <span className="truncate">{n}</span>
    </span>
  )
}
