// Briques de visualisation inspirées du design system Kasuwa (NEEM Média) :
// gros chiffres sobres avec unité en petit, mini-courbes, pastilles de variation,
// barres « réel face à l'objectif », jauge segmentée, cascade, liste de priorités.
import React from 'react'
import { Link } from 'react-router-dom'
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ChevronDown, ChevronRight, ChevronUp, Info, TriangleAlert } from 'lucide-react'
import { Card, cx } from './ui'

// ------------------------------------------------------------------ formats
export const nf = (n: number, d = 0) => (isNaN(n) ? '—' : n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }))
export const compact = (n: number) => {
  const a = Math.abs(n)
  if (a >= 1e6) return `${nf(n / 1e6, 1)} M`
  if (a >= 1e4) return `${nf(n / 1e3, 0)} k`
  return nf(n)
}
export const C = { c1: 'rgb(var(--c1))', c2: 'rgb(var(--c2))', c3: 'rgb(var(--c3))', neg: 'rgb(var(--neg))', muted: 'rgb(var(--muted))', line: 'rgb(var(--line))' }

// ------------------------------------------------------------------ chiffre + unité
export function Fig({ v, u, size = 'xl', className }: { v: React.ReactNode; u?: string; size?: 'xl' | 'lg' | 'md'; className?: string }) {
  return (
    <span className={cx('tnum flex items-baseline gap-1.5 whitespace-nowrap', className)}>
      <span className={cx('font-bold tracking-[-0.025em] leading-none', size === 'xl' ? 'text-[34px]' : size === 'lg' ? 'text-[24px]' : 'text-[17px] tracking-[-0.01em]')}>{v}</span>
      {u && <span className={cx('font-semibold text-muted', size === 'md' ? 'text-[11.5px]' : 'text-[13px]')}>{u}</span>}
    </span>
  )
}

// ------------------------------------------------------------------ pastille de variation
export function Delta({ v, unit = '%', invert, vs, digits = 1 }: { v: number | null | undefined; unit?: '%' | 'pt'; invert?: boolean; vs?: string; digits?: number }) {
  if (v === null || v === undefined || isNaN(v)) return <span className="text-xs text-muted">{vs ? `pas de comparaison` : '—'}</span>
  const good = invert ? v <= 0 : v >= 0
  const txt = `${v >= 0 ? '+' : '−'}${nf(Math.abs(v), digits)} ${unit === 'pt' ? 'pt' : '%'}`
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span className={cx('tnum inline-flex items-center gap-0.5 rounded-md px-1.5 py-[3px] text-[11.5px] font-semibold', good ? 'bg-pos/10 text-pos' : 'bg-neg/10 text-neg')}>
        {v >= 0 ? <ChevronUp size={12} strokeWidth={2.5} /> : <ChevronDown size={12} strokeWidth={2.5} />}{txt}
      </span>
      {vs && <span className="text-xs text-muted">vs {vs}</span>}
    </span>
  )
}

// ------------------------------------------------------------------ mini-courbe (les trous restent des trous)
export function Spark({ data, w = 120, h = 30, color = C.c1, target, className }: { data: (number | null)[]; w?: number; h?: number; color?: string; target?: number; className?: string }) {
  const vals = data.filter((v) => v !== null && !isNaN(v as number)) as number[]
  if (!vals.length) return <svg width={w} height={h} className={className} aria-hidden />
  let lo = Math.min(...vals, target ?? Infinity), hi = Math.max(...vals, target ?? -Infinity)
  if (hi - lo < 1e-9) { hi += 1; lo -= 1 }
  const pad = 3
  const x = (i: number) => pad + (i * (w - 2 * pad)) / Math.max(1, data.length - 1)
  const y = (v: number) => pad + (1 - (v - lo) / (hi - lo)) * (h - 2 * pad)
  const segs: [number, number][][] = []
  let cur: [number, number][] = []
  data.forEach((v, i) => { if (v === null || isNaN(v as number)) { if (cur.length) segs.push(cur); cur = [] } else cur.push([x(i), y(v)]) })
  if (cur.length) segs.push(cur)
  const lastI = data.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0).pop()!
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className={className} aria-hidden>
      {target !== undefined && <line x1={0} x2={w} y1={y(target)} y2={y(target)} stroke={C.c3} strokeWidth={1.2} strokeDasharray="1.5 2.5" />}
      {segs.map((s, i) => s.length > 1
        ? <polyline key={i} points={s.map((p) => p.join(',')).join(' ')} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
        : <circle key={i} cx={s[0][0]} cy={s[0][1]} r={1.6} fill={color} />)}
      <circle cx={x(lastI)} cy={y(data[lastI] as number)} r={2.6} fill={color} />
    </svg>
  )
}

// ------------------------------------------------------------------ rangée de KPI principaux
export type Hero = { label: string; info?: string; v: React.ReactNode; u?: string; spark?: (number | null)[]; sparkColor?: string; delta?: number | null; unit?: '%' | 'pt'; invert?: boolean; sub?: string }
export function HeroKpis({ items, vs }: { items: Hero[]; vs?: string }) {
  return (
    <div className="grid gap-y-6 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((k, i) => (
        <div key={k.label} className={cx('flex min-w-0 flex-col gap-2.5 pl-5 pr-3', i === 0 ? '' : 'sm:border-l sm:border-line')}>
          <span className="flex items-center gap-1.5 text-[13px] text-muted">{k.label}{k.info && <span title={k.info} className="cursor-help"><Info size={13} /></span>}</span>
          <Fig v={k.v} u={k.u} />
          {k.spark && <Spark data={k.spark} w={130} h={28} color={k.sparkColor} />}
          <span className="flex flex-wrap items-center gap-2">
            {k.delta !== undefined && <Delta v={k.delta} unit={k.unit} invert={k.invert} vs={vs} />}
            {k.sub && <span className="text-xs text-muted">{k.sub}</span>}
          </span>
        </div>
      ))}
    </div>
  )
}

// ------------------------------------------------------------------ bandeau de chiffres secondaires
export function StatStrip({ items }: { items: { label: string; v: React.ReactNode; u?: string; tone?: 'neg' | 'pos'; title?: string }[] }) {
  return (
    <div className="grid grid-cols-2 gap-y-4 sm:grid-cols-3 xl:grid-cols-6">
      {items.map((s, i) => (
        <div key={s.label} title={s.title} className={cx('flex flex-col gap-1.5 px-4', i > 0 && 'border-l border-line')}>
          <span className="truncate text-[12.5px] text-muted">{s.label}</span>
          <Fig v={s.v} u={s.u} size="md" className={s.tone === 'neg' ? 'text-neg' : s.tone === 'pos' ? 'text-pos' : ''} />
        </div>
      ))}
    </div>
  )
}

// ------------------------------------------------------------------ carte de graphique
export function Panel({ title, sub, right, foot, children, className }: { title: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode; foot?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Card className={cx('flex min-w-0 flex-col gap-4 p-6', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1"><h3 className="text-[16px] font-bold tracking-[-0.01em]">{title}</h3>{sub && <span className="text-[12.5px] text-muted">{sub}</span>}</div>
        {right}
      </div>
      {children}
      {foot && <p className="flex items-start gap-2 text-[12px] leading-relaxed text-muted"><Info size={13} className="mt-0.5 shrink-0" /><span>{foot}</span></p>}
    </Card>
  )
}

export function Legend({ items }: { items: { label: string; color?: string; kind?: 'line' | 'square' | 'hatch' | 'dash' | 'dot' }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12.5px] text-muted">
      {items.map((it) => (
        <span key={it.label} className="flex items-center gap-2">
          {it.kind === 'square' ? <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: it.color }} />
            : it.kind === 'hatch' ? <span className="hatch h-3 w-3 rounded-[3px] border border-line" />
            : it.kind === 'dash' ? <span className="w-4 border-t-2 border-dashed" style={{ borderColor: it.color }} />
            : it.kind === 'dot' ? <span className="flex w-4 items-center"><span className="h-[2px] flex-1" style={{ background: it.color }} /><span className="h-2 w-2 rounded-full border-2 bg-surface" style={{ borderColor: it.color }} /><span className="h-[2px] flex-1" style={{ background: it.color }} /></span>
            : <span className="h-[2px] w-4 rounded-full" style={{ background: it.color }} />}
          {it.label}
        </span>
      ))}
    </div>
  )
}

// ------------------------------------------------------------------ courbes d'évolution
export type Serie = { key: string; name: string; color: string; kind: 'area' | 'line' | 'dots'; muted?: boolean }
function Tip({ active, payload, label, fmt }: any) {
  if (!active || !payload?.length) return null
  const rows = payload.filter((p: any) => p.value !== null && p.value !== undefined)
  return (
    <div className="min-w-[180px] rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[12px] shadow-lg">
      <div className="mb-1.5 font-semibold">{label}</div>
      {rows.length === 0 && <div className="text-muted">Donnée pas encore connue</div>}
      {rows.map((p: any) => (
        <div key={p.dataKey} className="flex items-center justify-between gap-5 py-0.5">
          <span className="flex items-center gap-2 text-muted"><span className="h-[3px] w-3 rounded-full" style={{ background: p.stroke || p.color }} />{p.name}</span>
          <b className="tnum">{fmt ? fmt(p.value, p.dataKey) : p.value}</b>
        </div>
      ))}
    </div>
  )
}
export function TrendChart({ data, series, xKey = 'label', height = 260, yFmt, tipFmt, yDomain, yTicks, gap, refs = [] }: {
  data: any[]; series: Serie[]; xKey?: string; height?: number; yFmt?: (v: number) => string; tipFmt?: (v: number, key: string) => string
  yDomain?: [any, any]; yTicks?: number[]; gap?: [string, string] | null; refs?: { y: number; color: string; label?: string }[]
}) {
  const id = React.useId().replace(/:/g, '')
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
          <defs>
            <pattern id={`h${id}`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="rgb(var(--surface2))" /><line x1="0" y1="0" x2="0" y2="7" stroke="rgb(var(--line))" strokeWidth="2.5" /></pattern>
            {series.filter((s) => s.kind === 'area').map((s) => (
              <linearGradient key={s.key} id={`f${id}${s.key}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={s.color} stopOpacity={0.13} /><stop offset="1" stopColor={s.color} stopOpacity={0.03} /></linearGradient>
            ))}
          </defs>
          <CartesianGrid stroke="rgb(var(--line))" vertical={false} />
          {gap && <ReferenceArea x1={gap[0]} x2={gap[1]} fill={`url(#h${id})`} fillOpacity={1} stroke="none" ifOverflow="extendDomain" />}
          <XAxis dataKey={xKey} tick={{ fontSize: 11.5, fill: 'rgb(var(--muted))' }} axisLine={false} tickLine={false} tickMargin={10} minTickGap={18} />
          <YAxis width={46} domain={yDomain || [0, 'auto']} tickFormatter={yFmt} tick={{ fontSize: 11.5, fill: 'rgb(var(--muted))' }} axisLine={false} tickLine={false} tickCount={4} ticks={yTicks} />
          {refs.map((r) => <ReferenceLine key={r.y + r.color} y={r.y} stroke={r.color} strokeDasharray="4 4" strokeWidth={1.3} label={r.label ? { value: r.label, position: 'insideTopRight', fontSize: 11, fontWeight: 600, fill: r.color } : undefined} />)}
          <Tooltip content={<Tip fmt={tipFmt} />} cursor={{ stroke: 'rgb(var(--muted))', strokeDasharray: '3 3' }} />
          {series.map((s) => s.kind === 'area'
            ? <Area key={s.key} type="linear" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} fill={`url(#f${id}${s.key})`} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} isAnimationActive={false} />
            : s.muted ? <Line key={s.key} type="linear" dataKey={s.key} name={s.name} stroke="rgb(var(--muted) / .3)" strokeWidth={1.3} isAnimationActive={false} dot={false} activeDot={false} connectNulls />
            : <Line key={s.key} type="linear" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} isAnimationActive={false} activeDot={{ r: 4, strokeWidth: 0 }}
                dot={s.kind === 'dots' ? { r: 3.2, fill: 'rgb(var(--surface))', stroke: s.color, strokeWidth: 1.8 } : false} />)}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

// ------------------------------------------------------------------ réel face à l'objectif
export function TargetBar({ value, target, fmt, higherIsBetter = true, scale, w = 78, tolerance = 0 }: { value: number; target: number; fmt: (v: number) => string; higherIsBetter?: boolean; scale?: number; w?: number; tolerance?: number }) {
  const gapV = higherIsBetter ? target - value : value - target
  const tone = gapV <= 0 ? 'ok' : gapV <= tolerance ? 'warn' : 'bad'
  const s = scale ?? Math.max(value, target) * 1.15
  return (
    <span className="tnum inline-flex items-center justify-end gap-2.5 whitespace-nowrap">
      {tone === 'bad' && <TriangleAlert size={13} className="text-neg" aria-label="Hors objectif" />}
      <b className={cx('min-w-[48px] text-right', tone === 'bad' && 'text-neg', tone === 'warn' && 'text-warn')}>{fmt(value)}</b>
      <span className="relative h-[6px] rounded-full bg-surface2 ring-1 ring-inset ring-line/60" style={{ width: w }}>
        <span className={cx('absolute inset-y-0 left-0 rounded-full', tone === 'bad' ? 'bg-neg' : tone === 'warn' ? 'bg-warn' : 'bg-c1')} style={{ width: `${Math.min(100, (value / s) * 100)}%` }} />
        <span className="absolute -top-[5px] h-4 w-[2px] rounded-full bg-ink" style={{ left: `${Math.min(99, (target / s) * 100)}%` }} />
      </span>
      <span className="text-[12px] text-muted">/ {fmt(target)}</span>
    </span>
  )
}

// ------------------------------------------------------------------ jauge segmentée
export function Gauge({ value, total, label, n = 26 }: { value: number; total: number; label: string; n?: number }) {
  const ratio = total ? Math.max(0, Math.min(1, value / total)) : 0
  const filled = Math.round(ratio * n)
  const cx0 = 110, cy0 = 104, ri = 70, ro = 92
  return (
    <div className="flex flex-col items-center gap-1">
      <svg viewBox="0 0 220 112" className="w-[220px]" aria-label={`${value} sur ${total}`}>
        {Array.from({ length: n }, (_, i) => {
          const a = Math.PI - (i * Math.PI) / (n - 1)
          return <line key={i} x1={cx0 + ri * Math.cos(a)} y1={cy0 - ri * Math.sin(a)} x2={cx0 + ro * Math.cos(a)} y2={cy0 - ro * Math.sin(a)} stroke={i < filled ? C.c1 : 'rgb(var(--line))'} strokeWidth={8} strokeLinecap="round" />
        })}
        <text x={cx0} y={cy0 - 6} textAnchor="middle" className="tnum" style={{ fontSize: 30, fontWeight: 700, fill: 'rgb(var(--ink))', letterSpacing: '-0.02em' }}>{nf(value)}<tspan style={{ fontSize: 15, fontWeight: 600, fill: 'rgb(var(--muted))' }}>/{nf(total)}</tspan></text>
      </svg>
      <span className="text-[13px] text-muted">{label}</span>
    </div>
  )
}

// ------------------------------------------------------------------ cascade (du CA au bénéfice)
export function Waterfall({ steps, height = 200 }: { steps: { label: string; v: number; kind: 'total' | 'minus' | 'result' }[]; height?: number }) {
  const max = Math.max(...steps.map((s) => Math.abs(s.v)), 1) * 1.14 // marge pour les étiquettes
  let level = 0
  const bars = steps.map((s) => {
    if (s.kind === 'total') { level = s.v; return { ...s, top: s.v, bottom: 0, after: s.v } }
    if (s.kind === 'minus') { const top = level; level -= s.v; return { ...s, top, bottom: level, after: level } }
    return { ...s, top: Math.max(s.v, 0), bottom: Math.min(s.v, 0), after: s.v }
  })
  const y = (v: number) => (1 - Math.max(0, v) / max) * height
  return (
    <div className="flex flex-col gap-2">
      <div className="relative flex gap-3 border-b border-line" style={{ height }}>
        {bars.map((b, i) => (
          <div key={b.label} className="group relative flex-1" title={`${b.label} : ${nf(b.v)} FCFA`}>
            <span className="tnum absolute inset-x-0 text-center text-[12px] font-bold" style={{ top: y(b.top) - 19 }}>{b.kind === 'minus' ? '−' : ''}{compact(b.v)}</span>
            <span className={cx('absolute inset-x-[14%] rounded-[4px]', b.kind === 'total' ? 'bg-c1' : b.kind === 'result' ? (b.v >= 0 ? 'bg-c3' : 'bg-neg') : 'bg-c1/20 ring-1 ring-inset ring-c1/25')}
              style={{ top: y(b.top), height: Math.max(2, y(b.bottom) - y(b.top)) }} />
            {i < bars.length - 1 && <span className="absolute border-t border-dashed border-muted/50" style={{ top: y(b.after), left: '86%', width: 'calc(28% + 12px)' }} />}
          </div>
        ))}
      </div>
      <div className="flex gap-3">{bars.map((b) => <span key={b.label} className="flex-1 text-center text-[11.5px] leading-tight text-muted">{b.label}</span>)}</div>
    </div>
  )
}

// ------------------------------------------------------------------ liste « à traiter en priorité »
export type Prio = { icon: any; tone: 'neg' | 'warn' | 'info' | 'pos'; title: string; sub: string; to?: string; onClick?: () => void; extra?: React.ReactNode }
export function PriorityList({ items }: { items: Prio[] }) {
  const toneCls = { neg: 'bg-neg/10 text-neg', warn: 'bg-warn/15 text-warn', info: 'bg-info/10 text-info', pos: 'bg-pos/10 text-pos' }
  return (
    <div className="flex flex-col gap-2">
      {items.map((p) => {
        const inner = (<>
          <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', toneCls[p.tone])}><p.icon size={16} /></span>
          <span className="flex min-w-0 flex-1 flex-col"><span className="text-[13.5px] font-semibold">{p.title}</span><span className="truncate text-[12.5px] text-muted">{p.sub}</span></span>
          {p.extra}
          <ChevronRight size={16} className="shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-ink" />
        </>)
        const cls = 'group flex w-full items-center gap-3.5 rounded-xl bg-surface2/70 px-4 py-3 text-left ring-1 ring-transparent transition hover:ring-line'
        return p.to ? <Link key={p.title} to={p.to} className={cls}>{inner}</Link> : <button key={p.title} onClick={p.onClick} className={cls}>{inner}</button>
      })}
    </div>
  )
}

// ------------------------------------------------------------------ barres par marché (volume + part)
export function SplitBars({ rows, legend }: { rows: { key: string; name: string; sub: string; a: number; b: number; max: number; right: string; rightSub: string; onClick?: () => void }[]; legend: [string, string] }) {
  return (
    <div className="flex flex-col gap-1">
      {rows.map((r) => (
        <button key={r.key} onClick={r.onClick} className="grid w-full items-center gap-4 rounded-lg px-1 py-2 text-left hover:bg-surface2" style={{ gridTemplateColumns: 'minmax(0,1fr) 96px auto' }}>
          <span className="flex min-w-0 flex-col"><b className="truncate text-[13.5px]">{r.name}</b><span className="tnum text-[12px] text-muted">{r.sub}</span></span>
          <span className="relative h-[9px] rounded-full bg-surface2 ring-1 ring-inset ring-line/60">
            <span className="absolute inset-y-0 left-0 rounded-full bg-c1" style={{ width: `${(r.a / r.max) * 100}%` }} />
            <span className="absolute inset-y-0 left-0 rounded-full bg-c3 ring-2 ring-surface" style={{ width: `${(r.b / r.max) * 100}%` }} />
          </span>
          <span className="tnum flex flex-col items-end"><b className="text-[13.5px]">{r.right}</b><span className="text-[12px] text-muted">{r.rightSub}</span></span>
        </button>
      ))}
      <div className="pt-2"><Legend items={[{ label: legend[0], color: C.c1, kind: 'square' }, { label: legend[1], color: C.c3, kind: 'square' }]} /></div>
    </div>
  )
}

// ------------------------------------------------------------------ en-tête de tableau
export function TH({ children, right, sort, active, onClick }: { children: React.ReactNode; right?: boolean; sort?: boolean; active?: boolean; onClick?: () => void }) {
  const C2: any = onClick ? 'button' : 'span'
  return (
    <C2 onClick={onClick} className={cx('flex items-center gap-1 text-[12.5px] font-semibold text-muted', right && 'justify-end', active && 'text-ink', onClick && 'hover:text-ink')}>
      {children}{sort && <ChevronDown size={12} className={cx(active ? 'opacity-100' : 'opacity-40')} />}
    </C2>
  )
}

// ------------------------------------------------------------------ barres groupées (style Kasuwa : fines, arrondies en haut)
export function BarsChart({ data, series, xKey = 'label', height = 260, yFmt, tipFmt, gap }: { data: any[]; series: { key: string; name: string; color: string }[]; xKey?: string; height?: number; yFmt?: (v: number) => string; tipFmt?: (v: number, key: string) => string; gap?: [string, string] | null }) {
  const id = React.useId().replace(/:/g, '')
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 10, left: 0, bottom: 0 }} barGap={3} barCategoryGap="22%">
          <defs><pattern id={`b${id}`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="rgb(var(--surface2))" /><line x1="0" y1="0" x2="0" y2="7" stroke="rgb(var(--line))" strokeWidth="2.5" /></pattern></defs>
          <CartesianGrid stroke="rgb(var(--line))" vertical={false} />
          {gap && <ReferenceArea x1={gap[0]} x2={gap[1]} fill={`url(#b${id})`} fillOpacity={1} stroke="none" ifOverflow="extendDomain" />}
          <XAxis dataKey={xKey} tick={{ fontSize: 11.5, fill: 'rgb(var(--muted))' }} axisLine={false} tickLine={false} tickMargin={10} minTickGap={12} />
          <YAxis width={46} tickFormatter={yFmt} tick={{ fontSize: 11.5, fill: 'rgb(var(--muted))' }} axisLine={false} tickLine={false} tickCount={4} />
          <Tooltip content={<Tip fmt={tipFmt} />} cursor={{ fill: 'rgb(var(--surface2))' }} />
          {series.map((s) => <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={14} isAnimationActive={false} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
