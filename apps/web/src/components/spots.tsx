// Petites illustrations Konfirm (bleu nuit, jaune, bleus doux) pour les cartes de décision et les maillons
const N = 'rgb(var(--navy))',
  G = 'rgb(var(--gold))',
  B = 'rgb(var(--c1))',
  S = 'rgb(var(--surface))',
  T = 'rgb(var(--c2))'
export type SpotKind =
  | 'megaphone'
  | 'film'
  | 'boxes'
  | 'truckCoins'
  | 'chat'
  | 'clipboard'
  | 'boxCheck'
  | 'flask'
  | 'wallet'
  | 'phone'
  | 'scooter'
  | 'bank'
  | 'calm'
  | 'hourglass'
  | 'board'
const BG: Record<SpotKind, string> = {
  megaphone: 'rgb(var(--neg) / .12)',
  film: 'rgb(var(--warn) / .16)',
  boxes: 'rgb(var(--c1) / .12)',
  truckCoins: 'rgb(var(--gold) / .2)',
  chat: 'rgb(var(--c2) / .14)',
  clipboard: 'rgb(var(--c1) / .12)',
  boxCheck: 'rgb(var(--c1) / .12)',
  flask: 'rgb(var(--c2) / .14)',
  wallet: 'rgb(var(--neg) / .12)',
  phone: 'rgb(var(--c2) / .14)',
  scooter: 'rgb(var(--gold) / .2)',
  bank: 'rgb(var(--c1) / .12)',
  calm: 'rgb(var(--pos) / .12)',
  hourglass: 'rgb(var(--c2) / .14)',
  board: 'rgb(var(--gold) / .2)',
}
export function Spot({ k, size = 72 }: { k: SpotKind; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden className="shrink-0">
      <path
        d="M40 4c17 0 33 9 35 27 3 20-10 43-34 45C18 78 4 63 5 42 6 20 21 4 40 4Z"
        fill={BG[k]}
      />
      {k === 'megaphone' && (
        <g>
          <path d="M18 34h8l24-12v36L26 46h-8a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3Z" fill={N} />
          <path d="M24 46l4 14h7l-3-14" fill={N} />
          <path
            d="M56 32c4 3 4 13 0 16"
            stroke={G}
            strokeWidth="4"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M61 26c7 6 7 22 0 28"
            stroke={G}
            strokeWidth="4"
            fill="none"
            strokeLinecap="round"
            opacity=".6"
          />
          <circle cx="62" cy="62" r="9" fill="rgb(var(--neg))" />
          <path
            d="M62 57v7m0 0-3-3m3 3 3-3"
            stroke="#fff"
            strokeWidth="2.5"
            fill="none"
            strokeLinecap="round"
          />
        </g>
      )}
      {k === 'film' && (
        <g>
          <rect x="14" y="20" width="40" height="40" rx="6" fill={N} />
          <rect x="20" y="27" width="28" height="20" rx="3" fill={B} opacity=".55" />
          {[0, 1, 2, 3].map((i) => (
            <rect key={i} x={17 + i * 9} y="52" width="5" height="4" rx="1" fill={S} />
          ))}
          <path
            d="M60 22c6 8 10 14 10 21a10 10 0 0 1-20 0c0-6 4-10 6-15 1 4 3 6 4 6 0-4-1-8 0-12Z"
            fill={G}
          />
          <path d="M60 38c3 4 4 6 4 8a4 4 0 0 1-8 0c0-3 2-5 4-8Z" fill="rgb(var(--warn))" />
        </g>
      )}
      {k === 'boxes' && (
        <g>
          <rect x="12" y="40" width="26" height="24" rx="3" fill={N} />
          <rect x="36" y="40" width="26" height="24" rx="3" fill={N} opacity=".85" />
          <rect x="24" y="18" width="26" height="24" rx="3" fill={N} opacity=".7" />
          <path d="M25 40v8M49 40v8M37 18v8" stroke={G} strokeWidth="4" />
          <circle cx="62" cy="24" r="12" fill={S} stroke={G} strokeWidth="3.5" />
          <path d="M62 17v7l5 3" stroke={N} strokeWidth="3" fill="none" strokeLinecap="round" />
        </g>
      )}
      {k === 'truckCoins' && (
        <g>
          <rect x="10" y="32" width="34" height="22" rx="3" fill={N} />
          <path d="M44 38h10l7 8v8H44Z" fill={N} opacity=".85" />
          <circle cx="20" cy="56" r="5" fill={S} stroke={N} strokeWidth="3" />
          <circle cx="52" cy="56" r="5" fill={S} stroke={N} strokeWidth="3" />
          {[0, 1, 2].map((i) => (
            <ellipse
              key={i}
              cx="62"
              cy={30 - i * 6}
              rx="10"
              ry="4"
              fill={G}
              stroke="rgb(var(--accent))"
              strokeWidth="1.5"
            />
          ))}
        </g>
      )}
      {k === 'chat' && (
        <g>
          <path
            d="M12 22h36a5 5 0 0 1 5 5v18a5 5 0 0 1-5 5H28l-9 8v-8h-7a5 5 0 0 1-5-5V27a5 5 0 0 1 5-5Z"
            fill={N}
          />
          <text x="30" y="43" fontSize="18" fontWeight="800" fill={G} textAnchor="middle">
            ?
          </text>
          <path
            d="M44 40h22a4 4 0 0 1 4 4v12a4 4 0 0 1-4 4h-3v6l-7-6H44a4 4 0 0 1-4-4V44a4 4 0 0 1 4-4Z"
            fill={T}
          />
          <circle cx="49" cy="50" r="2" fill={S} />
          <circle cx="55" cy="50" r="2" fill={S} />
          <circle cx="61" cy="50" r="2" fill={S} />
        </g>
      )}
      {k === 'clipboard' && (
        <g>
          <rect x="18" y="16" width="38" height="50" rx="5" fill={N} />
          <rect x="28" y="12" width="18" height="9" rx="3" fill={G} />
          {[0, 1, 2].map((i) => (
            <rect
              key={i}
              x="25"
              y={30 + i * 10}
              width={i === 2 ? 14 : 24}
              height="4"
              rx="2"
              fill={S}
              opacity=".8"
            />
          ))}
          <path d="M52 58l14-22 5 3-14 22-6 3Z" fill={G} />
        </g>
      )}
      {k === 'boxCheck' && (
        <g>
          <path d="M14 34l26-10 26 10v26L40 70 14 60Z" fill={N} />
          <path d="M14 34l26 10 26-10" stroke={S} strokeWidth="2" fill="none" opacity=".5" />
          <path d="M40 44v26" stroke={S} strokeWidth="2" opacity=".5" />
          <circle cx="60" cy="24" r="12" fill="rgb(var(--pos))" />
          <path
            d="m54 24 4 4 8-8"
            stroke="#fff"
            strokeWidth="3"
            fill="none"
            strokeLinecap="round"
          />
        </g>
      )}
      {k === 'flask' && (
        <g>
          <path d="M32 14h16M35 14v18L20 58a5 5 0 0 0 4 8h32a5 5 0 0 0 4-8L45 32V14" fill={N} />
          <path d="M26 50h28l4 8a3 3 0 0 1-3 4H25a3 3 0 0 1-3-4Z" fill={T} />
          <circle cx="36" cy="44" r="3" fill={G} />
          <circle cx="46" cy="38" r="2" fill={G} />
          <path d="M60 16l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" fill={G} />
        </g>
      )}
      {k === 'wallet' && (
        <g>
          <rect x="12" y="26" width="50" height="34" rx="6" fill={N} />
          <rect x="44" y="36" width="22" height="14" rx="4" fill={S} />
          <circle cx="51" cy="43" r="3" fill={N} />
          <path
            d="M18 26l26-10 6 10"
            fill="none"
            stroke={N}
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <text
            x="30"
            y="49"
            fontSize="14"
            fontWeight="800"
            fill="rgb(var(--neg))"
            textAnchor="middle"
          >
            −
          </text>
        </g>
      )}
      {k === 'phone' && (
        <g>
          <rect x="24" y="10" width="32" height="58" rx="7" fill={N} />
          <rect x="28" y="18" width="24" height="40" rx="2" fill={S} />
          <path d="M33 30h14M33 37h10" stroke={T} strokeWidth="3" strokeLinecap="round" />
          <circle cx="54" cy="52" r="11" fill="rgb(var(--pos))" />
          <path
            d="m49 52 3.5 3.5L59 49"
            stroke="#fff"
            strokeWidth="3"
            fill="none"
            strokeLinecap="round"
          />
        </g>
      )}
      {k === 'scooter' && (
        <g>
          <circle cx="20" cy="58" r="8" fill={S} stroke={N} strokeWidth="4" />
          <circle cx="60" cy="58" r="8" fill={S} stroke={N} strokeWidth="4" />
          <path
            d="M20 58h22l8-18h8l2 18"
            stroke={N}
            strokeWidth="5"
            fill="none"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <rect x="14" y="30" width="24" height="20" rx="3" fill={G} />
          <path d="M14 38h24M26 30v20" stroke={N} strokeWidth="2" opacity=".4" />
          <path d="M54 40l-3-12h7" stroke={N} strokeWidth="4" fill="none" strokeLinecap="round" />
        </g>
      )}
      {k === 'bank' && (
        <g>
          <path d="M40 12 66 26H14Z" fill={N} />
          <rect x="14" y="26" width="52" height="5" fill={N} />
          {[0, 1, 2, 3].map((i) => (
            <rect
              key={i}
              x={18 + i * 12}
              y="34"
              width="7"
              height="22"
              rx="1.5"
              fill={N}
              opacity=".85"
            />
          ))}
          <rect x="12" y="58" width="56" height="6" rx="2" fill={N} />
          <circle cx="40" cy="21" r="3.5" fill={G} />
        </g>
      )}
      {k === 'hourglass' && (
        <g>
          <rect x="22" y="12" width="36" height="6" rx="3" fill={N} />
          <rect x="22" y="62" width="36" height="6" rx="3" fill={N} />
          <path
            d="M27 18h26c0 12-8 16-13 22 5 6 13 10 13 22H27c0-12 8-16 13-22-5-6-13-10-13-22Z"
            fill={S}
            stroke={N}
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <path d="M33 56c2-5 5-7 7-9 2 2 5 4 7 9Z" fill={G} />
          <path d="M34 26h12l-6 7Z" fill={G} />
          <circle cx="64" cy="22" r="10" fill={T} />
          <path
            d="M64 17v6l4 2"
            stroke="#fff"
            strokeWidth="2.5"
            fill="none"
            strokeLinecap="round"
          />
        </g>
      )}
      {k === 'board' && (
        <g>
          <rect x="10" y="16" width="60" height="48" rx="6" fill={N} />
          {[0, 1, 2].map((c) => (
            <g key={c}>
              <rect
                x={15 + c * 18.5}
                y="22"
                width="15"
                height="4"
                rx="2"
                fill={G}
                opacity={c === 2 ? 1 : 0.55}
              />
              {Array.from({ length: 3 - c }, (_, r) => (
                <rect
                  key={r}
                  x={15 + c * 18.5}
                  y={30 + r * 10}
                  width="15"
                  height="8"
                  rx="2"
                  fill={c === 2 ? 'rgb(var(--pos))' : S}
                  opacity={c === 2 ? 1 : 0.9}
                />
              ))}
            </g>
          ))}
          <path d="M40 64v8M30 72h20" stroke={N} strokeWidth="4" strokeLinecap="round" />
        </g>
      )}
      {k === 'calm' && (
        <g>
          <circle cx="40" cy="40" r="20" fill="rgb(var(--pos))" />
          <path
            d="m31 40 6 6 12-12"
            stroke="#fff"
            strokeWidth="4.5"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M64 16l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" fill={G} />
        </g>
      )}
    </svg>
  )
}
