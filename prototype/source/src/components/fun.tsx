// Visuels expressifs : camembert (donut), silo, jauge
import { useId, useState } from 'react'
import { cx } from './ui'
import { compact, nf } from './viz'

export const CAT10 = ['#2F4BA8', '#0E9AA7', '#C38D0F', '#D35D1A', '#2B7BE4', '#7B5EA7', '#3BAA6E', '#C2477B', '#8A9A2B', '#5F6B7A']

export type Slice = { label: string; v: number; color: string; to?: string }

// Donut avec total au centre et légende ; survoler une part la met en avant
export function Donut({ data, size = 170, thick = 26, center, centerSub, legend = true, stacked, fmt = (v: number) => `${compact(v)} F`, onPick }: { data: Slice[]; size?: number; thick?: number; center?: React.ReactNode; centerSub?: string; legend?: boolean; stacked?: boolean; fmt?: (v: number) => string; onPick?: (s: Slice) => void }) {
  const [hi, setHi] = useState<number | null>(null)
  const items = data.filter((d) => d.v > 0)
  const tot = items.reduce((s, d) => s + d.v, 0) || 1
  const r = (size - thick) / 2, c = 2 * Math.PI * r, gap = items.length > 1 ? 2 : 0
  let acc = 0
  const cur = hi !== null ? items[hi] : null
  return (
    <div className={cx('flex items-center gap-5', stacked ? 'flex-col' : 'flex-wrap', !legend && 'justify-center')}>
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--line))" strokeWidth={thick} />
          {items.map((d, i) => { const len = (d.v / tot) * c; const off = acc; acc += len
            return <circle key={d.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={d.color} strokeWidth={hi === i ? thick + 6 : thick} strokeDasharray={`${Math.max(0, len - gap)} ${c}`} strokeDashoffset={-off}
              onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)} onClick={() => onPick?.(d)} className={cx('transition-all', onPick && 'cursor-pointer')} style={{ opacity: hi === null || hi === i ? 1 : 0.35 }} /> })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          {cur ? <><b className="tnum text-[17px] leading-tight">{nf((cur.v / tot) * 100, 0)} %</b><span className="line-clamp-2 text-[11px] leading-tight text-muted">{cur.label}</span></>
            : <><b className="tnum text-[17px] leading-tight">{center ?? fmt(tot)}</b>{centerSub && <span className="text-[11px] leading-tight text-muted">{centerSub}</span>}</>}
        </div>
      </div>
      {legend && (
        <div className={cx('flex min-w-[180px] flex-1 flex-col gap-1', stacked ? 'w-full' : 'max-w-[440px]')}>
          {items.map((d, i) => (
            <button key={d.label} onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)} onClick={() => onPick?.(d)} className={cx('flex items-center gap-2 rounded-lg px-2 py-1 text-left text-[12.5px] transition', hi === i ? 'bg-surface2' : '', !onPick && 'cursor-default')}>
              <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: d.color }} /><span className="min-w-0 flex-1 truncate">{d.label}</span>
              <b className="tnum">{fmt(d.v)}</b><span className="tnum w-10 text-right text-muted">{nf((d.v / tot) * 100, 0)} %</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// Silo : niveau de remplissage (0–1+), avec une bande hachurée pour ce qui arrive (en route)
export function Silo({ level, incoming = 0, color = 'rgb(var(--c1))', w = 70, h = 120, alert }: { level: number; incoming?: number; color?: string; w?: number; h?: number; alert?: boolean }) {
  const id = useId().replace(/:/g, '')
  const top = 16, bot = h - 6, bodyH = bot - top
  const lv = Math.max(0, Math.min(1, level)), inc = Math.max(0, Math.min(1 - lv, incoming))
  const y = bot - lv * bodyH, yi = y - inc * bodyH
  const wave = `M 4 ${y} q ${(w - 8) / 4} -4 ${(w - 8) / 2} 0 t ${(w - 8) / 2} 0 V ${bot} H 4 Z`
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0 overflow-visible">
      <defs>
        <clipPath id={`s${id}`}><path d={`M 4 ${top} Q 4 2 ${w / 2} 2 Q ${w - 4} 2 ${w - 4} ${top} V ${bot - 6} Q ${w - 4} ${bot} ${w - 10} ${bot} H 10 Q 4 ${bot} 4 ${bot - 6} Z`} /></clipPath>
        <pattern id={`p${id}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6" fill={color} opacity=".45" /></pattern>
        <linearGradient id={`g${id}`} x1="0" x2="1"><stop offset="0" stopColor={color} stopOpacity=".95" /><stop offset=".55" stopColor={color} stopOpacity=".75" /><stop offset="1" stopColor={color} stopOpacity=".95" /></linearGradient>
      </defs>
      <g clipPath={`url(#s${id})`}>
        <rect x="0" y="0" width={w} height={h} fill="rgb(var(--surface2))" />
        {inc > 0 && <rect x="0" y={yi} width={w} height={y - yi + 4} fill={`url(#p${id})`} />}
        {lv > 0 && <path d={wave} fill={`url(#g${id})`} />}
        {[0.25, 0.5, 0.75].map((t) => <line key={t} x1={w - 14} x2={w - 4} y1={bot - t * bodyH} y2={bot - t * bodyH} stroke="rgb(var(--muted))" strokeOpacity=".5" strokeWidth="1" />)}
      </g>
      <path d={`M 4 ${top} Q 4 2 ${w / 2} 2 Q ${w - 4} 2 ${w - 4} ${top} V ${bot - 6} Q ${w - 4} ${bot} ${w - 10} ${bot} H 10 Q 4 ${bot} 4 ${bot - 6} Z`} fill="none" stroke={alert ? 'rgb(var(--neg))' : 'rgb(var(--muted) / .6)'} strokeWidth={alert ? 2 : 1.5} />
      <rect x={w / 2 - 6} y="0" width="12" height="4" rx="2" fill="rgb(var(--muted) / .6)" />
    </svg>
  )
}

// Silo avec étiquettes
export function SiloCard({ title, sub, level, incoming, color, value, valueSub, alert, onClick, h = 120 }: { title: React.ReactNode; sub?: React.ReactNode; level: number; incoming?: number; color: string; value: React.ReactNode; valueSub?: React.ReactNode; alert?: boolean; onClick?: () => void; h?: number }) {
  return (
    <button onClick={onClick} className={cx('flex flex-col items-center gap-1.5 rounded-xl border border-line bg-surface p-3 text-center transition', onClick ? 'hover:border-brand hover:shadow-md' : 'cursor-default')}>
      <Silo level={level} incoming={incoming} color={color} alert={alert} h={h} />
      <b className="tnum text-[15px] leading-tight">{value}</b>
      {valueSub && <span className="text-[11px] leading-tight text-muted">{valueSub}</span>}
      <span className="mt-0.5 line-clamp-2 text-[12px] font-semibold leading-tight">{title}</span>
      {sub && <span className="text-[11px] leading-tight text-muted">{sub}</span>}
    </button>
  )
}

// Jauge demi-cercle : ratio (ex. CPA ÷ CPA max). Vert < 80 %, orange < 100 %, rouge au-delà
export function GaugeArc({ ratio, size = 150, label, sub }: { ratio: number | null; size?: number; label?: React.ReactNode; sub?: string }) {
  const max = 1.5, r = size / 2 - 10, cx0 = size / 2, cy0 = size / 2 + 2
  const pt = (t: number) => { const a = Math.PI * (1 - Math.min(max, Math.max(0, t)) / max); return [cx0 + r * Math.cos(a), cy0 - r * Math.sin(a)] }
  const arc = (a: number, b: number) => { const [x1, y1] = pt(a), [x2, y2] = pt(b); return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}` }
  const zones: [number, number, string][] = [[0, 0.8, 'rgb(var(--pos))'], [0.8, 1, 'rgb(var(--warn))'], [1, max, 'rgb(var(--neg))']]
  const [nx, ny] = pt(ratio ?? 0)
  return (
    <div className="flex flex-col items-center">
      <svg width={size} height={size / 2 + 12} viewBox={`0 0 ${size} ${size / 2 + 12}`}>
        {zones.map(([a, b, c]) => <path key={a} d={arc(a + 0.01, b - 0.01)} fill="none" stroke={c} strokeOpacity={ratio === null ? 0.25 : 0.9} strokeWidth={12} strokeLinecap="butt" />)}
        {ratio !== null && <><line x1={cx0} y1={cy0} x2={nx} y2={ny} stroke="rgb(var(--ink))" strokeWidth={3} strokeLinecap="round" /><circle cx={cx0} cy={cy0} r={6} fill="rgb(var(--ink))" /></>}
      </svg>
      <b className="tnum -mt-1 text-[18px] leading-tight">{label ?? (ratio === null ? '—' : `${nf(ratio * 100, 0)} %`)}</b>
      {sub && <span className="text-center text-[11px] leading-tight text-muted">{sub}</span>}
    </div>
  )
}

// Grand silo à étages : chaque couche est une part du total (ex. produits qui composent le stock)
export type Layer = { label: string; v: number; color: string; sub?: string; onClick?: () => void }
export function StackSilo({ layers, w = 170, h = 340, fmt = (v: number) => `${compact(v)} F`, title, total }: { layers: Layer[]; w?: number; h?: number; fmt?: (v: number) => string; title?: string; total?: React.ReactNode }) {
  const id = useId().replace(/:/g, '')
  const [hi, setHi] = useState<number | null>(null)
  const items = layers.filter((l) => l.v > 0)
  const tot = items.reduce((s, l) => s + l.v, 0) || 1
  const top = 26, bot = h - 8, bodyH = bot - top
  const shape = `M 6 ${top} Q 6 4 ${w / 2} 4 Q ${w - 6} 4 ${w - 6} ${top} V ${bot - 10} Q ${w - 6} ${bot} ${w - 16} ${bot} H 16 Q 6 ${bot} 6 ${bot - 10} Z`
  let y = bot
  const rects = items.map((l, i) => { const hh = (l.v / tot) * bodyH; y -= hh; return { ...l, i, y, hh } })
  const cur = hi !== null ? items[hi] : null
  return (
    <div className="flex flex-wrap items-center gap-5">
      <div className="relative shrink-0">
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible">
          <defs><clipPath id={`k${id}`}><path d={shape} /></clipPath>
            <linearGradient id={`sh${id}`} x1="0" x2="1"><stop offset="0" stopColor="#000" stopOpacity=".12" /><stop offset=".35" stopColor="#fff" stopOpacity=".12" /><stop offset="1" stopColor="#000" stopOpacity=".18" /></linearGradient></defs>
          <g clipPath={`url(#k${id})`}>
            <rect width={w} height={h} fill="rgb(var(--surface2))" />
            {rects.map((r) => <rect key={r.label} x="0" y={r.y} width={w} height={r.hh + 0.5} fill={r.color} opacity={hi === null || hi === r.i ? 1 : 0.35} onMouseEnter={() => setHi(r.i)} onMouseLeave={() => setHi(null)} onClick={r.onClick} className={cx('transition-opacity', r.onClick && 'cursor-pointer')} />)}
            {rects.map((r) => r.hh > 2 && <line key={r.label + 'l'} x1="0" x2={w} y1={r.y} y2={r.y} stroke="rgb(var(--surface))" strokeWidth="2" />)}
            <rect width={w} height={h} fill={`url(#sh${id})`} pointerEvents="none" />
          </g>
          <path d={shape} fill="none" stroke="rgb(var(--muted) / .7)" strokeWidth="2" />
          <rect x={w / 2 - 10} y="0" width="20" height="6" rx="3" fill="rgb(var(--muted) / .7)" />
          {rects.map((r) => r.hh > 22 && <text key={r.label + 't'} x={w / 2} y={r.y + r.hh / 2 + 4} textAnchor="middle" fontSize="12" fontWeight="700" fill="#fff" pointerEvents="none">{nf((r.v / tot) * 100, 0)} %</text>)}
        </svg>
        <div className="mt-1 text-center"><b className="tnum text-[15px]">{cur ? fmt(cur.v) : total ?? fmt(tot)}</b><span className="block text-[11.5px] text-muted">{cur ? cur.label : title}</span></div>
      </div>
      <div className="flex min-w-[200px] max-w-[440px] flex-1 flex-col gap-1">
        {[...items].map((l, i) => (
          <button key={l.label} onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)} onClick={l.onClick} className={cx('flex items-center gap-2 rounded-lg px-2 py-1 text-left text-[12.5px] transition', hi === i && 'bg-surface2', !l.onClick && 'cursor-default')}>
            <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: l.color }} /><span className="flex min-w-0 flex-1 flex-col"><span className="truncate">{l.label}</span>{l.sub && <span className="truncate text-[11px] text-muted">{l.sub}</span>}</span>
            <b className="tnum">{fmt(l.v)}</b><span className="tnum w-10 text-right text-muted">{nf((l.v / tot) * 100, 0)} %</span>
          </button>
        )).reverse()}
      </div>
    </div>
  )
}

// Illustrations remplies selon une part : banque (comptes), livreur (chez les livreurs), cartons (stock), avion (transit)
export type Theme = 'bank' | 'courier' | 'boxes' | 'plane'
function themeShape(k: Theme, fill: string, stroke?: string) {
  const p = { fill, stroke, strokeWidth: stroke ? 2 : 0, strokeLinejoin: 'round' as const }
  if (k === 'bank') return <g {...p}><path d="M60 6 L110 30 H10 Z" /><rect x="12" y="32" width="96" height="7" rx="2" />{[20, 40, 60, 80].map((x) => <rect key={x} x={x + 2} y="42" width="12" height="34" rx="2" />)}<rect x="8" y="78" width="104" height="7" rx="2" /><circle cx="60" cy="22" r="4" fill={stroke ? 'rgb(var(--surface))' : fill} /></g>
  const ln = stroke ?? fill
  if (k === 'courier') return <g {...p}>
    <rect x="8" y="18" width="34" height="28" rx="4" /><path d="M8 26 H42" fill="none" stroke={stroke ? 'rgb(var(--muted) / .6)' : 'rgb(var(--surface) / .5)'} strokeWidth="2" />
    <rect x="28" y="44" width="28" height="7" rx="3.5" />
    <path d="M14 66 Q14 52 30 52 H58 Q64 52 66 58 L70 66 Z" />
    <rect x="58" y="62" width="24" height="6" rx="3" />
    <path d="M78 66 L88 32" fill="none" stroke={ln} strokeWidth="6" strokeLinecap="round" />
    <path d="M82 32 H96" fill="none" stroke={ln} strokeWidth="5" strokeLinecap="round" />
    <path d="M84 64 Q96 52 108 66 Z" />
    <circle cx="30" cy="72" r="12" /><circle cx="98" cy="72" r="12" />
    <circle cx="30" cy="72" r="4" fill={stroke ? 'rgb(var(--surface))' : 'rgb(var(--surface) / .6)'} /><circle cx="98" cy="72" r="4" fill={stroke ? 'rgb(var(--surface))' : 'rgb(var(--surface) / .6)'} />
  </g>
  if (k === 'boxes') return <g {...p}>
    <path d="M8 40 L60 14 L112 40 V84 H8 Z" />
    <rect x="34" y="50" width="52" height="34" rx="2" fill={stroke ? 'rgb(var(--surface))' : 'rgb(var(--surface) / .35)'} />
    {[56, 62, 68, 74, 80].map((y) => <path key={y} d={`M36 ${y} H84`} fill="none" stroke={stroke ? 'rgb(var(--muted) / .5)' : 'rgb(var(--surface) / .5)'} strokeWidth="1.5" />)}
    <rect x="16" y="56" width="12" height="10" rx="1.5" /><rect x="92" y="56" width="12" height="10" rx="1.5" />
  </g>
  return <g {...p}>
    <path d="M4 58 H116 L104 80 H18 Z" />
    {[18, 36, 54, 72].map((x) => <rect key={x} x={x} y="44" width="16" height="13" rx="1.5" />)}
    {[27, 45, 63].map((x) => <rect key={x} x={x} y="30" width="16" height="13" rx="1.5" />)}
    <rect x="92" y="32" width="16" height="26" rx="2" /><rect x="97" y="22" width="7" height="10" rx="1.5" />
    <rect x="95" y="36" width="10" height="4" rx="1" fill={stroke ? 'rgb(var(--surface))' : 'rgb(var(--surface) / .6)'} />
  </g>
}
export function ThemeFill({ kind, level, color, w = 120, h = 90 }: { kind: Theme; level: number; color: string; w?: number; h?: number }) {
  const id = useId().replace(/:/g, '')
  const lv = Math.max(0, Math.min(1, level))
  const horiz = false
  const B = ({ bank: [6, 85], courier: [18, 84], boxes: [14, 84], plane: [22, 80] } as Record<Theme, [number, number]>)[kind]
  return (
    <svg width={w} height={h} viewBox="0 0 120 90" className="overflow-visible">
      <defs><clipPath id={`t${id}`}>{horiz ? <rect x="0" y="0" width={120 * lv} height="90" /> : <rect x="0" y={B[1] - (B[1] - B[0]) * lv} width="120" height={90} />}</clipPath></defs>
      {themeShape(kind, 'rgb(var(--surface2))', 'rgb(var(--muted) / .55)')}
      <g clipPath={`url(#t${id})`}>{themeShape(kind, color)}</g>
    </svg>
  )
}
export function ThemeCard({ kind, title, value, valueSub, sub, level, color, onClick }: { kind: Theme; title: string; value: React.ReactNode; valueSub?: React.ReactNode; sub?: React.ReactNode; level: number; color: string; onClick?: () => void }) {
  return (
    <button onClick={onClick} className="flex flex-col items-center gap-1.5 rounded-xl border border-line bg-surface p-4 text-center transition hover:border-brand hover:shadow-md">
      <ThemeFill kind={kind} level={level} color={color} />
      <b className="mt-1 text-[13px]">{title}</b>
      <b className="tnum text-[20px] leading-tight">{value}</b>
      {valueSub && <span className="text-[11.5px] font-semibold text-muted">{valueSub}</span>}
      {sub && <span className="text-[11.5px] leading-snug text-muted">{sub}</span>}
    </button>
  )
}
