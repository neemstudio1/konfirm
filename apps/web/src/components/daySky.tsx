// Le ciel de « Ta journée » : il suit l'heure (soleil haut le matin, soleil couchant le soir, lune la nuit)
// et tout bouge : un livreur à scooter, une camionnette, un avion de transit et un porte-conteneurs.
export type Phase = 'jour' | 'soir' | 'nuit'
export const phaseOf = (h: number): Phase =>
  h >= 5 && h < 17 ? 'jour' : h >= 17 && h < 20 ? 'soir' : 'nuit'
export const greetingOf = (h: number) => (h >= 5 && h < 18 ? 'Bonjour' : 'Bonsoir')

const PAL = {
  jour: {
    sky: ['#2A57D0', '#5C97F0', '#BFDDFF'],
    hills1: '#3956B4',
    hills2: '#22377E',
    sea: '#1D5BCB',
    ground: '#16215A',
    road: '#0E1640',
    cloud: '#FFFFFF',
    win: 'rgba(255,255,255,.35)',
  },
  soir: {
    sky: ['#1A2160', '#6C3B88', '#E9824C', '#FFC46B'],
    hills1: '#3A2B6C',
    hills2: '#241E4E',
    sea: '#3A2D6C',
    ground: '#151A46',
    road: '#0C1238',
    cloud: '#FFC7B0',
    win: '#FFC21A',
  },
  nuit: {
    sky: ['#030720', '#0A1440', '#1B2A6B'],
    hills1: '#16225C',
    hills2: '#0D1645',
    sea: '#0C1A4C',
    ground: '#0A112E',
    road: '#060B22',
    cloud: '#8A96C8',
    win: '#FFC21A',
  },
}
const G = '#FFC21A',
  NAVY = '#0A112E'
// pseudo-aléatoire stable
const rnd = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

function Wheel({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={NAVY} />
      <g className="k-anim k-wheel">
        <circle cx={cx} cy={cy} r={r * 0.62} fill="#C9D2EC" />
        {[0, 60, 120].map((a) => (
          <line
            key={a}
            x1={cx - r * 0.55}
            y1={cy}
            x2={cx + r * 0.55}
            y2={cy}
            stroke={NAVY}
            strokeWidth="2"
            transform={`rotate(${a} ${cx} ${cy})`}
          />
        ))}
      </g>
      <circle cx={cx} cy={cy} r={r * 0.18} fill={G} />
    </g>
  )
}
// livreur à scooter, de face vers la droite, origine au sol
function Rider({ night }: { night: boolean }) {
  return (
    <g>
      {night && <path d="M96 -30 L190 -52 L190 -6Z" fill="url(#kbeam)" />}
      <g className="k-anim k-bump">
        <rect x="-4" y="-72" width="36" height="31" rx="5" fill={G} />
        <path d="M-4 -61h36" stroke={NAVY} strokeOpacity=".35" strokeWidth="2" />
        <text x="14" y="-47" fontSize="14" fontWeight="900" fill={NAVY} textAnchor="middle">
          K
        </text>
        <path d="M6 -22c0-10 8-14 20-14h30l10-14h8l-6 16c12 2 24 8 28 16Z" fill="#E4572E" />
        <rect x="26" y="-43" width="30" height="7" rx="3.5" fill={NAVY} />
        <path d="M70 -50 76 -68" stroke={NAVY} strokeWidth="4" strokeLinecap="round" />
        <path d="M71 -68h11" stroke={NAVY} strokeWidth="4" strokeLinecap="round" />
        <circle cx="95" cy="-28" r="3.5" fill="#FFE9A8" />
        <path
          d="M40 -42h18l4 12"
          stroke="#16215A"
          strokeWidth="8"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M33 -44c-2-16 4-32 16-34 8 0 10 8 8 16l-8 18Z" fill="#2C6BED" />
        <path
          d="M52 -68l14 8 11-6"
          stroke="#2C6BED"
          strokeWidth="7"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="53" cy="-87" r="10.5" fill="#FFFFFF" />
        <path d="M55 -92h10v7h-9Z" fill={NAVY} />
        <path d="M43 -89a10.5 10.5 0 0 1 18-6.5" stroke={G} strokeWidth="3" fill="none" />
      </g>
      <Wheel cx={20} cy={-12} r={12} />
      <Wheel cx={86} cy={-12} r={12} />
    </g>
  )
}
// camionnette de livraison (dessinée vers la droite, retournée pour rouler vers la gauche)
function Van({ night }: { night: boolean }) {
  return (
    <g transform="scale(-1 1)">
      {night && <path d="M108 -26 L190 -44 L190 -8Z" fill="url(#kbeam)" />}
      <g className="k-anim k-bump">
        <rect x="0" y="-58" width="76" height="46" rx="6" fill="#F4F6FB" />
        <path d="M76 -50h14c8 0 12 6 16 14l4 8v16H76Z" fill="#F4F6FB" />
        <path d="M80 -46h10c5 0 8 4 10 10H80Z" fill="#7FA7E8" />
        <rect x="0" y="-26" width="110" height="6" fill="#2C6BED" />
        <circle cx="34" cy="-40" r="10" fill={G} />
        <text x="34" y="-35.5" fontSize="12" fontWeight="900" fill={NAVY} textAnchor="middle">
          K
        </text>
        <circle cx="108" cy="-22" r="2.6" fill="#FFE9A8" />
      </g>
      <Wheel cx={20} cy={-10} r={10} />
      <Wheel cx={88} cy={-10} r={10} />
    </g>
  )
}
function Plane({ night }: { night: boolean }) {
  const body = night ? '#C7D0EE' : '#FFFFFF'
  return (
    <g>
      <line
        x1="-260"
        y1="6"
        x2="-6"
        y2="6"
        stroke="#FFFFFF"
        strokeOpacity={night ? 0.18 : 0.55}
        strokeWidth="3"
        strokeDasharray="14 10"
        strokeLinecap="round"
      />
      <path d="M2 0h72c12 0 18 4 22 6-4 2-10 6-22 6H8L-4 -14h10Z" fill={body} />
      <path d="M-4 -14h10l12 14H6Z" fill="#2C6BED" />
      <path d="M36 9 24 28h9l22-19Z" fill={night ? '#9AA8D8' : '#D6DEF5'} />
      <path d="M40 3 32 -8h7l14 11Z" fill={night ? '#9AA8D8' : '#D6DEF5'} />
      <rect x="12" y="7" width="62" height="2.4" rx="1.2" fill={G} />
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <circle key={i} cx={24 + i * 7} cy="3.6" r="1.5" fill={NAVY} opacity=".55" />
      ))}
      {night && <circle cx="-2" cy="-14" r="2.6" fill="#FF4D4D" className="k-anim k-blink" />}
    </g>
  )
}
function Ship({ night }: { night: boolean }) {
  const C = [G, '#2C6BED', '#E4572E', '#19A974', '#F4F6FB']
  return (
    <g className="k-anim k-bob">
      {[0, 1].map((r) =>
        Array.from({ length: 6 }, (_, i) => (
          <rect
            key={`${r}-${i}`}
            x={46 + i * 21}
            y={-16 - r * 14}
            width="19"
            height="13"
            rx="1.5"
            fill={C[(i * 2 + r * 3) % 5]}
          />
        )),
      )}
      <rect x="10" y="-40" width="28" height="38" rx="2" fill="#F4F6FB" />
      <rect x="13" y="-35" width="22" height="5" rx="1" fill={night ? G : NAVY} />
      <rect x="13" y="-25" width="22" height="4" rx="1" fill={night ? G : NAVY} opacity=".7" />
      <rect x="18" y="-54" width="9" height="14" fill="#E4572E" />
      <path d="M0 -3h176l22-7-14 28H14Z" fill={NAVY} />
      <path d="M6 9h186l-6 9H14Z" fill="#E4572E" />
      {night && <circle cx="196" cy="-10" r="2.4" fill="#7EE2A8" className="k-anim k-blink" />}
    </g>
  )
}
function Cloud({ s = 1, c, o }: { s?: number; c: string; o: number }) {
  return (
    <g opacity={o} transform={`scale(${s})`}>
      <ellipse cx="40" cy="20" rx="40" ry="14" fill={c} />
      <ellipse cx="28" cy="12" rx="20" ry="14" fill={c} />
      <ellipse cx="52" cy="8" rx="18" ry="15" fill={c} />
    </g>
  )
}

export function DaySky({ phase, className }: { phase: Phase; className?: string }) {
  const p = PAL[phase],
    night = phase === 'nuit',
    soir = phase === 'soir'
  const SX = 1030,
    SY = phase === 'jour' ? 92 : 236
  const BLD: [number, number, number][] = [
    [300, 40, 46],
    [344, 28, 66],
    [376, 36, 40],
    [416, 26, 80],
    [446, 40, 52],
    [490, 30, 60],
    [524, 36, 44],
  ]
  return (
    <svg
      viewBox="0 0 1200 340"
      preserveAspectRatio="xMaxYMax slice"
      className={className}
      aria-hidden
    >
      <defs>
        <linearGradient id="ksky" x1="0" y1="0" x2="0" y2="1">
          {p.sky.map((c, i) => (
            <stop key={i} offset={i / (p.sky.length - 1)} stopColor={c} />
          ))}
        </linearGradient>
        <radialGradient id="kglow" cx=".5" cy=".5" r=".5">
          <stop
            offset="0"
            stopColor={night ? '#FFF6D6' : soir ? '#FFB36B' : '#FFE38A'}
            stopOpacity=".75"
          />
          <stop offset="1" stopColor={night ? '#FFF6D6' : '#FFC21A'} stopOpacity="0" />
        </radialGradient>
        <linearGradient id="kbeam" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#FFE9A8" stopOpacity=".55" />
          <stop offset="1" stopColor="#FFE9A8" stopOpacity="0" />
        </linearGradient>
        <clipPath id="ksea">
          <rect x="640" y="0" width="560" height="262" />
        </clipPath>
      </defs>
      <rect width="1200" height="340" fill="url(#ksky)" />

      {/* étoiles */}
      {night &&
        Array.from({ length: 70 }, (_, i) => {
          const x = rnd(i) * 1200,
            y = rnd(i + 99) * 190,
            r = 0.6 + rnd(i + 7) * 1.6
          return (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={r}
              fill="#FFFFFF"
              className={i % 3 ? undefined : 'k-anim k-twinkle'}
              style={
                i % 3
                  ? { opacity: 0.35 + rnd(i + 3) * 0.5 }
                  : { animationDelay: `${-rnd(i + 5) * 4}s` }
              }
            />
          )
        })}
      {soir &&
        Array.from({ length: 12 }, (_, i) => (
          <circle
            key={i}
            cx={rnd(i) * 1200}
            cy={rnd(i + 50) * 70}
            r={0.8 + rnd(i + 2)}
            fill="#FFFFFF"
            opacity=".55"
          />
        ))}

      {/* soleil ou lune */}
      <circle cx={SX} cy={night ? 82 : SY} r={night ? 90 : soir ? 120 : 110} fill="url(#kglow)" />
      {phase === 'jour' && (
        <g className="k-anim k-rays">
          {Array.from({ length: 12 }, (_, i) => {
            const a = (i / 12) * Math.PI * 2
            return (
              <line
                key={i}
                x1={SX + Math.cos(a) * 58}
                y1={SY + Math.sin(a) * 58}
                x2={SX + Math.cos(a) * 78}
                y2={SY + Math.sin(a) * 78}
                stroke={G}
                strokeWidth="6"
                strokeLinecap="round"
                opacity=".7"
              />
            )
          })}
        </g>
      )}
      {!night && <circle cx={SX} cy={SY} r={soir ? 58 : 46} fill={soir ? '#FF8A3D' : G} />}
      {night && (
        <g>
          <mask id="kmoon">
            <rect x={SX - 40} y="40" width="80" height="84" fill="#fff" />
            <circle cx={SX + 15} cy={70} r="30" fill="#000" />
          </mask>
          <circle cx={SX} cy={82} r="34" fill="#FFF3C4" mask="url(#kmoon)" />
          <circle cx={SX - 14} cy={92} r="4" fill="#E9DDA8" />
          <circle cx={SX - 4} cy={104} r="2.6" fill="#E9DDA8" />
        </g>
      )}

      {/* nuages */}
      {!night &&
        (
          [
            [0, 40, 0.9, 80],
            [1, 120, 0.6, 110],
            [2, 70, 1.15, 95],
          ] as const
        ).map(([i, y, s, d]) => (
          <g
            key={i}
            className="k-anim k-drift"
            style={{ animationDuration: `${d}s`, animationDelay: `${-i * 31}s` }}
          >
            <g transform={`translate(0 ${y})`}>
              <Cloud s={s} c={p.cloud} o={soir ? 0.55 : 0.85} />
            </g>
          </g>
        ))}
      {night && (
        <g className="k-anim k-drift" style={{ animationDuration: '140s' }}>
          <g transform="translate(0 130)">
            <Cloud s={1.2} c={p.cloud} o={0.18} />
          </g>
        </g>
      )}

      {/* avion de transit */}
      <g className="k-anim k-fly">
        <g transform="translate(0 70) scale(.95)">
          <Plane night={night} />
        </g>
      </g>

      {/* collines, baobab, ville */}
      <path
        d="M0 232c80-40 160-30 240-16 80 14 140-18 230-10 90 8 130 18 190 28v28H0Z"
        fill={p.hills1}
      />
      <g fill={p.hills2}>
        <path d="M118 262c4-22 2-38-4-50h48c-6 12-8 28-4 50Z" />
        <path
          d="M120 214c-12-6-20-14-22-24M156 214c10-6 18-14 20-26M138 212v-26"
          stroke={p.hills2}
          strokeWidth="6"
          strokeLinecap="round"
        />
        <ellipse cx="96" cy="186" rx="16" ry="10" />
        <ellipse cx="138" cy="180" rx="20" ry="12" />
        <ellipse cx="178" cy="184" rx="16" ry="10" />
        {BLD.map(([x, w, h]) => (
          <rect key={x} x={x} y={262 - h - 20} width={w} height={h + 20} rx="2" />
        ))}
      </g>
      {BLD.map(([x, w, h], bi) =>
        Array.from({ length: Math.floor(h / 12) }, (_, r) =>
          Array.from({ length: Math.floor((w - 6) / 9) }, (_, c) => {
            const k = bi * 100 + r * 10 + c,
              on = rnd(k) > (night ? 0.35 : soir ? 0.6 : 2)
            return (
              <rect
                key={k}
                x={x + 5 + c * 9}
                y={262 - h - 14 + r * 12}
                width="4.5"
                height="6"
                rx="1"
                fill={on ? p.win : 'rgba(255,255,255,.12)'}
                className={on && rnd(k + 1) > 0.85 ? 'k-anim k-twinkle' : undefined}
                style={
                  on && rnd(k + 1) > 0.85
                    ? { animationDuration: '5s', animationDelay: `${-rnd(k) * 5}s` }
                    : undefined
                }
              />
            )
          }),
        ),
      )}

      {/* mer et port */}
      <rect x="620" y="232" width="580" height="40" fill={p.sea} />
      {(soir || night) &&
        Array.from({ length: 6 }, (_, i) => (
          <rect
            key={i}
            x={SX - 40 + i * 6}
            y={238 + i * 5}
            width={80 - i * 12}
            height="2.5"
            rx="1.25"
            fill={night ? '#FFF3C4' : '#FFB36B'}
            opacity={0.6 - i * 0.08}
          />
        ))}
      {[244, 256].map((y, i) => (
        <line
          key={y}
          x1="620"
          y1={y}
          x2="1200"
          y2={y}
          stroke="#FFFFFF"
          strokeOpacity={night ? 0.12 : 0.3}
          strokeWidth="2"
          strokeDasharray="16 26"
          className="k-anim k-wave"
          style={{ animationDuration: `${3 + i}s` }}
        />
      ))}
      <g clipPath="url(#ksea)">
        <g className="k-anim k-sail">
          <g transform="translate(0 250) scale(.62)">
            <Ship night={night} />
          </g>
        </g>
      </g>
      <path d="M600 262c10-22 40-34 70-30v30Z" fill={p.hills2} />
      <g stroke={G} strokeWidth="3.5" fill="none" strokeLinecap="round">
        <path d="M676 262V168M700 262V168M664 168h104M676 190h24M676 214h24M676 238h24M676 190l24 24M700 214l-24 24" />
        <path d="M758 168v26" strokeWidth="2" />
      </g>
      <rect x="749" y="194" width="18" height="11" rx="1.5" fill="#2C6BED" />

      {/* sol, palmier, route */}
      <rect x="0" y="262" width="1200" height="78" fill={p.ground} />
      <g stroke={p.hills2} strokeWidth="5" fill="none" strokeLinecap="round">
        <path d="M1150 282c-4-22-2-40 8-58" />
      </g>
      <g fill={p.hills2}>
        <path d="M1158 224c-14-4-30 2-36 12 12-6 24-6 36-12Z" />
        <path d="M1158 224c12-8 28-8 36 2-12-2-24-2-36-2Z" />
        <path d="M1158 224c-4-12 0-24 10-30-2 10-4 20-10 30Z" />
        <path d="M1158 224c8 6 12 16 10 26-4-8-6-18-10-26Z" />
      </g>
      <rect x="0" y="284" width="1200" height="52" fill={p.road} />
      <line
        x1="0"
        y1="285"
        x2="1200"
        y2="285"
        stroke="#FFFFFF"
        strokeOpacity=".14"
        strokeWidth="2"
      />
      <line
        x1="0"
        y1="310"
        x2="1200"
        y2="310"
        stroke={G}
        strokeOpacity=".8"
        strokeWidth="3"
        strokeDasharray="26 22"
      />

      {/* camionnette (vers la gauche) et livreur (vers la droite) */}
      <g className="k-anim k-van">
        <g transform="translate(0 306) scale(.66)">
          <Van night={night} />
        </g>
      </g>
      <g className="k-anim k-ride">
        <g transform="translate(0 332) scale(.72)">
          <Rider night={night} />
        </g>
      </g>
    </svg>
  )
}

// le petit livreur de la « tournée du jour »
export function MiniRider({ size = 60 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.88} viewBox="-8 -102 116 106" aria-hidden>
      <Rider night={false} />
    </svg>
  )
}
