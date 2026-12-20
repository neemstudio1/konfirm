import React from 'react'
import { cx } from './ui'

export type Lvl = 'ok' | 'warn' | 'crit'
export const LVC: Record<Lvl, string> = { ok: 'rgb(var(--pos))', warn: 'rgb(var(--warn))', crit: 'rgb(var(--neg))' }
export const lvlOfScore = (s: number): Lvl => (s >= 75 ? 'ok' : s >= 50 ? 'warn' : 'crit')

// Anneau de score 0–100
export function Ring({ value, size = 64, stroke = 7, color, track = 'rgb(var(--line))', children, className }: { value: number; size?: number; stroke?: number; color?: string; track?: string; children?: React.ReactNode; className?: string }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, value))
  const col = color ?? LVC[lvlOfScore(v)]
  return (
    <div className={cx('relative shrink-0', className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={col} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} style={{ transition: 'stroke-dasharray .6s ease' }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  )
}

// Petites barres (positives / négatives), utile dans une tuile
export function MiniBars({ data, h = 44, pos = 'rgb(var(--pos))', neg = 'rgb(var(--neg))', color, goal }: { data: (number | null)[]; h?: number; pos?: string; neg?: string; color?: string; goal?: number }) {
  const vals = data.map((v) => v ?? 0), max = Math.max(1, ...vals.map(Math.abs), goal ?? 0), anyNeg = vals.some((v) => v < 0)
  const zero = anyNeg ? h / 2 : h
  return (
    <svg viewBox={`0 0 ${data.length * 10} ${h}`} preserveAspectRatio="none" className="w-full" style={{ height: h }}>
      {goal !== undefined && <line x1="0" x2={data.length * 10} y1={zero - (goal / max) * (anyNeg ? h / 2 : h)} y2={zero - (goal / max) * (anyNeg ? h / 2 : h)} stroke="rgb(var(--muted))" strokeDasharray="3 3" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
      {data.map((v, i) => { if (v === null) return <rect key={i} x={i * 10 + 1.5} y={zero - 2} width={7} height={2} fill="rgb(var(--line))" />
        const hh = Math.max(2, (Math.abs(v) / max) * (anyNeg ? h / 2 - 1 : h - 1))
        return <rect key={i} x={i * 10 + 1.5} y={v >= 0 ? zero - hh : zero} width={7} height={hh} rx={1.5} fill={color ?? (v >= 0 ? pos : neg)} opacity={i === data.length - 1 ? 1 : 0.75} /> })}
    </svg>
  )
}

// Barre segmentée (répartition)
export function SegBar({ parts, h = 12 }: { parts: { v: number; color: string; label: string }[]; h?: number }) {
  const t = parts.reduce((s, p) => s + p.v, 0) || 1
  return <div className="flex overflow-hidden rounded-full" style={{ height: h }}>{parts.filter((p) => p.v > 0).map((p) => <span key={p.label} title={`${p.label} : ${p.v}`} style={{ width: `${(p.v / t) * 100}%`, background: p.color }} className="h-full border-r-2 border-surface last:border-0" />)}</div>
}
