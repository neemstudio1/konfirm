// Briques de visualisation, portées de prototype/source/src/components/viz.tsx : gros chiffres
// avec unité en petit, mini-courbes, barres « réel face à l'objectif », panneaux, légendes.
// Elles n'affichent que des valeurs déjà calculées par l'API.
import type React from 'react'
import { Info, TriangleAlert } from 'lucide-react'
import { Card, cx } from './ui'

export const nf = (n: number, d = 0) =>
  isNaN(n) ? '—' : n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d })
export const compact = (n: number) => {
  const a = Math.abs(n)
  if (a >= 1e6) return `${nf(n / 1e6, 1)} M`
  if (a >= 1e4) return `${nf(n / 1e3, 0)} k`
  return nf(n)
}
export const C = {
  c1: 'rgb(var(--c1))',
  c2: 'rgb(var(--c2))',
  c3: 'rgb(var(--c3))',
  neg: 'rgb(var(--neg))',
  muted: 'rgb(var(--muted))',
  line: 'rgb(var(--line))',
}

export function Fig({
  v,
  u,
  size = 'xl',
  className,
}: {
  v: React.ReactNode
  u?: string
  size?: 'xl' | 'lg' | 'md'
  className?: string
}) {
  return (
    <span className={cx('tnum flex items-baseline gap-1.5 whitespace-nowrap', className)}>
      <span
        className={cx(
          'font-bold leading-none tracking-[-0.025em]',
          size === 'xl'
            ? 'text-[34px]'
            : size === 'lg'
              ? 'text-[24px]'
              : 'text-[17px] tracking-[-0.01em]',
        )}
      >
        {v}
      </span>
      {u && (
        <span
          className={cx(
            'font-semibold text-muted',
            size === 'md' ? 'text-[11.5px]' : 'text-[13px]',
          )}
        >
          {u}
        </span>
      )}
    </span>
  )
}

export function Spark({
  data,
  w = 120,
  h = 30,
  color = C.c1,
  className,
}: {
  data: (number | null)[]
  w?: number
  h?: number
  color?: string
  className?: string
}) {
  const vals = data.filter((v): v is number => v !== null && !isNaN(v))
  if (!vals.length) return <svg width={w} height={h} className={className} aria-hidden />
  let lo = Math.min(...vals)
  let hi = Math.max(...vals)
  if (hi - lo < 1e-9) {
    hi += 1
    lo -= 1
  }
  const pad = 3
  const x = (i: number) => pad + (i * (w - 2 * pad)) / Math.max(1, data.length - 1)
  const y = (v: number) => pad + (1 - (v - lo) / (hi - lo)) * (h - 2 * pad)
  const segs: [number, number][][] = []
  let cur: [number, number][] = []
  data.forEach((v, i) => {
    if (v === null || isNaN(v)) {
      if (cur.length) segs.push(cur)
      cur = []
    } else cur.push([x(i), y(v)])
  })
  if (cur.length) segs.push(cur)
  const lastI =
    data
      .map((v, i) => (v === null ? -1 : i))
      .filter((i) => i >= 0)
      .pop() ?? 0
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className={className} aria-hidden>
      {segs.map((s, i) =>
        s.length > 1 ? (
          <polyline
            key={i}
            points={s.map((p) => p.join(',')).join(' ')}
            fill="none"
            stroke={color}
            strokeWidth={1.8}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : (
          <circle key={i} cx={s[0]?.[0]} cy={s[0]?.[1]} r={1.6} fill={color} />
        ),
      )}
      <circle cx={x(lastI)} cy={y(data[lastI] ?? 0)} r={2.6} fill={color} />
    </svg>
  )
}

export type Hero = {
  label: string
  info?: string
  v: React.ReactNode
  u?: string
  spark?: (number | null)[]
  sparkColor?: string
  sub?: string
}
export function HeroKpis({ items }: { items: Hero[] }) {
  return (
    <div className="grid gap-y-6 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((k, i) => (
        <div
          key={k.label}
          className={cx(
            'flex min-w-0 flex-col gap-2.5 pl-5 pr-3',
            i === 0 ? '' : 'sm:border-l sm:border-line',
          )}
        >
          <span className="flex items-center gap-1.5 text-[13px] text-muted">
            {k.label}
            {k.info && (
              <span title={k.info} className="cursor-help">
                <Info size={13} />
              </span>
            )}
          </span>
          <Fig v={k.v} u={k.u} />
          {k.spark && <Spark data={k.spark} w={130} h={28} color={k.sparkColor} />}
          {k.sub && <span className="text-xs text-muted">{k.sub}</span>}
        </div>
      ))}
    </div>
  )
}

export function Panel({
  title,
  sub,
  right,
  foot,
  children,
  className,
}: {
  title: React.ReactNode
  sub?: React.ReactNode
  right?: React.ReactNode
  foot?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <Card className={cx('flex min-w-0 flex-col gap-4 p-6', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <h3 className="text-[16px] font-bold tracking-[-0.01em]">{title}</h3>
          {sub && <span className="text-[12.5px] text-muted">{sub}</span>}
        </div>
        {right}
      </div>
      {children}
      {foot && (
        <p className="flex items-start gap-2 text-[12px] leading-relaxed text-muted">
          <Info size={13} className="mt-0.5 shrink-0" />
          <span>{foot}</span>
        </p>
      )}
    </Card>
  )
}

export function Legend({
  items,
}: {
  items: { label: string; color?: string; kind?: 'line' | 'square' }[]
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12.5px] text-muted">
      {items.map((it) => (
        <span key={it.label} className="flex items-center gap-2">
          {it.kind === 'square' ? (
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: it.color }} />
          ) : (
            <span className="h-[2px] w-4 rounded-full" style={{ background: it.color }} />
          )}
          {it.label}
        </span>
      ))}
    </div>
  )
}

// Barre « réel face à l'objectif » : rouge hors tolérance, orange dans la tolérance.
export function TargetBar({
  value,
  target,
  fmt,
  higherIsBetter = true,
  scale,
  w = 78,
  tolerance = 0,
}: {
  value: number
  target: number
  fmt: (v: number) => string
  higherIsBetter?: boolean
  scale?: number
  w?: number
  tolerance?: number
}) {
  const gapV = higherIsBetter ? target - value : value - target
  const tone = gapV <= 0 ? 'ok' : gapV <= tolerance ? 'warn' : 'bad'
  const s = scale ?? Math.max(value, target) * 1.15
  return (
    <span className="tnum inline-flex items-center justify-end gap-2.5 whitespace-nowrap">
      {tone === 'bad' && (
        <TriangleAlert size={13} className="text-neg" aria-label="Hors objectif" />
      )}
      <b
        className={cx(
          'min-w-[48px] text-right',
          tone === 'bad' && 'text-neg',
          tone === 'warn' && 'text-warn',
        )}
      >
        {fmt(value)}
      </b>
      <span
        className="relative h-[6px] rounded-full bg-surface2 ring-1 ring-inset ring-line/60"
        style={{ width: w }}
      >
        <span
          className={cx(
            'absolute inset-y-0 left-0 rounded-full',
            tone === 'bad' ? 'bg-neg' : tone === 'warn' ? 'bg-warn' : 'bg-c1',
          )}
          style={{ width: `${Math.min(100, (value / s) * 100)}%` }}
        />
        <span
          className="absolute -top-[5px] h-4 w-[2px] rounded-full bg-ink"
          style={{ left: `${Math.min(99, (target / s) * 100)}%` }}
        />
      </span>
      <span className="text-[12px] text-muted">/ {fmt(target)}</span>
    </span>
  )
}
